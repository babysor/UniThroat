<div align="center">

[English](../README.md) · **简体中文** · [日本語](README_JA.md)
&nbsp;&nbsp;|&nbsp;&nbsp;
[在线 3D Studio](https://babysor.github.io/UniversalThroat/) · [1.0 发版说明](RELEASE_NOTES_v1.0.md) · [快速开始](#quick-start) · [生态集成](#integrations) · [架构与基准](#architecture)

<br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4">
  <img src="banner.jpg" alt="Universal Throat — 点击播放宣传片（请打开声音）" width="100%" />
</a>

<h3>Universal Throat — 可演奏的 3D 物理声道</h3>

基于 **Rust · WASM SIMD128 · WebGPU** 的实时物理声道引擎 —— **100% 离线**、**音频线程 0 堆分配**、零录音采样。

[![在线体验 3D Studio](https://img.shields.io/badge/在线体验_3D_Studio-零安装直玩-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![观看演示片](https://img.shields.io/badge/观看演示片-请打开声音-C4452D?style=for-the-badge&logo=youtube&logoColor=white)](https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4)
&nbsp;
[![下载预编译 CLI v2.0.2](https://img.shields.io/badge/下载预编译_CLI-v2.0.2-181715?style=for-the-badge&logo=rust&logoColor=white)](https://github.com/babysor/UniversalThroat/releases/latest)

<sub>
直达在线体验：
<a href="https://babysor.github.io/UniversalThroat/?mode=en-v1&amp;lang=zh"><strong>EN v1 纯物理引擎 (NEW)</strong></a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=speak">朗读与 5 秒克隆</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=sing">演奏人声 (67 B)</a> ·
<a href="https://babysor.github.io/UniversalThroat/?duet=newyear&amp;lang=zh">2027 猫×狗拜年合唱</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=bestiary">8 种动物与猫狗品种</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=beatbox">纯物理口技</a>
&nbsp;·&nbsp;
<a href="https://github.com/babysor/UniversalThroat/stargazers"><img src="https://img.shields.io/github/stars/babysor/UniversalThroat?style=flat&amp;color=D97706&amp;label=%E2%98%85%20Star" alt="GitHub Stars" align="absmiddle" /></a>
<a href="https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml"><img src="https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml/badge.svg" alt="Rust Engine CI" align="absmiddle" /></a>
</sub>

</div>

---

## 为什么要模拟发声器官？

不同于依赖数 GB 神经声码器的传统 TTS，**Universal Throat** 直接用确定性的 **96–192 kHz 分支交错网格 FDTD 气道** 实时求解肺部、动态拉链声门 / 鸣禽双声道鸣管、软组织壁、侧腔、舌头、下颌与双唇：

- **NEW — EN v1 纯物理 Route A 推理套件（`?mode=en-v1` · [Release Notes 1.0](RELEASE_NOTES_v1.0.md)）**：完整零声码器英文 TTS（`c1_prosody.onnx` 12 MB + `c2_renderer.onnx` 28 MB）、**3 秒零样本物理声音克隆**（`mel_enroll.onnx` 5.1 MB → `18 KB` 便携 `VoiceAssetCard`）、**语音反演物理模仿**（`b2_stft_analyzer.onnx` 14 MB）与 **78 维实时物理器官实验室**，驱动 `159 KB` 零分配 Rust/WASM 64 kHz FDTD 声道，MIT 开源权重已内置在 [`weights/`](../weights/)、[`engine/`](../engine/) 与 [`brain/`](../brain/)。
- **多语种离线 Studio**：默认纯物理 V7 英文（~12 MB 按需加载，`0.42%` held16 WER），内置离线**中文**、**日文**、任意 **IPA** 以及 5 秒本地 WebGPU 物理克隆（`~700 B .voice.json`，录音棚 Top-1 ID `97.2%`）。
- **67 字节可演奏人声**：演唱中实时按住 `M`（闭唇哼唱）/ `O`（拢唇）/ `X`（闭唇闭鼻），确定性重演并导出三声部合唱 WAV（示例：[`Atlas-Hum.json`](examples/Atlas-Hum.json)）。
- **超越人声 & 面向 Agent**：纯物理 FDTD 口技、**8 种生灵 / 15 种主流猫狗品种**、**15 秒内手机视频上传自动裁剪克隆**（支持多样本融合如呼噜+喵叫、离线声道 X 光解码与同嗓安全回话）、**26 种可组合 [开放宠物行为声学图谱](pet-ethogram.md)**（看鸟 `ekekek`、边呼噜边撒娇、二哈顶嘴、邀玩打喷嚏、吐舌喘气、双鸣管对唱）、**浏览器双引擎实时猫 × 狗合唱与对话**（[`?duet=jingle`](https://babysor.github.io/UniversalThroat/?duet=jingle&lang=zh)），以及 **[Agent 跨物种物理喉咙 RFC (#1049)](https://github.com/babysor/UniversalThroat/issues/1049)**。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniversalThroat/">
        <img src="assets/demo-ct-airway.gif" alt="实时 3D CT 透明声道与 FDTD 气流粒子仿真" width="100%" />
      </a>
      <sub><strong>实时 3D CT 透明声道与气流仿真</strong> — 真实舌肌运动与流体粒子</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniversalThroat/">
        <img src="assets/demo-13-parts.gif" alt="13 层耦合解剖结构、实时肌肉 EMG 与声学遥测" width="100%" />
      </a>
      <sub><strong>13 层耦合器官与实时遥测</strong> — 梨状窝、会厌谷与实时 F0 / F1 / F2</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-zh.mp4">
        <img src="assets/demo-cat-clone-zh.jpg" alt="作者自家猫 0.7 秒实录物理克隆演示：原声快速 A/B 对比相似度 → 打招呼与撒娇表达 → 唱《欢乐颂》（点击播放 8 秒有声演示）" width="100%" />
      </a>
      <sub><strong>作者自家猫 · 0.7 秒物理喉咙克隆实测（点击播放 8 秒有声视频）</strong> — 真猫原声 → 快速 A/B 相似度对比 → 同一声道打招呼 / 撒娇 → 唱《欢乐颂》，100% 浏览器纯物理驱动 · <a href="https://babysor.github.io/UniversalThroat/?mode=bestiary&amp;lang=zh">上传 15 秒内主子视频试试 ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-zh.mp4">
        <img src="assets/demo-cat-dog-duet-zh.jpg" alt="猫狗物理喉咙双声部合唱《铃儿响叮当》：猫声道克隆 + 犬声道克隆 → 纯物理 FDTD 鼓点双声部合唱（点击播放 12 秒有声视频）" width="100%" />
      </a>
      <sub><strong>猫 × 狗 物理喉咙跨物种合唱（点击播放 12 秒有声视频）</strong> — 先各自物理克隆猫声道与犬声道 → 叠加纯物理 FDTD Beatbox 鼓点双声部合唱《铃儿响叮当》，全链路零录音拼接 · <a href="https://babysor.github.io/UniversalThroat/?duet=jingle&amp;lang=zh">在线体验猫狗实时合唱 / 对话 ↗</a></sub>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>
## 快速开始

> 建议加 `--depth 1` 浅克隆，跳过旧版历史大包，省约 **420 MB** 下载流量。

### 1. EN v1 纯物理 Route A 推理（TTS · 3 秒克隆 · 物理模仿）
直接编译零分配 Rust 物理引擎（`engine/`），用仓库内置 MIT ONNX 权重（`weights/`）即可本地跑通全链路：

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat
(cd engine && cargo test --release && cargo build --release --bin ut-clean)
pip install -e brain

# 预置音色朗读（en_01..en_08）、3 秒零样本克隆或语音反演物理模仿：
python -m universal_throat.infer --mode tts --text "Every sound comes from air and geometry." --voice en_01 --out tts.wav
python -m universal_throat.infer --mode clone --text "Cloned into a physical throat." --ref speaker_3s.wav --out cloned.wav
python -m universal_throat.infer --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav
```

### 2. 多语种 30 秒原生 CLI 发声（免装 Rust，预编译即用）
首次运行自动拉取并校验 SHA-256 的四端预编译二进制（Linux `x86_64`、macOS `arm64` / `x86_64`、Windows `x86_64`）：

```bash
./tools/quickstart.sh          # macOS / Linux / Git Bash -> quickstart.wav
# Windows PowerShell: .\tools\quickstart.ps1
```

也可以直接调用 `chimera-cli` 或 6 角色声音包：
```bash
cargo run --release -p chimera-cli -- render text speech "Every sound comes from air and geometry." female --conformer
cargo run --release -p chimera-cli -- render creature-call wolf howl wolf_howl --bio-cavity
python3 examples/character_voices/render_scene.py   # 6 个 ~400 B 物理角色声线 + 混音 scene_mix.wav
```

<a id="rest-api"></a>
### 3. 兼容 OpenAI 的本地 TTS API（零 GPU）

```bash
# 免克隆一键 Docker（纯 CPU，Swagger 文档位于 http://127.0.0.1:8780/docs）：
docker run -p 8780:8780 ghcr.io/babysor/universal-throat:latest
# 或在本地仓库启动：
./tools/quickstart.sh --serve
# 或一条命令通过 Docker Compose 拉起 Open WebUI（http://localhost:3000）：
docker compose -f tools/docker/docker-compose.openwebui.yml up --build
```

```bash
# 中文 TTS
curl -X POST http://127.0.0.1:8780/v1/audio/speech \
  -H "Content-Type: application/json" \
  -d '{"input":"每一个声音，都来自空气与几何。","voice":"zh_qinghe","emotion":"happy","emotion_intensity":1.0}' \
  --output speech_zh.wav

# Node 18+ / Bun 零依赖调用示例（见 examples/node-tts/）
node examples/node-tts/speech.mjs "Every sound comes from air and geometry." --voice nova --output speech.wav
```

<a id="integrations"></a>
### 4. 生态集成与本地开发

| 集成 / 目标 | 命令或指南 |
| :--- | :--- |
| **零依赖 MCP Server** *（Claude Code / Cursor / Codex / Antigravity）* | `node tools/mcp-server/server.mjs` · [docs/mcp.md](mcp.md) · [Agent 跨物种 RFC #1049](https://github.com/babysor/UniversalThroat/issues/1049) |
| **ComfyUI 自定义节点** *（0 MB 显存，零额外 pip 依赖）* | `cd ComfyUI/custom_nodes && git clone --depth 1 https://github.com/babysor/UniversalThroat.git` · [docs/comfyui.md](comfyui.md) |
| **Open WebUI &amp; SillyTavern** | [docs/open-webui.md](open-webui.md) · [docs/sillytavern.md](sillytavern.md) · [6 角色声线包](../examples/character_voices/README.md) |
| **AI Agent 语音 Skill** *（Claude Code / Cursor / Codex）* | `npx skills add .` *（或 `npx skills add babysor/UniversalThroat`）* |
| **批量 NPC 配音包** | `python3 examples/batch_npc_voices.py` |
| **DAW 乐器插件** *（CLAP / VST3 / AU）* | `cargo build --profile plugin -p chimera-plugin` |
| **本地 3D Studio** *（完整版 + EN v1 独立版）* | `cd web && npm install && npm run dev` *（含 `EN v1` 标签）* · `npm run studio` *（EN v1 独立页）* |

<details>
<summary><strong>展开全部 REST API 端点与声音克隆命令</strong></summary>

<br />

| 端点 | 说明 |
| :--- | :--- |
| `GET /health` | 引擎、Conformer 与声音克隆后端状态 |
| `GET /v1/voices` | 基础体型、6 英文 / 5 中文 / 4 日文预设、6 角色声线与自定义克隆 |
| `POST /v1/audio/speech` | OpenAI 兼容 TTS（`EN`/`ZH`/`JA`/`IPA`、5 情绪、`.voice.json`、`wav`/`mp3`/`ogg`/`flac`） |
| `POST /v1/voices/clone` | 2–15 秒音频反演为 `~700 B` `.voice.json` 并注册 `voice_id` |
| `POST /v1/audio/sing` | 歌词 + MIDI `[note, beats]` 物理歌唱合成 |
| `POST /v1/audio/beatbox` | 预设或自定义步进纯物理口技 |
| `POST /v1/audio/creature` | 跨物种发声（`songbird`、`seal`、`alligator`、`elephant`、`wolf`、`cat`、`elk`、`frog`） |

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone -F "file=@reference.wav" -F "mode=fast" -F "name=my_voice"
cargo run --release -p chimera-cli -- diagnose
cargo run --release -p chimera --example bench
```

</details>

---

<a id="architecture"></a>
## 系统架构与核心基准

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-zh-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/architecture-zh-light.svg" />
  <img alt="Universal Throat 端到端系统架构图：控制前端、96-192 kHz FDTD 物理核心与 WebGPU 声学腔体、浏览器/DAW/API 交互表面" src="assets/architecture-zh-light.svg" width="100%" />
</picture>

| 维度 | 实测指标 | 验证方式 |
| :--- | :--- | :--- |
| **纯物理 V7 英文（浏览器默认）** | `0 B` 神经后处理 · **0.42%** held16 WER · **~12 MB** 按需加载 | `cargo test --release -p chimera --test v7_unified` |
| **口语质量（`CHCV0008` / Seed-TTS-Eval EN）** | **`UTMOSv2 3.693`**（80 句）· **2.09% norm WER**（1,088 句）· **16–0–0** CJK 盲测全胜 | 训练全程 `0.00` MOS/UTMOS 损失 |
| **5 秒物理声音克隆（`~700 B .voice.json`）** | 录音棚 **97.2%** Top-1 ID（`0.8103` WavLM-SV，性别 `100%`） | 100% 浏览器端 WebGPU / CPU |
| **实时引擎契约** | 音频线程 **0 B** 堆分配 · **16–96 kHz** 零 NaN · 单核 **~35%**（`96 kHz`） | `core_alloc`、`realtime`、`the_voice_holds` |

👉 深度工程复盘：**[无神经声码器：我们如何在 Rust 中模拟 3D 物理声道](engineering-no-vocoder-fdtd.md)**

<details>
<summary><strong>展开完整基准表、13 层物理声道管线与仓库目录</strong></summary>

<br />

### 详细评测（48 kHz 生产 Rust 管线，`0.00` MOS/UTMOS 训练损失）

| 测试集 | 指标 | 实测结果 | 备注 |
| :--- | :--- | :---: | :--- |
| **80 句英文（`sentences.tsv`）** | `UTMOSv2`（ALL80 / F40 / M40 / Held） | **3.6928 / 3.7029 / 3.6827 / 3.6472** | `UTMOST 4.1868` · `WER 1.66%` |
| **40 句未见表现力（`expr40`）** | `UTMOSv2` / WER | **3.6390** / **0.62%** | 未见表现力句子 |
| **官方 `Seed-TTS-Eval EN`（1,088 句）** | `whisper-large-v3` Mean / Corpus / Norm WER | **2.413% / 2.397% / 2.091%** | `UTMOSv2 3.6357` · **81.43%** 完全匹配 |
| **6 个录音棚克隆预设（`PRE6`）** | `UTMOSv2` / `UTMOST`（`DEV6` · `VAL12`） | **3.5477 / 3.8733** · **3.5315 / 3.8675** | `ML / MF / MH / FI / FA / FC` |
| **中文 &amp; 日文（`CHCL0003` LoRA）** | 盲测对比 Plan A · SHEET | 中文 **8–0–0**（`1.30%` CER，`4.061`）· 日文 **8–0–0**（`4.109`） | 英文输出 100% 比特级一致 |
| **物理声音克隆（未见句）** | Top-1 ID / `WavLM-SV` / 性别 | 录音棚 **97.2% / 0.810** · 干净 **50.0% / 0.767** · 真实畸变 **40.0% / 0.724** | 性别 `100%` · 已验 EN→ZH 跨语种 |
| **CSD 50 首唱歌（纯 FDTD）** | 综合距离（↓） | **0.557** *（0 漏音）* | 腔体完全旁路 |

### 13 层 CGS 物理声道核心
直接基于 CGS 流体力学（$\rho = 1.14\times 10^{-3}\,\text{g/cm}^3$, $c = 35\,000\,\text{cm/s}$, $\mu = 1.86\times 10^{-4}\,\text{P}$）实时求解：Birkholz–Titze 动态拉链声门、$Re^2$ 基频同步射流吸气噪声、带 Borda–Carnot 非线性损耗的分支交错网格 FDTD、Ishizaka–Flanagan 柔性管壁与 RC 黏热损耗、650 Hz 咽部黏膜谐振器、Kolmogorov 湍流与门齿擦音声源、开放鼻腔、双侧梨状窝、会厌谷、蝶窦以及 3D 有限头部障板辐射。

### 仓库目录
- `engine/` — **EN v1 纯物理 Route A** 独立 Rust FDTD 声道引擎（`rust_ut_clean` / `ut-clean` CLI 与 `159 KB` 零分配 WASM ABI）
- `brain/` — 纯净推理 Python 包（`universal_throat`：PyTorch 前向参考架构、78 维 `physics_contract`、`VoiceAssetCard` 读写与 ONNX Runtime CLI）
- `weights/` — MIT 开源 FP16 ONNX 权重（`c1_prosody.onnx`、`c2_renderer.onnx`、`b2_stft_analyzer.onnx`、`mel_enroll.onnx`）、`models.json` 与 8 组预置英文声道卡
- `crates/chimera/` — 零分配 Rust FDTD 声道核心、纯物理 V7 Unified、G2P/韵律与 8 物种生物声学
- `crates/chimera-wasm/` — 供 Web Worker 与 AudioWorklet 调用的 WASM SIMD128 C-ABI 桥接层
- `crates/chimera-cli/` — 原生离线渲染器、守护进程与声学诊断工具
- `crates/chimera-plugin/` — 跨平台 CLAP / VST3 / AU DAW 插件
- `web/` — 三语（`中文 / EN / 日本語`）React 3D Studio、WebGPU 着色器、按需加载 `.gz` 资产与测试套件
- `tools/` — OpenAI 兼容 FastAPI 服务（`tools/api-server/`）、ComfyUI 节点（`tools/comfyui/`）、Docker Compose（`tools/docker/`）与声音克隆工具
- `examples/` — 6 角色 `.voice.json` 包、Node/Bun 示例与批量 NPC 合成脚本
- `docs/` — 多语种文档、生态集成指南与工程深潜

</details>

---

## 社区、v1 归档与开源协议

- **参与共建**：**[Agent 跨物种喉咙共创 (#1049)](https://github.com/babysor/UniversalThroat/issues/1049)** · **[新手入门与路线图 (#1045)](https://github.com/babysor/UniversalThroat/issues/1045)** · **[Good First Issues](https://github.com/babysor/UniversalThroat/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)** · **[作品墙 (#1044)](https://github.com/babysor/UniversalThroat/issues/1044)** · **[第 9 物种投票 (#1039)](https://github.com/babysor/UniversalThroat/issues/1039)**
- **找回 2021 年旧版 PyTorch MockingBird (v1)**：完整代码保留在 [`v1-legacy`](https://github.com/babysor/UniversalThroat/tree/v1-legacy) 分支：`git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git`。
- **致谢**：特别感谢 **[CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)**（Jameson Hodge）在物理声道建模方向带来的开源基础与灵感。
- **协议**：源代码采用 **[MIT License](../LICENSE)**（零受版权保护音频）。第三方许可：[CMUdict](../web/public/data/CMUDICT-LICENSE.txt) · [Mandarin Pinyin](../web/public/data/MANDARIN-PINYIN-LICENSE.txt) · [OpenJTalk Dic](../web/public/data/OPENJTALK-DIC-LICENSE.txt) · [UD NLP](../web/public/data/NLP-UD-LICENSE.txt) · [BodyParts3D CT](../web/public/models/ATTRIBUTION.md)。
