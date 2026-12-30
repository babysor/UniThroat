//! Individual animal body & timbre cloning profile (`CreatureBodyProfile`) and its
//! zero-allocation, minimum-phase spectral filter (`CreatureTimbreFilter`).
//!
//! Strictly honours the engine contract (`docs/rust-engine.md`):
//! - Transcendental math ONLY via `crate::math`.
//! - Zero heap allocation during rendering.
//! - Unconditionally stable across 16–96 kHz sample rates (bands near/above Nyquist auto-bypass).
//! - Default profile is an exact identity no-op (bit-identical to uncloned creatures).

use super::bio_cavity::BIO_REF_EMB_DIM;
use crate::airway::network::tiny;
use crate::analysis::fft::Fft;
use crate::math::{PI, cos, js_max, js_min, ln, pow, sin, sqrt};
use serde::{Deserialize, Serialize};

/// Six log-spaced biological acoustic bands (Hz) spanning large canine/mammal chest warmth through
/// feline hiss & songbird syrinx sheen.
pub const CREATURE_EQ_BANDS_HZ: [f64; 6] = [120.0, 350.0, 900.0, 2200.0, 4800.0, 8500.0];

/// Twelve finer log-spaced biological acoustic bands (Hz, 75 Hz .. 9.6 kHz) for closed-loop
/// zero-shot individual animal timbre matching (`fine_eq_db`, exact bypass when all 0.0).
pub const CREATURE_FINE_EQ_BANDS_HZ: [f64; 12] = [
    75.0, 120.0, 190.0, 300.0, 470.0, 740.0, 1160.0, 1820.0, 2850.0, 4450.0, 6800.0, 9600.0,
];

const BRIGHTNESS_SHELF_HZ: f64 = 1800.0;

fn finite_clamp(v: f64, lo: f64, hi: f64, fallback: f64) -> f64 {
    if v.is_finite() { js_min(hi, js_max(lo, v)) } else { fallback }
}

/// Compact individual animal body/timbre overrides applied on top of any species simulation.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CreatureBodyProfile {
    /// Physical airway tube-length scale (`1.0` = species default; `0.36..0.75` toy/small breeds, `1.1..1.65` giant breeds).
    pub tract_scale: f64,
    /// Oral/nasal muzzle length ratio relative to pharynx (`1.0` = default; `<1` short-snout brachycephalic like Bulldog/Persian, `>1` long-snout like Husky/Siamese).
    pub muzzle_ratio: f64,
    /// Pitch register multiplier applied to `ParamRole::Pitch` parameters (`1.0` = species default).
    pub pitch_scale: f64,
    /// High-shelf spectral brightness tilt at 1.8 kHz in dB (`-6..+6`).
    pub brightness_db: f64,
    /// Additive bias on the species' texture/roughness parameter (`rough` / `drive`, `-0.5..+0.5`).
    pub roughness_bias: f64,
    /// Additive bias on nasal velum coupling (`-0.4..+0.6`; positive for Siamese/Oriental cats and Shiba/Husky whines).
    pub nasal_bias: f64,
    /// Vocal-fold closure softness (`-0.4..+0.45`; positive = silky/velvety Ragdoll & British Shorthair, negative = sharp/reedy Siamese & Shepherd).
    pub softness: f64,
    /// Bounded 6-band minimum-phase EQ gains in dB (`-5..+5` per band).
    pub eq_gains_db: [f64; 6],
    /// Optional 12-band closed-loop residual timbre EQ gains in dB (`-9..+9`, default all 0 = bypass).
    pub fine_eq_db: [f64; 12],
    /// Optional 32-dim individual animal reference timbre embedding for `CHBC0004` conditioning
    /// (`ref_emb[31] == 0.0` = uncloned exact `CHBC0003` identity).
    pub ref_emb: [f32; BIO_REF_EMB_DIM],
}

impl Default for CreatureBodyProfile {
    fn default() -> Self {
        Self {
            tract_scale: 1.0,
            muzzle_ratio: 1.0,
            pitch_scale: 1.0,
            brightness_db: 0.0,
            roughness_bias: 0.0,
            nasal_bias: 0.0,
            softness: 0.0,
            eq_gains_db: [0.0; 6],
            fine_eq_db: [0.0; 12],
            ref_emb: [0.0; BIO_REF_EMB_DIM],
        }
    }
}

impl CreatureBodyProfile {
    pub fn clamped(self) -> Self {
        let mut eq = [0.0; 6];
        for i in 0..6 {
            eq[i] = finite_clamp(self.eq_gains_db[i], -5.0, 5.0, 0.0);
        }
        let mut fine = [0.0; 12];
        for i in 0..12 {
            fine[i] = finite_clamp(self.fine_eq_db[i], -9.0, 9.0, 0.0);
        }
        let mut emb = [0.0f32; BIO_REF_EMB_DIM];
        for i in 0..BIO_REF_EMB_DIM {
            let v = self.ref_emb[i];
            emb[i] = if v.is_finite() { v.clamp(-3.0, 3.0) } else { 0.0 };
        }
        Self {
            tract_scale: finite_clamp(self.tract_scale, 0.36, 1.65, 1.0),
            muzzle_ratio: finite_clamp(self.muzzle_ratio, 0.58, 1.30, 1.0),
            pitch_scale: finite_clamp(self.pitch_scale, 0.40, 2.50, 1.0),
            brightness_db: finite_clamp(self.brightness_db, -6.0, 6.0, 0.0),
            roughness_bias: finite_clamp(self.roughness_bias, -0.50, 0.50, 0.0),
            nasal_bias: finite_clamp(self.nasal_bias, -0.40, 0.60, 0.0),
            softness: finite_clamp(self.softness, -0.40, 0.45, 0.0),
            eq_gains_db: eq,
            fine_eq_db: fine,
            ref_emb: emb,
        }
    }

    pub fn is_default(&self) -> bool {
        (self.tract_scale - 1.0).abs() <= 1e-6
            && (self.muzzle_ratio - 1.0).abs() <= 1e-6
            && (self.pitch_scale - 1.0).abs() <= 1e-6
            && self.brightness_db.abs() <= 1e-3
            && self.roughness_bias.abs() <= 1e-6
            && self.nasal_bias.abs() <= 1e-6
            && self.softness.abs() <= 1e-6
            && self.eq_gains_db.iter().all(|g| g.abs() <= 1e-3)
            && self.fine_eq_db.iter().all(|g| g.abs() <= 1e-3)
            && self.ref_emb[BIO_REF_EMB_DIM - 1].abs() <= 1e-4
    }
}

/// Which species parameter receives `roughness_bias` (if any).
/// Note: `cat` intentionally omits `hiss` here because `hiss` abducts the folds into unvoiced noise;
/// feline hiss is controlled explicitly via the call/performer `hiss` parameter.
pub fn roughness_param_key(species_id: &str) -> Option<&'static str> {
    match species_id {
        "wolf" => Some("rough"),
        "songbird" => Some("drive"),
        "seal" => Some("grit"),
        "alligator" => Some("rough"),
        "elk" => Some("rough"),
        _ => None,
    }
}

#[derive(Clone, Copy, Debug)]
struct Biquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    z1: f64,
    z2: f64,
    active: bool,
}

impl Default for Biquad {
    fn default() -> Self {
        Self { b0: 1.0, b1: 0.0, b2: 0.0, a1: 0.0, a2: 0.0, z1: 0.0, z2: 0.0, active: false }
    }
}

impl Biquad {
    fn set_bypass(&mut self) {
        self.b0 = 1.0;
        self.b1 = 0.0;
        self.b2 = 0.0;
        self.a1 = 0.0;
        self.a2 = 0.0;
        self.z1 = 0.0;
        self.z2 = 0.0;
        self.active = false;
    }

    /// RBJ peaking EQ; auto-bypasses if gain is tiny or frequency approaches Nyquist.
    fn set_peaking(&mut self, fs: f64, fc: f64, q: f64, gain_db: f64) {
        if gain_db.abs() < 0.05 || fc <= 10.0 || fc >= 0.42 * fs {
            self.set_bypass();
            return;
        }
        let a = pow(10.0, gain_db / 40.0);
        let w0 = (2.0 * PI * fc) / fs;
        let cos_w0 = cos(w0);
        let alpha = sin(w0) / (2.0 * q);
        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;
        let inv = 1.0 / a0;
        self.b0 = b0 * inv;
        self.b1 = b1 * inv;
        self.b2 = b2 * inv;
        self.a1 = a1 * inv;
        self.a2 = a2 * inv;
        self.active = true;
    }

    /// RBJ high-shelf filter; auto-bypasses if gain is tiny or frequency approaches Nyquist.
    fn set_high_shelf(&mut self, fs: f64, fc: f64, slope: f64, gain_db: f64) {
        if gain_db.abs() < 0.05 || fc <= 10.0 || fc >= 0.42 * fs {
            self.set_bypass();
            return;
        }
        let a = pow(10.0, gain_db / 40.0);
        let w0 = (2.0 * PI * fc) / fs;
        let cos_w0 = cos(w0);
        let sin_w0 = sin(w0);
        let alpha = (sin_w0 * 0.5) * sqrt((a + 1.0 / a) * (1.0 / slope - 1.0) + 2.0);
        let two_sqrt_a_alpha = 2.0 * sqrt(a) * alpha;
        let b0 = a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
        let b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0);
        let b2 = a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
        let a0 = (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
        let a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cos_w0);
        let a2 = (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha;
        let inv = 1.0 / a0;
        self.b0 = b0 * inv;
        self.b1 = b1 * inv;
        self.b2 = b2 * inv;
        self.a1 = a1 * inv;
        self.a2 = a2 * inv;
        self.active = true;
    }

    #[inline(always)]
    fn process(&mut self, x: f64) -> f64 {
        if !self.active {
            return x;
        }
        let y = self.b0 * x + self.z1;
        self.z1 = self.b1 * x - self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }

    fn flush_tiny(&mut self) {
        tiny(&mut self.z1);
        tiny(&mut self.z2);
    }
}

/// Zero-allocation cascaded minimum-phase timbre filter (6 coarse + 12 fine peaking bands + 1 high shelf).
#[derive(Clone, Debug)]
pub struct CreatureTimbreFilter {
    fs: f64,
    bands: [Biquad; 6],
    fine_bands: [Biquad; 12],
    shelf: Biquad,
    active: bool,
}

impl CreatureTimbreFilter {
    pub fn new(fs: f64) -> Self {
        Self {
            fs,
            bands: [Biquad::default(); 6],
            fine_bands: [Biquad::default(); 12],
            shelf: Biquad::default(),
            active: false,
        }
    }

    pub fn configure(&mut self, p: &CreatureBodyProfile) {
        let mut any = false;
        for i in 0..6 {
            self.bands[i].set_peaking(self.fs, CREATURE_EQ_BANDS_HZ[i], 1.35, p.eq_gains_db[i]);
            any |= self.bands[i].active;
        }
        for i in 0..12 {
            // Q=2.0 cleanly separates 12 log-spaced bands (~0.65 octave spacing) without ringing
            self.fine_bands[i].set_peaking(self.fs, CREATURE_FINE_EQ_BANDS_HZ[i], 2.0, p.fine_eq_db[i]);
            any |= self.fine_bands[i].active;
        }
        self.shelf.set_high_shelf(self.fs, BRIGHTNESS_SHELF_HZ, 0.75, p.brightness_db);
        any |= self.shelf.active;
        self.active = any;
    }

    #[inline(always)]
    pub fn is_active(&self) -> bool {
        self.active
    }

    #[inline(always)]
    pub fn process(&mut self, mut x: f64) -> f64 {
        if !self.active {
            return x;
        }
        for b in &mut self.bands {
            x = b.process(x);
        }
        for b in &mut self.fine_bands {
            x = b.process(x);
        }
        self.shelf.process(x)
    }

    pub fn flush_tiny(&mut self) {
        if !self.active {
            return;
        }
        for b in &mut self.bands {
            b.flush_tiny();
        }
        for b in &mut self.fine_bands {
            b.flush_tiny();
        }
        self.shelf.flush_tiny();
    }
}

/// Exact 12-band log-spaced band edges (`55 Hz .. 11,500 Hz`) centered around
/// [`CREATURE_FINE_EQ_BANDS_HZ`] for closed-loop active-frame timbre matching.
pub const CREATURE_FINE_EQ_EDGES_HZ: [f64; 13] = [
    55.0, 95.0, 150.0, 240.0, 380.0, 595.0, 930.0, 1455.0, 2280.0, 3560.0, 5500.0, 8100.0, 11500.0,
];

/// Compute the energy-weighted 12-band active-frame LTAS (dB, zero-mean) of a mono PCM buffer
/// at `sample_rate` (used by closed-loop zero-shot animal cloning in WASM, non-real-time).
pub fn compute_fine_ltas12(pcm: &[f32], sample_rate: f64) -> [f64; 12] {
    if pcm.len() < 256 || !sample_rate.is_finite() || sample_rate < 8000.0 {
        return [0.0; 12];
    }
    // Decimate 2x when >= 44.1 kHz to match the 24 kHz biological analysis grid (1024-pt / 240-hop)
    let (buf, fs): (Vec<f64>, f64) = if sample_rate >= 44000.0 {
        let n = pcm.len() / 2;
        let mut v = Vec::with_capacity(n);
        for i in 0..n {
            v.push(0.5 * (pcm[2 * i] as f64 + pcm[2 * i + 1] as f64));
        }
        (v, sample_rate * 0.5)
    } else {
        (pcm.iter().map(|&s| s as f64).collect(), sample_rate)
    };

    let n_fft = 1024usize;
    let hop = 240usize;
    let half = n_fft / 2;
    let bin_hz = fs / (n_fft as f64);
    let n_frames = if buf.len() >= n_fft { (buf.len() - n_fft) / hop + 1 } else { 1 };

    let mut hann = [0.0f64; 1024];
    for i in 0..n_fft {
        hann[i] = 0.5 * (1.0 - cos((2.0 * PI * i as f64) / ((n_fft - 1) as f64)));
    }
    let mut rms = vec![0.0f64; n_frames];
    let mut max_rms = 0.0f64;
    for fi in 0..n_frames {
        let s0 = fi * hop;
        let mut e = 0.0;
        for k in 0..n_fft {
            let v = if s0 + k < buf.len() { buf[s0 + k] } else { 0.0 };
            e += v * v;
        }
        let r = sqrt(e / (n_fft as f64));
        rms[fi] = r;
        if r > max_rms {
            max_rms = r;
        }
    }
    if max_rms <= 1e-6 {
        return [0.0; 12];
    }

    let thresh = max_rms * 0.14;
    let fft = Fft::new(n_fft);
    let mut re = [0.0f64; 1024];
    let mut im = [0.0f64; 1024];
    let mut power = [0.0f64; 12];
    let mut w_sum = 0.0f64;

    for fi in 0..n_frames {
        if rms[fi] < thresh {
            continue;
        }
        let s0 = fi * hop;
        for k in 0..n_fft {
            let v = if s0 + k < buf.len() { buf[s0 + k] } else { 0.0 };
            re[k] = v * hann[k];
            im[k] = 0.0;
        }
        fft.transform(&mut re, &mut im);
        let w = rms[fi] * rms[fi];
        w_sum += w;
        for bi in 0..12 {
            let b_lo = ((CREATURE_FINE_EQ_EDGES_HZ[bi] / bin_hz).floor() as usize).clamp(1, half);
            let b_hi = ((CREATURE_FINE_EQ_EDGES_HZ[bi + 1] / bin_hz).ceil() as usize).clamp(b_lo, half);
            let mut bp = 0.0;
            for b in b_lo..=b_hi {
                bp += re[b] * re[b] + im[b] * im[b];
            }
            power[bi] += w * (bp / ((b_hi - b_lo + 1) as f64));
        }
    }
    if w_sum <= 1e-12 {
        return [0.0; 12];
    }
    let inv_ln10 = 10.0 / ln(10.0);
    let mut db = [0.0f64; 12];
    let mut avg = 0.0;
    for bi in 0..12 {
        db[bi] = inv_ln10 * ln(power[bi] / w_sum + 1e-12);
        avg += db[bi];
    }
    avg /= 12.0;
    for bi in 0..12 {
        db[bi] -= avg;
    }
    db
}
