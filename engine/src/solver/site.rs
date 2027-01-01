// The selector belongs to the 200 Hz control clock. SPEC samples its result
// every 128 ticks, which need not coincide with the start of a control row.
use crate::contract::{CTRL, SPEC};

const CELLS: usize = 36;

pub struct Selector {
    last: [f32; CELLS],
    aero_fix: bool,
    previous: Option<usize>,
    selected: Option<(f32, f32, f32)>,
}

impl Selector {
    pub fn new() -> Self {
        Self::with_aero_fix(false)
    }

    pub fn with_aero_fix(aero_fix: bool) -> Self {
        Self {
            last: [0.; CELLS],
            aero_fix,
            previous: None,
            selected: None,
        }
    }

    pub fn advance(
        &mut self,
        now: &[f32; CTRL],
        next: &[f32; CTRL],
        k: f32,
        hysteresis: f32,
        first: bool,
    ) {
        let narrow = 0.9 * (k * k);
        let mut scores = [f32::INFINITY; CELLS];
        let count = if self.aero_fix { CELLS } else { CELLS - 1 };
        for (i, score) in scores[..count].iter_mut().enumerate() {
            let area = |row: &[f32; CTRL]| {
                if self.aero_fix { row[72 + i] } else { row[72 + i].min(row[73 + i]) }
            };
            let gap = area(now);
            let before = if first { gap } else { self.last[i] };
            self.last[i] = gap;
            let legal = if self.aero_fix {
                let neighbor = if i % 18 == 17 { i - 1 } else { i + 1 };
                now[72 + neighbor] >= 0.0002
            } else {
                i != 17
            };
            if legal && gap >= 0.0002 {
                *score = if self.aero_fix && hysteresis == 0. {
                    gap
                } else {
                    0.25 * before + 0.5 * gap + 0.25 * area(next)
                };
            }
        }
        // Only *unbiased* scores establish eligibility for the next knot.
        let keep = self.previous.filter(|&i| scores[i] < narrow);
        let mut best = f32::INFINITY;
        let mut index = 0;
        for (i, &score) in scores.iter().enumerate() {
            let cost = if keep.is_some_and(|j| i.abs_diff(j) <= 1) {
                score * (1. - hysteresis)
            } else {
                score
            };
            if cost < best {
                best = cost;
                index = i;
            }
        }
        self.previous = (scores[index] < narrow).then_some(index);
        let gap = self.last[index];
        let dx = now[if index < 18 { 108 } else { 109 }] / 18.;
        let reach = (0.9 * k / dx + 0.5).floor().max(1.);
        let site = if self.aero_fix && index % 18 == 17 { index } else { index + 1 };
        self.selected = (best.is_finite() && gap < narrow && now[112] > 0.)
            .then_some((site as f32, gap, reach));
    }

    // Packed SPEC carries precomputed noise gains (including any fast
    // residual). Keep those commands and never turn a disabled jet on.
    pub fn route(&self, spec: &mut [f32; SPEC]) {
        if spec[11] == 0. {
            return;
        }
        let Some((site, gap, reach)) = self.selected else {
            spec[3..].fill(0.);
            return;
        };
        spec[3] = site;
        spec[4] = (spec[3] - reach).max(1.);
        spec[5] = (spec[3] + reach).min(35.);
        spec[13] = gap;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn knot(left: f32, right: f32) -> [f32; CTRL] {
        let mut x = [1.; CTRL];
        x[72 + 4] = left;
        x[72 + 27] = right;
        x[108] = 8.;
        x[109] = 9.;
        x
    }

    #[test]
    fn cell_minimum_uses_exit_face() {
        let mut sel = Selector::with_aero_fix(true);
        let a = knot(0.8, 0.1);
        let mut sp = [1.; SPEC];
        sel.advance(&a, &a, 1., 0., true);
        sel.route(&mut sp);
        assert_eq!([sp[3], sp[4], sp[5], sp[13]], [28., 26., 30., 0.1]);
    }

    #[test]
    fn smoothed_neighbor_bias_and_legality() {
        let mut sel = Selector::new();
        let a = knot(0.20, 0.29);
        let b = knot(0.22, 0.19);
        let c = knot(0.22, 0.14);
        let mut sp = [1.; SPEC];
        sel.advance(&a, &b, 1., 0.2, true);
        sel.route(&mut sp);
        assert_eq!([sp[3], sp[4], sp[5], sp[13]], [4., 2., 6., 0.20]);
        // Scores .215 vs .2025, the 20% bias keeps the first location.
        sel.advance(&b, &c, 1., 0.2, false);
        sel.route(&mut sp);
        assert_eq!((sp[3], sp[13]), (4., 0.22));
        sel.advance(&c, &c, 1., 0.2, false);
        sel.route(&mut sp);
        assert_eq!((sp[3], sp[13]), (27., 0.14));
        let mut closed = knot(0., 0.);
        closed[72..108].fill(0.);
        closed[72 + 17..=72 + 18].fill(0.05); // excluded cross-port face
        sel.advance(&closed, &closed, 1., 0.2, false);
        sel.route(&mut sp);
        assert_eq!(sp[..3], [1.; 3]);
        assert_eq!(sp[3..], [0.; SPEC - 3]);
    }

    #[test]
    fn wide_previous_knot_cannot_bias_a_new_jet() {
        let mut sel = Selector::new();
        let idle = knot(1.2, 1.25);
        let narrow = knot(0.22, 0.18);
        sel.advance(&idle, &narrow, 1., 0.4, true);
        sel.advance(&narrow, &narrow, 1., 0.4, false);
        let mut sp = [1.; SPEC];
        sel.route(&mut sp);
        assert_eq!(sp[3], 27.);
    }
}
