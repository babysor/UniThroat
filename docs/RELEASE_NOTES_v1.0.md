# UniThroat 1.0 · 克隆万物的声音

## 《我一直在等你》

一只鸟、一头海豹、一条鳄鱼、一头大象，先后开口。接着，同一副喉咙说起了人话。

我们把它叫作 **UniThroat**。想用一副会变的喉咙，**克隆万物的声音**。

片里有句话出现了两次。第一次你听见「我一直在等你」，下一句是日语的「欢迎回来」。第二次，你能看见说出这六个字时，舌头、下颌、双唇和声带怎么配合。

- **声音透视（Voice X-Ray）** 让你[看自己怎么说话](https://babysor.github.io/UniThroat/?mode=speak&sub=mimic&lang=zh)。动作由录音推算，可以慢放。
- **情绪完全白盒**。同一句「你回来了」，把「来」字拖长一点，试着收轻最后一口气。音高、节奏、气息和声带张力都可以单独改。
- **物理发声，0 神经网络**。声道里的气流和振动直接生成声音，录音分析和发音规划仍会用到神经网络。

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

### 1.2 在 Studio 里试用（`?mode=en-v1`）

| 能力 | 体验方式 | 实现 |
| :--- | :--- | :--- |
| **1. Text to Speech（英文朗读）** | 输入任意英文或显式 `ipa:`，在 **8 张真实音色卡**（Maya / Arthur / Clara / Owen / Iris / Leo / Elena / Reid）间切换，直接拖拽 **Plan Editor** 里的单个音素时长与 F0 曲线，实时看左侧 3D CT 喉咙同步发声。 | `c1_prosody.onnx` (12 MB) + `c2_renderer.onnx` (28 MB) + `ut_clean_wasm.wasm` (159 KB)，64 kHz FDTD，音频线程 **0 B 堆分配** |
| **2. 3 秒零样本物理克隆（`+ Clone Voice`）** | 点音色网格里的 **`+ Clone Voice`**，拖入 3–10 秒音频或直接麦克风录一句话 → 浏览器本地提取 Slaney 80-mel、F0 统计与 4 维说话习惯 → 立刻生成带 `Clone` 徽章的新音色卡并朗读任意新文本。 | `mel_enroll.onnx` (5.1 MB)，产出便携二进制 `VoiceAssetCard`，卡内不保存原始录音 |
| **3. Voice X-Ray（声音透视，根据录音模拟发声动作）** | 切到 **`Voice X-Ray`** Tab，点「我一直在等你」或另外三条样本，也可以对着麦克风说话→ 自动开启 **13 解剖标注** + **6 大器官实时仪表盘（声带 / 舌肌 / 下颌 / 双唇 / 软腭 / 肺气压）**，支持 **`0.5×` / `0.25×` 慢放逐帧看肌肉动作**、**直接在 `Lips / Tongue / Pharynx / Glottis` 热力图上拖拽定格**，以及一键 **▶ Original 原声对比**。 | `b2_stft_analyzer.onnx` (14 MB)，输出可编辑的 200 Hz 运动平面 + 78 维 `profile_u` |
| **4. 78 维物理器官实验室（`Anatomy Lab · 78`）** | 点击右上角 **`Anatomy Lab 78`** 抽屉，在 TTS 或 Voice X-Ray 模式下直接拉动声道尺度、咽/口比例、声带参数、鼻腔与共鸣腔，并一键开启 **3D CT 13 解剖部位标注（Labels）**。 | **78 维**连续规范化解剖参数 `profile_u ∈ [0, 1]^78`（BODY[49] / GLOT[25] / PROP[9]） |

### 1.3 全仓库纯净推理工程结构（MIT 开源，零训练废料）

- **`engine/`**：独立纯物理 Rust FDTD 求解器（`rust_ut_clean` + 原生 CLI `ut-clean` + 零分配 `wasm32-unknown-unknown` ABI，仅 `serde_json` 单依赖，22/22 release 测试通过）。
- **`brain/`**：纯净推理 Python 包 `unithroat`（PyTorch 前向参考架构 + 78 维 `physics_contract` + `VoiceAssetCard` 读写 + ONNX Runtime CLI：`--mode tts | clone | mimic`）。
- **`weights/`**：4 个 FP16 存储的 ONNX 权重（总计 **~58 MB**）+ `models.json` + 8 组预置 `VoiceAssetCard`。
- **`web/`**：
  - 从 `?mode=speak&sub=mimic` 直接打开 **Voice X-Ray**，`?mode=en-v1` 保留为语音工作室入口。
  - 同时保留独立极简入口 `web/studio.html`（`npm run studio` / `npm run build:studio`）。

---

## 2. 其他能力

1. **多语言离线 & 67 B 可演奏人声**：除 EN v1（Route A）外，`Speak` 模式内置 V7 英文、离线中文、日文与任意 IPA；`Sing` / `Play` 支持实时按 `M` / `O` / `X` 捏嘴唇、闭鼻腔演奏人声并导出 67 B 手势谱。
2. **8 种生灵 × 15 种猫狗品种 & 15 秒宠物视频克隆**：上传 ≤15 秒手机视频自动裁剪提取叫声、多样本融合、离线声道 X 光解码，让同一只猫/狗的物理喉咙发出 **26 种 Open Pet Ethogram 表达**（看鸟 `ekekek`、边呼噜边撒娇、二哈顶嘴等）或直接唱歌。
3. **猫 × 狗实时双声部合唱 & 对话（`?duet=jingle` / `?duet=newyear`）**：双 AudioWorklet 并发 + 纯物理 FDTD Beatbox 鼓点，全程零采样拼接。
4. **开发者 & AI Agent 生态**：一键零 GPU Docker OpenAI 兼容 TTS API（`ghcr.io/babysor/unithroat:latest`）、零依赖 MCP Server（`ghcr.io/babysor/unithroat-mcp:latest` / `tools/mcp-server/server.mjs`）、ComfyUI 自定义节点、DAW 插件（CLAP / VST3 / AU）。

---

## 3. 《我一直在等你》分镜

**UniThroat · Atlas**　78 秒，1080 × 1080，30 帧／秒。

| 时间 | 画面与声音 |
| --- | --- |
| 0–12.5 秒 | 从人类头颈剖面翻到鸣禽、威德尔海豹、短吻鳄和大象。镜头跟着一股气流回到喉咙。朱红整页浮出 Introducing。 |
| 12.5–17.6 秒 | UniThroat 和人、鸟、猫、狼、象同框。镜头推近，说话的舌头占满圆形图版。 |
| 17.6–21.5 秒 | “Clone any voice.” 鸟、狗、猫出现在同一页。听两声猫叫，先原声，再克隆。 |
| 21.5–29 秒 | 女声说「我在梦里听见了你的声音」。侧脸转过来，朱红的 0 点出物理发声不用神经网络。她接着问「还记得我的声音吗？」 |
| 29–38 秒 | 「好久了。」「我一直在等你。」「欢迎回来。」英语、中文、日语接力，八种生灵围拢到同一副声道旁。 |
| 38–45.5 秒 | 6 岁的孩子问爷爷能不能再唱一遍。85 岁的爷爷回答。接着，一个沙哑的声音想喝杯茶。 |
| 45.5–54 秒 | 情绪完全白盒。音高、节奏、气息、张力都能改。同一句 “You came back.” 从惊喜到哽咽。 |
| 54–60.5 秒 | 一个人把这句唱出来，三个人接成和声。红色铅字拼成 Noiz 的 N。 |
| 60.5–63 秒 | 「我一直在等你」再次响起。声音透视逐字点亮中文，剖面图跟着录音模拟双唇、舌头、下颌和声带的动作。 |
| 63–78 秒 | 声音重建、仿生机器人、大象唱歌、口技。最后翻回图鉴扉页，留下 UniThroat 和 [项目地址](https://github.com/babysor/UniThroat)。 |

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
unithroat --mode tts \
  --text "I have been waiting for you." \
  --voice en_01 --out demo_tts_maya.wav

unithroat --mode clone \
  --text "Do you remember my voice?" \
  --ref path/to/3s_ref.wav --save-card ./my_voice --out demo_cloned.wav

unithroat --mode mimic \
  --in ../web/public/ut-clean/demos/demo_f01.wav --out demo_mimic.wav

# 4. 本地启动完整 3D Studio 录屏（支持 ?mode=en-v1 与 8 Species 一键切换）
cd ../web
npm install
npm run dev       # 打开 http://127.0.0.1:5317/?mode=en-v1
# 或极简独立 EN v1 录屏版：
npm run studio    # 打开 http://127.0.0.1:5173/studio.html
```

---

## 5. 宣传口径核对表（Facts Guardrails）

- **物理发声，0 神经网络** 仅指声道合成波形的环节。声音克隆、语音分析和发音规划仍会用到神经网络。
- **声音透视** 展示从录音推算的发声动作，不能用来测量说话者真实的肌肉活动。
- **克隆万物的声音** 是项目愿景。片中提供了一声猫叫的原声与克隆对听。开场的鸟、海豹、鳄鱼和大象展示物种发声模拟。
- **核心架构**：纯物理 Route A 36 格（18 咽 + 18 口）+ 22 格鼻腔 + 18 格气管 + 梨状窝与侧腔 FDTD 声学波导；**0 B 神经声码器**、**0 B 音频线程堆分配**（64 kHz 物理步进 → 32 kHz 输出）。
- **权重与体积**：4 个 FP16 存储 ONNX 模型合计约 **~58 MB**（`c1_prosody.onnx` 12 MB、`c2_renderer.onnx` 28 MB、`b2_stft_analyzer.onnx` 14 MB、`mel_enroll.onnx` 5.1 MB），WASM 物理核仅 **159 KB**。
- **开源协议**：代码、ONNX 权重、预置声道卡与示例音频均为 **MIT License**；BodyParts3D 3D 舌肌网格遵循 **CC BY-SA 2.1 Japan**，CMUdict 遵循其 BSD 协议。
- **已实测就绪的克隆能力**：`EN v1` 3 秒人声克隆（`mel_enroll.onnx`，实测浏览器端 ~2.1 秒完成注册并合成）与 `8 Species` 15 秒宠物视频上传裁剪克隆均已实测跑通；旧版蓝图（Blueprint / Vector 线框）视图代码已全量清理，全站统一使用 3D CT 写实解剖视图。
