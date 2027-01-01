# Universal Throat — Release Notes 1.0 (`EN v1` Pure-Physical Route A)

> **版本定位 / Scope:** 基于独立纯净发布分支 `release/en-v1-public`（`6632aed`）全面重构 `main` 与 Web GUI，彻底清理全部历史冗余引擎、187 MB 旧模型资产与未用界面（旧版多物种/多语种代码归档在 `v2-legacy` 标签，2021 MockingBird 保留在 `v1-legacy` 分支）。
> 本文件同时作为 **1.0 正式发版说明** 与 **新宣传片 / 产品演示视频的拍摄分镜与数据依据**。

---

## 一句话核心（Video Hook）

- **中文**：**零神经声码器、零录音拼接——你听到的每一个音频采样，都是 3D 物理喉咙里的空气压力、声带振动与声波传播实时算出来的。** 100% 本地离线、MIT 开源：3 秒克隆声线成 18 KB 声道资产卡、实时拖拽 78 维解剖参数、还能反向把任何录音拆解成 200 Hz 物理声道运动。
- **English**: **Zero neural vocoder. Zero audio collage.** Every single sample is solved physically from air pressure, vocal-fold oscillation, and 36-cell FDTD wave propagation in Rust/WASM — 100% local &amp; MIT open source, with **3-second zero-shot cloning (`18 KB` voice cards)**, **acoustic-to-physical mimic**, and a live **78-D Physical Anatomy Lab**.

---

## 1. 1.0 核心架构与亮点（Pure-Physical Route A）

### 1.1 端到端纯物理发声管线（0 B 神经声码器 / 0 B 声后神经滤波）

```text
  3s Reference Audio (32 kHz)
              │  Slaney 80-mel 50 Hz + F0 + 4-D habits
              ▼
   MelVoiceEnroller (5.1 MB) ──► VoiceAssetCard (11,072 B + 6,976 B)
                                        │
  English / IPA ──► C1 Prosody Brain (12 MB, RoPE DiT JiT-CFM + APG, 4-step Euler)
                         │
                         ▼
                    C2 Motor Renderer (28 MB, 16-Token Cross-Attn DiT)
                         │  200 Hz CTRL[136] + 400 Hz SPEC[22] + 78-D Anatomy
  Input Speech ───► B2 STFT Analyzer (14 MB, Lossless STFT Conformer)
                         │
                         ▼
              Rust FDTD Vocal Tract (engine/ · 159 KB WASM SIMD128)
              18+18 Tract + 22 Nasal + 18 Trachea + Piriform & Side Cavities
              64 kHz Tick → 32 kHz PCM WAV · 0 B audio-thread heap allocation
```

### 1.2 四大核心交互能力（浏览器零安装直跑）

| 模块 | 录屏可见效果 | 实测底层数据 |
| :--- | :--- | :--- |
| **1. Pure Physical TTS（纯物理英文 / IPA 朗读）** | 输入任意英文或显式 `ipa:`，在 **8 张预置真实音色卡**（Maya / Arthur / Clara / Owen / Iris / Leo / Elena / Reid）间一键切换，在 **Plan Editor** 直接拖拽每个音素的时长和 F0 曲线，左侧 **3D CT / X-Ray 透明声道**实时同步运动。 | `c1_prosody.onnx` (12 MB) + `c2_renderer.onnx` (28 MB) + `ut_clean_wasm.wasm` (159 KB)；`64 kHz` FDTD；音频线程 **0 B 堆分配** |
| **2. 3 秒零样本物理克隆（`+ Clone Voice`）** | 点击音色网格里的 **`+ Clone Voice`**，拖入 3–10 秒音频或对着麦克风录一句 → 浏览器本地提取 Slaney 80-mel、F0 统计与 4 维说话习惯 → 立刻生成带 `Clone` 徽章的新音色卡，并用物理喉咙朗读任意新台词。 | `mel_enroll.onnx` (5.1 MB)；导出便携二进制 `VoiceAssetCard`（`11,072 B` + `6,976 B` ≈ **18 KB**，零原声存储） |
| **3. Physical Mimic（语音反演物理喉咙）** | 切到顶部 **`Physical Mimic`** Tab，点击内置 3 条快速样本（Female · calm / Male · warm / Female · bright）或对着麦说话 → 反演生成 **`36 cells × 200 Hz` 声道轨迹热力图**与 78 维解剖参数，再完全由物理声道重建语音。 | `b2_stft_analyzer.onnx` (14 MB)；200 Hz 运动轨迹 + 78 维 `profile_u` |
| **4. 78 维物理器官实验室（`Anatomy Lab · 78`）** | 点击右上角 **`Anatomy Lab 78`**，在 TTS 或 Mimic 模式下实时拖拽声道尺寸、咽/口比例（`phi`）、声带参数、鼻腔与共鸣腔，并可一键开启 **X-Ray 蓝图**与 **13 解剖部位标注**。 | **78 维**连续规范化解剖参数 `profile_u ∈ [0, 1]^78`（映射 BODY[49] / GLOT[25] / PROP[9]） |

### 1.3 极致瘦身后的仓库结构（只留纯推理 + 干净 GUI）

- **`engine/`**：独立纯物理 Rust FDTD 求解器（仅 `serde_json` 单依赖，22/22 release 测试通过，支持原生 `ut-clean` CLI 与 `159 KB` WASM SIMD128）。
- **`brain/`**：推理专用 Python 包 `universal_throat`（PyTorch 前向参考定义 + `physics_contract` + `VoiceAssetCard` I/O + ONNX Runtime CLI）。
- **`weights/`**：4 个 FP16 存储的 ONNX 权重（总计 **~58 MB**）+ `models.json` + 8 组预置 `VoiceAssetCard`。
- **`web/`**：极简双 Tab 暗黑 3D CT Throat Studio（`Pure Physical TTS` + `Physical Mimic` + `Anatomy Lab 78` + `+ Clone Voice`，彻底移除所有旧版冗余代码与 187 MB 旧资产）。

---

## 2. 新宣传视频拍摄分镜与旁白脚本

### 方案 A：60 秒主发布片（《零声码器：我们开源了一只 3D 物理喉咙》）

| 时间 | 画面 / 录屏操作 | 视觉锚点 | 建议旁白 / 字幕（中 / EN） |
| :--- | :--- | :--- | :--- |
| **0:00–0:08** | 全屏打开 Throat Studio（**3D CT 模式**），点击 **Speak** 播放 Maya 默认句，镜头慢旋展示透明喉咙、舌肌与唇部运动，3 秒后一键切 **X-Ray 蓝图**并点亮 **13 部位标注**。 | 右下角 `FDTD 64 kHz · 0 B` + 右上角 `On device · 0 B` | **中**：你现在听到的声音，没有神经声码器，也没有录音拼接——全是浏览器里实时算出来的空气和声带振动。<br>**EN**: No neural vocoder. No audio collage. Every wave you hear is air moving through a 3D throat in your browser. |
| **0:08–0:19** | 在 **Pure Physical TTS** 下打开 **Plan Editor**，拖动某个重音音素的时长和 F0 音高点，再点 **Speak** 立刻 A/B 对比（同一句话重音和语调立变，左侧 3D 舌头/嘴唇轨迹同步变化）。 | Plan Editor 音素条拖拽 + 实时 F0 折线 | **中**：因为发声的是真实物理器官，你可以像弹乐器一样，直接改任何一个音素的时长和音高。<br>**EN**: Because it's a real physical organ, you can reshape any phoneme's timing or pitch contour directly. |
| **0:19–0:32** | 点击音色网格 **`+ Clone Voice`**，拖入 3 秒人声（或现场对着麦克风说 3 秒）→ 瞬间生成带 `Clone` 徽章的新卡片 → 输入一句新台词点 **Speak** 发声。 | `11,072 B / card` + `Enrolled ... Hz` 徽章 | **中**：给它听 3 秒人声，本地 5 MB 小模型直接把你的喉咙压缩成一张 18 KB 的声道资产卡，不存任何原声，开口就能说任意新话。<br>**EN**: Give it 3 seconds of speech. A 5 MB local model distills your throat into an 18 KB portable card—zero audio stored. |
| **0:32–0:48** | 切到 **`Physical Mimic`** Tab，点内置 Quick sample（或现场说一句）生成 **`36 cells × 200 Hz` 声道轨迹热力图** → 点开右上角 **`Anatomy Lab 78`**，现场拉动声道尺度/咽口比例/声带滑块，立刻点 **Replay**（同一句话当场变声）。 | `36 cells · 200 Hz` 热力图 + `Anatomy Lab 78` 抽屉滑块 | **中**：还能反向拆解：把任何人的说话还原成 200 Hz 肌肉运动，再打开 78 维解剖实验室，直接改造喉咙尺寸和声带。<br>**EN**: Invert any recording back into 200 Hz vocal-tract motion—then sculpt 78 anatomical parameters live. |
| **0:48–1:00** | 终端快切 3 行 CLI（`--mode tts` / `--mode clone` / `--mode mimic`）+ 架构图一闪而过 → 定格 GitHub 仓库 + 在线体验网址 + **MIT Open Source**。 | `~58 MB ONNX + 159 KB WASM · 0 B alloc · MIT` | **中**：全部 4 个模型加起来只有 58 MB，物理核 159 KB，100% 本地离线、MIT 开源，打开浏览器零安装就能试。<br>**EN**: All four models total 58 MB. 159 KB WASM physics core. 100% offline, MIT open source—try it live in your browser. |

### 方案 B：30 秒强冲击短视频版（X / 朋友圈 / 小红书 / B 站竖屏）
1. **0–5s（反常识开场）**：3D 透明喉咙开口说话 + 切 X-Ray，大字「**0 声码器 · 纯靠空气和 3D 喉咙算出来的声音**」。
2. **5–15s（3 秒克隆高潮）**：`+ Clone Voice` 录 3 秒 → 秒出 18 KB 声道卡 → 朗读新台词。
3. **15–25s（78 维实时变声）**：`Physical Mimic` 反向拆解录音 → 拉开 `Anatomy Lab 78` 直接拉声道尺寸，当场变声重放。
4. **25–30s（收尾 CTA）**：`58 MB ONNX + 159 KB WASM · MIT 开源`，放浏览器在线链接与 GitHub Star 引导。

---

## 3. 拍摄前本地素材渲染 & 录屏命令

```bash
# 1. 编译纯物理 Rust 引擎并验证 22/22 测试
cd engine
cargo test --release -- --test-threads=1
cargo build --release --bin ut-clean

# 2. 安装 Python 推理 CLI，导出无压缩 32 kHz 物理渲染 WAV（与网页端 100% 同源）
cd ../brain
pip install -e .

python -m universal_throat.infer --mode tts \
  --text "Every sound here comes from simulated airflow in a physical vocal tract." \
  --voice en_01 --out demo_tts_maya.wav

python -m universal_throat.infer --mode clone \
  --text "This voice was distilled into an eighteen kilobyte physical throat card." \
  --ref path/to/3s_ref.wav --save-card ./my_voice --out demo_cloned.wav

python -m universal_throat.infer --mode mimic \
  --in ../web/public/ut-clean/demos/demo_f01.wav --out demo_mimic.wav

# 3. 启动本地 3D Throat Studio 录屏（打开 http://127.0.0.1:5173/studio.html）
cd ../web
npm install
npm run dev
```

---

## 4. 宣传口径核对表（Facts Guardrails）

视频口播与字幕可直接放心使用的**已验证事实**：
- **核心架构**：纯物理 Route A 36 格（18 咽 + 18 口）+ 22 格鼻腔 + 18 格气管 + 梨状窝与侧腔 FDTD 声学波导；**0 B 神经声码器**、**0 B 音频线程堆分配**（64 kHz 物理步进 → 32 kHz PCM 输出）。
- **权重与体积**：4 个 FP16 存储 ONNX 模型合计约 **~58 MB**（`c1_prosody.onnx` 12 MB、`c2_renderer.onnx` 28 MB、`b2_stft_analyzer.onnx` 14 MB、`mel_enroll.onnx` 5.1 MB），WASM 物理核仅 **159 KB**。
- **声道资产卡**：`VoiceAssetCard_v1_MP` 为 `11,072 B`（C2）+ `6,976 B`（C1）≈ **18 KB**（仅含 78 维解剖参数与声纹条件向量，零原始录音存储）。
- **语言与开源协议**：EN v1 当前面向**英文与 IPA**；代码、ONNX 权重、预置声道卡与示例音频均为 **MIT License**；BodyParts3D 3D 舌肌网格遵循 **CC BY-SA 2.1 Japan**，CMUdict 遵循其 BSD 协议。
