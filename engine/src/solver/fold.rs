// Scalar vocal-fold laws. Frame/profile destructuring follows the
// FRAME_NAMES / GLOT_NAMES ABI. Cache values change only on cycle wrap.
const DP0: R = 6276.256;
const Y: [R; 4] = [
    0.06943184420297371,
    0.33000947820757187,
    0.6699905217924281,
    0.9305681557970263,
];
const WB: [R; 4] = [
    0.0731344434782363,
    0.3086982746465202,
    0.3086982746465202,
    0.0731344434782363,
];

#[derive(Default)]
pub struct Fold {
    v2: bool,
    fold_fix: bool,
    female: R,
    phase: R,
    err: R,
    dp: R,
    sum: R,
    count: R,
    cycle_dp: R,
    abduct: R,
    amp: R,
    closed: R,
    gap: R,
    voice: R,
    tissue_err: [R; 4],
    q: R,
    skew: R,
    sharp: R,
    wedge: R,
    fillet: R,
    hz: R,
    asym: R,
    period: R,
    gain: R,
    alt: R,
}

fn motor(base: R, delta: R, gain: R, lo: R, hi: R) -> R {
    let v = base + gain * delta.clamp(-0.20, 0.20);
    if delta != 0. {
        v.clamp(lo, hi)
    } else {
        v
    }
}
fn effort(p: R) -> R {
    ((p.abs() - 2.2) / 10.).clamp(0., 1.)
}
fn octaves(hz: R, base: R) -> R {
    ((hz / base).ln() / (std::f64::consts::LN_2 as R)).max(0.)
}

fn knee(v: R, cap: R, width: R) -> R {
    let start = cap - width;
    if v > start {
        start + width * (1. - (-(v - start) / width).exp())
    } else {
        v
    }
}

impl Fold {
    pub fn initial(k: R, v2: bool, fold_fix: bool) -> Self {
        // The enrolled profile is constant for the whole stream.
        let t = ((0.98 - k) / 0.10).clamp(0., 1.);
        let female = t * t * (3. - 2. * t);
        Self {
            v2,
            fold_fix,
            female,
            cycle_dp: DP0,
            period: 1.,
            gain: 1.,
            alt: -1.,
            ..Default::default()
        }
    }

    pub fn step(&mut self, x: &[R; 23], p: &[R; 25], drop: R, oral_jet_fix: bool) -> R {
        let k2 = p[22] * p[22];
        let female = self.female;
        self.dp += (if TICK_HZ == 64_000 { 0.0029409101391745652 } else { 0.0019615690124135934 }) * (drop - self.dp);
        self.sum += drop;
        self.count += 1.;
        let threshold = (3. + 0.4 * female) * 980.665;
        let adduct = (1. - smooth(0.08 * k2, 0.22 * k2, self.abduct)) * (1. - self.closed);
        let target = smooth(0.8 * threshold, 1.6 * threshold, self.dp) * adduct * x[5];
        self.voice += (if TICK_HZ == 64_000 { 0.0044081202601015295 } else { 0.0029409101391745657 }) * (target - self.voice);

        // Preserve both addition and phase-normalization residuals.
        let prev = self.phase * TICK_HZ as R;
        let step = x[0] / self.period + self.err;
        let advanced = prev + step;
        let wrap = advanced >= TICK_HZ as R;
        let rem = if wrap { advanced - TICK_HZ as R } else { advanced };
        self.phase = rem / TICK_HZ as R;
        self.err = ((prev - advanced) + step) + (rem - self.phase * TICK_HZ as R);
        if wrap {
            self.cycle_dp = self.sum / self.count;
            self.sum = 0.;
            self.count = 0.;
        }
        let rel = (1. + 4.5 * (0.040 + 0.005 * female)) * x[10];
        if wrap || self.q <= 0. {
            self.refresh(x, p, wrap, female, rel);
        }

        let amp = p[21] * (0.45 + 0.75 * effort(x[4]));
        let gap = (p[2] + 0.015 * rel).clamp(0., 0.10);
        let gap = (gap + x[16].clamp(0., 0.085)).clamp(0., 0.14);
        let gap = if self.fold_fix {
            (gap + 0.08 * x[9].clamp(-0.20, 0.20)).clamp(0., 0.12)
        } else {
            motor(gap, x[9], 0.08, 0., 0.12)
        };
        let gap = (gap * amp * 0.30887054987367846).max(0.);
        const SM: R = if TICK_HZ == 64_000 { 0.00389863052988251 } else { 0.0026007787661767217 };
        let poles = [&mut self.abduct, &mut self.amp, &mut self.closed, &mut self.gap];
        for ((state, err), target) in poles.into_iter().zip(&mut self.tissue_err).zip([x[6], amp, x[7], gap]) {
            let delta = SM * (target - *state);
            if TICK_HZ == 64_000 {
                let step = delta + (1. - SM) * *err;
                let next = *state + step;
                *err = (*state - next) + step;
                *state = next;
            } else {
                *state += delta;
            }
        }

        let mut total = 0.;
        for i in 0..4 {
            let slice = if self.v2 {
                self.slice_v2(p, Y[i])
            } else {
                self.slice(p, Y[i])
            };
            total += WB[i] * slice;
        }
        let pulse = (total / 0.763665436249513).clamp(0., 1.);
        let ac = ((drop - self.dp) / DP0).clamp(-1.2, 1.2);
        let pulse = (pulse * (1. + 0.25 * p[8] * ac)).clamp(0., 1.35);
        let vib = self.amp * self.gain * self.voice * pulse;
        let leak = self.gap * self.voice * (1. - pulse.min(1.));
        if oral_jet_fix {
            (vib + self.abduct + leak * (1. - 0.92 * self.closed)).max(0.)
        } else {
            (vib + (self.abduct + leak) * (1. - 0.92 * self.closed)).max(0.)
        }
    }

    fn refresh(&mut self, x: &[R; 23], p: &[R; 25], wrap: bool, female: R, rel: R) {
        let [f0, oq, skew, sharp, pressure, _, _, _, d_asym, _, tail, contact, sonorant, vowel, s_oq, s_asym, _, period, amp, sd, jitter, fry, tail_creak] =
            *x;
        let [wedge, fillet, _, return_asym, rebound, cap, _, widen, _, lag, tension, brightness, skew2, dyn_oq, _, _, protect, hf, shade, pc, oc, _, _, open_phase, adduction_bias] =
            *p;
        let creak = tail_creak * tail * smooth(6.8, 4.4, pressure);
        let dip = 0.28 * creak;
        if wrap {
            self.alt = -self.alt;
            self.period = (period + 0.08 * dip * self.alt).clamp(0.55, 1.8);
            self.gain = (amp - if self.alt > 0. { 0.35 * dip } else { 0. }).max(0.12);
        } else {
            self.period = 1.;
            self.gain = amp;
        }
        let fry = fry.max(0.15 * creak);
        let delta = effort(pressure) - 0.5;
        let td = tension - 0.5;
        let bd = brightness - 0.25;
        let son = 0.60 * shade * sonorant;
        let bias = (adduction_bias - 0.16 * td + (0.08 + 0.005 * female) * tail).clamp(-0.34, 0.24);
        let bias = (bias + s_oq.clamp(-0.24, 0.28)).clamp(-0.38, 0.34);
        let base = (oq - 0.18 * delta + bias + sd).max(0.28);
        let hr = ((0.91 - base) / 0.30).clamp(0.22, 1.);
        let norm = (self.cycle_dp / DP0).clamp(0.30, 1.40);
        let drop = (1. - norm).max(0.);
        let lift = (norm - 1.).max(0.);
        let obs = 1. - protect.clamp(0., 1.) * (1. - vowel.clamp(0., 1.));
        let dd = drop * obs;
        let soft = (1. - smooth(0.15, 0.90, self.voice)) * obs;
        let d = if self.v2 { dyn_oq } else { dyn_oq.clamp(0.40, 2.40) };
        let modern = |yes: R, no: R| {
            if self.v2 || self.fold_fix || dyn_oq != 1. { yes } else { no }
        };
        let down = modern(((base - 0.32) / 0.30).clamp(0.25, 1.), hr);
        let pt = pc * (0.24 * dd - modern(0.14, 0.06) * lift);
        let ot = oc * 0.18 * soft;
        let scale = |t: R| if t < 0. { down } else { hr };
        let q = base + d * (scale(pt) * pt + scale(ot) * ot);
        let hz = f0.clamp(55., 420.);
        let hf = hf.clamp(0., 1.);
        let cap = cap.clamp(0.65, 0.94);
        let q = if self.v2 {
            self.hz = f0 / self.period;
            let hi = octaves(self.hz, 180.);
            let q = q + 0.98 * self.abduct.max(0.);
            let q = knee(-knee(-q, -0.24, 0.04), cap, 0.14);
            q + hf * (cap - q) * (1. - (-0.72 * (hi * hi)).exp())
        } else {
            let q = q.max(modern(0.22, 0.25)) + 0.98 * self.abduct.max(0.);
            let hi = octaves(hz, 180.);
            let q = q + 0.36 * hi
                + hf * ((0.855 - q).max(0.) * (1. - (-0.72 * hi).exp()) - 0.36 * hi);
            knee(q, cap, 0.14).clamp(0.24, cap)
        };
        self.q = q * (1. - fry) + 0.16 * fry;

        let sk0 = skew + (lag + 0.06 * bd).clamp(-0.08, 0.10);
        self.skew = (sk0 - 0.08 * sd - pc * 0.05 * drop).clamp(0.45, 0.80);
        let sh2 = (skew2 + 0.25 * td + 0.20 * bd - 0.18 * son).clamp(0.30, 0.95);
        let dyn_sh =
            d * (0.12 * delta - pc * (0.26 * dd - modern(0.14, 0.08) * lift) - oc * 0.22 * soft);
        let sh = sh2 + 0.35 * (sharp * (1. - 0.42 * son) - 0.35) + dyn_sh - 0.25 * sd;
        let dz = 1. + d * (pc * (0.65 * dd - modern(0.28, 0.15) * lift) + oc * 0.55 * soft);
        let df = 1. + d * (pc * (0.50 * dd - modern(0.24, 0.12) * lift) + oc * 0.45 * soft);
        let wedge = wedge * (1. - 0.35 * bd) * (1. + 0.35 * son + 0.22 * rel);
        let fillet = fillet * (1. - 0.35 * bd) * (1. + 0.30 * son + 0.20 * rel);
        let rj = jitter.clamp(-0.45, 0.55);
        let asym = return_asym + s_asym.clamp(-0.48, 0.48);
        if self.v2 {
            self.sharp = knee(-knee(-sh, -0.24, 0.04), 0.96, 0.14);
            let extra = open_phase * self.voice * widen.clamp(0., 1.5);
            self.wedge = wedge * (1. + extra / (1. - self.skew)) * (1. - 0.30 * delta + 0.8 * sd)
                * dz * (1. + 0.70 * rj);
            self.fillet = fillet * (1. - 0.25 * delta) * df * (1. + rj);
            self.asym = motor(asym, d_asym, 1., -0.6, 0.8);
            return;
        }
        self.sharp = sh.clamp(0.24, 0.96);
        let wedge = if self.fold_fix { wedge } else { wedge.clamp(0.05, 0.55) };
        let fillet = fillet.clamp(0.02, 0.28);
        let contact = if contact > 1e-6 { contact.min(1.) } else { 0. };
        let extra = open_phase * contact * widen.clamp(0., 1.5);
        let wedge = wedge * (1. + extra / (1. - sk0.clamp(0.45, 0.80)));
        let wedge = if self.fold_fix { wedge } else { wedge.min(0.55) };
        let high = 1. / (1. + 0.35 * hf * octaves(hz, 195.));
        let zw = wedge * high * (1. - 0.30 * delta + 0.8 * sd) * dz.max(0.50);
        let ef = (fillet * high * (1. - 0.25 * delta) * df.max(0.50)).clamp(0.02, 0.85);
        let ef = (ef / (1. + 0.28 * rebound.clamp(0., 1.) * octaves(hz, 170.))).clamp(0.02, 0.85);
        self.wedge = if self.fold_fix {
            let zw = zw * (1. + 0.70 * rj);
            let ratio = zw / 1.30;
            (zw / (1. + ratio * ratio).sqrt()).max(0.04)
        } else {
            (zw.clamp(0.04, 1.30) * (1. + 0.70 * rj)).clamp(0.04, 1.30)
        };
        self.fillet = (ef * (1. + rj)).clamp(0.02, 0.85);
        let asym = if s_asym != 0. { asym.clamp(-0.64, 0.64) } else { asym };
        self.asym = motor(asym, d_asym, 1., -0.6, 0.8);
        self.hz = (f0 / self.period).clamp(45., 480.);
    }

    fn slice_v2(&self, p: &[R; 25], y: R) -> R {
        let width = 0.001 * self.hz * self.wedge;
        let span = self.q * (1. - self.q);
        let contact = self.q + (y - 0.5) * width * span / (span + 0.5 * width);
        let peak = contact * self.skew;
        let tc = contact - peak;
        let r = 0.0005 * self.hz * self.fillet;
        let r = r / (1. + r / tc + r / (1. - contact));
        let acc = (0.58 + self.asym).clamp(0., 0.98);
        let sample = |dt: R| {
            let ph = self.phase - dt * self.hz;
            if ph <= 0. {
                return 0.;
            }
            if ph < peak {
                let sine = (PI * (0.5 * ph / peak)).sin();
                return (2. * p[6].clamp(0.45, 1.85) * sine.ln()).exp();
            }
            let x = contact - ph;
            let t = ((x + r) / (2. * r)).max(0.);
            let a = (if x > r { x } else { r * (t * t) }) / tc;
            let t = t.min(1.);
            let a = a * (1. + acc * (1. - a));
            let val = a * (2. - a - 2. * (1. - self.sharp) * ((1. - a) * (1. - a)));
            let bump = t * (1. - t);
            val + p[4].clamp(0., 1.) * (bump * bump) * (1. - val)
        };
        let offset = (1.0_f64 / 12.).sqrt();
        0.5 * (sample(((0.5 - offset) / TICK_HZ as f64) as R) + sample(((0.5 + offset) / TICK_HZ as f64) as R))
    }

    fn slice(&self, p: &[R; 25], y: R) -> R {
        let ph = self.phase;
        let scale = self.hz * 0.001;
        let width = scale * self.wedge;
        let (centre, width) = if self.fold_fix {
            let edge = width * (Y[3] - 0.5) / (0.95 - self.q);
            let span = width / 0.28;
            (self.q, width / (1. + span * span + edge * edge).sqrt())
        } else {
            let width = width.clamp(0.004, 0.28);
            (self.q.min(0.95 - width * (Y[3] - 0.5)), width)
        };
        let eps = (scale * self.fillet).clamp(0.002, 0.24);
        let contact = centre + width * (y - 0.5);
        let tp = contact * self.skew;
        let tc = contact - tp;
        let val = if ph < tp {
            if ph > 0. {
                let exponent = 2. * p[6].clamp(0.45, 1.85);
                (exponent * (PI * (0.5 * ph / tp)).sin().abs().max(1e-20).ln()).exp()
            } else {
                0.
            }
        } else {
            let reb = p[4].clamp(0., 1.);
            let acc = (0.58 + self.asym + 0.20 * reb).clamp(0., 0.98);
            let sh = self.sharp;
            let slope = 0.5 * PI * sh * (1. + acc);
            let eps1 = (slope * eps / tc).max(0.008);
            let end = (1. - tp) / tc;
            let rounded = |z: R| 0.5 * (z + (z * z + eps1 * eps1).sqrt());
            let floor = rounded((-slope * (end - 1.).max(0.)).max(-2.));
            let u = (ph - tp) / tc;
            let ua = u * (1. - acc + acc * u);
            let raw = if u > 1. {
                (-slope * (u - 1.)).max(-2.)
            } else {
                (1. - sh) * (0.5 + 0.5 * (PI * ua).cos()) + sh * (PI * (0.5 * ua)).cos()
            };
            let mut val = (rounded(raw) - floor).max(0.) / (rounded(1.) - floor);
            let hi = end.min(1.38);
            if u > 0.78 && u < hi && hi > 0.84 {
                let rt = ((u - 0.78) / (hi - 0.78)).clamp(0., 1.);
                let sine = (PI * rt).sin();
                let arrest = 0.055 * reb * (sine * sine) * (-1.8 * rt).exp();
                val += arrest * (1. - val);
            }
            val
        };
        val * (1. - smooth((contact + 0.015).clamp(0.88, 0.955), 1., ph))
    }
}
