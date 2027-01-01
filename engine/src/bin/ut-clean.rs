//! Universal Throat native CLI (`ut-clean`).
//!
//! Supports two rendering modes:
//! 1. `--stream <stream.json> --data <stream.bin> --out-wav <out.wav> [--seed N]`
//!    Renders directly from neural-brain outputs (BODY, GLOT, PROP, CTRL, SPEC)
//!    using the exact Route A prefiltered excitation and streaming C/WASM ABI.
//! 2. `--manifest <abi.json> --planes <planes.bin> --out-wav <out.wav>`
//!    Replays a pre-packed 6-plane ABI bundle (CTRL, FIX, GLOT, PROP, SPEC, WHITE).

use rust_ut_clean::contract::{BODY, CTRL, GLOT, PROP, SPEC, WHITE};
use rust_ut_clean::wasm_abi::{
    ut_clean_init_with_motion_pole, ut_clean_render_block, Engine, AERO_FIX,
    CONSISTENT_AREA_KINETIC_LOSS, FOLD_FIX, ORAL_JET_FIX, TICK_64K,
};
use rust_ut_clean::{Manifest, Precision};
use serde_json::Value;
use std::env;
use std::error::Error;
use std::f64::consts::TAU;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::mem::MaybeUninit;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;

const USAGE: &str = "\
ut-clean --stream <stream.json> --data <stream.bin> --out-wav <out.wav> [--seed 8421]
ut-clean --manifest <abi.json> --planes <planes.bin> --out-wav <out.wav> [--precision f32|f64] [--physics-version v1|v2|v3_smooth] [--fold-fix] [--aero-fix]";

const BLOCK: usize = 128;

fn write_wav_f32(path: &Path, channels: &[&[f32]], rate: u32) -> Result<(), Box<dyn Error>> {
    let count = u16::try_from(channels.len())?;
    let frames = u32::try_from(channels[0].len())?;
    let align = count.checked_mul(4).ok_or("too many WAV channels")?;
    let bytes = frames
        .checked_mul(align.into())
        .ok_or("WAV exceeds RIFF limit")?;
    let riff = bytes.checked_add(50).ok_or("WAV exceeds RIFF limit")?;
    let mut w = BufWriter::new(File::create(path)?);
    w.write_all(b"RIFF")?;
    w.write_all(&riff.to_le_bytes())?;
    w.write_all(b"WAVEfmt ")?;
    w.write_all(&18u32.to_le_bytes())?;
    w.write_all(&3u16.to_le_bytes())?; // WAVE_FORMAT_IEEE_FLOAT
    w.write_all(&count.to_le_bytes())?;
    w.write_all(&rate.to_le_bytes())?;
    w.write_all(&(rate * u32::from(align)).to_le_bytes())?;
    w.write_all(&align.to_le_bytes())?;
    w.write_all(&32u16.to_le_bytes())?;
    w.write_all(&0u16.to_le_bytes())?;
    w.write_all(b"fact")?;
    w.write_all(&4u32.to_le_bytes())?;
    w.write_all(&frames.to_le_bytes())?;
    w.write_all(b"data")?;
    w.write_all(&bytes.to_le_bytes())?;
    for i in 0..frames as usize {
        for c in channels {
            w.write_all(&c[i].to_le_bytes())?;
        }
    }
    w.flush()?;
    Ok(())
}

fn read_f32_slice(bytes: &[u8], offset: &mut usize, count: usize) -> Result<Vec<f32>, Box<dyn Error>> {
    let nbytes = count.checked_mul(4).ok_or("byte length overflow")?;
    let end = offset.checked_add(nbytes).ok_or("offset overflow")?;
    if end > bytes.len() {
        return Err(format!("stream data truncated: need {end} bytes, got {}", bytes.len()).into());
    }
    let slice = &bytes[*offset..end];
    *offset = end;
    Ok(slice
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect())
}

fn read_f64_slice(bytes: &[u8], offset: &mut usize, count: usize) -> Result<Vec<f64>, Box<dyn Error>> {
    let nbytes = count.checked_mul(8).ok_or("byte length overflow")?;
    let end = offset.checked_add(nbytes).ok_or("offset overflow")?;
    if end > bytes.len() {
        return Err(format!("stream data truncated: need {end} bytes, got {}", bytes.len()).into());
    }
    let slice = &bytes[*offset..end];
    *offset = end;
    Ok(slice
        .chunks_exact(8)
        .map(|c| f64::from_le_bytes([c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]]))
        .collect())
}

/// Generate prefiltered tick-rate WHITE excitation matching the Route A runtime contract.
fn generate_white(
    body: &[f32; BODY],
    spec: &[f32],
    ticks: usize,
    tick_hz: usize,
    open_asp_low_order4: bool,
    seed: u32,
) -> Vec<f32> {
    let spec_hop = if tick_hz == 64_000 { 160 } else { 128 };
    let mut white = vec![0.0f32; ticks * WHITE];
    let sb = body[43] as f64;
    let lo = sb.clamp(0.7, 1.45);
    let rate = tick_hz as f64;
    let pole = |hz: f64| 1.0 - (-TAU * hz / rate).exp();
    let high = [pole(1500.0 * sb), pole(320.0 * lo), pole(300.0)];
    let low = [
        pole(4500.0 * 1.48 * sb),
        pole(1650.0 * lo),
        pole(1.48 * body[41] as f64),
    ];
    let mut memory = [0.0f64; 15];
    let scale = 1.732 * (rate / 96_000.0).sqrt();
    let mut state: u32 = if seed == 0 { 8421 } else { seed };
    let mut next_rand = || -> f64 {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        ((state as f64) / 2_147_483_648.0 - 1.0) * scale
    };

    let spec_rows = spec.len() / SPEC;
    for i in 0..ticks {
        let pos = WHITE * i;
        let row = (i / spec_hop).min(spec_rows.saturating_sub(1)) * SPEC;
        white[pos + 3] = next_rand() as f32;
        for b in 0..3 {
            let x = next_rand();
            let k = b * 5;
            if (b == 0 && spec[row] + spec[row + 1] <= 0.0) || (b == 1 && spec[row + 2] <= 0.0) {
                memory[k..k + 5].fill(0.0);
                continue;
            }
            memory[k] += high[b] * (x - memory[k]);
            let mut y = x - memory[k];
            let order = if b == 1 && !open_asp_low_order4 { 2 } else { 4 };
            for j in (k + 1)..=(k + order) {
                memory[j] += low[b] * (y - memory[j]);
                y = memory[j];
            }
            white[pos + b] = y as f32;
        }
        white[pos + 4] = next_rand() as f32;
    }
    white
}

fn render_stream(
    meta_path: &Path,
    data_path: &Path,
    out_wav: &Path,
    seed: u32,
) -> Result<(), Box<dyn Error>> {
    let meta: Value = serde_json::from_str(&fs::read_to_string(meta_path)?)?;
    let tick_hz = meta
        .get("tick_hz")
        .and_then(Value::as_u64)
        .unwrap_or(64_000) as usize;
    if tick_hz != 64_000 && tick_hz != 96_000 {
        return Err(format!("unsupported tick_hz: {tick_hz}").into());
    }
    let hop = tick_hz / 200;
    let spec_hop = if tick_hz == 64_000 { 160 } else { 128 };
    let motion_pole_hz = meta
        .get("motion_pole_hz")
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let zero_mid_notches = meta
        .get("zero_mid_notches")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let consistent_area_kinetic_loss = meta
        .get("consistent_area_kinetic_loss")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let fold_fix = meta.get("fold_fix").and_then(Value::as_bool).unwrap_or(false);
    let aero_fix = meta.get("aero_fix").and_then(Value::as_bool).unwrap_or(false);
    let oral_jet_fix = meta
        .get("oral_jet_fix")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let open_asp_low_order4 = meta
        .get("open_asp_low_order4")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let ctrl_frames = meta
        .get("ctrl_frames")
        .and_then(Value::as_u64)
        .ok_or("stream.json missing ctrl_frames")? as usize;
    let spec_frames = meta
        .get("spec_frames")
        .and_then(Value::as_u64)
        .ok_or("stream.json missing spec_frames")? as usize;
    let samples = meta
        .get("samples")
        .and_then(Value::as_u64)
        .map(|v| v as usize)
        .unwrap_or(ctrl_frames * (hop / 2));
    let has_white = meta
        .get("has_white")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    if ctrl_frames == 0 || spec_frames == 0 || samples == 0 {
        return Err("stream dimensions must be positive".into());
    }
    let ticks = samples * 2;
    let bytes = fs::read(data_path)?;
    let mut off = 0usize;
    let body_vec = read_f32_slice(&bytes, &mut off, BODY)?;
    let glot_vec = read_f32_slice(&bytes, &mut off, GLOT)?;
    let prop_vec = read_f64_slice(&bytes, &mut off, PROP)?;
    let ctrl = read_f32_slice(&bytes, &mut off, ctrl_frames * CTRL)?;
    let spec = read_f32_slice(&bytes, &mut off, spec_frames * SPEC)?;
    let white = if has_white {
        read_f32_slice(&bytes, &mut off, ticks * WHITE)?
    } else {
        let body_arr: [f32; BODY] = body_vec.as_slice().try_into()?;
        generate_white(&body_arr, &spec, ticks, tick_hz, open_asp_low_order4, seed)
    };
    if off != bytes.len() {
        return Err(format!("stream data size mismatch: read {off}, file has {}", bytes.len()).into());
    }

    let body: [f32; BODY] = body_vec.as_slice().try_into()?;
    let glot: [f32; GLOT] = glot_vec.as_slice().try_into()?;
    let prop: [f64; PROP] = prop_vec.as_slice().try_into()?;

    let mut version: u32 = 1;
    if tick_hz == 64_000 {
        version |= TICK_64K;
    }
    if consistent_area_kinetic_loss {
        version |= CONSISTENT_AREA_KINETIC_LOSS;
    }
    if fold_fix {
        version |= FOLD_FIX;
    }
    if aero_fix {
        version |= AERO_FIX;
    }
    if oral_jet_fix {
        version |= ORAL_JET_FIX;
    }

    let mut engine_box = Box::new(MaybeUninit::<Engine>::uninit());
    let init_status = unsafe {
        ut_clean_init_with_motion_pole(
            engine_box.as_mut_ptr(),
            &body,
            &glot,
            &prop,
            version,
            0.0,
            u32::from(zero_mid_notches),
            motion_pole_hz,
        )
    };
    if init_status != 0 {
        return Err(format!("engine initialization failed with status {init_status}").into());
    }

    let mut pcm = vec![0.0f32; samples];
    let mut packet = Vec::<f32>::with_capacity(2048);
    let mut pos = 0usize;
    while pos < samples {
        let n = BLOCK.min(samples - pos);
        let start = pos * 2;
        let end = start + 2 * n;
        packet.clear();
        let r0 = start / hop;
        let r1 = end.div_ceil(hop);
        for row in r0..=r1 {
            let idx = row.min(ctrl_frames - 1) * CTRL;
            packet.extend_from_slice(&ctrl[idx..idx + CTRL]);
        }
        let s0 = start / spec_hop;
        let s1 = end.div_ceil(spec_hop);
        for row in s0..s1 {
            let idx = row.min(spec_frames - 1) * SPEC;
            packet.extend_from_slice(&spec[idx..idx + SPEC]);
        }
        packet.extend_from_slice(&white[start * WHITE..end * WHITE]);

        let status = unsafe {
            ut_clean_render_block(
                engine_box.as_mut_ptr(),
                packet.as_ptr(),
                pcm[pos..pos + n].as_mut_ptr(),
                n,
                null_mut(),
            )
        };
        if status != 0 {
            return Err(format!("render failed at sample {pos} with status {status}").into());
        }
        pos += n;
    }

    // Properly drop initialized Engine.
    unsafe {
        engine_box.assume_init_drop();
    }

    write_wav_f32(out_wav, &[&pcm], (tick_hz / 2) as u32)
}

fn run() -> Result<(), Box<dyn Error>> {
    let (mut manifest, mut planes, mut stream_meta, mut stream_data, mut output) =
        (None, None, None, None, None);
    let mut precision = Precision::F32;
    let mut physics_version = None;
    let (mut fold_fix, mut aero_fix) = (false, false);
    let mut seed: u32 = 8421;
    let mut args = env::args_os().skip(1);
    while let Some(key) = args.next() {
        match key.to_str() {
            Some("--manifest") => manifest = args.next().map(PathBuf::from),
            Some("--planes") => planes = args.next().map(PathBuf::from),
            Some("--stream") => stream_meta = args.next().map(PathBuf::from),
            Some("--data") => stream_data = args.next().map(PathBuf::from),
            Some("--out-wav") => output = args.next().map(PathBuf::from),
            Some("--seed") => {
                let value = args.next().ok_or(USAGE)?;
                seed = value.to_str().ok_or(USAGE)?.parse()?;
            }
            Some("--fold-fix") => fold_fix = true,
            Some("--aero-fix") => aero_fix = true,
            Some("--physics-version") => {
                let value = args.next().ok_or(USAGE)?;
                physics_version = Some(value.to_str().ok_or(USAGE)?.parse()?);
            }
            Some("--precision") => {
                precision = match args.next().as_deref().and_then(|s| s.to_str()) {
                    Some("f32") => Precision::F32,
                    Some("f64") => Precision::F64,
                    _ => return Err(USAGE.into()),
                };
            }
            Some("--help" | "-h") => {
                println!("{USAGE}");
                return Ok(());
            }
            _ => return Err(USAGE.into()),
        }
    }

    let Some(output) = output else {
        return Err(USAGE.into());
    };

    if let (Some(meta), Some(data)) = (stream_meta, stream_data) {
        return render_stream(&meta, &data, &output, seed);
    }

    let (Some(manifest), Some(planes)) = (manifest, planes) else {
        return Err(USAGE.into());
    };
    let mut abi = Manifest::parse(&fs::read_to_string(manifest)?)?;
    abi.fold_fix |= fold_fix;
    abi.aero_fix |= aero_fix;
    if let Some(version) = physics_version {
        abi.physics_version = version;
    }
    let bytes = fs::read(planes)?;
    let packed = abi.bind(&bytes)?;
    let mut channels_f64 = vec![vec![0.0; abi.samples()]; abi.batch()];
    for (i, channel) in channels_f64.iter_mut().enumerate() {
        packed.render(i, precision, channel)?;
    }
    let channels_f32: Vec<Vec<f32>> = channels_f64
        .iter()
        .map(|ch| ch.iter().map(|&x| x as f32).collect())
        .collect();
    let refs: Vec<&[f32]> = channels_f32.iter().map(Vec::as_slice).collect();
    write_wav_f32(&output, &refs, (abi.tick_hz / 2) as u32)
}

fn main() {
    if let Err(err) = run() {
        eprintln!("ut-clean: {err}");
        std::process::exit(1);
    }
}
