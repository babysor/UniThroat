//! Caller-owned mono Route A physical vocal tract engine ABI.
//! Zero heap allocations and zero host imports on the render path.
use crate::contract::*;
use crate::solver::{body, single, single64};
use std::mem::size_of;
use std::slice;

pub const TELEMETRY: usize = 48;
/// Optional bits in the version word of all three initializers, valid only with v1.
pub const FOLD_FIX: u32 = 1 << 8;
pub const AERO_FIX: u32 = 1 << 9;
pub const CONSISTENT_AREA_KINETIC_LOSS: u32 = 1 << 11;
pub const ORAL_JET_FIX: u32 = 1 << 12;
/// Select 64 kHz ticks, 320/160 tick CTRL/SPEC packets and 32 kHz output.
pub const TICK_64K: u32 = 1 << 10;

enum Core {
    Hz96(single::Core),
    Hz64(single64::Core),
}

/// Opaque storage. Use an 8-byte aligned allocation or MaybeUninit<Engine>.
pub struct Engine {
    core: Core,
    prop: [f64; PROP],
    phi: f32,
    trachea_area_scale: f32,
}

#[no_mangle]
pub extern "C" fn ut_clean_engine_size() -> usize {
    size_of::<Engine>()
}

fn valid<T>(ptr: *const T, count: usize) -> bool {
    if ptr.is_null() || !ptr.is_aligned() || count > isize::MAX as usize / size_of::<T>() {
        return false;
    }
    #[cfg(target_arch = "wasm32")]
    {
        let end = ptr as u64 + (count * size_of::<T>()) as u64;
        if end > (core::arch::wasm32::memory_size(0) as u64) << 16 {
            return false;
        }
    }
    true
}

fn in_bounds<const N: usize>(words: &[f32; N], bounds: &[(f32, f32); N]) -> bool {
    words.iter().zip(bounds).all(|(x, &(lo, hi))| (lo..=hi).contains(x))
}

/// Initialize from the canonical BODY, GLOT and PROP vectors.
///
/// # Safety
/// Supply exclusive, aligned storage for one Engine and non-overlapping
/// readable buffers of 49 f32, 25 f32 and 9 f64 respectively.
#[no_mangle]
pub unsafe extern "C" fn ut_clean_init(
    engine: *mut Engine,
    body: *const [f32; BODY],
    glot: *const [f32; GLOT],
    prop: *const [f64; PROP],
    version: u32,
    site_hysteresis: f32,
    zero_mid_notches: u32,
) -> i32 {
    ut_clean_init_with_motion_pole(
        engine, body, glot, prop, version, site_hysteresis, zero_mid_notches, 60.,
    )
}

/// Initialize a raw BODY with the exported motion pole, including a disabled pole at 0 Hz.
///
/// # Safety
/// Same pointer and storage contract as ut_clean_init.
#[no_mangle]
pub unsafe extern "C" fn ut_clean_init_with_motion_pole(
    engine: *mut Engine,
    body: *const [f32; BODY],
    glot: *const [f32; GLOT],
    prop: *const [f64; PROP],
    version: u32,
    site_hysteresis: f32,
    zero_mid_notches: u32,
    motion_pole_hz: f64,
) -> i32 {
    if !valid(body, 1) || !in_bounds(&*body, &BODY_BOUNDS)
        || !motion_pole_hz.is_finite() || motion_pole_hz < 0.
    {
        return -1;
    }
    let b = &*body;
    let tick_hz = if version & TICK_64K != 0 { 64_000 } else { TICK_HZ };
    let fixed = body::pack_at_rate(b, motion_pole_hz, tick_hz);
    let status = ut_clean_init_packed(
        engine, &fixed, glot, prop, b[1], version, site_hysteresis, zero_mid_notches,
    );
    if status == 0 {
        (*engine).trachea_area_scale = b[6];
    }
    status
}

/// Initialize from exact exported coefficients. Static phi is absent from FIX.
///
/// # Safety
/// As for ut_clean_init, with a 1242-word f32 FIX instead of BODY.
#[no_mangle]
pub unsafe extern "C" fn ut_clean_init_packed(
    engine: *mut Engine,
    fixed: *const [f32; FIX],
    glot: *const [f32; GLOT],
    prop: *const [f64; PROP],
    phi: f32,
    version: u32,
    site_hysteresis: f32,
    zero_mid_notches: u32,
) -> i32 {
    let fold_fix = version & FOLD_FIX != 0;
    let aero_fix = version & AERO_FIX != 0;
    let low_rate = version & TICK_64K != 0;
    let a1 = version & CONSISTENT_AREA_KINETIC_LOSS != 0;
    let oral = version & ORAL_JET_FIX != 0;
    let fixes = FOLD_FIX | AERO_FIX | CONSISTENT_AREA_KINETIC_LOSS | ORAL_JET_FIX;
    let version = match version & !(fixes | TICK_64K) {
        1 => PhysicsVersion::V1,
        2 if version & fixes == 0 => PhysicsVersion::V2,
        3 if version & fixes == 0 => PhysicsVersion::V3Smooth,
        _ => return -1,
    };
    if !valid(engine, 1) || !valid(fixed, 1) || !valid(glot, 1) || !valid(prop, 1)
        || validate_hysteresis(site_hysteresis).is_err()
        || zero_mid_notches > 1
        || !(0.36..=0.60).contains(&phi)
    {
        return -1;
    }
    let (f, g, p) = (&*fixed, &*glot, &*prop);
    let base = 2.5 * g[22] * g[22];
    let area = f[88 + 58];
    if !f.iter().all(|x| x.is_finite())
        || validate_fixed(f, g).is_err()
        || !in_bounds(g, &GLOT_BOUNDS)
        || !(base * 0.50..=base * 1.80).contains(&area)
        || !p.iter().zip(PROP_BOUNDS).all(|(x, (_, lo, hi))| (lo..=hi).contains(x))
    {
        return -1;
    }
    engine.write(Engine {
        core: if low_rate {
            Core::Hz64(single64::Core::new(*f, *g, *p, version, zero_mid_notches == 1, fold_fix, aero_fix, a1, oral))
        } else {
            Core::Hz96(single::Core::new(*f, *g, *p, version, zero_mid_notches == 1, fold_fix, aero_fix, a1, oral))
        },
        prop: *p,
        phi,
        trachea_area_scale: area / base,
    });
    0
}

/// Restart the clocks, acoustic state, jets and all downstream filters.
///
/// # Safety
/// The pointer must refer to an exclusively owned, initialized Engine.
#[no_mangle]
pub unsafe extern "C" fn ut_clean_reset(engine: *mut Engine) {
    if valid(engine, 1) {
        let e = &mut *engine;
        match &mut e.core {
            Core::Hz96(core) => core.reset(e.prop),
            Core::Hz64(core) => core.reset(e.prop),
        }
    }
}

/// Render a contiguous packet (CTRL with lookahead, SPEC, then filtered WHITE).
///
/// # Safety
/// The initialized engine, complete packet, n_samples output words and optional
/// 48-word telemetry buffer must be aligned, live and mutually disjoint.
#[no_mangle]
pub unsafe extern "C" fn ut_clean_render_block(
    engine: *mut Engine,
    ctrl: *const f32,
    out_pcm: *mut f32,
    n_samples: usize,
    out_telemetry: *mut [f32; TELEMETRY],
) -> i32 {
    if !valid(engine, 1) || !valid(out_pcm, n_samples)
        || (!out_telemetry.is_null() && !valid(out_telemetry, 1))
        || n_samples > isize::MAX as usize / (2 * WHITE * 4)
    {
        return -1;
    }
    if n_samples == 0 {
        return 0;
    }
    let e = &mut *engine;
    let ticks = 2 * n_samples;
    let (tick, hop, spec_hop, (smooth, oral)) = match &e.core {
        Core::Hz96(core) => (core.tick, HOP, SPEC_HOP, core.jet_laws()),
        Core::Hz64(core) => (core.tick, 320, 160, core.jet_laws()),
    };
    let controls = ((tick % hop + ticks).div_ceil(hop) + 1) * CTRL;
    let spectra = (tick % spec_hop + ticks).div_ceil(spec_hop) * SPEC;
    let words = controls + spectra + ticks * WHITE;
    if !valid(ctrl, words) {
        return -1;
    }
    let packet = slice::from_raw_parts(ctrl, words);
    let (c, tail) = packet.split_at(controls);
    let s = &tail[..spectra];
    if !packet.iter().all(|x| x.is_finite())
        || !c.as_chunks::<CTRL>().0.iter().all(valid_ctrl)
        || !s.as_chunks::<SPEC>().0.iter().all(|x| valid_spec(x, smooth, oral))
    {
        return -2;
    }
    // The wasm wire and the native replay fixtures are both little endian.
    let bytes = slice::from_raw_parts(ctrl.cast::<u8>(), words * 4);
    let (ctrl, tail) = bytes.split_at(controls * 4);
    let (spec, white) = tail.split_at(spectra * 4);
    let pcm = slice::from_raw_parts_mut(out_pcm, n_samples);
    let mut telemetry = out_telemetry.as_mut();
    let write = |i: usize, y: f64| pcm[i] = y as f32;
    let result = match &mut e.core {
        Core::Hz96(core) => core.block(Rows(ctrl), Rows(spec), Rows(white), write, telemetry.as_deref_mut()),
        Core::Hz64(core) => core.block(Rows(ctrl), Rows(spec), Rows(white), write, telemetry.as_deref_mut()),
    };
    if result.is_err() {
        return -3;
    }
    if let Some(t) = telemetry {
        t[39] = e.phi;
        t[40] = e.trachea_area_scale;
        t[41..].fill(0.);
    }
    0
}
