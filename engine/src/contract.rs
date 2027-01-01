//! Strict little-endian replay ABI. Only the clocks' extents and the resulting
//! byte ranges vary between exports. The complete named schema is pinned.
use serde_json::{json, Value};

pub const VERSION: &str = "ut_clean.route_a.1";
pub const SAMPLE_RATE: usize = 48_000;
pub const TICK_HZ: usize = 96_000;
pub const HOP: usize = 480;
pub const SPEC_HOP: usize = 128;
pub const CTRL: usize = 136;
pub const BODY: usize = 49;
pub const FIX: usize = 1242;
pub const GLOT: usize = 25;
pub const PROP: usize = 9;
pub const SPEC: usize = 22;
pub const WHITE: usize = 5;
const ORDER: [&str; 6] = ["CTRL", "FIX", "GLOT", "PROP", "SPEC", "WHITE"];
const WIDTHS: [usize; 6] = [CTRL, FIX, GLOT, PROP, SPEC, WHITE];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum PhysicsVersion {
    #[default]
    V1,
    V2,
    V3Smooth,
}

impl std::str::FromStr for PhysicsVersion {
    type Err = &'static str;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "v1" => Ok(Self::V1),
            "v2" => Ok(Self::V2),
            "v3_smooth" => Ok(Self::V3Smooth),
            _ => Err("expected physics version v1, v2 or v3_smooth"),
        }
    }
}

/// Checked dimensions and byte boundaries for a concrete Python export.
#[derive(Debug)]
pub struct Manifest {
    pub tick_hz: usize,
    pub physics_version: PhysicsVersion,
    pub fold_fix: bool,
    pub aero_fix: bool,
    pub consistent_area_kinetic_loss: bool,
    pub oral_jet_fix: bool,
    pub site_hysteresis: f32,
    pub zero_mid_notches: bool,
    pub motion_pole_hz: Option<f64>,
    pub phi: Option<Vec<f32>>,
    lengths: Option<Vec<usize>>,
    ticks: usize,
    batch: usize,
    offsets: [usize; 7],
}

fn extent(v: &Value, key: &str) -> Result<usize, String> {
    v[key]
        .as_u64()
        .and_then(|n| usize::try_from(n).ok())
        .filter(|&n| n != 0)
        .ok_or_else(|| format!("expected positive integer {key}"))
}

impl Manifest {
    pub fn parse(json: &str) -> Result<Self, String> {
        let actual: Value =
            serde_json::from_str(json).map_err(|e| format!("invalid ABI JSON: {e}"))?;
        if actual["version"] != VERSION {
            return Err(format!("expected version {VERSION}"));
        }
        let ticks = extent(&actual, "ticks")?;
        let batch = extent(&actual, "batch")?;
        if !ticks.is_multiple_of(2) {
            return Err("expected two ticks per PCM sample".into());
        }
        // export_abi_dict() without dimensions. Comparing the entire record
        // catches changes in either copy of offsets, laws, bounds and gain.
        let mut expected: Value = serde_json::from_str(include_str!("route_a.json")).unwrap();
        let tick_hz = extent(&actual, "tick_hz")?;
        let (hop, spec_hop) = match tick_hz {
            TICK_HZ => (HOP, SPEC_HOP),
            64_000 => {
                expected["tick_hz"] = json!(tick_hz);
                expected["sample_rate"] = json!(tick_hz / 2);
                expected["hop"] = json!(320);
                expected["export_abi"]["hop"] = json!(320);
                expected["noise_contract"]["spec_hop"] = json!(160);
                expected["noise_contract"]["scale"] = json!(1.732 * (2_f64 / 3.).sqrt());
                expected["gain_and_limiter"]["gain"] = json!(tick_hz as f64 * 5.5e-7);
                expected["gain_and_limiter"]["hold"] = json!(800);
                expected["gain_and_limiter"]["release"] = json!((-1_f64 / 6400.).exp());
                (320, 160)
            }
            _ => return Err("unsupported tick_hz".into()),
        };
        // Accept the original narrow-bounds schema for archived reference fixtures.
        if actual["kernel_receipt"] == "ut_clean.route_a.v1.legacy_bounds" {
            expected["kernel_receipt"] = actual["kernel_receipt"].clone();
            let bounds = &mut expected["physical_bounds"];
            let body = bounds["body"].as_object_mut().unwrap();
            body.remove("phi");
            body.remove("trachea_area_scale");
            bounds["body"]["constrictionNoiseScale"] = json!([0.35, 1.8]);
            bounds["glot"]["openSkew"] = json!([0.55, 1.85]);
            bounds["glot"]["v6OqCap"] = json!([0.65, 0.88]);
            bounds["prop"]["chest_tilt"] = json!([-2.3, 0.8]);
            bounds["prop"]["mid_hz"] = json!([450.0, 2000.0]);
        }
        if actual["physical_bounds"]["prop"]["hp_hz"] == json!([2.0, 350.0]) {
            expected["physical_bounds"]["prop"]["hp_hz"] = json!([2.0, 350.0]);
        }
        let lengths = if let Some(value) = actual.get("lengths") {
            let v: Vec<usize> = serde_json::from_value(value.clone()).map_err(|_| "invalid lengths")?;
            if v.len() != batch || v.iter().any(|&n| n > ticks / 2) {
                return Err("expected one valid PCM sample length per stream".into());
            }
            expected["lengths"] = value.clone();
            Some(v)
        } else {
            None
        };
        let phi = if let Some(value) = actual.get("phi") {
            let v: Vec<f32> = serde_json::from_value(value.clone()).map_err(|_| "invalid phi")?;
            if v.len() != batch || v.iter().any(|p| !(0.36..=0.60).contains(p)) {
                return Err("expected one valid phi per stream".into());
            }
            expected["phi"] = value.clone();
            Some(v)
        } else {
            None
        };
        let motion_pole_hz = if let Some(value) = actual.get("motion_pole_hz") {
            let hz = value.as_f64().filter(|&v| v >= 0.).ok_or("invalid motion_pole_hz")?;
            expected["motion_pole_hz"] = value.clone();
            Some(hz)
        } else {
            None
        };
        let mut physics_version = PhysicsVersion::default();
        if let Some(version) = actual.get("physics_version") {
            physics_version = version.as_str().ok_or("invalid physics_version")?.parse()?;
            expected["physics_version"] = version.clone();
        }
        let mut flag = |name: &str| -> Result<bool, String> {
            if let Some(value) = actual.get(name) {
                expected[name] = value.clone();
                value.as_bool().ok_or_else(|| format!("invalid {name}"))
            } else {
                Ok(false)
            }
        };
        let fold_fix = flag("fold_fix")?;
        let aero_fix = flag("aero_fix")?;
        let consistent_area_kinetic_loss = flag("consistent_area_kinetic_loss")?;
        let oral_jet_fix = flag("oral_jet_fix")?;
        let zero_mid_notches = flag("zero_mid_notches")?;
        let mut site_hysteresis = 0.;
        if let Some(value) = actual.get("site_hysteresis") {
            site_hysteresis = value.as_f64().ok_or("invalid site_hysteresis")? as f32;
            validate_hysteresis(site_hysteresis)?;
            expected["site_hysteresis"] = value.clone();
        }
        expected["ticks"] = json!(ticks);
        expected["batch"] = json!(batch);
        let mut offsets = [0usize; 7];
        for (i, name) in ORDER.into_iter().enumerate() {
            let rows = match name {
                "CTRL" => Some(ticks.div_ceil(hop)),
                "SPEC" => Some(ticks.div_ceil(spec_hop)),
                "WHITE" => Some(ticks),
                _ => None,
            };
            let width = WIDTHS[i];
            let stride = width * if name == "PROP" { 8 } else { 4 };
            let bytes = batch
                .checked_mul(rows.unwrap_or(1))
                .and_then(|n| n.checked_mul(stride))
                .ok_or("plane size overflow")?;
            offsets[i + 1] = offsets[i]
                .checked_add(bytes)
                .ok_or("plane offset overflow")?;
            let desc = &mut expected["planes"][name];
            desc["shape"] = match rows {
                Some(n) => json!([batch, n, width]),
                None => json!([batch, width]),
            };
            desc["byte_offset"] = json!(offsets[i]);
            desc["nbytes"] = json!(bytes);
            if actual["planes"][name] != *desc {
                return Err(format!(
                    "incompatible {name} descriptor (shape, layout or byte range)"
                ));
            }
        }
        if actual != expected {
            let key = expected
                .as_object()
                .unwrap()
                .keys()
                .find(|k| expected[*k] != actual[*k]);
            return Err(format!(
                "incompatible contract field {}",
                key.map_or("(extra key)", String::as_str)
            ));
        }
        Ok(Self {
            tick_hz,
            physics_version,
            fold_fix,
            aero_fix,
            consistent_area_kinetic_loss,
            oral_jet_fix,
            site_hysteresis,
            zero_mid_notches,
            motion_pole_hz,
            phi,
            lengths,
            ticks,
            batch,
            offsets,
        })
    }

    pub fn batch(&self) -> usize {
        self.batch
    }
    pub fn samples(&self) -> usize {
        self.ticks / 2
    }
    pub fn lengths(&self) -> Option<&[usize]> {
        self.lengths.as_deref()
    }
    pub fn nbytes(&self) -> usize {
        self.offsets[6]
    }

    /// Validate every stream before exposing the packed planes to the solver.
    pub fn bind<'a>(&'a self, bytes: &'a [u8]) -> Result<Planes<'a>, String> {
        validate_hysteresis(self.site_hysteresis)?;
        if (self.fold_fix || self.aero_fix || self.consistent_area_kinetic_loss || self.oral_jet_fix)
            && self.physics_version != PhysicsVersion::V1 {
            return Err("physics fixes require v1".into());
        }
        if bytes.len() != self.nbytes() {
            return Err(format!(
                "expected {} plane bytes, got {}",
                self.nbytes(),
                bytes.len()
            ));
        }
        let data: [&[u8]; 6] =
            std::array::from_fn(|i| &bytes[self.offsets[i]..self.offsets[i + 1]]);
        for (name, plane) in ORDER.into_iter().zip(data) {
            let bad = if name == "PROP" {
                plane
                    .as_chunks::<8>()
                    .0
                    .iter()
                    .position(|x| !le64(x).is_finite())
            } else {
                plane
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .position(|x| !le32(x).is_finite())
            };
            if let Some(i) = bad {
                return Err(format!("nonfinite {name} word {i}"));
            }
        }
        let planes = Planes {
            tick_hz: self.tick_hz,
            physics_version: self.physics_version,
            fold_fix: self.fold_fix,
            aero_fix: self.aero_fix,
            consistent_area_kinetic_loss: self.consistent_area_kinetic_loss,
            oral_jet_fix: self.oral_jet_fix,
            lengths: self.lengths.as_deref(),
            zero_mid_notches: self.zero_mid_notches,
            data,
            batch: self.batch,
            ticks: self.ticks,
        };
        for i in 0..self.batch {
            planes
                .stream(i)
                .validate()
                .map_err(|e| format!("stream {i}: {e}"))?;
        }
        Ok(planes)
    }
}

fn le32(b: &[u8]) -> f32 {
    f32::from_le_bytes(b.try_into().unwrap())
}
fn le64(b: &[u8]) -> f64 {
    f64::from_le_bytes(b.try_into().unwrap())
}

/// Borrowed wire bytes, safe even on unaligned buffers and big-endian hosts.
#[derive(Debug)]
pub struct Planes<'a> {
    pub(crate) tick_hz: usize,
    physics_version: PhysicsVersion,
    fold_fix: bool,
    aero_fix: bool,
    consistent_area_kinetic_loss: bool,
    oral_jet_fix: bool,
    pub(crate) lengths: Option<&'a [usize]>,
    zero_mid_notches: bool,
    data: [&'a [u8]; 6],
    pub(crate) batch: usize,
    pub(crate) ticks: usize,
}

impl<'a> Planes<'a> {
    pub(crate) fn stream(&self, index: usize) -> Stream<'a> {
        let [ctrl, fixed, glot, prop, spec, white] = self.data.map(|plane| {
            let stride = plane.len() / self.batch;
            &plane[index * stride..(index + 1) * stride]
        });
        Stream {
            physics_version: self.physics_version,
            fold_fix: self.fold_fix,
            aero_fix: self.aero_fix,
            consistent_area_kinetic_loss: self.consistent_area_kinetic_loss,
            oral_jet_fix: self.oral_jet_fix,
            zero_mid_notches: self.zero_mid_notches,
            ctrl: Rows(ctrl),
            fixed: Rows(fixed),
            glot: Rows(glot),
            prop: std::array::from_fn(|i| le64(&prop[i * 8..i * 8 + 8])),
            spec: Rows(spec),
            white: Rows(white),
        }
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Rows<'a, const W: usize>(pub(crate) &'a [u8]);

impl<const W: usize> Rows<'_, W> {
    pub fn len(&self) -> usize {
        self.0.len() / (4 * W)
    }
    pub fn at(&self, row: usize) -> [f32; W] {
        let bytes = &self.0[4 * W * row..4 * W * (row + 1)];
        std::array::from_fn(|i| le32(&bytes[4 * i..4 * i + 4]))
    }
}

pub(crate) struct Stream<'a> {
    pub physics_version: PhysicsVersion,
    pub fold_fix: bool,
    pub aero_fix: bool,
    pub consistent_area_kinetic_loss: bool,
    pub oral_jet_fix: bool,
    pub zero_mid_notches: bool,
    pub ctrl: Rows<'a, CTRL>,
    pub fixed: Rows<'a, FIX>,
    pub glot: Rows<'a, GLOT>,
    pub prop: [f64; PROP],
    pub spec: Rows<'a, SPEC>,
    pub white: Rows<'a, WHITE>,
}

pub(crate) fn validate_hysteresis(value: f32) -> Result<(), &'static str> {
    if (0.0..0.5).contains(&value) {
        Ok(())
    } else {
        Err("site_hysteresis must be in [0, 0.5)")
    }
}

pub(crate) const PROP_BOUNDS: [(&str, f64, f64); PROP] = [
    ("hp_hz", 2., 350.),
    ("chest_tilt", -2.3, 1.5),
    ("chest_freq_hz", 110., 340.),
    ("mid_hz", 250., 2000.),
    ("mid_db", -6., 3.),
    ("directivity_db", -6., 6.),
    ("hf_air_hz", 6000., 20160.),
    ("prop_wet", 0., 0.45),
    ("prop_velvet", 0., 1.),
];

pub(crate) fn validate_fixed(fix: &[f32; FIX], glot: &[f32; GLOT]) -> Result<(), &'static str> {
    if fix[176..264].iter().any(|&x| x != 0.) || fix[1222] != 0. {
        return Err("expected native 18+18 FIX without split or transfer");
    }
    if fix[1223] != glot[22] || !(0.74..=1.1).contains(&fix[1223]) {
        return Err("invalid or inconsistent FIX/GLOT k");
    }
    Ok(())
}

pub(crate) fn valid_ctrl(x: &[f32; CTRL]) -> bool {
    x[108] > 0. && x[109] > 0. && x[113] > 0. && x[130] > 0.
}

pub(crate) fn valid_spec(x: &[f32; SPEC], smooth_jets: bool, oral_jet_fix: bool) -> bool {
    if oral_jet_fix {
        return x[11] == 0. && x[4] >= 1. && x[5] >= 1. && x[13] > 0. && x[14] > 0. && x[21] > 0.;
    }
    if smooth_jets {
        // Unrouted packet. Reject a v1 site/gap reinterpreted as a v3 width.
        return x[11] == 0. && x[13] > 0. && x[14] >= 0. && x[21] > 0.;
    }
    x[11] == 0.
        || (matches!(x[11], 1. | 2.)
            && x[13] > 0.
            && x[3] >= 1.
            && x[3..9].iter().all(|v| v.fract() == 0. && (0.0..36.).contains(v)))
}

impl Stream<'_> {
    fn validate(&self) -> Result<(), String> {
        for ((name, lo, hi), v) in PROP_BOUNDS.into_iter().zip(self.prop) {
            if !(lo..=hi).contains(&v) {
                return Err(format!("PROP {name}={v} outside [{lo}, {hi}]"));
            }
        }
        validate_fixed(&self.fixed.at(0), &self.glot.at(0))?;
        for i in 0..self.ctrl.len() {
            if !valid_ctrl(&self.ctrl.at(i)) {
                return Err("nonpositive CTRL length, F0 or period scale".into());
            }
        }
        for i in 0..self.spec.len() {
            if !valid_spec(&self.spec.at(i), self.physics_version == PhysicsVersion::V3Smooth, self.oral_jet_fix) {
                return Err("invalid SPEC jet count, gap or index".into());
            }
        }
        Ok(())
    }
}

// Canonical BODY_NAMES and GLOT wire order. Accept the union of base and
// widened bounds. The packed FIX representation has no raw BODY scalars.
pub(crate) const BODY_BOUNDS: [(f32, f32); BODY] = [
    (f32::MIN_POSITIVE, f32::MAX), // L_cm
    (0.36, 0.6), // phi
    (0.74, 1.1), // k
    (770.0, 5280.0), // pharynx_R
    (455.0, 3120.0), // oral_R
    (0.4, 1.6), // wall_mass_scale
    (0.5, 1.8), // trachea_area_scale
    (0.005, 0.25), // trachea_rad
    (0.1, 0.5), // glottal_len
    (0.4, 2.4), // glottal_slit
    (0.2, 2.2), // lip_baffle
    (15.0, 250.0), // wall_rad_hp_hz
    (0.96, 3.2), // fossa_len
    (0.36, 1.8), // fossa_area
    (0.72, 1.38), // fossa_asym
    (0.72, 1.35), // teeth_scale
    (0.005, 0.6), // vallecula
    (0.005, 0.6), // ventricle
    (0.0, 0.35), // sublingual
    (0.0, 0.35), // buccal
    (0.01, 0.4), // maxillary
    (0.005, 0.4), // sphenoid
    (450.0, 950.0), // mucosa_hz
    (0.3, 2.0), // mucosa_Q
    (2520.0, 43200.0), // mucosa_R
    (0.0, 1.0), // oral_mucosa
    (0.0, 9e-05), // thermal_g
    (1100.0, 6500.0), // thermal_hz
    (0.0, 0.00012), // thermal_lo_g
    (180.0, 2400.0), // thermal_lo_hz
    (0.0, 3.0), // visc_hi_scale
    (900.0, 6000.0), // visc_hi_hz
    (0.35, 1.8), // teethNoiseScale
    (0.35, 3.0), // constrictionNoiseScale
    (0.25, 1.5), // alvBoostScale
    (0.0, 1.0), // jetVortex
    (0.0, 1.0), // mix
    (0.0, 1.0), // stopMix
    (0.25, 2.2), // voicedNoiseScale
    (0.0, 5.0), // openAspiration
    (0.0, 2.5), // openAspLow
    (900.0, 4800.0), // aspirationHz
    (0.0, 3.0), // sheenScale
    (0.45, 1.65), // sheenBandScale
    (0.0, 1.8), // sonorantShadeScale
    (0.0, 1.5), // v6AspDiss
    (5.0, 120.0), // sheenBase
    (0.0, 0.8), // mod0_b2_scale
    (0.0, 0.8), // mod0_b3_scale
];

pub(crate) const GLOT_BOUNDS: [(f32, f32); GLOT] = [
    (0.06, 0.55), // zipperWedgeMs
    (0.02, 0.28), // returnFilletMs
    (0.0, 0.1), // posteriorGap
    (-0.58, 0.4), // glottalReturnAsym
    (0.0, 1.0), // closureRebound
    (0.65, 0.94), // v6OqCap
    (0.45, 1.85), // openSkew
    (0.0, 1.5), // femaleContactWiden
    (0.0, 1.5), // subglottalCouple
    (-0.06, 0.08), // mucosalLag
    (0.15, 0.85), // tension
    (0.0, 0.8), // brightness
    (0.38, 0.92), // skew2
    (0.4, 2.4), // oqDyn
    (-0.18, 0.18), // oqDelta
    (-0.18, 0.18), // foldOpenPhaseBias
    (0.0, 1.0), // obstruentProtect
    (0.0, 1.0), // highF0Smooth
    (0.0, 1.8), // sonorantShadeScale
    (0.0, 1.5), // dpCouple
    (0.0, 1.5), // onsetCouple
    (0.02, 1.0), // amplitude
    (0.74, 1.1), // k
    (-0.05, 0.25), // openPhase
    (-0.34, 0.24), // adductionBias
];
