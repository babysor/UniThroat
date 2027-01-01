//! Replay all streams in a batch as separate channels of one float WAV.
use rust_ut_clean::{Manifest, Precision};
use std::env;
use std::error::Error;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

const USAGE: &str = "rust_ut_clean --manifest <abi.json> --planes <planes.bin> --out-wav <out.wav> [--precision f32|f64] [--physics-version v1|v2|v3_smooth] [--fold-fix] [--aero-fix]";

fn write_wav(path: &Path, channels: &[Vec<f64>], rate: u32) -> Result<(), Box<dyn Error>> {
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
            w.write_all(&(c[i] as f32).to_le_bytes())?;
        }
    }
    w.flush()?;
    Ok(())
}

fn run() -> Result<(), Box<dyn Error>> {
    let (mut manifest, mut planes, mut output) = (None, None, None);
    let mut precision = Precision::F32;
    let mut physics_version = None;
    let (mut fold_fix, mut aero_fix) = (false, false);
    let mut args = env::args_os().skip(1);
    while let Some(key) = args.next() {
        match key.to_str() {
            Some("--manifest") => manifest = args.next().map(PathBuf::from),
            Some("--planes") => planes = args.next().map(PathBuf::from),
            Some("--out-wav") => output = args.next().map(PathBuf::from),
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
                println!(
                    "{USAGE}\nDefault f32. Writes 48 kHz float32 WAV, one channel per stream."
                );
                return Ok(());
            }
            _ => return Err(USAGE.into()),
        }
    }
    let (Some(manifest), Some(planes), Some(output)) = (manifest, planes, output) else {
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
    let mut channels = vec![vec![0.; abi.samples()]; abi.batch()];
    for (i, channel) in channels.iter_mut().enumerate() {
        packed.render(i, precision, channel)?;
    }
    write_wav(&output, &channels, (abi.tick_hz / 2) as u32)
}

fn main() {
    if let Err(err) = run() {
        eprintln!("rust_ut_clean: {err}");
        std::process::exit(1);
    }
}
