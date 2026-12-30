/// Per-stream inputs. CTRL and SPEC have independent clocks. The number
/// of ticks is exactly the number of WHITE rows.
pub struct Inputs<'a> {
    pub ctrl: &'a [[R; CTRL]],
    pub fixed: &'a Fixed,
    pub glot_params: &'a [R; 25],
    pub spec: &'a [[R; SPEC]],
    pub white: &'a [[R; 5]],
    pub hop: usize,
}

/// Advance from rest into caller-owned buffers. No heap allocation.
pub fn forward(input: &Inputs<'_>, q: &mut [R], ag: &mut [R]) -> Result<(), &'static str> {
    let n = input.white.len();
    if n == 0
        || !matches!(input.hop, 1 | 128 | 480)
        || input.ctrl.len() != n.div_ceil(input.hop)
        || input.spec.len() != n.div_ceil(128)
        || q.len() != n
        || ag.len() != n
    {
        return Err("inconsistent clocks or buffer sizes");
    }
    for sp in input.spec {
        if !matches!(sp[11], 0. | 1. | 2.) {
            return Err("invalid jet count");
        }
        if sp[11] != 0.
            && (sp[13] <= 0.
                || sp[3..9]
                    .iter()
                    .any(|x| x.fract() != 0. || !(0.0..36.).contains(x))
                || sp[3] < 1.)
        {
            return Err("invalid active jet site, destination or gap");
        }
    }
    if input
        .ctrl
        .iter()
        .any(|x| x[108] <= 0. || x[109] <= 0. || x[113] <= 0. || x[130] <= 0.)
    {
        return Err("nonpositive length, fundamental or period scale");
    }
    let mut tract = acoustic::Tract::new(input.fixed);
    for t in 0..n {
        (q[t], ag[t]) = tract.tick(t, input)?;
    }
    Ok(())
}

// Coupled real/imaginary pole states realize the same biquad without
// subtracting near-equal unit coefficients in f32. Like Plan B, form
// the impulse-response coefficients in double before casting to R.
fn biquad(x: &mut [R], coeff: [f64; 5]) {
    let [b0, b1, b2, a1, a2] = coeff;
    let h1 = b1 - a1 * b0;
    let mut s = 0.;
    if a2 == 0. {
        for u in x {
            let input = *u;
            *u = b0 as R * input + s;
            s = h1 as R * input - a1 as R * s;
        }
        return;
    }
    let re = -0.5 * a1;
    let im = (a2 - re * re).sqrt();
    let g = -(b2 - a2 * b0 + re * h1) / im;
    let (re, im) = (re as R, im as R);
    let mut t = 0.;
    for u in x {
        let input = *u;
        *u = b0 as R * input + s;
        (s, t) = (
            re * s - im * t + h1 as R * input,
            im * s + re * t + g as R * input,
        );
    }
}

fn peak_limit(audio: &mut [R]) {
    let (mut peak, mut hold) = (0., 0);
    for x in audio {
        if x.abs() >= peak {
            peak = x.abs();
            hold = 1200;
        } else if hold != 0 {
            hold -= 1;
        } else {
            peak *= propagation::RELEASE as R;
        }
        if peak > 0.75 {
            *x *= 0.75 / peak;
        }
    }
}

/// Causal 49-tap FIR, odd phase decimation, Rust spoken gain, DC block,
/// five propagation sections, filtered room reflections, peak limiter.
pub fn radiate_and_propagate_48k(q: &[R], prop: &[R; 9], spoken_level: R) -> Vec<R> {
    radiate_and_propagate_48k_f64(q, prop.map(|v| v as f64), spoken_level)
}

pub fn radiate_and_propagate_48k_f64(q: &[R], p: [f64; 9], spoken_level: R) -> Vec<R> {
    assert!(!q.is_empty() && q.len() % 2 == 0);
    let mut diff = vec![0.; 48 + q.len()];
    let mut prev = 0.;
    for (v, &x) in diff[48..].iter_mut().zip(q) {
        *v = x - prev;
        prev = x;
    }
    let mut taps = propagation::fir().map(|v| v as R);
    taps.reverse();
    let gain = 0.0528 * spoken_level;
    let mut y = Vec::with_capacity(q.len() / 2);
    let (mut dc, mut last) = (0., 0.);
    for w in diff[1..].windows(49).step_by(2) {
        let x = w.iter().zip(&taps).map(|(a, b)| a * b).sum::<R>() * gain;
        dc = x - last + propagation::DC as R * dc;
        last = x;
        y.push(dc);
    }
    let rows = propagation::biquads(p);
    for &row in &rows[..5] {
        biquad(&mut y, row);
    }
    let mut echo = vec![0.; y.len()];
    for (delay, h) in propagation::reflections(p) {
        if delay < echo.len() {
            for (out, v) in echo[delay..].iter_mut().zip(&y) {
                *out += h as R * v;
            }
        }
    }
    biquad(&mut echo, rows[5]);
    for (v, wet) in y.iter_mut().zip(echo) {
        *v += wet;
    }
    peak_limit(&mut y);
    y
}

#[derive(Clone, Copy)]
struct StreamBiquad {
    b0: R,
    h1: R,
    a1: R,
    re: R,
    im: R,
    g: R,
    first_order: bool,
    s: R,
    t: R,
}

impl StreamBiquad {
    fn new(coeff: [f64; 5]) -> Self {
        let [b0, b1, b2, a1, a2] = coeff;
        let h1 = b1 - a1 * b0;
        if a2 == 0. {
            Self {
                b0: b0 as R,
                h1: h1 as R,
                a1: a1 as R,
                re: 0.,
                im: 0.,
                g: 0.,
                first_order: true,
                s: 0.,
                t: 0.,
            }
        } else {
            let re = -0.5 * a1;
            let im = (a2 - re * re).sqrt();
            let g = -(b2 - a2 * b0 + re * h1) / im;
            Self {
                b0: b0 as R,
                h1: h1 as R,
                a1: a1 as R,
                re: re as R,
                im: im as R,
                g: g as R,
                first_order: false,
                s: 0.,
                t: 0.,
            }
        }
    }

    #[inline(always)]
    fn step(&mut self, input: R) -> R {
        let out = self.b0 * input + self.s;
        if self.first_order {
            self.s = self.h1 * input - self.a1 * self.s;
        } else {
            let s = self.re * self.s - self.im * self.t + self.h1 * input;
            let t = self.im * self.s + self.re * self.t + self.g * input;
            self.s = s;
            self.t = t;
        }
        out
    }
}

/// Exact causal streaming equivalent of [`radiate_and_propagate_48k_f64`] (zero heap allocation per sample).
pub struct StreamRadiator {
    prev_q: R,
    fir_buf: [R; 49],
    fir_pos: usize,
    taps: [R; 49],
    gain: R,
    dc: R,
    dc_last: R,
    biquads: [StreamBiquad; 5],
    wet_lp: StreamBiquad,
    reflections: Vec<(usize, R)>,
    delay_buf: Vec<R>,
    delay_pos: usize,
    peak: R,
    hold: usize,
}

impl StreamRadiator {
    pub fn new(p: [f64; 9], spoken_level: R) -> Self {
        let mut taps = propagation::fir().map(|v| v as R);
        taps.reverse();
        let rows = propagation::biquads(p);
        let reflections: Vec<(usize, R)> = propagation::reflections(p)
            .into_iter()
            .map(|(d, h)| (d, h as R))
            .collect();
        Self {
            prev_q: 0.,
            fir_buf: [0.; 49],
            fir_pos: 0,
            taps,
            gain: 0.0528 * spoken_level,
            dc: 0.,
            dc_last: 0.,
            biquads: [
                StreamBiquad::new(rows[0]),
                StreamBiquad::new(rows[1]),
                StreamBiquad::new(rows[2]),
                StreamBiquad::new(rows[3]),
                StreamBiquad::new(rows[4]),
            ],
            wet_lp: StreamBiquad::new(rows[5]),
            reflections,
            delay_buf: vec![0.; 2048],
            delay_pos: 0,
            peak: 0.,
            hold: 0,
        }
    }

    /// Consume two consecutive 96 kHz flow samples `(q0, q1)` and emit one 48 kHz output sample.
    /// Exact odd-phase parity with `diff[1..].windows(49).step_by(2)`.
    #[inline]
    pub fn step_pair(&mut self, q0: R, q1: R) -> R {
        // Push diff[0] then diff[1]; odd phase reads window ending at diff[1].
        let d0 = q0 - self.prev_q;
        self.prev_q = q0;
        self.fir_buf[self.fir_pos] = d0;
        self.fir_pos = (self.fir_pos + 1) % 49;

        let d1 = q1 - self.prev_q;
        self.prev_q = q1;
        self.fir_buf[self.fir_pos] = d1;
        self.fir_pos = (self.fir_pos + 1) % 49;

        // `self.fir_pos` now points to the oldest element in the 49-sample window (oldest -> newest).
        let mut sum: R = 0.;
        let mut idx = self.fir_pos;
        for &tap in &self.taps {
            sum += self.fir_buf[idx] * tap;
            idx += 1;
            if idx == 49 {
                idx = 0;
            }
        }
        let x = sum * self.gain;
        self.dc = x - self.dc_last + propagation::DC as R * self.dc;
        self.dc_last = x;

        let mut dry = self.dc;
        for bq in &mut self.biquads {
            dry = bq.step(dry);
        }

        // Write `dry` into the 2048-sample circular reflection buffer before reading taps (`delay >= 0`).
        self.delay_buf[self.delay_pos] = dry;
        let mut echo: R = 0.;
        for &(delay, h) in &self.reflections {
            let ri = (self.delay_pos + 2048 - delay) & 2047;
            echo += h * self.delay_buf[ri];
        }
        self.delay_pos = (self.delay_pos + 1) & 2047;

        let wet = self.wet_lp.step(echo);
        let mut out = dry + wet;

        let abs_v = out.abs();
        if abs_v >= self.peak {
            self.peak = abs_v;
            self.hold = 1200;
        } else if self.hold != 0 {
            self.hold -= 1;
        } else {
            self.peak *= propagation::RELEASE as R;
        }
        if self.peak > 0.75 {
            out *= 0.75 / self.peak;
        }
        out
    }
}

/// Stateful 36-cell closed-loop FDTD vocal tract wrapper exposed for chunked live synthesis.
pub struct StreamTract {
    tract: acoustic::Tract,
}

impl StreamTract {
    pub fn new(fixed: &Fixed) -> Self {
        Self {
            tract: acoustic::Tract::new(fixed),
        }
    }

    #[allow(clippy::too_many_arguments)]
    #[inline]
    pub fn tick_at(
        &mut self,
        t: usize,
        c: &Fixed,
        glot_params: &[R; 25],
        a: &[R; CTRL],
        b: &[R; CTRL],
        r: R,
        spec: &[R; SPEC],
        white: &[R; 5],
    ) -> Result<(R, R), &'static str> {
        self.tract.tick_at(t, c, glot_params, a, b, r, spec, white, false)
    }
}
