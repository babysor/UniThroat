//! Causal vocal-tract radiation and room response. All propagation arithmetic
//! stays in f64, including when the waveguide runs in f32.
use crate::contract::{PROP, TICK_HZ};
use std::f64::consts::{PI, SQRT_2};
#[cfg(test)]
const RELEASE: f64 = 0.9998958387584922; // exp(-1/(0.2*48000))
type Row = [f64; 5];
const LEVEL: f64 = 1.;

fn fir() -> [f64; 49] {
    fn i0(x: f64) -> f64 {
        let (mut total, mut term) = (1., 1.);
        for i in 1..30 {
            term *= (x / (2 * i) as f64).powi(2);
            total += term;
            if term < 1e-12 * total {
                break;
            }
        }
        total
    }
    let base = i0(8.5);
    let taps: [f64; 49] = std::array::from_fn(|i| {
        let x = i as f64 - 24.;
        let r = i as f64 / 24. - 1.;
        let sinc = if i == 24 {
            0.46
        } else {
            (2. * PI * 0.23 * x).sin() / (PI * x)
        };
        sinc * (i0(8.5 * (1. - r * r).max(0.).sqrt()) / base)
    });
    let sum = taps.iter().sum::<f64>();
    taps.map(|x| x / sum)
}

fn gain(db: f64) -> f64 {
    (std::f64::consts::LN_10 / 40. * db).exp()
}
fn shelf(sr: f64, hz: f64, db: f64, sign: f64) -> Row {
    let a = gain(db);
    let (s, c) = (2. * PI / sr * hz).sin_cos();
    let r = a.sqrt() * s / 0.707;
    let (plus, minus) = (a + 1., a - 1.);
    let den = plus + sign * minus * c + r;
    [
        a * (plus - sign * minus * c + r) / den,
        2. * a * (sign * minus - plus * c) / den,
        a * (plus - sign * minus * c - r) / den,
        -2. * (sign * minus + plus * c) / den,
        (plus + sign * minus * c - r) / den,
    ]
}
fn lp(sr: f64, hz: f64) -> Row {
    let (s, c) = (2. * PI / sr * hz).sin_cos();
    let al = s / SQRT_2;
    let k = 0.5 * (1. - c) / (1. + al);
    [k, 2. * k, k, -2. * c / (1. + al), (1. - al) / (1. + al)]
}
fn biquads(sr: f64, p: [f64; PROP]) -> [Row; 6] {
    let [hp, tilt, chest, mid, db, direct, hf, _, _] = p;
    let pole = (-2. * PI / sr * hp).exp();
    let g = 0.5 * (1. + pole);
    let (s, c) = (2. * PI / sr * mid).sin_cos();
    let a = gain(db - 1.5 * tilt);
    let al = 0.5 * s;
    let den = 1. + al / a;
    [
        [g, -g, 0., -pole, 0.],
        shelf(sr, chest, 2.5 + 4.5 * tilt, 1.),
        [
            (1. + al * a) / den,
            -2. * c / den,
            (1. - al * a) / den,
            -2. * c / den,
            (1. - al / a) / den,
        ],
        shelf(sr, 4800., -1.8 + direct, -1.),
        lp(sr, if sr == 32000. { hf.min((0.48 * sr).next_down()) } else { hf }),
        lp(sr, 4500.),
    ]
}

// Keep the 12 early and 48 velvet taps sparse. Their contributions add
// linearly even when two delays coincide.
fn reflections(sr: f64, wet: f64, mix: f64) -> [(usize, f64); 60] {
    let raw = [
        (1.4, -0.18),
        (4.2, 0.28),
        (5.9, -0.24),
        (7.8, 0.21),
        (9.5, -0.17),
        (11.8, 0.15),
        (14.5, -0.13),
        (17.9, 0.11),
        (22., -0.09),
        (26.5, 0.07),
        (32., -0.05),
        (39., 0.04),
    ];
    let mut taps = [(0, 0.); 60];
    let mut norm = 0.;
    for (i, (ms, amp)) in raw.into_iter().enumerate() {
        taps[i] = ((ms * (sr / 1000.) + 0.5) as usize, wet * (amp - mix * amp));
        norm += amp * amp;
    }
    let mut seed = 0x517cc1b7u32;
    let mut velvet = [(0, 0.); 48];
    for (i, pair) in velvet.iter_mut().enumerate() {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let t = 0.0015 + (i as f64 + 0.1 + 0.8 * ((seed >> 8) as f64 / 16777216.)) * (0.040 / 48.);
        *pair = (
            (sr * t + 0.5) as usize,
            if i % 2 == 0 { 1. } else { -1. } * (-t / 0.015).exp(),
        );
    }
    let mean = velvet.iter().map(|x| x.1).sum::<f64>() / 48.;
    let scale = f64::sqrt(norm)
        / velvet
            .iter()
            .map(|x| (x.1 - mean).powi(2))
            .sum::<f64>()
            .sqrt();
    for (out, (delay, v)) in taps[12..].iter_mut().zip(velvet) {
        *out = (delay, wet * mix * ((v - mean) * scale));
    }
    taps
}

struct Biquad {
    row: Row,
    z1: f64,
    z2: f64,
}

impl Biquad {
    #[inline]
    fn process(&mut self, x: f64) -> f64 {
        let [b0, b1, b2, a1, a2] = self.row;
        let y = b0 * x + self.z1;
        self.z1 = b1 * x - a1 * y + self.z2;
        self.z2 = b2 * x - a2 * y;
        y
    }
}

#[derive(Default)]
struct Limiter {
    peak: f64,
    hold: usize,
    low_rate: bool,
}

impl Limiter {
    fn process(&mut self, x: f64) -> f64 {
        if x.abs() >= self.peak {
            self.peak = x.abs();
            self.hold = if self.low_rate { 800 } else { 1200 };
        } else if self.hold > 0 {
            self.hold -= 1;
        } else {
            self.peak *= if self.low_rate { 0.9998437622063955 } else { 0.9998958387584922 };
        }
        if self.peak > 0.75 {
            x * (0.75 / self.peak)
        } else {
            x
        }
    }
}

pub(crate) struct Propagation {
    fir: [f64; 49],
    differences: [f64; 49],
    last_flow: f64,
    last_input: f64,
    dc: f64,
    pole: f64,
    gain: f64,
    sections: [Biquad; 6],
    taps: [(usize, f64); 60],
    history: [f64; 2048],
    pos: usize,
    limiter: Limiter,
}

impl Propagation {
    #[cfg(test)]
    pub fn new(p: [f64; PROP]) -> Self {
        Self::at_rate(p, TICK_HZ)
    }

    pub fn at_rate(p: [f64; PROP], tick_hz: usize) -> Self {
        let sr = (tick_hz / 2) as f64;
        let mut fir = fir();
        fir.reverse();
        Self {
            fir,
            differences: [0.; 49],
            last_flow: 0.,
            last_input: 0.,
            dc: 0.,
            pole: (-2. * PI * 25. / sr).exp(),
            gain: tick_hz as f64 * 5.5e-7 * LEVEL,
            sections: biquads(sr, p).map(|row| Biquad {
                row,
                z1: 0.,
                z2: 0.,
            }),
            taps: reflections(sr, p[7], p[8]),
            history: [0.; 2048],
            pos: 0,
            limiter: Limiter { low_rate: tick_hz != TICK_HZ, ..Limiter::default() },
        }
    }

    /// Two tick-rate flow samples produce one output on the odd tick.
    pub fn pair(&mut self, even: f64, odd: f64) -> f64 {
        let diff = &mut self.differences;
        diff.copy_within(2.., 0);
        diff[47] = even - self.last_flow;
        diff[48] = odd - even;
        self.last_flow = odd;
        let x = diff.iter().zip(&self.fir).map(|(u, v)| u * v).sum::<f64>() * self.gain;
        self.dc = x - self.last_input + self.pole * self.dc;
        self.last_input = x;
        let mut dry = self.dc;
        for section in &mut self.sections[..5] {
            dry = section.process(dry);
        }
        self.history[self.pos] = dry;
        let mut echo = 0.;
        for &(delay, weight) in &self.taps {
            echo += self.history[(self.pos + 2048 - delay) % 2048] * weight;
        }
        self.pos = (self.pos + 1) % 2048;
        self.limiter.process(dry + self.sections[5].process(echo))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limiter_holds_then_releases_and_resets() {
        let mut limiter = Limiter::default();
        assert_eq!(limiter.process(-1.5), -0.75);
        for _ in 0..1200 {
            assert_eq!(limiter.process(0.5), 0.25);
        }
        let released = limiter.process(0.5);
        assert!((released - 0.25 / RELEASE).abs() < 1e-15);
        assert_eq!(limiter.process(2.), 0.75);
        assert_eq!(limiter.process(-1.), -0.375);
    }

    #[test]
    fn loud_flow_matches_python_through_room_and_limiter() {
        let mut chain = Propagation::new([40., -2.3, 110., 920., 1., 2., 19000., 0.45, 0.65]);
        let reference = include_bytes!("../tests/fixtures/limiter64.bin");
        assert_eq!(reference.len(), 4096 * 8);
        let mut max_abs = 0_f64;
        for (i, word) in reference.as_chunks::<8>().0.iter().enumerate() {
            let flow = match i {
                8..120 => 480.,
                1800..1950 => -120.,
                _ => 0.,
            };
            let y = chain.pair(flow, flow);
            assert!(y.is_finite() && y.abs() <= 0.75 + f64::EPSILON);
            max_abs = max_abs.max((y - f64::from_le_bytes(*word)).abs());
        }
        println!("limited propagation max_abs={max_abs:.9e}");
        assert!(max_abs <= 1e-12);
    }
}
