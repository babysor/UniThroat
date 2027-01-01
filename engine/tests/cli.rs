use std::{fs, path::Path, process::Command};

#[test]
fn wav_replays_manifest_in_channel_order() {
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let path =
        Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("replay-{}.wav", std::process::id()));
    let status = Command::new(env!("CARGO_BIN_EXE_rust_ut_clean"))
        .arg("--manifest")
        .arg(fixtures.join("abi.json"))
        .arg("--planes")
        .arg(fixtures.join("planes.bin"))
        .arg("--out-wav")
        .arg(&path)
        .status()
        .unwrap();
    assert!(status.success());
    let wav = fs::read(&path).unwrap();
    fs::remove_file(path).unwrap();
    let reference = include_bytes!("fixtures/pcm32.bin");
    let read = |b: &[u8], i| f32::from_le_bytes(b[i..i + 4].try_into().unwrap());
    let frames = reference.len() / (3 * 4);
    assert_eq!(&wav[0..4], b"RIFF");
    assert_eq!(&wav[4..8], &((wav.len() - 8) as u32).to_le_bytes());
    assert_eq!(&wav[8..16], b"WAVEfmt ");
    assert_eq!(&wav[20..24], &[3, 0, 3, 0]);
    assert_eq!(&wav[24..28], &48000u32.to_le_bytes());
    assert_eq!(&wav[34..36], &32u16.to_le_bytes());
    assert_eq!(&wav[38..42], b"fact");
    assert_eq!(&wav[46..50], &(frames as u32).to_le_bytes());
    assert_eq!(&wav[50..54], b"data");
    assert_eq!(&wav[54..58], &(reference.len() as u32).to_le_bytes());
    assert_eq!(wav.len(), 58 + reference.len());
    for i in 0..frames {
        for c in 0..3 {
            let actual = read(&wav, 58 + 4 * (3 * i + c));
            let expected = read(reference, 4 * (frames * c + i));
            assert!((actual - expected).abs() <= 1e-5);
        }
    }
}
