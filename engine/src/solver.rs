//! Unified 18+18 main tract, nasal, tracheal and side branches (88 pressure
//! nodes). The same tick equations specialize at compile time for each mode.
use crate::contract::*;
use crate::propagation::Propagation;

pub(crate) mod body;
mod tree;

macro_rules! engine {
    ($name:ident, $real:ty, $hz:literal, $spec:literal) => {
        pub(super) mod $name {
            use super::*;
            type R = $real;
            const TICK_HZ: usize = $hz;
            const HOP: usize = TICK_HZ / 200;
            const SPEC_HOP: usize = $spec;
            const PI: R = std::f64::consts::PI as R;
            const H: R = 1.0 / TICK_HZ as R;
            const RHO: R = 0.00114;
            const CLOSED: R = 0.0002;

            #[inline]
            fn smooth(a: R, b: R, x: R) -> R {
                let z = ((x - a) / (b - a)).clamp(0., 1.);
                z * z * (3. - 2. * z)
            }

            mod fixed {
                use super::*;
                include!("solver/fixed.rs");
            }
            use fixed::Fixed;
            // Shared FP64 constants must retain their digits in the double specialization.
            #[allow(clippy::excessive_precision)]
            mod fold {
                use super::*;
                include!("solver/fold.rs");
            }
            #[allow(clippy::excessive_precision)]
            mod source {
                use super::*;
                include!("solver/source.rs");
            }
            mod acoustic {
                use super::*;
                include!("solver/acoustic.rs");
            }

            struct Drive {
                v2: bool,
                smooth_jets: bool,
                fold_fix: bool,
                aero_fix: bool,
                consistent_area_kinetic_loss: bool,
                oral_jet_fix: bool,
                fixed: Fixed,
                glot: [R; GLOT],
                a: [R; CTRL],
                b: [R; CTRL],
                spec: [R; SPEC],
                white: [R; WHITE],
            }

            pub(crate) struct Core {
                drive: Drive,
                tract: acoustic::Tract,
                radiation: Propagation,
                pub(crate) tick: usize,
            }

            impl Core {
                // The streaming ABI uses the single specialization only.
                #[allow(dead_code)]
                pub(crate) fn jet_laws(&self) -> (bool, bool) {
                    (self.drive.smooth_jets, self.drive.oral_jet_fix)
                }

                pub(crate) fn new(
                    fixed: [f32; FIX],
                    glot: [f32; GLOT],
                    prop: [f64; PROP],
                    version: PhysicsVersion,
                    zero_mid_notches: bool,
                    fold_fix: bool,
                    aero_fix: bool,
                    consistent_area_kinetic_loss: bool,
                    oral_jet_fix: bool,
                ) -> Self {
                    let drive = Drive {
                        v2: version == PhysicsVersion::V2,
                        smooth_jets: version == PhysicsVersion::V3Smooth,
                        fold_fix,
                        aero_fix,
                        consistent_area_kinetic_loss,
                        oral_jet_fix,
                        fixed: Fixed::from_packed(&fixed.map(R::from), zero_mid_notches),
                        glot: glot.map(R::from),
                        a: [0.; CTRL],
                        b: [0.; CTRL],
                        spec: [0.; SPEC],
                        white: [0.; WHITE],
                    };
                    let fold = fold::Fold::initial(drive.glot[22], drive.v2, fold_fix);
                    Self {
                        tract: acoustic::Tract::new(&drive.fixed, fold),
                        drive,
                        radiation: Propagation::at_rate(prop, TICK_HZ),
                        tick: 0,
                    }
                }

                // Only the f32 specialization is exported to the worklet.
                #[allow(dead_code)]
                pub(crate) fn reset(&mut self, prop: [f64; PROP]) {
                    let fold = fold::Fold::initial(self.drive.glot[22], self.drive.v2, self.drive.fold_fix);
                    self.tract = acoustic::Tract::new(&self.drive.fixed, fold);
                    self.radiation = Propagation::at_rate(prop, TICK_HZ);
                    self.tick = 0;
                }

                pub(crate) fn block(
                    &mut self,
                    ctrl: Rows<'_, CTRL>,
                    spec: Rows<'_, SPEC>,
                    white: Rows<'_, WHITE>,
                    mut write: impl FnMut(usize, f64),
                    telemetry: Option<&mut [f32; 48]>,
                ) -> Result<(), &'static str> {
                    let start = self.tick;
                    let drive = &mut self.drive;
                    let k = drive.fixed.k as f32;
                    for i in 0..white.len() / 2 {
                        // Both clocks are even. A pair never straddles a row change.
                        let t = start + 2 * i;
                        if t.is_multiple_of(HOP) {
                            let row = t / HOP - start / HOP;
                            let a = ctrl.at(row);
                            let b = ctrl.at((row + 1).min(ctrl.len() - 1));
                            drive.a = a.map(R::from);
                            drive.b = b.map(R::from);
                        }
                        if t.is_multiple_of(SPEC_HOP) {
                            // v3 carries unrouted gains. The tick owns all face weights.
                            drive.spec = spec.at(t / SPEC_HOP - start / SPEC_HOP).map(R::from);
                        }
                        drive.white = white.at(2 * i).map(R::from);
                        let even = self.tract.tick(t, drive)?;
                        drive.white = white.at(2 * i + 1).map(R::from);
                        let odd = self.tract.tick(t + 1, drive)?;
                        let pcm = self.radiation.pair(even as f64, odd as f64);
                        if !pcm.is_finite() {
                            return Err("nonfinite propagated PCM");
                        }
                        write(i, pcm);
                    }
                    // Preserve both phases and the special t == 0 startup on wasm32.
                    const PERIOD: usize = if HOP % SPEC_HOP == 0 { HOP } else { 4 * HOP };
                    self.tick = start + white.len();
                    if self.tick >= 2 * PERIOD {
                        self.tick = PERIOD + self.tick % PERIOD;
                    }
                    if let Some(out) = telemetry {
                        self.tract.snapshot(out);
                        out[38] = k;
                    }
                    Ok(())
                }
            }

            pub(crate) fn render(input: Stream<'_>, pcm: &mut [f64]) -> Result<(), &'static str> {
                let mut core = Core::new(
                    input.fixed.at(0),
                    input.glot.at(0),
                    input.prop,
                    input.physics_version,
                    input.zero_mid_notches,
                    input.fold_fix,
                    input.aero_fix,
                    input.consistent_area_kinetic_loss,
                    input.oral_jet_fix,
                );
                core.block(input.ctrl, input.spec, input.white, |i, y| pcm[i] = y, None)
            }
        }
    };
}
engine!(single, f32, 96_000, 128);
engine!(double, f64, 96_000, 128);
engine!(single64, f32, 64_000, 160);
engine!(double64, f64, 64_000, 160);
