# Universal Throat Brain (`universal-throat`)

Inference-only Python package, PyTorch architecture reference, acoustic feature extraction, English text/IPA frontend, `VoiceAssetCard` binary I/O, and ONNX Runtime CLI for **Universal Throat EN v1** (Pure-Physical Route A Vocal-Tract Speech Synthesis).

## Installation

```bash
pip install -e .
```

To inspect or instantiate the PyTorch reference modules (`ProsodyBrain`, `MotorRenderer`, `AcousticAnalyzer`, `MelVoiceEnroller`), install the optional `torch` extra (`torch>=2.4` for `nn.RMSNorm`):

```bash
pip install -e ".[torch]"
```

## CLI Usage

Build the native Rust FDTD engine binary first (`cd ../engine && cargo build --release --bin ut-clean`), then run:

```bash
# Preset TTS (en_01 .. en_08)
universal-throat --mode tts --text "Hello world." --voice en_01 --out out.wav

# 3-second zero-shot voice cloning
universal-throat --mode clone --text "Hello world." --ref speaker_3s.wav --out cloned.wav

# Acoustic-to-physical mimicry
universal-throat --mode mimic --in input.wav --out mimic.wav
```

## License

Code in this package is released under the MIT License. The bundled pronunciation lexicon (`universal_throat/data/cmudict.txt.gz`) is derived from the CMU Pronouncing Dictionary (see `universal_throat/data/CMUDICT-LICENSE.txt`).
