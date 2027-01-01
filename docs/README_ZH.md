<div align="center">

[English](../README.md) · **简体中文** · [日本語](README_JA.md)
&nbsp;&nbsp;|&nbsp;&nbsp;
[在线 3D Studio](https://babysor.github.io/UniversalThroat/) · [1.0 发版说明](RELEASE_NOTES_v1.0.md) · [系统架构](#architecture) · [快速开始](#quickstart)

<br />

# Universal Throat — EN v1

**纯物理 Route A 神经物理声道语音合成**

零神经声码器 · 零声后神经滤波 · 音频线程 **0 B** 堆分配 · **100% 本地离线 &amp; MIT 开源**

[![在线体验 3D Studio](https://img.shields.io/badge/在线体验_3D_Studio-零安装直玩-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![Release Notes 1.0](https://img.shields.io/badge/1.0_发版说明_%26_视频分镜-C4452D?style=for-the-badge)](RELEASE_NOTES_v1.0.md)
&nbsp;
[![GitHub Stars](https://img.shields.io/github/stars/babysor/UniversalThroat?style=for-the-badge&color=D97706&label=%E2%98%85%20Star)](https://github.com/babysor/UniversalThroat/stargazers)

</div>

---

**Universal Throat EN v1** 用轻量神经运动控制器直接驱动实时的前向 **36 格有限差分时域（FDTD）声学声道**，实现**零神经声码器、零声后神经音频合成**的人类语音生成。每一个输出音频采样，都由空气压力、声带振动、声道声波传播、气动声学湍流与因果唇/鼻辐射实时物理计算得出。

### 四大核心能力（100% 本地直跑）

- **纯物理英文 / IPA 朗读（Pure Physical TTS）**：在 8 张真实预置音色卡（Maya–Reid）间切换，直接在 **Plan Editor** 拖拽修改任意音素时长与 F0 音高曲线，左侧 3D CT / X-Ray 透明声道实时同步发声（`64 kHz` FDTD，`0 B` 音频线程堆分配）。
- **3 秒零样本物理声音克隆（`+ Clone Voice`）**：拖入或录制 3–10 秒人声 → `mel_enroll.onnx`（5.1 MB）本地提取 Slaney 80-mel、F0 统计与 4 维说话习惯，压缩为便携 **`~18 KB` `VoiceAssetCard`**（零原始录音留存），立刻用物理喉咙朗读任意新文本。
- **语音反演物理模仿（Physical Mimic）**：上传或录制任意声音 → `b2_stft_analyzer.onnx`（14 MB）将其反演为 **`36 格 × 200 Hz` 物理声道轨迹**与 78 维解剖参数，再完全由物理声道重建声音。
- **78 维实时物理器官实验室（Anatomy Lab 78）**：实时调节声道总长、咽/口比例（`phi`）、声带特性、鼻腔耦合与各共鸣腔，所调即所听。

---

<a id="architecture"></a>
## 架构总览（Pure-Physical Route A）

```text
  3s 参考音频 (32 kHz)
         │  Slaney 80-mel 50 Hz + F0 + 4 维习惯
         ▼
  MelVoiceEnroller (5.1 MB) ──► VoiceAssetCard (11,072 B + 6,976 B)
                                        │
  英文 / IPA ──► C1 Prosody Brain (12 MB, RoPE DiT JiT-CFM + APG, 4-step Euler)
                         │
                         ▼
                 C2 Motor Renderer (28 MB, 16-Token Cross-Attn DiT)
                         │  200 Hz CTRL[136] + 400 Hz SPEC[22] + 78 维解剖参数
  输入语音 ────► B2 STFT Analyzer (14 MB, Lossless STFT Conformer)
                         │
                         ▼
           Rust FDTD 物理声道 (engine/ · 159 KB WASM SIMD128)
           18+18 声道 + 22 鼻腔 + 18 气管 + 梨状窝与侧腔
           64 kHz 物理步进 → 32 kHz PCM WAV · 0 B 堆分配
```

### 纯净仓库目录

| 目录 | 职责 | 说明 |
| :--- | :--- | :--- |
| **[`engine/`](../engine/README.md)** | 纯物理 Rust FDTD 声道求解器 | 18 咽 + 18 口声道、22 格鼻腔、18 格气管、梨状窝与侧腔、平滑声门与气动声学噪声源，可编译原生 CLI（`ut-clean`）与 `159 KB` 零分配浏览器 WASM。 |
| **[`brain/`](../brain/README.md)** | 纯净推理 Python 包与 CLI | PyTorch 前向参考架构（`ProsodyBrain` / `MotorRenderer` / `AcousticAnalyzer` / `MelVoiceEnroller`）、78 维 `physics_contract`、`VoiceAssetCard` 读写与 ONNX Runtime CLI。 |
| **[`weights/`](../weights/models.json)** | FP16 ONNX 权重与音色卡 | `c1_prosody.onnx` (12 MB)、`c2_renderer.onnx` (28 MB)、`b2_stft_analyzer.onnx` (14 MB)、`mel_enroll.onnx` (5.1 MB)、`models.json` 与 8 组预置英文 `VoiceAssetCard`。 |
| **`web/`** | 独立交互式 3D Throat Studio | React + Three.js 3D CT / X-Ray 声道 + AudioWorklet WASM + ONNX Runtime Web 浏览器端完整工作台。 |
| **[`docs/`](RELEASE_NOTES_v1.0.md)** | 多语种文档与 1.0 发版说明 | [Release Notes 1.0（含新视频分镜脚本）](RELEASE_NOTES_v1.0.md) · [English](../README.md) · [日本語](README_JA.md)。 |

---

<a id="quickstart"></a>
## 快速开始

### 1. 编译与测试纯物理 Rust 引擎

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat/engine
cargo test --release -- --test-threads=1
cargo build --release --bin ut-clean
```

重新编译 `159 KB` 浏览器 WASM：

```bash
RUSTFLAGS="-C target-feature=+simd128" \
  cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/rust_ut_clean.wasm ../web/public/ut_clean_wasm.wasm
```

### 2. 安装 Python 推理大脑并运行 CLI

```bash
cd ../brain
pip install -e .

# 预置音色英文朗读（en_01..en_08）或显式 IPA
python -m universal_throat.infer --mode tts --text "Every sound here comes from simulated airflow in a physical vocal tract." --voice en_01 --out tts_en01.wav
python -m universal_throat.infer --mode tts --text "ipa: h ə l ˈoʊ | w ˈɝ l d" --voice en_02 --out hello_ipa.wav

# 3 秒零样本物理克隆
python -m universal_throat.infer --mode clone --text "This voice was distilled into an eighteen kilobyte physical throat card." --ref speaker_3s.wav --save-card ./my_voice --out cloned.wav

# 语音反演物理模仿
python -m universal_throat.infer --mode mimic --in ../web/public/ut-clean/demos/demo_f01.wav --out mimic.wav
```

### 3. 本地启动 3D 浏览器工作台（`web/`）

```bash
cd ../web
npm install
npm run dev     # 自动从 ../weights/ 挂载 ONNX 权重，本地启动 3D Studio
npm run build   # 构建生产包 -> web/dist/studio/
```

---

## 历史版本归档与开源协议

- **历史归档**：上一代多物种/多语种 Chimera 代码归档在 `v2-legacy` 标签；2021 年旧版 PyTorch MockingBird 完整保留在 `v1-legacy` 分支。
- **协议**：`engine/`、`brain/`、`web/src/` 源代码、ONNX 权重、预置声道卡与示例 WAV 均采用 **[MIT License](../LICENSE)**；CMUdict 遵循其 BSD 协议，Archivo 字体遵循 OFL 1.1，BodyParts3D 3D 舌肌 CT 模型遵循 **[CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en)**（见 [ATTRIBUTION.md](../web/public/models/ATTRIBUTION.md)）。
