use rust_ut_clean::{Manifest, Precision};
use serde_json::{json, Value};

const ABI: &str = include_str!("fixtures/abi.json");
const PLANES: &[u8] = include_bytes!("fixtures/planes.bin");

fn descriptor() -> Value {
    serde_json::from_str(ABI).unwrap()
}

fn offset(name: &str) -> usize {
    descriptor()["planes"][name]["byte_offset"]
        .as_u64()
        .unwrap() as usize
}

#[test]
fn incompatible_contract() {
    for (path, bad) in [
        ("/version", json!("ut_clean.route_a.2")),
        ("/disable_cavity", json!(false)),
        ("/tick_hz", json!(48000)),
        ("/control_hz", json!(100)),
        ("/sample_rate", json!(44100)),
        ("/hop", json!(128)),
        ("/smooth_gender", json!(false)),
        ("/mesh", json!([15, 16])),
        ("/endian", json!("big")),
        ("/post_phonation_neural_bytes", json!(1)),
        ("/export_abi/hop", json!(1)),
        ("/gain_and_limiter/spoken_level", json!(0.62)),
        ("/gain_and_limiter/spoken_level", json!(1)),
        ("/physical_bounds/prop/chest_tilt/0", json!(-0.6)),
        ("/physical_bounds/prop/hp_hz/1", json!(360.)),
        ("/planes/PROP/numpy_dtype", json!("<f4")),
        ("/planes/FIX/byte_offset", json!(0)),
        ("/planes/SPEC/nbytes", json!(8)),
        ("/planes/WHITE/shape/1", json!(28860)),
        ("/planes/GLOT/fields/k/offset", json!(21)),
        ("/field_schema/CTRL/frame_offsets/f0_hz", json!(114)),
        ("/field_schema/FIX/fields/mu/width", json!(87)),
        ("/replay_requirements/max_abs", json!(0.1)),
        ("/ticks", json!(1)),
        ("/batch", json!(0)),
        ("/batch", json!(u64::MAX)),
    ] {
        let mut abi = descriptor();
        *abi.pointer_mut(path).unwrap() = bad;
        assert!(
            Manifest::parse(&abi.to_string()).is_err(),
            "accepted {path}"
        );
    }
    assert!(Manifest::parse("not JSON").is_err());
}

#[test]
fn reject_nonfinite_and_bad_lengths() {
    let abi = Manifest::parse(ABI).unwrap();
    assert!(abi.bind(&PLANES[1..]).is_err());
    let mut bytes = PLANES.to_vec();
    bytes.push(0);
    assert!(abi.bind(&bytes).is_err());
    bytes.pop();
    for name in ["CTRL", "FIX", "GLOT", "PROP", "SPEC", "WHITE"] {
        let i = offset(name);
        for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            if name == "PROP" {
                bytes[i..i + 8].copy_from_slice(&value.to_le_bytes());
            } else {
                bytes[i..i + 4].copy_from_slice(&(value as f32).to_le_bytes());
            }
            let error = abi.bind(&bytes).unwrap_err();
            assert!(error.contains("nonfinite") && error.contains(name));
            bytes[i..i + 8].copy_from_slice(&PLANES[i..i + 8]);
        }
    }
    let planes = abi.bind(PLANES).unwrap();
    assert!(planes.render(0, Precision::F32, &mut [0.; 1]).is_err());
    assert!(planes
        .render(abi.batch(), Precision::F64, &mut vec![0.; abi.samples()])
        .is_err());
}

#[test]
fn enforce_propagation_bounds_in_every_stream() {
    let abi = Manifest::parse(ABI).unwrap();
    let mut bytes = PLANES.to_vec();
    let p = offset("PROP") + 2 * 9 * 8;
    for (word, name, lo, hi) in [
        (0, "hp_hz", 2_f64, 350_f64),
        (1, "chest_tilt", -2.3, 1.5),
        (3, "mid_hz", 250., 2000.),
    ] {
        let i = p + word * 8;
        for v in [lo, hi] {
            bytes[i..i + 8].copy_from_slice(&v.to_le_bytes());
            abi.bind(&bytes).unwrap();
        }
        for v in [lo - 1e-8, hi + 1e-8] {
            bytes[i..i + 8].copy_from_slice(&v.to_le_bytes());
            assert!(abi.bind(&bytes).unwrap_err().contains(name));
        }
        bytes[i..i + 8].copy_from_slice(&PLANES[i..i + 8]);
    }
}

#[test]
fn reject_inconsistent_anatomy_and_invalid_drives() {
    let abi = Manifest::parse(ABI).unwrap();
    let mut bytes = PLANES.to_vec();
    for (name, word, bad) in [
        ("FIX", 176, 1_f32),
        ("FIX", 1222, 1.),
        ("GLOT", 22, 1.),
        ("CTRL", 113, 0.),
        ("CTRL", 130, -1.),
        ("SPEC", 11, 3.),
        ("SPEC", 140 * 22 + 3, 0.),
        ("SPEC", 140 * 22 + 5, 36.),
    ] {
        let i = offset(name) + word * 4;
        bytes[i..i + 4].copy_from_slice(&bad.to_le_bytes());
        assert!(abi.bind(&bytes).is_err(), "accepted {name} word {word}");
        bytes[i..i + 4].copy_from_slice(&PLANES[i..i + 4]);
    }
}

#[test]
fn optional_site_and_notch_settings_preserve_wire_layout() {
    let plain = Manifest::parse(ABI).unwrap();
    assert_eq!(plain.site_hysteresis, 0.);
    assert!(!plain.zero_mid_notches);
    let mut json = descriptor();
    json["site_hysteresis"] = json!(0.2);
    json["zero_mid_notches"] = json!(true);
    let enabled = Manifest::parse(&json.to_string()).unwrap();
    assert_eq!(enabled.site_hysteresis, 0.2);
    assert!(enabled.zero_mid_notches);
    assert_eq!(enabled.nbytes(), plain.nbytes());
    enabled.bind(PLANES).unwrap();
    for value in [json!(-0.01), json!(0.5), json!("0.2"), json!(null)] {
        json["site_hysteresis"] = value;
        assert!(Manifest::parse(&json.to_string()).is_err());
    }
    json["site_hysteresis"] = json!(0.0);
    json["zero_mid_notches"] = json!(1);
    assert!(Manifest::parse(&json.to_string()).is_err());
}

#[test]
fn ragged_replay_uses_baked_spec_and_masks_only_the_tail() {
    let plain = Manifest::parse(ABI).unwrap();
    let mut value = descriptor();
    let schema: Value = serde_json::from_str(include_str!("../src/route_a.json")).unwrap();
    for key in ["physical_bounds", "kernel_receipt"] {
        value[key] = schema[key].clone();
    }
    value["site_hysteresis"] = json!(0.2);
    value["zero_mid_notches"] = json!(false);
    value["phi"] = json!([0.36, 0.48, 0.60]);
    value["motion_pole_hz"] = json!(60.0);
    value["lengths"] = json!([0, 5001, plain.samples()]);
    let ragged = Manifest::parse(&value.to_string()).unwrap();
    assert_eq!(ragged.motion_pole_hz, Some(60.0));
    assert_eq!(ragged.phi.as_deref(), Some(&[0.36, 0.48, 0.60][..]));
    let mut reference = vec![0.; plain.samples()];
    let mut actual = vec![f64::NAN; plain.samples()];
    let full = plain.bind(PLANES).unwrap();
    let short = ragged.bind(PLANES).unwrap();
    for (i, &n) in ragged.lengths().unwrap().iter().enumerate() {
        full.render(i, Precision::F32, &mut reference).unwrap();
        short.render(i, Precision::F32, &mut actual).unwrap();
        assert_eq!(actual[..n], reference[..n]);
        assert!(actual[n..].iter().all(|&x| x == 0.));
    }
    for invalid in [json!([1]), json!([0, -1, 3]), json!([1, 2, plain.samples()+1])] {
        value["lengths"] = invalid;
        assert!(Manifest::parse(&value.to_string()).is_err());
    }
}
