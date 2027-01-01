//! Pure-physics Route A replay. Parse one manifest, borrow its packed bytes,
//! and render each stream from rest into a caller-supplied PCM buffer.
pub mod contract;
mod propagation;
mod solver;
/// Optional site selection for raw control producers, before computing SPEC gains.
#[path = "solver/site.rs"]
pub mod site;
pub mod wasm_abi;

pub use contract::{Manifest, PhysicsVersion, Planes};

#[derive(Debug, Clone, Copy)]
pub enum Precision {
    F32,
    F64,
}

impl Planes<'_> {
    /// Render one full-length stream. Solver state, filter histories and
    /// decoded rows are all fixed-size stack values. No heap scratch is used.
    pub fn render(
        &self,
        index: usize,
        precision: Precision,
        pcm: &mut [f64],
    ) -> Result<(), &'static str> {
        if index >= self.batch {
            return Err("stream index out of range");
        }
        if pcm.len() != self.ticks / 2 {
            return Err("PCM buffer length must be ticks/2");
        }
        let mut stream = self.stream(index);
        if let Some(lengths) = self.lengths {
            let valid = lengths[index];
            // v3 aliases the final valid knot to its own lookahead.
            if stream.physics_version == PhysicsVersion::V3Smooth {
                let rows = (2 * valid).div_ceil(self.tick_hz / 200);
                stream.ctrl.0 = &stream.ctrl.0[..rows * contract::CTRL * 4];
            }
            stream.white.0 = &stream.white.0[..valid * 2 * contract::WHITE * 4];
            pcm[valid..].fill(0.);
        }
        match (self.tick_hz, precision) {
            (64_000, Precision::F32) => solver::single64::render(stream, pcm),
            (64_000, Precision::F64) => solver::double64::render(stream, pcm),
            (_, Precision::F32) => solver::single::render(stream, pcm),
            (_, Precision::F64) => solver::double::render(stream, pcm),
        }
    }
}
