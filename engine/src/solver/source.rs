use tree::{N, SUB};

#[derive(Clone, Copy, Default)]
struct Jet {
    site: usize,
    dst: usize,
    two: bool,
    gain: R,
    hp: R,
    lp: R,
    memory: [R; 5],
    env: R,
    sign: R,
}
#[derive(Default)]
pub struct Sources {
    lag: R,
    env: R,
    vortex: R,
    hiss: R,
    direction: R,
    jets: [Jet; 2],
    // 17 internal faces in each branch. Independent HP/LP histories and
    // three envelopes (oral forward, oral reverse, forward dental impact).
    faces: [[Face; 17]; 2],
}

fn envelope(x: R, old: R) -> R {
    old + if x > old {
        if TICK_HZ == 64_000 { 0.0436610295183308 } else { 0.02932338048198034 }
    } else {
        if TICK_HZ == 64_000 { 0.011098664568287972 } else { 0.007412864371639504 }
    } * (x - old)
}
fn round_noise(u: R, a: R) -> R {
    if a <= CLOSED {
        return 0.;
    }
    let t = (47.82928986986408 * u * u / a - 3240000.).max(0.);
    t / (1. + t / 140760000.)
}

fn smooth_noise(u: R, a: R) -> R {
    if a <= CLOSED {
        return 0.;
    }
    let re2 = 47.82928986986408 * u * u / a;
    let x = (re2 - 3240000.) / 810000.;
    let t = 810000. * (x.max(0.) + (-x.abs()).exp().ln_1p());
    t / (1. + t / 140760000.) * (re2 / (re2 + 810000.)) * (1. - CLOSED / a)
}

impl Jet {
    // Shared excitation and poles within each zone commute with per-face
    // mixing. These histories run even while the flow through a stop is zero.
    fn band(&mut self, white: R, high: f64, low: f64, scale: R) -> R {
        let pole = |f: f64| ((-2. * std::f64::consts::PI / TICK_HZ as f64 * f) as R * scale).exp();
        let (hp, lp) = (pole(high), pole(low));
        let z = &mut self.memory;
        z[0] = (1. - hp) * white + hp * z[0];
        z[1] = (1. - lp) * (white - z[0]) + lp * z[1];
        z[2] = (1. - lp) * z[1] + lp * z[2];
        z[2]
    }

    fn refresh(sp: &[R; SPEC], k: R, speed: R, gap: R, teeth: bool) -> Self {
        let [_, _, _, site, _, target, tooth, tf, _, _, switch, _, bright, a, flat, wl, burst, behind, _, sg, tg, scale] =
            *sp;
        let (gain, high, low, dst) = if teeth {
            let area = gap.max(1e-6);
            let diam = 2. * (area / PI).sqrt();
            let d = diam.max(0.17 * k * behind);
            let top =
                (speed / area * diam / (d * d) * (1. + 0.35 * bright)).min(10800. + 600. * bright);
            let cut = 1200. + 2200. * bright;
            let tg = tg * (5000. / top.max(cut)).sqrt() * (10500. / top.max(4500.)).sqrt();
            (tg, cut * scale, top * scale, tf)
        } else {
            let dh = (2. * a / (2.4 * k)).min(2. * (a / PI).sqrt()).max(1e-4);
            let top = (0.30 * speed / a / dh).clamp(2600., if wl > 0.5 { 5200. } else { 4500. });
            let mut lp = 2600. + (top - 2600.) * flat;
            let mut hp = 350. + 50. * flat;
            let sg = sg * (2600. / lp).sqrt();
            if lp < 4200. {
                hp += (550. - hp) * burst;
                lp += (1600. * burst).min(4200. - lp);
            }
            (
                sg,
                hp,
                lp,
                if lp > 3000. && switch != 0. {
                    tooth
                } else {
                    target
                },
            )
        };
        let two = high > 3000.;
        let low = if two { low } else { (1.48 * low).min((0.44 * TICK_HZ as f64) as R) };
        let pole = |f: R| ((-2. * std::f64::consts::PI / TICK_HZ as f64) as R * f).exp();
        Self {
            site: site as usize,
            dst: dst as usize,
            two,
            gain,
            hp: pole(high),
            lp: pole(low),
            ..Self::default()
        }
    }

    fn drive(&mut self, mut band: R, u: R, gap: R, drop: R, active: R, vortex: R) -> R {
        for j in 0..=if self.two { 2 } else { 4 } {
            let pole = if j == 0 { self.hp } else { self.lp };
            let z = (1. - pole) * band + pole * self.memory[j];
            self.memory[j] = z;
            band = if j == 0 { band - z } else { z };
        }
        let root = (u * drop).max(0.).sqrt();
        let amp = active * round_noise(u, gap) * self.gain;
        let target = amp * smooth(30., 260., root);
        self.env = envelope(target, self.env);
        if target > 1e-9 {
            self.sign = u.signum();
        }
        (if self.sign < 0. { -band } else { band }) * (amp + vortex * (self.env - amp))
    }
}

#[derive(Clone, Copy, Default)]
struct Face {
    oral: [R; 5],
    dental: [R; 5],
    env: [R; 3],
}

impl Face {
    fn band(memory: &mut [R; 5], mut sample: R, high: R, low: R, two: R) -> R {
        let lp4 = (1.48 * low).min((0.44 * TICK_HZ as f64) as R);
        let pole = |hz: R| ((-2. * std::f64::consts::PI / TICK_HZ as f64) as R * hz).exp();
        let (hp, lp) = (pole(high), pole(lp4 + two * (low - lp4)));
        for (j, z) in memory.iter_mut().enumerate() {
            let p = if j == 0 { hp } else { lp };
            *z = (1. - p) * sample + p * *z;
            sample = if j == 0 { sample - *z } else { *z };
        }
        sample + two * (memory[2] - sample)
    }

    fn drive(&mut self, input: &Drive, i: usize, a: R, u: R, share: R, out: &mut [R; N]) {
        // The expression generator folds constant widths in f64 before
        // lowering to R. Rounding endpoints first can change the feedback.
        fn smooth(a: f64, b: f64, x: R) -> R {
            let z = ((x - a as R) / (b - a) as R).clamp(0., 1.);
            z * z * (3. - 2. * z)
        }
        let sp = &input.spec;
        let k = input.fixed.k;
        let (dx, ph, lab, burst, shift) = (sp[13], sp[14], sp[15], sp[16], sp[17]);
        let behind = if i < 18 {
            (18.5 - i as R + shift) * ph + 16. * dx
        } else {
            (34.5 - i as R + shift) * dx
        };
        let norm = a / (k * k);
        let wl = smooth(0.15, 0.55, lab);
        let weight = smooth(1.42, 1.58, behind) * (1. - smooth(2.6, 4., behind)) * (1. - smooth(0.2, 0.5, norm));
        let bright = weight * (1. - smooth(0.15, 0.3, lab)) * (1. - smooth(1.9, 2.1, behind));
        let flat = (1. - smooth(1.38, 1.55, behind)) * smooth(0.02, 0.06, norm)
            * (wl * (1. - smooth(0.16, 0.20, norm)) + (1. - wl) * smooth(-0.10, 0.1, behind));
        let comp = if i == 35 {
            let lip = smooth(0.45, 0.55, lab);
            let gain = (0.75 / norm.max(0.04)).clamp(1., 2.8 + 0.4 * lip);
            1. + (lip + (1. - lip) * sp[10]) * (gain - 1.)
        } else {
            1.
        };
        let sg = sp[19] * (1. - smooth(0.35, 0.9, norm)) * comp * (1. - 0.8 * bright);
        let tg = sp[20] * weight * (1. + (1.65 * sp[12] - 1.) * bright);
        let speed = u.abs();
        let diam = 2. * (a / PI).sqrt();
        let dh = (2. * a / (2.4 * k)).min(diam).max(1e-4);
        let top = (0.30 * speed / a / dh).clamp(2600., 4500. + 700. * smooth(0.45, 0.55, wl));
        let lp = 2600. + (top - 2600.) * flat;
        let sg = sg * (2600. / lp).sqrt();
        let hp = 350. + 50. * flat;
        let hp = hp + (550. - hp) * burst * (1. - smooth(4100., 4200., lp));
        let lp = lp + (1600. * burst).min(4200. - lp).max(0.);
        let d = diam.max(0.17 * k * behind);
        let top = (speed / a * diam / (d * d) * (1. + 0.35 * bright)).min(10800. + 600. * bright);
        let cut = 1200. + 2200. * bright;
        let tg = tg * (5000. / top.max(cut)).sqrt() * (10500. / top.max(4500.)).sqrt();
        let oral = Self::band(&mut self.oral, input.white[3], hp, lp, 0.);
        let high = cut * sp[21];
        let dental = Self::band(&mut self.dental, input.white[4], high, top * sp[21], smooth(2850., 3150., high));

        let plus = 0.5 * (1. + u.tanh());
        let x = 47.82928986986408 * u * u / a / 810000. - 4.;
        let rest = (-4. as R).exp().ln_1p();
        let e = 810000. * (x.max(0.) + (-x.abs()).exp().ln_1p() - rest).max(0.);
        let open = 1. - CLOSED / a;
        let share = share * sp[18] * (e / (1. + e / 140760000.) * (open * open));
        let gate = smooth(30., 260., (0.00057 * speed * ((u / a) * (u / a))).sqrt());
        let mut activity = |j: usize, direction: R| {
            self.env[j] = envelope(direction * gate, self.env[j]);
            direction + input.fixed.vortex * (self.env[j] - direction)
        };
        let front = share * oral * sg * activity(0, plus);
        let back = -share * oral * sg * activity(1, 1. - plus);
        let tooth = share * dental * tg * plus * activity(2, 1.);
        let redirect = smooth(2850., 3150., lp) * (1. - smooth(0.25, 0.35, lab))
            * smooth(0.20, 0.30, behind) * (1. - smooth(1.40, 1.50, behind));
        let reach = if i < 18 { sp[4] } else { sp[5] };
        let ahead = front * (1. - redirect);
        for (j, w) in [1. - reach.fract(), reach.fract()].into_iter().enumerate() {
            let step = (reach as usize).min(35) + j;
            out[(i + step).min(35)] += ahead * w;
            out[i.saturating_sub(step).max(1)] += back * w;
        }
        out[34] += front * redirect + tooth * (1. - bright);
        out[35] += tooth * bright;
    }
}

impl Sources {
    fn oral_faces(&mut self, input: &Drive, flow: &[R; N], gap: &[R; 36], force: &mut [R; N]) {
        let k = input.fixed.k;
        let shift = gap.iter().copied().filter(|&a| a > CLOSED).fold(R::INFINITY, R::min);
        let mut mass = [0.; 36];
        let mut total = 0.;
        for (i, &a) in gap.iter().enumerate() {
            if a > CLOSED {
                let open = 1. - CLOSED / a;
                mass[i] = open * open * ((shift - a) / (0.12 * (k * k))).exp();
                total += mass[i];
            }
        }
        if total > 0. {
            let inv = 1. / total;
            for i in 1..36 {
                if i != 18 && gap[i] > CLOSED {
                    self.faces[i / 18][i % 18 - 1].drive(input, i, gap[i], flow[i], mass[i] * inv, force);
                }
            }
        }
    }

    fn faces(
        &mut self,
        input: &Drive,
        flow: &[R; N],
        gap: &[R; 36],
        force: &mut [R; N],
    ) {
        let sp = &input.spec;
        let oral = self.jets[0].band(input.white[3], 1500., 8500., 1.);
        let dental = self.jets[1].band(input.white[4], 3800., 12000., sp[21]);
        let k2 = input.fixed.k * input.fixed.k;
        let mut weights = [0.; 36];
        let mut total = 0.;
        for i in 1..36 {
            if i != 18 && gap[i] > CLOSED {
                weights[i] = (-(gap[i] / k2) / 0.12).exp();
                total += weights[i];
            }
        }
        if total == 0. {
            return;
        }
        let inv = 1. / total;
        let mut teeth = 0.;
        for i in 1..36 {
            let u = flow[i];
            if weights[i] == 0. || u <= 0. || gap[i] / k2 >= 0.9 {
                continue;
            }
            let pwr = 0.00057 * u * (u / gap[i]).powi(2);
            // Codegen forms the width before casting to R. Subtracting
            // the endpoints in f32 shifts this transition by one ULP.
            let power = pwr / (pwr + 9000.) * smooth(0., 20., u)
                * (1. - smooth(0., 0.55, gap[i] / k2 - 0.35));
            let strength = power * smooth_noise(u, gap[i]) * sp[18];
            let behind = sp[17] + (34. - i as R) * sp[13];
            let offset = behind - 1.8;
            let impact = smooth(-0.25, 0.65, behind) * (-0.5 * (offset / 1.25).powi(2)).exp();
            let alveolar = (-0.5 * (offset / 0.8).powi(2)).exp();
            let boost = 1. + (1.65 * sp[12] - 1.) * alveolar;
            let sg = strength * sp[19];
            let tg = strength * sp[20] * impact * boost;
            let limit = sp[14];
            let gain = weights[i] * inv * limit / (1. + limit * limit + sg * sg + tg * tg).sqrt();
            force[(i + 2).min(35)] += gain * sg * oral;
            teeth += gain * tg * dental;
        }
        force[34] += teeth;
    }

    pub fn initial() -> Self {
        Self {
            direction: 1.,
            ..Self::default()
        }
    }

    pub fn inject(
        &mut self,
        t: usize,
        input: &Drive,
        ag: R,
        p: &[R; N],
        flow: &[R; N],
        gap: &[R; 36],
    ) -> [R; N] {
        let (c, sp, white) = (&input.fixed, &input.spec, &input.white);
        let mut force = [0.; N];
        let [sheen, opened] = [sp[0], sp[1]];
        let u = flow[0];
        let ga = if t == 0 { ag } else { self.lag };
        self.lag = ag;
        let root = ((p[SUB] - p[0]) * u).max(0.).sqrt();
        let p_gate = smooth(30., 260., root);
        let demand = root.min(2240.);
        let rate = if demand > self.env {
            if TICK_HZ == 64_000 { 0.05075024059982477 } else { 0.03412632275895031 }
        } else {
            if TICK_HZ == 64_000 { 0.00389863052988251 } else { 0.0026007787661767217 }
        };
        self.env = if opened != 0. || (!input.v2 && sp[2] != 0.) {
            self.env + rate * (demand - self.env)
        } else {
            0.
        };
        let jet = smooth(140., 820., u.abs() / ga.max(0.006).sqrt());
        let gate = if input.v2 {
            1.25 * (jet * jet) * p_gate
        } else {
            0.06 + 1.25 * (jet * jet)
        };
        if sheen.abs() + opened.abs() > 0. {
            let v = smooth(250., 1600., root);
            let target = 1.30 * (v * v);
            self.vortex = envelope(if input.v2 { target } else { 0.04 + target }, self.vortex);
        }
        let gated = gate + c.vortex * (self.vortex - gate);
        let gated = if input.aero_fix { gated * p_gate } else { gated };
        let o = smooth(0.12, 0.95, self.env / 1400.);
        let o = if input.v2 {
            o
        } else if input.aero_fix && c.diss > 1. {
            c.diss * o
        } else {
            let legacy = smooth(0.008, 0.055, ga) * smooth(15., 140., u.abs());
            legacy + c.diss * (o - legacy)
        };
        let excess = (o - 1.).max(0.);
        let o = o.clamp(0., 1.) + 0.4 * excess / (0.4 + excess);
        let asp = if input.v2 {
            (sheen * gated + opened * o * p_gate) * white[0]
        } else {
            (sheen * gated + opened * o) * white[0] + sp[2] * o * white[1]
        };
        let turbulence = if input.smooth_jets { smooth_noise(u, ga) } else { round_noise(u, ga) };
        let amp = (6.4e-6_f64 * 1.4) as R * turbulence;
        let amp = if input.v2 { amp * (root / (1400. + root)) } else { amp };
        let demand = amp * p_gate;
        self.hiss = envelope(demand, self.hiss);
        if input.aero_fix && c.vortex == 0. {
            self.direction = if u < 0. { -1. } else { 1. };
        } else if demand > 1e-9 {
            self.direction = u.signum();
        }
        if input.smooth_jets {
            let high = sheen * gated + opened * o;
            let bass = sp[2] * o;
            let hiss = amp + c.vortex * (self.hiss - amp);
            let open_gate = smooth(CLOSED, 0.006, ga);
            let hf_cap = 0.35 * root * open_gate;
            let hf_gain = hf_cap / (1. + hf_cap * hf_cap + high * high + hiss * hiss).sqrt();
            let lf_cap = 0.05 * root * open_gate;
            let lf_gain = lf_cap / (1. + lf_cap * lf_cap + bass * bass).sqrt();
            force[2] = hf_gain * high * white[0] + lf_gain * bass * white[1];
            force[if self.direction > 0. { 2 } else { SUB }] += hf_gain * hiss * white[2];
            self.faces(input, flow, gap, &mut force);
            return force;
        }
        let air = if input.v2 {
            (demand + c.vortex * (self.hiss - demand)) * p_gate * white[2]
        } else {
            (amp + c.vortex * (self.hiss - amp)) * white[2]
        };
        let air = if input.aero_fix && self.direction < 0. { -air } else { air };
        force[2] = asp;
        force[if self.direction > 0. { 2 } else { SUB }] += air;

        if input.oral_jet_fix {
            self.oral_faces(input, flow, gap, &mut force);
            return force;
        }
        let site = sp[3] as usize;
        let old = self.jets;
        self.jets = [Jet::default(); 2];
        for h in 0..sp[11] as usize {
            let mut jet = if !t.is_multiple_of(SPEC_HOP) {
                old[h]
            } else {
                let mut next = Jet::refresh(sp, c.k, flow[site].abs(), gap[site], h == 1);
                // Keep the effective key in dst. The nominal endpoints still
                // come from SPEC for fractional deposition.
                if input.aero_fix && h == 1 && sp[9] == 1. {
                    next.dst = sp[8] as usize;
                }
                let parent = if input.aero_fix { &old[h..=h] } else { &old[..] };
                if let Some(prev) = parent.iter().find(|j| j.site == site && j.dst == next.dst) {
                    let n = if next.two { 3 } else { 5 };
                    next.memory[..n].copy_from_slice(&prev.memory[..n]);
                    next.env = prev.env;
                    next.sign = prev.sign;
                }
                next
            };
            let level = jet.drive(
                white[3 + h],
                flow[site],
                gap[site],
                p[site - 1] - p[site],
                sp[18],
                c.vortex,
            );
            let dst = if jet.sign < 0. {
                sp[4] as usize
            } else if input.aero_fix && h == 1 {
                sp[7] as usize
            } else {
                jet.dst
            };
            let blend = if h == 1 && jet.sign >= 0. { sp[9] } else { 0. };
            force[dst] += (1. - blend) * level;
            if blend != 0. {
                force[sp[8] as usize] += blend * level;
            }
            self.jets[h] = jet;
        }
        force
    }
}
