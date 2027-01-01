//! Native 18+18 build_fixed_continuous for callers with a 49-word BODY.
//! The unit shunt basis is computed in f64 before applying f32 speaker scales.
use crate::contract::{BODY, FIX, TICK_HZ};
use std::f64::consts::TAU;

fn smooth(lo: f64, hi: f64, x: f64) -> f64 {
    let z = ((x - lo) / (hi - lo)).clamp(0., 1.);
    z * z * (3. - 2. * z)
}

#[cfg(test)]
fn pack(b: &[f32; BODY], motion_pole_hz: f64) -> [f32; FIX] {
    pack_at_rate(b, motion_pole_hz, TICK_HZ)
}

pub(crate) fn pack_at_rate(b: &[f32; BODY], motion_pole_hz: f64, tick_hz: usize) -> [f32; FIX] {
    let dt = 1. / tick_hz as f32;
    let mut f = [0.; FIX];
    let k = b[2];
    let k2 = k * k;
    let duct = k * b[8];
    let length = b[12] * k / 3.;
    f[..36].fill(1. / 18.);
    f[36..58].fill(11.4 * k / 22.);
    f[58..76].fill(17. * k / 18.);
    f[76..79].fill(length * b[14]);
    f[79..82].fill(length / b[14]);
    for i in 0..22 {
        let u = (i as f32 + 0.5) / 22.;
        let nose = if u < 0.18 {
            2.6
        } else if u < 0.75 {
            2. - 0.6 * (u - 0.18)
        } else if u < 0.9 {
            1.4
        } else {
            1.
        };
        f[88 + 36 + i] = nose * k2;
    }
    f[88 + 58..88 + 76].fill(2.5 * k * k * b[6]);
    f[88 + 76..88 + 82].fill(0.5 * b[13] * k * k);
    // No split or transfer. Port 84 is controlled dynamically by CTRL.sub.
    f[264..352].fill(1.);
    f[352] = duct;
    f[352 + 36] = k;
    f[352 + 58] = 1.;
    f[352 + 79] = 0.35 * k;
    f[440 + 58] = 2.5 * k2;
    f[440 + 79] = 0.5 * b[13] * k2;
    for (j, volume) in [0.5_f64, 0.28, 0.85, 1.35, 14., 7.].into_iter().enumerate() {
        let i = 82 + j;
        let side = k * volume.cbrt() as f32;
        f[i] = side;
        f[88 + i] = side * side;
        f[264 + i] = if b[16 + j] == 0. { 0. } else { 1. };
        f[352 + i] = [0.45, 0.30, 0.50, 0.60, 0.50, 0.45][j] * k;
        f[440 + i] = b[16 + j] * k2;
    }

    let rc = |hz| {
        let t = (TAU / tick_hz as f64) as f32 * hz;
        t / (1. + t)
    };
    let (ah, al, va) = (rc(b[27]), rc(b[29]), rc(b[31]));
    for i in 0..88 {
        let (mass, r, spring) = match i {
            0..18 => (3.2 * b[5], b[3], 3e5),
            18..36 => (2.1 * b[5], b[4], 3e5),
            36..58 => (1., 3000., 1e6),
            58..76 => (0.6, 1000., 1e6),
            76..86 => (2.1, 800., 3e5),
            86 => (1., 0., 0.),
            _ => (1., 3000., 1e6),
        };
        f[528 + i] = mass / dt - 0.5 * r;
        f[616 + i] = 1. / (mass / dt + 0.5 * r);
        f[704 + i] = spring;
        if i < 57 && i != 35 {
            f[968 + i] = b[26] * (1. - ah);
            f[1056 + i] = b[28] * (1. - al);
        }
    }
    f[792..810].fill(1.);
    f[810..828].fill(b[25]);
    f[880..916].fill(0.26);
    f[880 + 58..880 + 76].fill(b[7]);
    for i in 0..18 {
        let u = i as f64 / 17.;
        f[1144 + i] = (0.65 * smooth(0.45, 0.88, u)) as f32 * b[47];
        f[1162 + i] = (0.85 * (1. - smooth(0.40, 0.78, u))) as f32 * b[47];
        f[1180 + i] = (0.65 * smooth(0.55, 0.95, u)) as f32 * b[48];
        f[1198 + i] = (smooth(0.04, 0.20, u) * (1. - smooth(0.68, 0.90, u))) as f32 * b[48];
    }
    for (i, (hz, r, q)) in [(1760., 760., 1.4), (2950., 580., 2.25)].into_iter().enumerate() {
        let w = TAU * hz;
        let m = q * r / w;
        let elastic = m * w * w;
        let dt = 1. / tick_hz as f64;
        f[1216 + i] = (1. / (r + 2. * m / dt + 0.5 * elastic * dt)) as f32;
        f[1218 + i] = (r - 2. * m / dt + 0.5 * elastic * dt) as f32;
        f[1220 + i] = elastic as f32;
    }
    let omega = TAU as f32 * b[22];
    let r = b[24];
    let mass = b[23] * r / omega;
    // PyTorch evaluates the scalar numerators in double, then multiplies by
    // the tensor reciprocals in float. Rounding density first changes rex.
    let rex = (0.5_f64 * 0.00114 * 35000.) as f32 * (2.5 * k * k).recip()
        - (0.8_f64 * 0.980665) as f32 * k.powi(3).recip();
    let pole = |hz: f64| -(-TAU * hz / tick_hz as f64).exp_m1() as f32;
    f[1223..].copy_from_slice(&[
        k, duct, k * b[9], b[10], mass / dt - 0.5 * r, 1. / (mass / dt + 0.5 * r),
        b[23] * r * omega, ah, al, va, (1. - va) * b[30], rex, -(-rex * k * dt / 0.0052).exp_m1(),
        -(-TAU as f32 * b[11] * dt).exp_m1(), pole(3800.),
        (-1. / tick_hz as f64 / 0.00208).exp() as f32, pole(motion_pole_hz), b[35], b[45],
    ]);
    f
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contract::{Manifest, BODY_BOUNDS};

    #[test]
    fn canonical_body_matches_packed_geometry() {
        let abi = Manifest::parse(include_str!("../../tests/fixtures/abi.json")).unwrap();
        let planes = abi.bind(include_bytes!("../../tests/fixtures/planes.bin")).unwrap();
        // Reference fixture uses neutral logits and overrides k on each speaker.
        let mut body = BODY_BOUNDS.map(|(lo, hi)| {
            let (lo, hi) = (lo as f64, hi as f64);
            if lo > 0. && hi >= 2. * lo {
                (lo * hi).sqrt() as f32
            } else {
                ((lo + hi) * 0.5) as f32
            }
        });
        body[6] = 1.;
        body[18] = 0.35;
        for i in 0..abi.batch() {
            let reference = planes.stream(i).fixed.at(0);
            body[2] = reference[1223];
            assert_eq!(pack(&body, 0.)[1239], 0.);
            assert_eq!(pack(&body, 45.)[1239], -(-TAU * 45. / TICK_HZ as f64).exp_m1() as f32);
            for (j, (value, expected)) in pack(&body, 60.).into_iter().zip(reference).enumerate() {
                assert!(value.to_bits().abs_diff(expected.to_bits()) <= 2,
                    "stream {i} FIX[{j}] {value} vs {expected}");
            }
        }
    }
}
