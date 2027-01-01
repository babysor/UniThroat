//! Grey wolf: long canine airway driven by an asymmetric four-mass Steinecke–Herzel larynx
//! with flexible lip rounding, pharyngeal resonance, and 4-pole Kolmogorov turbulence. Tightly
//! rounded lips shape soft breathy folds into mournful, flute-warm howls; open-jaw pressure bursts
//! yield percussive barks; strong bilateral fold asymmetry and ventricular rattle produce menacing
//! low-frequency growls; high nasal coupling yields plaintive whines.

use super::asym_glottis::AsymTwoMassGlottis;
use super::build::{CMH2O, fill_areas};
use super::mammal::{MammalAirway, MammalSpec, mammal_airway};
use super::types::{CallDef, CallKey, CreatureDef, CreatureGroup, CreatureSim, Curve, GateTimes, ParamDef};
use crate::airway::network::{AirwayNetwork, NoiseSpec, Tube, tiny};
use crate::math::{PI, Rng, clamp, exp, js_max, js_min, pow, sin, smoothstep, sqrt};
use crate::physics::WallParams;

const PITCH: usize = 0;
const MOUTH: usize = 1;
const TONGUE: usize = 2;
const ROUGH: usize = 3;
const NASAL: usize = 4;
const PRESSURE: usize = 5;

/// Canine cervical/muzzle soft-tissue walls: warm chest presence with crisp upper canine harmonics.
const WALL_CANINE: WallParams = WallParams {
    mass: 1.85,
    resistance: 1400.0,
    stiffness: 2.8e5,
};

pub struct Wolf {
    a: MammalAirway,
    folds: AsymTwoMassGlottis,
    tubes: Vec<(&'static str, Tube)>,
    velum: usize,
    nasal_rad: usize,
    rng: Rng,
    breath_sm: f64,
    /// Allometric cross-section scale (`1.0` for default grey wolf; `<1` toy/small dogs, `>1` giant hounds).
    area_scale: f64,
    /// Oral/nasal muzzle ratio (`1.0` default; `<1` brachycephalic Bulldog/Pug, `>1` long-snout Husky/Shepherd).
    muzzle_ratio: f64,
    /// Individual vocal-fold softness (`-0.4..+0.45`; 0 = default).
    softness: f64,
    /// Previous gate & transient bark-onset air-burst state (active only for scaled/breed dogs so 1.0 default stays bit-identical).
    prev_gate: f64,
    onset_burst: f64,
    /// When true (cloned animal with active `ref_emb`), expose full physical fold chaos/ventricular
    /// biphonation & wide jaw snaps without inheriting conservative Breed-preset compression.
    uncompressed_clone: bool,
    /// Discrete unvoiced canine breath/social impulse states (`!sneeze`, `!sniff`, `!pant`).
    /// Uses finite-duration arched aerodynamic envelopes injected into the true physical cavities
    /// (pharynx/nasal base so the canine muzzle/turbinates shape the formants naturally) and stays
    /// completely inactive (`amp == 0.0`) on all voiced calls for 0.000000 bit-identity.
    fs: f64,
    sneeze_t: f64,
    sneeze_amp: f64,
    sneeze_dur: f64,
    sniff_t: f64,
    sniff_amp: f64,
    sniff_dur: f64,
    pant_t: f64,
    pant_amp: f64,
    pant_dur: f64,
    pant_inhale: bool,
    breath_hp: f64,
    breath_low: f64,
    breath_mid: f64,
    breath_lp: f64,
    breath_lp2: f64,
    breath_lp_coef: f64,
    breath_mid_coef: f64,
    breath_low_coef: f64,
    breath_hp_coef: f64,
}

fn create(fs: f64) -> Box<dyn CreatureSim> {
    create_scaled(fs, 1.0, 1.0)
}

/// Build an anatomically scaled canine airway (toy Chihuahua `0.42` through giant Mastiff `1.35`,
/// with brachycephalic `<1` to dolichocephalic `>1` muzzle ratio). Exact default when `1.0 / 1.0`.
pub(crate) fn create_scaled(fs: f64, tract_scale: f64, muzzle_ratio: f64) -> Box<dyn CreatureSim> {
    let is_default = (tract_scale - 1.0).abs() <= 1e-6 && (muzzle_ratio - 1.0).abs() <= 1e-6;
    let s = clamp(tract_scale, 0.36, 1.65);
    let mr = clamp(muzzle_ratio, 0.58, 1.30);
    let a_sc = if is_default { 1.0 } else { pow(s, 1.35) };
    let wall = if is_default {
        WALL_CANINE
    } else {
        let w_sc = pow(s, 0.65);
        WallParams {
            mass: WALL_CANINE.mass * w_sc,
            resistance: WALL_CANINE.resistance * pow(s, -0.20),
            stiffness: WALL_CANINE.stiffness * pow(s, -0.35),
        }
    };
    let trach_len = if is_default { 21.0 } else { js_max(4.5, 21.0 * s) };
    let phar_len = if is_default { 11.5 } else { js_max(2.6, 11.5 * s) };
    let oral_len = if is_default { 15.5 } else { js_max(2.6, 15.5 * s * mr) };
    let nasal_len = if is_default { 14.5 } else { js_max(2.6, 14.5 * s * (0.45 + 0.55 * mr)) };

    let mut a = mammal_airway(
        fs,
        MammalSpec {
            trachea: (trach_len, 3.3 * a_sc),
            pharynx: (phar_len, 3.1 * a_sc),
            oral: (oral_len, 3.6 * a_sc),
            nasal: Some((nasal_len, 1.45 * a_sc)),
            wall: Some(wall),
            wall_radiation: Some(0.45),
            coarse: None,
            nasal_radiates: None,
        },
        |_, _| {},
    );
    let nasal = a.nasal.expect("wolf has a nasal tube");
    let velum = a.velum.expect("wolf has a velum");
    let nasal_rad = a.nasal_rad.expect("wolf has nasal radiation");
    a.net.set_flanagan_rad_out(true);
    a.net.set_lip_radiation(a.oral_rad, 1.15);
    a.net.set_lip_radiation_baffle(if is_default { 1.25 } else { clamp(1.25 * pow(s, 0.45), 0.72, 1.55) });
    a.net.set_nose_radiation(nasal_rad, 1.0, if is_default { 2200.0 } else { clamp(2200.0 / pow(s, 0.45), 1600.0, 3600.0) });

    let mut folds = AsymTwoMassGlottis::new(fs, 0xA01F_2026);
    folds.params.p_ref_cmh2o = 11.0;
    folds.params.conv_ratio = 0.70;
    folds.params.a0_rest = 0.38;
    folds.params.zipper_frac = 0.14;
    folds.params.return_frac = 0.15;
    folds.params.fillet = 0.055;
    folds.params.dp_pitch_couple = 0.14;

    let tubes = vec![("trachea", a.trachea), ("pharynx", a.pharynx), ("oral", a.oral), ("nasal", nasal)];
    Box::new(Wolf {
        a,
        folds,
        tubes,
        velum,
        nasal_rad,
        rng: Rng::new(0xA01F_7711),
        breath_sm: 0.0,
        area_scale: a_sc,
        muzzle_ratio: if is_default { 1.0 } else { mr },
        softness: 0.0,
        prev_gate: 0.0,
        onset_burst: 0.0,
        uncompressed_clone: false,
        fs,
        sneeze_t: 0.0,
        sneeze_amp: 0.0,
        sneeze_dur: 0.155,
        sniff_t: 0.0,
        sniff_amp: 0.0,
        sniff_dur: 0.072,
        pant_t: 0.0,
        pant_amp: 0.0,
        pant_dur: 0.125,
        pant_inhale: false,
        breath_hp: 0.0,
        breath_low: 0.0,
        breath_mid: 0.0,
        breath_lp: 0.0,
        breath_lp2: 0.0,
        breath_lp_coef: 1.0 - exp((-2.0 * PI * 2200.0) / fs),
        breath_mid_coef: 1.0 - exp((-2.0 * PI * 1150.0) / fs),
        breath_low_coef: 1.0 - exp((-2.0 * PI * 520.0) / fs),
        breath_hp_coef: 1.0 - exp((-2.0 * PI * 180.0) / fs),
    })
}

impl CreatureSim for Wolf {
    fn net(&self) -> Option<&AirwayNetwork> {
        Some(&self.a.net)
    }
    fn net_mut(&mut self) -> Option<&mut AirwayNetwork> {
        Some(&mut self.a.net)
    }
    fn tubes(&self) -> &[(&'static str, Tube)] {
        &self.tubes
    }
    fn gain(&self) -> f64 {
        9.0e-8
    }
    fn set_body_softness(&mut self, softness: f64) {
        self.softness = clamp(softness, -0.40, 0.45);
    }
    fn set_uncompressed_clone(&mut self, on: bool) {
        self.uncompressed_clone = on;
    }
    fn unvoiced_event_active(&self) -> bool {
        self.sneeze_amp > 0.0 || self.sniff_amp > 0.0 || self.pant_amp > 0.0
    }
    fn dc_block_hz(&self) -> f64 {
        10.0
    }
    fn control(&mut self, p: &[f64], gate: f64, dt: f64) {
        let a = &mut self.a;
        let rough = clamp(p[ROUGH], 0.0, 1.0);
        let mouth = clamp(p[MOUTH], 0.0, 1.0);
        let tongue = clamp(p[TONGUE], 0.0, 1.0);

        // Slow respiratory pressure wobble (~5.5 Hz) gives living phrasing on long howls & growls
        let a_br = 1.0 - exp(-dt * 34.0);
        let g_br = sqrt(js_max(1.0 / js_max(a_br, 1e-4), 1.0));
        self.breath_sm += a_br * (self.rng.bipolar() * g_br - self.breath_sm);
        let p_wob = 1.0 + (0.06 + 0.09 * rough) * clamp(self.breath_sm, -2.0, 2.0);
        a.net.set_fixed_pressure(a.lungs, p[PRESSURE] * CMH2O * gate * clamp(p_wob, 0.65, 1.38));

        let a_sc = self.area_scale;
        let mr = self.muzzle_ratio;
        let soft = self.softness;
        let scaled = (a_sc - 1.0).abs() > 1e-6 || (mr - 1.0).abs() > 1e-6 || soft.abs() > 1e-6;
        // Track sharp bark-attack transients on breed/cloned dogs for crisp broadband glottal+oral bursts
        let dg = js_max(0.0, gate - self.prev_gate);
        self.prev_gate = gate;
        self.onset_burst = if scaled {
            js_min(1.0, self.onset_burst * exp(-dt / 0.032) + dg * 4.2)
        } else {
            0.0
        };
        let burst = self.onset_burst;
        let brachy = if scaled { clamp((0.88 - mr) / 0.26, 0.0, 1.0) } else { 0.0 };

        let f = &mut self.folds.params;
        // Breed presets (`scaled && !uncompressed_clone`) retain their calibrated gentle compression
        // for 0.000000 bit-identity; cloned voices expose the full physically stable canine larynx
        // (explosive bark transients, ventricular growl/biphonation, and bilateral fold chaos).
        let breed_cap = scaled && !self.uncompressed_clone;
        let eff_rough = if breed_cap {
            clamp(rough * 0.78, 0.0, 0.58)
        } else if self.uncompressed_clone {
            clamp(rough * 0.92, 0.0, 0.72)
        } else {
            rough
        };
        let burst_pitch = if scaled { 1.0 + 0.015 * burst * eff_rough } else { 1.0 };
        f.f0 = p[PITCH] * burst_pitch * (1.0 + (0.010 + 0.020 * eff_rough) * clamp(self.breath_sm, -1.8, 1.8));
        f.area_scale = (0.46 + 0.16 * eff_rough) * a_sc;
        f.abduction = 0.010 * a_sc;
        f.chink = (0.015 * (1.0 - 0.5 * eff_rough) + 0.014 * js_max(0.0, soft)) * a_sc;
        let f0_vent = if breed_cap { 0.18 + 0.82 * smoothstep(120.0, 240.0, p[PITCH]) } else { 1.0 };
        let vent_cap = if breed_cap { 0.28 } else if self.uncompressed_clone { 0.44 } else { 1.0 };
        f.asymmetry = clamp(
            0.08 + 0.88 * eff_rough + 0.07 * self.breath_sm - 0.12 * soft,
            0.0,
            if breed_cap { 0.62 } else if self.uncompressed_clone { 0.74 } else { 1.0 },
        );
        f.ventricular = js_min(vent_cap, 0.78 * eff_rough * eff_rough * f0_vent);
        let large_sustain = if breed_cap && a_sc > 1.02 { 0.88 } else { 1.0 };
        f.damp = clamp((0.80 - 0.24 * eff_rough) * (1.0 + 0.42 * soft) * large_sustain, 0.42, 1.65);
        f.a0_rest = clamp(0.30 - 0.10 * eff_rough + 0.08 * soft, 0.16, 0.52);
        f.conv_ratio = 0.66 - 0.08 * eff_rough;
        f.zipper_frac = 0.062 - 0.044 * eff_rough;
        f.return_frac = clamp(0.055 - 0.038 * eff_rough + 0.045 * soft, 0.014, 0.20);
        f.fillet = clamp(0.022 - 0.015 * eff_rough + 0.022 * soft, 0.006, 0.09);
        f.flutter = if breed_cap { 0.095 + 0.09 * eff_rough } else { 0.085 + 0.12 * rough };
        f.drift_depth = 0.022 + 0.022 * eff_rough;
        f.turb_jitter = if breed_cap { 0.040 + 0.062 * eff_rough } else { 0.035 + 0.085 * rough };

        // Pharyngeal cavity widens subtly on rounded "oo" howls & deep chest growls
        let ph_areas = fill_areas(
            a.pharynx,
            |u| (2.3 + (1.5 - 0.8 * tongue + 0.8 * rough) * sin(PI * u)) * a_sc,
            &mut a.phar_area,
        );
        a.net.set_tube_targets(a.pharynx, ph_areas, None, None);

        // Long canine muzzle: keep slight lip resonance on breed barks; cloned voices use full jaw snap
        let eff_mouth = if breed_cap && mouth > 0.74 { 0.74 + 0.40 * (mouth - 0.74) } else { mouth };
        let or_areas = fill_areas(
            a.oral,
            |u| {
                let raw = if u > 0.80 {
                    0.35 + 7.2 * eff_mouth * eff_mouth
                } else {
                    let hump = sin(PI * u);
                    let oo_bulb = 2.6 + 1.5 * hump; // resonant mid-muzzle behind rounded lips
                    let aa_open = 1.8 + 3.0 * u;
                    oo_bulb * (1.0 - tongue) + aa_open * tongue
                };
                raw * a_sc
            },
            &mut a.oral_area,
        );
        a.net.set_tube_targets(a.oral, or_areas, None, None);

        // Increase throat/chest wall radiation during deep growls for menacing low-end presence
        a.net.set_tube_wall_radiation(a.pharynx, 0.42 + 0.42 * rough);
        a.net.set_tube_wall_radiation(a.oral, 0.32 + 0.32 * rough);
        let nose_cut = if scaled { clamp((2400.0 + 800.0 * p[NASAL]) / pow(a_sc, 0.30), 1800.0, 4200.0) } else { 2400.0 + 800.0 * p[NASAL] };
        a.net.set_nose_radiation(self.nasal_rad, 1.0, nose_cut);
        a.net.set_port_target(self.velum, (0.03 + 1.45 * p[NASAL]) * a_sc);

        // 4-pole Kolmogorov turbulence: keep bark/howl cleanly voiced so Bio-Cavity never confuses attack with unvoiced hiss
        let burst_n = if scaled { 1.0 + 0.35 * burst + 0.28 * brachy } else { 1.0 };
        let glot_n = (4.6e-6 + 1.35e-5 * rough) * burst_n;
        let mut list = [NoiseSpec::new(
            a.glottis,
            a.pharynx.branch(1.min(a.pharynx.n - 2)),
            a.trachea.branch(a.trachea.n - 2),
            glot_n,
        )
        .band(3800.0 + 1200.0 * rough - 600.0 * brachy, 240.0); 2];
        let mut len = 1;
        let oral_n = 1.5e-5 * rough * (0.35 + 0.65 * mouth) + if scaled { 0.45e-5 * brachy * gate } else { 0.0 };
        if oral_n > 1e-8 {
            let mut mi = 0usize;
            let mut mv = f64::INFINITY;
            for i in 0..a.oral.n - 1 {
                let v = a.oral_area[i];
                if v > 0.0 && v < mv {
                    mv = v;
                    mi = i;
                }
            }
            if mv < 4.5 * a_sc {
                list[1] = NoiseSpec::new(
                    a.oral.branch(mi),
                    a.oral.branch((a.oral.n - 2).min(mi + 1)),
                    a.oral.branch(mi.saturating_sub(1)),
                    oral_n,
                )
                .band(4600.0 - 1400.0 * brachy, 480.0 - 140.0 * brachy);
                len = 2;
            }
        }
        a.net.set_noise_sources(&list[..len]);
    }
    #[inline]
    fn sample(&mut self) -> f64 {
        let dp = self.a.net.p[self.a.trachea.last_node()] - self.a.net.p[self.a.pharynx.first_node()];
        let area = self.folds.next(dp);
        self.a.net.set_port_area(self.a.glottis, area);
        if self.sneeze_amp > 0.0 || self.sniff_amp > 0.0 || self.pant_amp > 0.0 {
            let dt = 1.0 / self.fs;
            let white = self.rng.bipolar();
            // 2-pole warm aerodynamic turbulence filter (~2.2 kHz rolloff) eliminates spray-can brightness
            self.breath_lp += self.breath_lp_coef * (white - self.breath_lp);
            self.breath_lp2 += self.breath_lp_coef * (self.breath_lp - self.breath_lp2);
            self.breath_mid += self.breath_mid_coef * (self.breath_lp - self.breath_mid);
            self.breath_low += self.breath_low_coef * (self.breath_mid - self.breath_low);
            self.breath_hp += self.breath_hp_coef * (self.breath_lp2 - self.breath_hp);
            let warm_band = self.breath_lp2 - self.breath_hp;
            let mid_band = self.breath_mid - self.breath_hp;
            let low_body = self.breath_low - self.breath_hp;
            let scale = pow(self.area_scale, 0.35);

            if self.sneeze_amp > 0.0 {
                // Canine play-sneeze (~155 ms):
                // 1) 0..36 ms compressed nasal-velar snort-pop (~68 Hz soft-palate flutter + low cavity thump)
                // 2) 24..155 ms warm full-muzzle expulsion injected at pharynx + mid-nasal + oral base
                //    so the entire 15 cm canine airway shapes authentic formants (no lip-tip aerosol hiss!).
                let t = self.sneeze_t;
                let u = t / self.sneeze_dur;
                if u >= 1.0 {
                    self.sneeze_amp = 0.0;
                } else {
                    let ph_n = self.a.pharynx.node((self.a.pharynx.n / 2).max(1));
                    let or_base = self.a.oral.node(1.min(self.a.oral.n - 1));
                    let or_mid = self.a.oral.node((self.a.oral.n / 2).max(1));
                    if u < 0.26 {
                        let us = u / 0.26;
                        let flut = 0.48 + 0.52 * sin(2.0 * PI * 68.0 * t);
                        let env_snort = sin(PI * us) * flut * self.sneeze_amp * scale;
                        self.a.net.p[ph_n] += env_snort * (0.65 * low_body + 0.35 * mid_band) * 48000.0;
                        if let Some(nasal) = self.a.nasal {
                            let nn = nasal.node(1.min(nasal.n - 1));
                            self.a.net.p[nn] += env_snort * (0.55 * low_body + 0.45 * mid_band) * 62000.0;
                        }
                    }
                    if u >= 0.16 {
                        let w = (u - 0.16) / 0.84;
                        let env_jet = pow(sin(PI * w), 0.78) * exp(-2.3 * w) * self.sneeze_amp * scale;
                        let flap = 0.82 + 0.18 * sin(2.0 * PI * 54.0 * t);
                        self.a.net.p[ph_n] += env_jet * flap * (0.55 * low_body + 0.45 * mid_band) * 32000.0;
                        self.a.net.p[or_base] += env_jet * (0.55 * mid_band + 0.45 * warm_band) * 38000.0;
                        self.a.net.p[or_mid] += env_jet * warm_band * 20000.0;
                        if let Some(nasal) = self.a.nasal {
                            let nn = nasal.node((nasal.n / 2).max(1));
                            self.a.net.p[nn] += env_jet * flap * (0.55 * mid_band + 0.45 * warm_band) * 54000.0;
                        }
                    }
                    self.sneeze_t += dt;
                }
            }
            if self.sniff_amp > 0.0 {
                // Curious nasal sniff (~72 ms): inward suction envelope (slow pull-in accelerating to a
                // crisp nostril cutoff: u^1.35 * (1-u)^0.45) injected deep in the nasal base & pharynx
                // with warm low-mid turbinate resonance (no squeaky bright scrape!).
                let t = self.sniff_t;
                let u = t / self.sniff_dur;
                if u >= 1.0 {
                    self.sniff_amp = 0.0;
                } else {
                    let flut = 0.72 + 0.28 * sin(2.0 * PI * 58.0 * t);
                    let suction = pow(u, 1.35) * pow(js_max(0.0, 1.0 - u), 0.45) * 2.35;
                    let env = suction * flut * self.sniff_amp * scale;
                    if let Some(nasal) = self.a.nasal {
                        let n_base = nasal.node(1.min(nasal.n - 1));
                        let n_mid = nasal.node((nasal.n / 2).max(1));
                        self.a.net.p[n_base] += env * (0.60 * low_body + 0.40 * mid_band) * 86000.0;
                        self.a.net.p[n_mid] += env * (0.65 * mid_band + 0.35 * warm_band) * 58000.0;
                    }
                    let ph_n = self.a.pharynx.node(self.a.pharynx.n.saturating_sub(2).max(1));
                    self.a.net.p[ph_n] += env * (0.65 * low_body + 0.35 * mid_band) * 32000.0;
                    self.sniff_t += dt;
                }
            }
            if self.pant_amp > 0.0 {
                // Happy open-mouth panting: turbulence injected at the GLOTTIS/PHARYNX & ORAL BASE
                // so the entire wide open mouth & tongue resonator naturally shapes warm wet "HAAH"
                // (exhale) vs tighter "hh-uh" (inhale) with per-breath duration & amplitude organic jitter!
                let t = self.pant_t;
                let u = t / self.pant_dur;
                if u >= 1.0 {
                    self.pant_amp = 0.0;
                } else {
                    let ph_base = self.a.pharynx.node(1.min(self.a.pharynx.n - 1));
                    let or_base = self.a.oral.node(1.min(self.a.oral.n - 1));
                    if self.pant_inhale {
                        // Inhale ("hh-uh"): slightly rising inward suction arch through pharynx + oral base
                        let env = pow(u, 1.15) * pow(js_max(0.0, 1.0 - u), 0.72) * 3.1 * self.pant_amp * scale;
                        self.a.net.p[ph_base] += env * (0.50 * mid_band + 0.50 * warm_band) * 20000.0;
                        self.a.net.p[or_base] += env * (0.45 * mid_band + 0.55 * warm_band) * 17000.0;
                        if let Some(nasal) = self.a.nasal {
                            let nn = nasal.node((nasal.n / 2).max(1));
                            self.a.net.p[nn] += env * mid_band * 12000.0;
                        }
                    } else {
                        // Exhale ("HAAH"): warm chesty glottal/pharyngeal sigh with subtle wet tongue ripple
                        let s = sin(PI * u);
                        let ripple = 0.88 + 0.12 * sin(2.0 * PI * 38.0 * t);
                        let env = s * s * ripple * self.pant_amp * scale;
                        self.a.net.p[ph_base] += env * (0.52 * low_body + 0.48 * mid_band) * 32000.0;
                        self.a.net.p[or_base] += env * (0.62 * mid_band + 0.38 * warm_band) * 24000.0;
                        if let Some(nasal) = self.a.nasal {
                            let nn = nasal.node(1.min(nasal.n - 1));
                            self.a.net.p[nn] += env * low_body * 8400.0;
                        }
                    }
                    self.pant_t += dt;
                }
            }
        }
        self.a.net.step()
    }
    fn flush_tiny(&mut self) {
        self.folds.flush_tiny();
        tiny(&mut self.breath_sm);
        tiny(&mut self.onset_burst);
        tiny(&mut self.breath_hp);
        tiny(&mut self.breath_low);
        tiny(&mut self.breath_mid);
        tiny(&mut self.breath_lp);
        tiny(&mut self.breath_lp2);
    }
    fn source_state(&self, out: &mut Vec<(&'static str, f64)>) {
        out.clear();
        out.push(("glottis", js_min(1.0, self.folds.area / 0.50)));
    }
    fn trigger(&mut self, event: usize, amount: f64) {
        let amt = clamp(amount, 0.1, 1.0);
        match event {
            0 => {
                // "!sneeze": canine play-sneeze with subtle organic breath-to-breath variation
                let j = 1.0 + 0.08 * self.rng.bipolar();
                self.sneeze_amp = amt;
                self.sneeze_dur = 0.155 * j;
                self.sneeze_t = 0.0;
            }
            1 => {
                // "!sniff": curious inward nasal sniff with subtle organic variation
                let j = 1.0 + 0.10 * self.rng.bipolar();
                self.sniff_amp = amt * (0.94 + 0.10 * self.rng.bipolar());
                self.sniff_dur = 0.072 * j;
                self.sniff_t = 0.0;
            }
            2 => {
                // "!pant": relaxed open-mouth happy pant puff (amt >= 0.80 exhale "HAAH", <0.80 inhale "huh")
                let inh = amt < 0.80;
                let j = 1.0 + 0.11 * self.rng.bipolar();
                self.pant_inhale = inh;
                self.pant_amp = amt * (0.92 + 0.14 * self.rng.bipolar());
                self.pant_dur = (if inh { 0.096 } else { 0.128 }) * j;
                self.pant_t = 0.0;
            }
            _ => {}
        }
    }
}

pub fn def() -> CreatureDef {
    let k = CallKey::new;
    CreatureDef {
        id: "wolf",
        name: "Grey wolf",
        latin: "Canis lupus",
        group: CreatureGroup::Mammal,
        blurb: "A long canine muzzle with rounded lips for sweeping howls, wide jaw barks, and rough subharmonic growls.",
        role: "Haunting pads, expressive leads, percussive barks & snarls",
        oversample: 2,
        gate_times: Some(GateTimes { attack: 0.011, release: 0.058 }),
        params: vec![
            ParamDef::new("pitch", "Pitch", 65.0, 1200.0, 380.0).unit("Hz").log().smooth(0.025).pitch(),
            ParamDef::new("mouth", "Lip opening", 0.0, 1.0, 0.22).smooth(0.03),
            ParamDef::new("tongue", "Vowel shape (oo ↔ aa)", 0.0, 1.0, 0.2).smooth(0.03),
            ParamDef::new("rough", "Growl chaos", 0.0, 1.0, 0.08).smooth(0.03),
            ParamDef::new("nasal", "Nasal coupling", 0.0, 1.0, 0.15).smooth(0.03),
            ParamDef::new("pressure", "Breath pressure", 2.0, 28.0, 13.0).unit("cmH₂O").smooth(0.02),
        ],
        calls: vec![
            CallDef::new(
                "howl",
                "Howl",
                "Mournful scooping howl rising into a resonant open-muzzle sustain and falling into a breathy sigh",
                Some(460.0),
                vec![
                    k(0.0, &[("gate", 0.0), ("pitch", 195.0), ("mouth", 0.24), ("tongue", 0.14), ("rough", 0.12), ("nasal", 0.16), ("pressure", 9.0)]),
                    k(0.32, &[("gate", 0.90), ("pitch", 435.0), ("mouth", 0.44), ("tongue", 0.24), ("rough", 0.06), ("pressure", 16.5)]).curve(Curve::Exp),
                    k(0.80, &[("gate", 1.0), ("pitch", 505.0), ("mouth", 0.54), ("tongue", 0.30), ("rough", 0.05), ("pressure", 18.5)]).curve(Curve::Exp),
                    k(1.45, &[("gate", 0.94), ("pitch", 470.0), ("mouth", 0.46), ("tongue", 0.22), ("rough", 0.08), ("pressure", 16.0)]).curve(Curve::Exp),
                    k(2.05, &[("gate", 0.84), ("pitch", 422.0), ("mouth", 0.36), ("rough", 0.10), ("pressure", 13.2)]).curve(Curve::Exp),
                    k(2.58, &[("gate", 0.42), ("pitch", 252.0), ("mouth", 0.20), ("rough", 0.14), ("pressure", 7.2)]).curve(Curve::Exp),
                    k(2.85, &[("gate", 0.0), ("pitch", 185.0), ("pressure", 4.2)]).curve(Curve::Exp),
                ],
            ),
            CallDef::new(
                "bark",
                "Bark",
                "Explosive double canine warning bark with wide jaw snap and breath burst",
                Some(230.0),
                vec![
                    k(0.0, &[("gate", 0.0), ("pitch", 295.0), ("mouth", 0.25), ("tongue", 0.82), ("rough", 0.65), ("nasal", 0.06), ("pressure", 24.0)]),
                    k(0.022, &[("gate", 1.0), ("pitch", 270.0), ("mouth", 0.98), ("rough", 0.68), ("pressure", 28.0)]),
                    k(0.14, &[("gate", 0.78), ("pitch", 145.0), ("mouth", 0.68), ("rough", 0.55), ("pressure", 20.0)]).curve(Curve::Exp),
                    k(0.21, &[("gate", 0.0), ("mouth", 0.28), ("pressure", 8.0)]),
                    k(0.36, &[("gate", 0.0), ("pitch", 280.0), ("mouth", 0.26), ("rough", 0.68), ("pressure", 24.0)]),
                    k(0.382, &[("gate", 1.0), ("pitch", 255.0), ("mouth", 0.98), ("rough", 0.70), ("pressure", 28.0)]),
                    k(0.51, &[("gate", 0.72), ("pitch", 138.0), ("mouth", 0.62), ("rough", 0.55), ("pressure", 18.0)]).curve(Curve::Exp),
                    k(0.59, &[("gate", 0.0), ("mouth", 0.24), ("pressure", 6.0)]),
                ],
            ),
            CallDef::new(
                "growl",
                "Growl",
                "Deep chaotic territorial chest snarl",
                Some(88.0),
                vec![
                    k(0.0, &[("gate", 0.0), ("pitch", 98.0), ("mouth", 0.46), ("tongue", 0.58), ("rough", 0.90), ("nasal", 0.12), ("pressure", 14.0)]),
                    k(0.18, &[("gate", 0.94), ("pitch", 92.0), ("mouth", 0.60), ("rough", 0.94), ("pressure", 21.0)]),
                    k(0.90, &[("gate", 1.0), ("pitch", 84.0), ("mouth", 0.68), ("rough", 0.98), ("pressure", 23.0)]).curve(Curve::Exp),
                    k(1.45, &[("gate", 0.72), ("pitch", 76.0), ("mouth", 0.46), ("rough", 0.90), ("pressure", 15.0)]).curve(Curve::Exp),
                    k(1.72, &[("gate", 0.0), ("pressure", 6.0)]),
                ],
            ),
            CallDef::new(
                "whine",
                "Whine",
                "High plaintive nasal whimper",
                Some(780.0),
                vec![
                    k(0.0, &[("gate", 0.0), ("pitch", 600.0), ("mouth", 0.06), ("tongue", 0.28), ("rough", 0.02), ("nasal", 0.88), ("pressure", 7.5)]),
                    k(0.11, &[("gate", 0.92), ("pitch", 860.0), ("pressure", 10.5)]).curve(Curve::Exp),
                    k(0.38, &[("gate", 0.82), ("pitch", 740.0), ("pressure", 9.0)]).curve(Curve::Exp),
                    k(0.62, &[("gate", 0.42), ("pitch", 540.0), ("pressure", 5.5)]).curve(Curve::Exp),
                    k(0.75, &[("gate", 0.0), ("pressure", 3.5)]),
                ],
            ),
        ],
        events: vec!["sneeze", "sniff", "pant"],
        create,
    }
    .resolved()
}
