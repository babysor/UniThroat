use rust_ut_clean::{contract::SAMPLE_RATE, Manifest, Precision};
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::time::Instant;

struct Counter;

// Test threads run concurrently by default. Only charge the thread doing
// the single-threaded render, including setup of every filter and state.
thread_local! {
    static BYTES: Cell<Option<usize>> = const { Cell::new(None) };
}

fn charge(n: usize) {
    BYTES.with(|count| {
        if let Some(sum) = count.get() {
            count.set(Some(sum + n));
        }
    });
}

unsafe impl GlobalAlloc for Counter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        charge(layout.size());
        System.alloc(layout)
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        charge(layout.size());
        System.alloc_zeroed(layout)
    }
    unsafe fn realloc(&self, ptr: *mut u8, old: Layout, size: usize) -> *mut u8 {
        charge(size);
        System.realloc(ptr, old, size)
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout)
    }
}

#[global_allocator]
static ALLOCATOR: Counter = Counter;

const ABI: &str = include_str!("fixtures/abi.json");
const PLANES: &[u8] = include_bytes!("fixtures/planes.bin");
const CASES: [(f32, f64); 3] = [(0.84, -2.0), (0.92, -0.5), (1.02, 0.6)];

#[test]
fn counter_detects_heap_activity() {
    BYTES.set(Some(0));
    let value = std::hint::black_box(vec![0u8; 512]);
    assert!(BYTES.replace(None).unwrap() >= value.len());
}

fn metrics(y: &[f64], reference: &[f64]) -> (f64, f64, f64) {
    let mean = |x: &[f64]| x.iter().sum::<f64>() / x.len() as f64;
    let (my, mr) = (mean(y), mean(reference));
    let mut max_abs = 0_f64;
    let (mut power, mut error, mut yy, mut rr) = (0., 0., 0., 0.);
    for (&v, &r) in y.iter().zip(reference) {
        max_abs = max_abs.max((v - r).abs());
        error += (v - r).powi(2);
        power += r * r;
        yy += (v - my).powi(2);
        rr += (r - mr).powi(2);
    }
    // Pearson correlation via normalized distance retains accuracy near +1.
    let (sy, sr) = (yy.sqrt(), rr.sqrt());
    let distance = y
        .iter()
        .zip(reference)
        .map(|(&v, &r)| ((v - my) / sy - (r - mr) / sr).powi(2))
        .sum::<f64>();
    (max_abs, 1. - 0.5 * distance, 10. * (power / error).log10())
}

#[test]
fn reference_pcm_parity_and_zero_allocation() {
    let manifest = Manifest::parse(ABI).unwrap();
    let planes = manifest.bind(PLANES).unwrap();
    let abi: serde_json::Value = serde_json::from_str(ABI).unwrap();
    let offset = |name: &str| abi["planes"][name]["byte_offset"].as_u64().unwrap() as usize;
    assert_eq!(manifest.batch(), CASES.len());
    let n = manifest.samples();
    let mut pcm = vec![0.; n];
    let expected32: Vec<f64> = include_bytes!("fixtures/pcm32.bin")
        .chunks_exact(4)
        .map(|w| f32::from_le_bytes(w.try_into().unwrap()) as f64)
        .collect();
    let expected64: Vec<f64> = include_bytes!("fixtures/pcm64.bin")
        .chunks_exact(8)
        .map(|w| f64::from_le_bytes(w.try_into().unwrap()))
        .collect();
    let mut failed = 0;
    for (precision, refs, tolerance) in [
        (Precision::F32, expected32, 1e-5),
        (Precision::F64, expected64, 1e-12),
    ] {
        assert_eq!(refs.len(), CASES.len() * n);
        for (i, (k, tilt)) in CASES.into_iter().enumerate() {
            let g = offset("GLOT") + (25 * i + 22) * 4;
            let p = offset("PROP") + (9 * i + 1) * 8;
            assert_eq!(PLANES[g..g + 4], k.to_le_bytes());
            assert_eq!(PLANES[p..p + 8], tilt.to_le_bytes());
            pcm.fill(f64::NAN);
            let start = Instant::now();
            BYTES.set(Some(0));
            let result = planes.render(i, precision, &mut pcm);
            let core_alloc_bytes = BYTES.replace(None).unwrap();
            let elapsed = start.elapsed().as_secs_f64();
            result.unwrap();
            let rtf = elapsed * SAMPLE_RATE as f64 / n as f64;
            let nonfinite = pcm.iter().filter(|x| !x.is_finite()).count();
            let over_one = pcm.iter().filter(|x| x.abs() > 1.).count();
            let (max_abs, corr, snr) = metrics(&pcm, &refs[i * n..(i + 1) * n]);
            println!("{precision:?} k={k} chest={tilt:+.1} max_abs={max_abs:.9e} corr={corr:.15} SNR={snr:.3} core_alloc_bytes={core_alloc_bytes} nonfinite={nonfinite} over_one={over_one} seconds={elapsed:.6} RTF={rtf:.6}");
            assert_eq!((nonfinite, over_one, core_alloc_bytes), (0, 0, 0));
            if !(max_abs <= tolerance && corr >= 0.99999999 && snr >= 90.) {
                failed += 1;
            }
        }
    }
    assert_eq!(failed, 0, "PCM comparisons outside the hard parity gates");
}

#[test]
fn widened_bounds_replay() {
    use rust_ut_clean::contract::{CTRL, SPEC};
    use rust_ut_clean::PhysicsVersion;

    let mut abi = Manifest::parse(ABI).unwrap();
    let json: serde_json::Value = serde_json::from_str(ABI).unwrap();
    let offset = |name: &str| json["planes"][name]["byte_offset"].as_u64().unwrap() as usize;
    let rows = |name: &str| json["planes"][name]["shape"][1].as_u64().unwrap() as usize;
    let mut bytes = PLANES.to_vec();
    let put = |stream: &mut [u8], i: usize, x: f32| stream[i..i + 4].copy_from_slice(&x.to_le_bytes());

    // Stream 0. BODY is already packed: buccal is port 85, constrictionNoiseScale
    // multiplies SPEC.sg (the fixture uses the legacy geometric midpoint).
    let k = CASES[0].0;
    put(&mut bytes, offset("FIX") + 4 * (440 + 85), 0.05 * k * k);
    for t in 0..rows("SPEC") {
        let i = offset("SPEC") + 4 * (t * SPEC + 19);
        let sg = f32::from_le_bytes(PLANES[i..i + 4].try_into().unwrap());
        put(&mut bytes, i, sg * 2.6 / (0.35_f32 * 1.8).sqrt());
    }
    for t in 0..rows("CTRL") {
        // Exercise the OQ knee even during sustained voicing.
        put(&mut bytes, offset("CTRL") + 4 * (t * CTRL + 114), 0.87);
    }
    let wide = [1.3, 300., 0.92, 0.47];
    let legacy = [0.8, 450., 0.88, 0.55];
    for version in [PhysicsVersion::V1, PhysicsVersion::V2] {
        abi.physics_version = version;
        for precision in [Precision::F32, Precision::F64] {
            let mut render = |[tilt, mid, cap, skew]: [f64; 4]| {
                for (word, value) in [(1, tilt), (3, mid)] {
                    let i = offset("PROP") + 8 * word;
                    bytes[i..i + 8].copy_from_slice(&value.to_le_bytes());
                }
                put(&mut bytes, offset("GLOT") + 4 * 5, cap as f32);
                put(&mut bytes, offset("GLOT") + 4 * 6, skew as f32);
                let planes = abi.bind(&bytes).unwrap();
                let mut pcm = vec![f64::NAN; abi.samples()];
                BYTES.set(Some(0));
                let result = planes.render(0, precision, &mut pcm);
                let core_alloc_bytes = BYTES.replace(None).unwrap();
                result.unwrap();
                let nonfinite = pcm.iter().filter(|x| !x.is_finite()).count();
                assert_eq!((core_alloc_bytes, nonfinite), (0, 0));
                pcm
            };
            let pcm = render(wide);
            assert!(pcm != render(legacy));
            for (i, field) in ["chest_tilt", "mid_hz", "v6OqCap", "openSkew"].iter().enumerate() {
                let mut clamped = wide;
                clamped[i] = legacy[i];
                assert!(pcm != render(clamped), "{version:?} {precision:?} ignored {field}");
            }
            println!("widened_bounds {version:?} {precision:?} core_alloc_bytes=0 nonfinite=0");
        }
    }
}

#[test]
fn v2_zero_allocation_and_version_selection() {
    use rust_ut_clean::PhysicsVersion;

    let mut abi = Manifest::parse(ABI).unwrap();
    assert_eq!(abi.physics_version, PhysicsVersion::V1);
    let mut json: serde_json::Value = serde_json::from_str(ABI).unwrap();
    json["physics_version"] = "v3".into();
    assert!(Manifest::parse(&json.to_string()).is_err());
    json["physics_version"] = "v2".into();
    let versioned = Manifest::parse(&json.to_string()).unwrap();
    assert_eq!(versioned.physics_version, PhysicsVersion::V2);
    abi.physics_version = PhysicsVersion::V2;
    let planes = abi.bind(PLANES).unwrap();
    let mut pcm = vec![0.; abi.samples()];
    let mut reference = pcm.clone();
    for precision in [Precision::F32, Precision::F64] {
        for i in 0..abi.batch() {
            BYTES.set(Some(0));
            let result = planes.render(i, precision, &mut pcm);
            let bytes = BYTES.replace(None).unwrap();
            result.unwrap();
            assert_eq!(bytes, 0);
            assert!(pcm.iter().all(|v| v.is_finite() && v.abs() <= 1.));
            assert!(pcm.iter().any(|v| v.abs() > 1e-5));
            versioned
                .bind(PLANES)
                .unwrap()
                .render(i, precision, &mut reference)
                .unwrap();
            assert_eq!(pcm, reference);
            println!("v2 {precision:?} stream={i} core_alloc_bytes={bytes}");
        }
    }
}

mod streaming {
    use super::*;
    use rust_ut_clean::contract::{BODY, CTRL, FIX, GLOT, HOP, PROP, SPEC, SPEC_HOP, WHITE};
    use rust_ut_clean::wasm_abi::*;
    use rust_ut_clean::PhysicsVersion;
    use std::mem::{size_of, MaybeUninit};
    use std::ptr::null_mut;

    const BLOCK: usize = 128;

    // Reference fixture's decoded neutral BODY. Static phi does not enter FIX.
    fn fixture_body(k: f32, phi: f32) -> [f32; BODY] {
        [
            17.012 * k, phi, k, 2016.3333, 1191.4697, 0.8, 1.,
            0.03535534, 0.2236068, 0.9797959, 0.66332495, 61.237244, 1.7527121, 0.80498445,
            1.05, 1.035, 0.054772254, 0.054772254, 0.35, 0.175, 0.06324555,
            0.04472136, 653.83484, 0.7745967, 10433.791, 0.5, 4.5e-5, 2673.9485,
            6e-5, 657.2671, 1.5, 2323.79, 0.7937254, 0.7937254, 0.61237246,
            0.5, 0., 0., 0.7416198, 2.5, 1.25, 2078.461,
            1.5, 0.8616844, 0.9, 0.75, 24.494898, 0.4, 0.4,
        ]
    }

    struct Input {
        fixed: [f32; FIX],
        glot: [f32; GLOT],
        prop: [f64; PROP],
        ctrl: Vec<f32>,
        spec: Vec<f32>,
        white: Vec<f32>,
    }

    impl Input {
        fn read(stream: usize) -> Self {
            let abi: serde_json::Value = serde_json::from_str(ABI).unwrap();
            let bytes = |key: &str| {
                let desc = &abi["planes"][key];
                let n = desc["nbytes"].as_u64().unwrap() as usize / CASES.len();
                let start = desc["byte_offset"].as_u64().unwrap() as usize + n * stream;
                &PLANES[start..start + n]
            };
            let words = |key| {
                bytes(key).as_chunks::<4>().0.iter().copied().map(f32::from_le_bytes).collect::<Vec<_>>()
            };
            Self {
                fixed: words("FIX").try_into().unwrap(),
                glot: words("GLOT").try_into().unwrap(),
                prop: std::array::from_fn(|i| f64::from_le_bytes(bytes("PROP").as_chunks::<8>().0[i])),
                ctrl: words("CTRL"),
                spec: words("SPEC"),
                white: words("WHITE"),
            }
        }

        fn row(&self, i: usize) -> &[f32] {
            let start = i.min(self.ctrl.len() / CTRL - 1) * CTRL;
            &self.ctrl[start..start + CTRL]
        }

        fn packet(&self, sample: usize, n: usize, dst: &mut [f32]) {
            let (start, end) = (sample * 2, (sample + n) * 2);
            let mut pos = 0;
            for i in start / HOP..=end.div_ceil(HOP) {
                dst[pos..pos + CTRL].copy_from_slice(self.row(i));
                pos += CTRL;
            }
            let spec = &self.spec[start / SPEC_HOP * SPEC..end.div_ceil(SPEC_HOP) * SPEC];
            dst[pos..pos + spec.len()].copy_from_slice(spec);
            pos += spec.len();
            dst[pos..pos + 2 * n * WHITE].copy_from_slice(&self.white[start * WHITE..end * WHITE]);
        }
    }

    #[test]
    fn render_block_matches_batch_without_allocating() {
        assert_eq!(ut_clean_engine_size(), size_of::<Engine>());
        let mut storage = MaybeUninit::<Engine>::uninit();
        let engine = storage.as_mut_ptr();
        let mut packet = [0.; 3 * CTRL + 3 * SPEC + BLOCK * 2 * WHITE];
        let mut abi = Manifest::parse(ABI).unwrap();
        let mut reference = vec![0.; abi.samples()];
        let mut pcm = [0.; BLOCK];
        let mut tele = [f32::NAN; TELEMETRY];
        for (i, (k, _)) in CASES.into_iter().enumerate() {
            let input = Input::read(i);
            for (version, h, zero) in [(1, 0., false), (2, 0.2, true)] {
                abi.physics_version = if version == 1 { PhysicsVersion::V1 } else { PhysicsVersion::V2 };
                abi.site_hysteresis = h;
                abi.zero_mid_notches = zero;
                let planes = abi.bind(PLANES).unwrap();
                planes.render(i, Precision::F32, &mut reference).unwrap();
                let phi = 0.41 + i as f32 * 0.08;
                BYTES.set(Some(0));
                let status = unsafe {
                    if version == 1 {
                        ut_clean_init(
                            engine, &fixture_body(k, phi), &input.glot, &input.prop,
                            version, h, zero as u32,
                        )
                    } else {
                        ut_clean_init_packed(
                            engine, &input.fixed, &input.glot, &input.prop, phi,
                            version, h, zero as u32,
                        )
                    }
                };
                let mut core_alloc_bytes = BYTES.replace(None).unwrap();
                assert_eq!(status, 0);
                let mut max_abs_diff = 0_f64;
                for (block, chunk) in reference.chunks(BLOCK).enumerate() {
                    let pos = block * BLOCK;
                    let n = chunk.len();
                    input.packet(pos, n, &mut packet);
                    BYTES.set(Some(0));
                    let status = unsafe {
                        ut_clean_render_block(engine, packet.as_ptr(), pcm.as_mut_ptr(), n, &mut tele)
                    };
                    core_alloc_bytes += BYTES.replace(None).unwrap();
                    assert_eq!(status, 0, "block {block}");
                    for (&actual, &expected) in pcm.iter().zip(chunk) {
                        max_abs_diff = max_abs_diff.max((actual as f64 - expected).abs());
                        assert_eq!(actual, expected as f32);
                    }
                    let t = 2 * (pos + n) - 1;
                    let (a, b) = (input.row(t / HOP), input.row(t / HOP + 1));
                    let at = |j: usize| a[j] + (b[j] - a[j]) * ((t % HOP) as f32 / HOP as f32);
                    assert_eq!(tele[..36], std::array::from_fn::<_, 36, _>(at));
                    assert!(tele[36].is_finite() && tele[36] >= 0.);
                    assert_eq!(tele[37..41], [at(112), k, phi, 1.]);
                    assert_eq!(tele[41..], [0.; 7]);
                }
                println!("stream={i} v{version} block=128 max_abs_diff={max_abs_diff:.9e} f32_diff=0 core_alloc_bytes={core_alloc_bytes}");
                assert!(max_abs_diff < 1e-6);
                assert_eq!(core_alloc_bytes, 0);

                // A reset, a null telemetry buffer, and non-aligned packet boundaries.
                BYTES.set(Some(0));
                unsafe { ut_clean_reset(engine) };
                assert_eq!(BYTES.replace(None).unwrap(), 0);
                let mut pos = 0;
                for chunk in reference.chunks(97) {
                    input.packet(pos, chunk.len(), &mut packet);
                    let status = unsafe {
                        ut_clean_render_block(engine, packet.as_ptr(), pcm.as_mut_ptr(), chunk.len(), null_mut())
                    };
                    assert_eq!(status, 0);
                    assert!(pcm.iter().zip(chunk).all(|(&y, &r)| y == r as f32));
                    pos += chunk.len();
                }
            }
        }
    }

    #[test]
    fn zero_notches_matches_explicit_body_mask() {
        let mut abi = Manifest::parse(ABI).unwrap();
        let json: serde_json::Value = serde_json::from_str(ABI).unwrap();
        let fix = json["planes"]["FIX"]["byte_offset"].as_u64().unwrap() as usize;
        let mut bytes = PLANES.to_vec();
        for (start, len) in [(264 + 85, 1), (440 + 85, 1), (1144, 36)] {
            bytes[fix + 4 * start..fix + 4 * (start + len)].fill(0);
        }
        let mut actual = vec![0.; abi.samples()];
        let mut masked = actual.clone();
        let mut original = actual.clone();
        for precision in [Precision::F32, Precision::F64] {
            abi.zero_mid_notches = false;
            abi.bind(PLANES).unwrap().render(0, precision, &mut original).unwrap();
            abi.bind(&bytes).unwrap().render(0, precision, &mut masked).unwrap();
            abi.zero_mid_notches = true;
            abi.bind(PLANES).unwrap().render(0, precision, &mut actual).unwrap();
            assert_eq!(actual, masked);
            assert_ne!(actual, original);
        }
    }

    #[test]
    fn reject_bad_static_and_block_inputs() {
        let mut storage = MaybeUninit::<Engine>::uninit();
        let engine = storage.as_mut_ptr();
        let mut data = Input::read(0);
        let mut body = fixture_body(data.glot[22], 0.47);
        body[6] = 1.3;
        let init = |b: &[f32; BODY], d: &Input, h| unsafe {
            ut_clean_init(engine, b, &d.glot, &d.prop, 1, h, 0)
        };
        assert_eq!(init(&body, &data, 0.), 0);
        for h in [f32::NAN, -0.001, 0.5] {
            assert!(init(&body, &data, h) < 0);
        }
        for (j, bad) in [(2, 0.9), (1, f32::NAN), (6, 1.81), (3, -1.)] {
            let mut b = body;
            b[j] = bad;
            assert!(init(&b, &data, 0.) < 0);
        }
        data.glot[5] = 0.99;
        assert!(init(&body, &data, 0.) < 0);
        data.glot[5] = 0.92;
        data.prop[0] = f64::NAN;
        assert!(init(&body, &data, 0.) < 0);
        let mut packet = [0.; 2 * CTRL + SPEC + 2 * WHITE];
        data.packet(0, 1, &mut packet);
        let mut pcm = [0.];
        let mut tele = [0.; TELEMETRY];
        unsafe {
            assert_eq!(ut_clean_render_block(engine, packet.as_ptr(), pcm.as_mut_ptr(), 1, &mut tele), 0);
            assert_eq!(tele[39..41], [0.47, 1.3]);
            for (j, bad) in [(113, 0.), (2 * CTRL + 11, 3.), (packet.len() - 1, f32::NAN)] {
                data.packet(0, 1, &mut packet);
                packet[j] = bad;
                assert!(ut_clean_render_block(engine, packet.as_ptr(), pcm.as_mut_ptr(), 1, null_mut()) < 0);
            }
        }
    }
}

#[test]
fn smooth_jet_bank_zero_allocation() {
    use rust_ut_clean::contract::SPEC;
    let mut json: serde_json::Value = serde_json::from_str(ABI).unwrap();
    json["physics_version"] = "v3_smooth".into();
    let abi = Manifest::parse(&json.to_string()).unwrap();
    let offset = |name: &str| json["planes"][name]["byte_offset"].as_u64().unwrap() as usize;
    let mut data = PLANES.to_vec();
    let mut pcm = vec![0.; abi.samples()];
    let mut quiet = pcm.clone();
    // Keep the fixture's flow and excitation. Drive both smooth jet zones
    // without discrete site indices and verify active output differs from idle.
    for mode in [Precision::F32, Precision::F64] {
        for active in [0., 1.] {
            for row in data[offset("SPEC")..offset("WHITE")].chunks_exact_mut(SPEC * 4) {
                row[3 * 4..].fill(0);
                for (i, value) in [(12, 1_f32), (13, 0.46), (14, 1200.), (17, 0.23),
                                   (18, active), (19, 0.0002), (20, 0.0003), (21, 1.)] {
                    row[i * 4..(i + 1) * 4].copy_from_slice(&value.to_le_bytes());
                }
            }
            let planes = abi.bind(&data).unwrap();
            BYTES.set(Some(0));
            let result = planes.render(0, mode, &mut pcm);
            let bytes = BYTES.replace(None).unwrap();
            result.unwrap();
            assert_eq!(bytes, 0);
            assert!(pcm.iter().all(|v| v.is_finite() && v.abs() <= 1.));
            if active > 0. {
                assert!(pcm.iter().zip(&quiet).any(|(a, b)| (a - b).abs() > 0.001));
                println!("v3_smooth {mode:?} core_alloc_bytes={bytes}");
            } else {
                quiet.copy_from_slice(&pcm);
            }
        }
    }
}
