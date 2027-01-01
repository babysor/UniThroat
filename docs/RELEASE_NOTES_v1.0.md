# UniThroat — Release Notes 1.0 (EN v1 Pure-Physical Route A + Full Platform)

> **版本定位 / Scope:** 合并 `release/en-v1-public`（`6632aed`）纯净推理管线到 `main` 与主 3D Studio GUI，形成开源可完整运行的 **UniThroat 1.0（纯物理 Route A EN v1 + 跨物种 3D 物理声道全平台）**。
> 本文件同时作为 **官方发版说明** 与 **新宣传片 / 产品演示视频的拍摄分镜与数据依据**。

---

## 一句话核心（Video Hook）

- **中文**：**零神经声码器、零录音拼接——每一个声音采样，都是 3D 物理喉咙里的空气压力、声带振动与声波传播实时算出来的。** 现在 100% 开源、本地直跑：3 秒克隆声线成 18 KB 声道资产卡、实时拖拽 78 维解剖参数、还能反向把任何录音拆解成 200 Hz 物理声道运动。
- **English**: **Zero neural vocoder. Zero audio collage.** Every output sample is solved physically from air pressure, vocal-fold oscillation, and 36-cell FDTD wave propagation in Rust/WASM — now shipping open-source with **EN v1 Pure-Physical Route A**: local browser TTS, **3-second zero-shot voice cloning** (`18 KB` portable voice cards), **acoustic-to-physical mimic**, and a live **78-D Physical Anatomy Lab**.

---

## 1. 本次 1.0 大版本核心升级（`EN v1 · Pure-Physical Route A`）

### 1.1 端到端纯物理发声架构（0 B 神经声码器 / 0 B 声后神经滤波）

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
              64 kHz Tick → 32 kHz PCM · 0 B audio-thread heap allocation
```

### 1.2 四大可直接录屏的新能力（主 Studio 顶部 **`EN v1`** 标签或 `?mode=en-v1`）

| 能力 | 怎么玩 / 怎么拍 | 底层硬核数据 |
| :--- | :--- | :--- |
| **1. Pure Physical TTS（纯物理英文朗读）** | 输入任意英文或显式 `ipa:`，在 **8 张真实音色卡**（Maya / Arthur / Clara / Owen / Iris / Leo / Elena / Reid）间切换，直接拖拽 **Plan Editor** 里的单个音素时长与 F0 曲线，实时看左侧 3D CT 喉咙同步发声。 | `c1_prosody.onnx` (12 MB) + `c2_renderer.onnx` (28 MB) + `ut_clean_wasm.wasm` (159 KB)，64 kHz FDTD，音频线程 **0 B 堆分配** |
| **2. 3 秒零样本物理克隆（`+ Clone Voice`）** | 点音色网格里的 **`+ Clone Voice`**，拖入 3–10 秒音频或直接麦克风录一句话 → 浏览器本地提取 Slaney 80-mel、F0 统计与 4 维说话习惯 → 立刻生成带 `Clone` 徽章的新音色卡并朗读任意新文本。 | `mel_enroll.onnx` (5.1 MB)，产出便携二进制 `VoiceAssetCard`（C2 卡 `11,072 B` + C1 卡 `6,976 B`，合计仅 **~18 KB**，零原始录音留存） |
| **3. Physical Mimic（语音反演 3D 器官运动）** | 切到 **`Physical Mimic`** Tab，一键点内置 3 条快速样本自动播放（或对着麦说话）→ 自动开启 **13 解剖标注** + **6 大器官实时仪表盘（声带 / 舌肌 / 下颌 / 双唇 / 软腭 / 肺气压）**，支持 **`0.5×` / `0.25×` 慢放逐帧看肌肉动作**、**直接在 `Lips / Tongue / Pharynx / Glottis` 热力图上拖拽定格**，以及一键 **▶ Original 原声对比**。 | `b2_stft_analyzer.onnx` (14 MB)，输出可编辑的 200 Hz 运动平面 + 78 维 `profile_u` |
| **4. 78 维物理器官实验室（`Anatomy Lab · 78`）** | 点击右上角 **`Anatomy Lab 78`** 抽屉，在 TTS 或 Mimic 模式下直接拉动声道尺度、咽/口比例、声带参数、鼻腔与共鸣腔，并一键开启 **3D CT 13 解剖部位标注（Labels）**。 | **78 维**连续规范化解剖参数 `profile_u ∈ [0, 1]^78`（BODY[49] / GLOT[25] / PROP[9]） |

### 1.3 全仓库纯净推理工程结构（MIT 开源，零训练废料）

- **`engine/`**：独立纯物理 Rust FDTD 求解器（`rust_ut_clean` + 原生 CLI `ut-clean` + 零分配 `wasm32-unknown-unknown` ABI，仅 `serde_json` 单依赖，22/22 release 测试通过）。
- **`brain/`**：纯净推理 Python 包 `unithroat`（PyTorch 前向参考架构 + 78 维 `physics_contract` + `VoiceAssetCard` 读写 + ONNX Runtime CLI：`--mode tts | clone | mimic`）。
- **`weights/`**：4 个 FP16 存储的 ONNX 权重（总计 **~58 MB**）+ `models.json` + 8 组预置 `VoiceAssetCard`。
- **`web/`**：
  - 统一主入口直接新增 **`EN v1`** 模式（懒加载，零影响现有 `8 Species` / `Speak` / `Beatbox` 启动速度，深链 `?mode=en-v1`）。
  - 同时保留独立极简入口 `web/studio.html`（`npm run studio` / `npm run build:studio`）。

---

## 2. 同期 `main` 平台已具备的全套亮点（可与 EN v1 联动剪辑）

如果新视频要做「**从人类纯物理喉咙 → 跨物种动物喉咙 → AI Agent 长期可控发声器官**」的完整叙事，下面这些已在 `main` 上线的能力可以直接无缝衔接：

1. **多语言离线 & 67 B 可演奏人声**：除 EN v1（Route A）外，`Speak` 模式内置 V7 英文、离线中文、日文与任意 IPA；`Sing` / `Play` 支持实时按 `M` / `O` / `X` 捏嘴唇、闭鼻腔演奏人声并导出 67 B 手势谱。
2. **8 种生灵 × 15 种猫狗品种 & 15 秒宠物视频克隆**：上传 ≤15 秒手机视频自动裁剪提取叫声、多样本融合、离线声道 X 光解码，让同一只猫/狗的物理喉咙发出 **26 种 Open Pet Ethogram 表达**（看鸟 `ekekek`、边呼噜边撒娇、二哈顶嘴等）或直接唱歌。
3. **猫 × 狗实时双声部合唱 & 对话（`?duet=jingle` / `?duet=newyear`）**：双 AudioWorklet 并发 + 纯物理 FDTD Beatbox 鼓点，全程零采样拼接。
4. **开发者 & AI Agent 生态**：一键零 GPU Docker OpenAI 兼容 TTS API（`ghcr.io/babysor/unithroat:latest`）、零依赖 MCP Server（`ghcr.io/babysor/unithroat-mcp:latest` / `tools/mcp-server/server.mjs`）、ComfyUI 自定义节点、DAW 插件（CLAP / VST3 / AU）。

---

## 3. 新视频制作脚本与分镜参考（可直接照拍）

### 方案 A：60–75 秒主发布片（《我们开源了一只没有声码器的 3D 物理喉咙》）

| 时间 | 画面 / 录屏操作 | 视觉锚点 | 建议字幕 / 旁白（中 / EN） |
| :--- | :--- | :--- | :--- |
| **0:00–0:06** | 全屏打开 `?mode=en-v1`，在 **3D CT 透明声道**下播放 Maya 朗读默认句，镜头慢旋展示真实舌肌与声道运动，2 秒后点亮 **Labels（13 解剖部位标注）**。 | 右下角 `FDTD 64 kHz · 0 B` 徽章特写 | **中**：你现在听到的声音，没有神经声码器，也没有录音拼接——全是浏览器里实时算出来的空气和声带振动。<br>**EN**: No neural vocoder. No audio samples. Every wave you hear is air moving through a 3D throat in your browser. |
| **0:06–0:16** | 保持在 **`EN v1`** 的 **Pure Physical TTS**，拖动 **Plan Editor** 里某个重音音素的时长和 F0 音高点，再点 Speak 立刻回放对比（同一个句子语调瞬间变了）。 | 音素轨道拖动 + 左侧 3D 舌头/嘴唇轨迹即时变化 | **中**：因为发声的是物理器官，你可以像调乐器一样，直接改任何一个音素的时长和音高。<br>**EN**: Edit any phoneme's timing or pitch contour directly—and watch the vocal tract reshape in real time. |
| **0:16–0:28** | 点击 **`+ Clone Voice`**，拖入一段 3 秒人声（或现场对着麦克风说 3 秒）→ 卡片秒出 `Clone` 徽章 → 输入一句新台词点 Speak 播放。 | `11,072 B / card` + `Enrolled ... Hz` 提示 | **中**：给它听 3 秒声音，本地 5 MB 小模型直接把你的喉咙压缩成一张 18 KB 的物理声道卡，不存任何原声，开口就能说任意新话。<br>**EN**: Give it 3 seconds of voice. A 5 MB local model distills your throat into an 18 KB portable anatomy card—zero audio stored. |
| **0:28–0:42** | 切到 **`Physical Mimic`** Tab，点一次 Quick sample（或现场录一句）看 36 格 × 200 Hz 声道轨迹热力图生成 → 点开右上角 **`Anatomy Lab 78`**，现场拉动声道长度 / 声带参数，立刻重放同一句话（声音从女声/男声/不同喉咙体型无缝变形）。 | `36 cells · 200 Hz` 轨迹图 + `Anatomy Lab 78` 滑块 | **中**：更酷的是反向拆解：把任何人的说话还原成 200 Hz 肌肉运动，再打开 78 维解剖实验室，直接改造它的喉咙尺寸和声带。<br>**EN**: Invert real speech back into 200 Hz tract motion—then sculpt 78 anatomical parameters live. |
| **0:42–0:55** | 点顶部导航切回 **`8 Species`**（一键丝滑切换），快速闪切：自家猫 0.7 秒克隆 → 换表情/唱《欢乐颂》 → **猫 × 狗双声部 FDTD Beatbox 合唱**（`?duet=jingle`）。 | 同一个引擎从人类喉咙切到猫狗物理声道 | **中**：同一套物理声学原理，不止能模拟人类——8 种动物、上传 15 秒自家宠物视频，还能让猫和狗用物理喉咙对唱。<br>**EN**: The same physics goes beyond humans—8 species, 15s pet video cloning, and live Cat × Dog physical duets. |
| **0:55–1:05** | 终端快切一行命令（`unithroat --mode clone` 或 `docker run ...`）→ 收尾定格 GitHub 仓库 + 在线 Studio 二维码/网址 + **MIT Open Source**。 | `~58 MB ONNX + 159 KB WASM · MIT` | **中**：全部 100% 本地离线、MIT 开源，打开浏览器零安装就能试。<br>**EN**: 100% offline. ~58 MB weights + 159 KB WASM. MIT open source—try it live in your browser. |

### 方案 B：30 秒强冲击短视频版（适合 X / 朋友圈 / 小红书 / B 站竖屏）
1. **0–4s（反常识钩子）**：直接上 `EN v1` 3D 透明喉咙开口说话 + 字幕「**0 声码器，纯靠空气和 3D 喉咙算出来的声音**」。
2. **4–14s（3 秒克隆 + 78 维变声高潮）**：3 秒克隆自己/素材音色 → 立刻打开 `Anatomy Lab 78` 拉声道长度，同一句话当场变声。
3. **14–24s（破圈彩蛋）**：一键切 `8 Species` → 宠物视频克隆 + 猫狗物理合唱 6 秒高能片段。
4. **24–30s（CTA）**：展示浏览器直开链接 + GitHub Star 引导。

---

## 4. 拍摄前本地素材与高质量 WAV 准备命令

如果视频剪辑需要**无压缩 32 kHz 物理渲染 WAV**（与网页端 100% 同源）：

```bash
# 1. 编译纯物理 Rust 引擎（22/22 测试 + 原生 CLI）
cd engine
cargo test --release
cargo build --release --bin ut-clean

# 2. 安装纯净推理 Python 包
cd ../brain
pip install -e .

# 3. 批量生成展示用纯物理 WAV（TTS / 3 秒克隆 / 物理模仿）
python -m universal_throat.infer --mode tts \
  --text "Every sound here comes from simulated airflow in a physical vocal tract." \
  --voice en_01 --out demo_tts_maya.wav

python -m universal_throat.infer --mode clone \
  --text "This voice was distilled into an eighteen kilobyte physical throat card." \
  --ref path/to/3s_ref.wav --save-card ./my_voice --out demo_cloned.wav

python -m universal_throat.infer --mode mimic \
  --in web/public/ut-clean/demos/demo_f01.wav --out demo_mimic.wav

# 4. 本地启动完整 3D Studio 录屏（支持 ?mode=en-v1 与 8 Species 一键切换）
cd ../web
npm install
npm run dev       # 打开 http://127.0.0.1:5317/?mode=en-v1
# 或极简独立 EN v1 录屏版：
npm run studio    # 打开 http://127.0.0.1:5173/studio.html
```

---

## 5. 宣传口径核对表（Facts Guardrails）

视频口播与字幕可直接放心使用的**已验证事实**：
- **核心架构**：纯物理 Route A 36 格（18 咽 + 18 口）+ 22 格鼻腔 + 18 格气管 + 梨状窝与侧腔 FDTD 声学波导；**0 B 神经声码器**、**0 B 音频线程堆分配**（64 kHz 物理步进 → 32 kHz 输出）。
- **权重与体积**：4 个 FP16 存储 ONNX 模型合计约 **~58 MB**（`c1_prosody.onnx` 12 MB、`c2_renderer.onnx` 28 MB、`b2_stft_analyzer.onnx` 14 MB、`mel_enroll.onnx` 5.1 MB），WASM 物理核仅 **159 KB**。
- **声道资产卡**：`VoiceAssetCard_v1_MP` 为 `11,072 B`（C2）+ `6,976 B`（C1）≈ **18 KB**（仅含 78 维解剖参数与声纹条件向量，不含原始波形）。
- **开源协议**：代码、ONNX 权重、预置声道卡与示例音频均为 **MIT License**；BodyParts3D 3D 舌肌网格遵循 **CC BY-SA 2.1 Japan**，CMUdict 遵循其 BSD 协议。
- **已实测就绪的克隆能力**：`EN v1` 3 秒人声克隆（`mel_enroll.onnx`，实测浏览器端 ~2.1 秒完成注册并合成）与 `8 Species` 15 秒宠物视频上传裁剪克隆均已实测跑通；旧版蓝图（Blueprint / Vector 线框）视图代码已全量清理，全站统一使用 3D CT 写实解剖视图。
