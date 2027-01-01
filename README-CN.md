<div align="center">

# Universal Throat — EN v1

**零神经声码器 · 100% 本地纯物理 3D 声道语音合成（MIT 开源，完整推理代码 + ONNX 权重 + 浏览器 3D Studio）**

[![在线体验 3D Studio](https://img.shields.io/badge/在线体验_3D_Studio-零安装直玩-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![1.0 发版说明 & 视频分镜](https://img.shields.io/badge/Release_Notes-1.0-C4452D?style=for-the-badge)](docs/RELEASE_NOTES_v1.0.md)
&nbsp;
[![完整中文文档](https://img.shields.io/badge/完整中文文档-README__ZH.md-3A5BC7?style=for-the-badge)](docs/README_ZH.md)
&nbsp;
[![GitHub Stars](https://img.shields.io/github/stars/babysor/UniversalThroat?style=for-the-badge&color=D97706&label=%E2%98%85%20Star)](https://github.com/babysor/UniversalThroat/stargazers)

</div>

---

> [!TIP]
> **从旧版 `MockingBird` 跳转过来？**
> - **体验全新纯物理 EN v1（推荐）**：打开 **[3D Throat Studio](https://babysor.github.io/UniversalThroat/)**，或阅读 **[完整中文文档](docs/README_ZH.md)** 与 **[Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md)**。
> - **找回历史版本**：2021 年 PyTorch MockingBird 保留在 `v1-legacy` 分支（`git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git`），早期多物种 Chimera 实验版归档在 `v2-legacy` 标签。

## 1 分钟本地跑通纯物理 EN v1

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat

# 1. 编译纯物理 Rust FDTD 声道引擎（22/22 测试 + 原生 ut-clean CLI）
(cd engine && cargo test --release -- --test-threads=1 && cargo build --release --bin ut-clean)

# 2. 安装纯净推理 Python 包，跑通 TTS / 3 秒克隆 / 物理模仿
pip install -e brain
python -m universal_throat.infer --mode tts --text "Every sound here comes from simulated airflow in a physical vocal tract." --voice en_01 --out tts.wav
python -m universal_throat.infer --mode clone --text "Cloned into an eighteen kilobyte physical throat card." --ref speaker_3s.wav --out cloned.wav
python -m universal_throat.infer --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav

# 3. 启动浏览器 3D 物理喉咙工作台（自动加载 weights/ 下 4 个 ONNX 权重）
(cd web && npm install && npm run dev)
```

👉 **[完整中文主页](docs/README_ZH.md)** · **[Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md)** · **[English](README.md)** · **[日本語](docs/README_JA.md)**
