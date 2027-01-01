<div align="center">

[English](../README.md) · [简体中文](README_ZH.md) · **日本語**
&nbsp;&nbsp;|&nbsp;&nbsp;
[3D Studio](https://babysor.github.io/UniversalThroat/) · [リリースノート 1.0](RELEASE_NOTES_v1.0.md) · [アーキテクチャ](#architecture) · [クイックスタート](#quickstart)

<br />

# Universal Throat — EN v1

**純物理 Route A ニューラル物理声道スピーチ合成**

ニューラルボコーダーゼロ · 発声後ニューラルフィルタゼロ · オーディオスレッド確保 **0 B** · **100% ローカル &amp; MIT オープンソース**

[![3D Studio を試す](https://img.shields.io/badge/3D_Studio_を試す-インストール不要-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![Release Notes 1.0](https://img.shields.io/badge/Release_Notes-1.0-C4452D?style=for-the-badge)](RELEASE_NOTES_v1.0.md)
&nbsp;
[![GitHub Stars](https://img.shields.io/github/stars/babysor/UniversalThroat?style=for-the-badge&color=D97706&label=%E2%98%85%20Star)](https://github.com/babysor/UniversalThroat/stargazers)

</div>

---

**Universal Throat EN v1** は、軽量なニューラル運動コントローラーでリアルタイムの前向き **36 セル有限差分時間領域（FDTD）声道**を直接駆動する、**ニューラルボコーダーゼロ**の英語音声合成エンジンです。出力波形の全サンプルは、気圧・声帯振動・声道内の音響波動伝播・空力乱流・唇／鼻孔放射から物理的に計算されます。

### 主な機能（100% デバイス内完結）

- **純物理 英語 / IPA 読み上げ（Pure Physical TTS）**：8 種類のプリセット音声カード（Maya–Reid）を切り替え、**Plan Editor** で音素長・F0 ピッチ曲線を直接編集しながら 3D CT／X-Ray 声道を `64 kHz` FDTD で同期駆動。
- **3 秒ゼロショット物理音声クローン（`+ Clone Voice`）**：3〜10 秒の音声から `mel_enroll.onnx`（5.1 MB）が約 **18 KB の `VoiceAssetCard`**（元音声非保存）を生成し、物理声道で任意の英文を発話。
- **音響→物理声道ミミック（Physical Mimic）**：任意の録音を `b2_stft_analyzer.onnx`（14 MB）で **`36 cells × 200 Hz` の声道軌跡**と 78 次元解剖パラメータへ逆推定し、物理モデルのみで再合成。
- **78 次元 物理解剖ラボ（Anatomy Lab 78）**：声道長・咽頭／口腔比（`phi`）・声帯特性・鼻腔結合など 78 パラメータをリアルタイム調整。

---

<a id="architecture"></a>
## リポジトリ構成（推論専用クリーンリリース）

| ディレクトリ | 役割 | 詳細 |
| :--- | :--- | :--- |
| **[`engine/`](../engine/README.md)** | 純物理 Rust FDTD 声道ソルバー | 18+18 声道 + 22 鼻腔 + 18 気管 + 梨状陥凹・側腔。ネイティブ CLI（`ut-clean`）および `159 KB` ゼロ確保 WASM をビルド。 |
| **[`brain/`](../brain/README.md)** | 推論専用 Python パッケージ &amp; CLI | PyTorch 前向き参照モデル、78 次元 `physics_contract`、`VoiceAssetCard` I/O、ONNX Runtime CLI（`universal-throat`）。 |
| **[`weights/`](../weights/models.json)** | FP16 ONNX 重み・音声カード | `c1_prosody.onnx` (12 MB), `c2_renderer.onnx` (28 MB), `b2_stft_analyzer.onnx` (14 MB), `mel_enroll.onnx` (5.1 MB), `models.json`, 8 プリセットカード。 |
| **`web/`** | 独立 3D Throat Studio | React + Three.js + AudioWorklet WASM + ONNX Runtime Web UI。 |

---

<a id="quickstart"></a>
## クイックスタート

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat

# 1. Rust 物理エンジンのテストとビルド
(cd engine && cargo test --release -- --test-threads=1 && cargo build --release --bin ut-clean)

# 2. Python 推論 CLI（TTS / 3 秒クローン / ミミック）
pip install -e brain
python -m universal_throat.infer --mode tts --text "Every sound here comes from simulated airflow in a physical vocal tract." --voice en_01 --out tts.wav
python -m universal_throat.infer --mode clone --text "Cloned into a physical vocal tract." --ref speaker_3s.wav --out cloned.wav
python -m universal_throat.infer --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav

# 3. ローカル 3D ブラウザ Studio
(cd web && npm install && npm run dev)
```

---

## アーカイブ・ライセンス

- **旧バージョン**：以前の多言語・生物声道版は `v2-legacy` タグ、2021 年 PyTorch MockingBird は `v1-legacy` ブランチに保存されています。
- **ライセンス**：ソースコード・ONNX 重み・プリセットカード・付属デモ WAV は **[MIT License](../LICENSE)**（CMUdict は BSD 系ライセンス、Archivo は OFL 1.1、BodyParts3D CT 舌モデルは **[CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en)**）。
