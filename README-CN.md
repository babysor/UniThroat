<div align="center">

# Universal Throat v2（原 MockingBird 全面进化）

**五年前的 MockingBird 现已全面进化为 Universal Throat v2 —— 基于 Rust · WASM SIMD128 · WebGPU 的 3D 物理声道引擎（默认纯物理 V7 零声码器 · 100% 离线）。**

[![在线体验 3D Studio](https://img.shields.io/badge/在线体验_3D_Studio-零安装直玩-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![EN v1 纯物理引擎](https://img.shields.io/badge/EN_v1_纯物理引擎-3秒克隆%20%C2%B7%2078维解剖-C4452D?style=for-the-badge)](https://babysor.github.io/UniversalThroat/?mode=en-v1&lang=zh)
&nbsp;
[![1.0 发版说明](https://img.shields.io/badge/Release_Notes-1.0-181715?style=for-the-badge)](docs/RELEASE_NOTES_v1.0.md)
&nbsp;
[![完整中文文档](https://img.shields.io/badge/完整中文文档-README__ZH.md-3A5BC7?style=for-the-badge)](docs/README_ZH.md)
&nbsp;
[![GitHub Stars](https://img.shields.io/github/stars/babysor/UniversalThroat?style=for-the-badge&color=D97706&label=%E2%98%85%20Star)](https://github.com/babysor/UniversalThroat/stargazers)

<br /><br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-zh.mp4">
  <img src="docs/assets/demo-cat-clone-zh.jpg" alt="作者自家猫 0.7 秒物理喉咙克隆实测：原声快速 A/B 对比 → 不同表达 → 唱《欢乐颂》（点击播放 8 秒有声视频）" width="100%" />
</a>

<sub><strong>作者自家猫 · 0.7 秒物理喉咙克隆实测（点击播放 8 秒有声视频）</strong> — 真猫原声 → 快速 A/B 相似度对比 → 同一声道打招呼 / 撒娇 → 唱《欢乐颂》，100% 浏览器免安装直跑 · <a href="https://babysor.github.io/UniversalThroat/?mode=bestiary&amp;lang=zh">上传 15 秒内主子视频试试 ↗</a></sub>

<br /><br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-zh.mp4">
  <img src="docs/assets/demo-cat-dog-duet-zh.jpg" alt="猫狗物理喉咙双声部合唱《铃儿响叮当》：猫声道克隆 + 犬声道克隆 → 纯物理 FDTD 鼓点双声部合唱（点击播放 12 秒有声视频）" width="100%" />
</a>

<sub><strong>猫 × 狗 物理喉咙跨物种合唱（点击播放 12 秒有声视频）</strong> — 猫声道克隆 + 犬声道克隆 → 纯物理 FDTD Beatbox 鼓点双声部合唱《铃儿响叮当》 · <a href="https://babysor.github.io/UniversalThroat/?duet=newyear&amp;lang=zh">2027 元旦《新年好》猫狗合唱 ↗</a> · <a href="https://babysor.github.io/UniversalThroat/?duet=jingle&amp;lang=zh">铃儿响叮当 / 对话 ↗</a></sub>

</div>

---

> [!TIP]
> **从旧版 `MockingBird/README-CN.md` 跳转过来？**
> - **体验全新版本（推荐）**：直接零安装打开 **[Live 3D Studio](https://babysor.github.io/UniversalThroat/?lang=zh)** 或直达全新 **[EN v1 纯物理 Route A 引擎](https://babysor.github.io/UniversalThroat/?mode=en-v1&lang=zh)**（零声码器 64 kHz FDTD 英文 TTS + **3 秒零样本物理克隆 `18 KB` 声道卡** + **语音反演物理模仿** + **78 维实时解剖实验室**；同时包含中/日文离线合成、**15 秒内宠物视频上传自动裁剪克隆**与**猫×狗实时合唱 `?duet=jingle`**），详情见 **[Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md)** 与 **[docs/README_ZH.md](docs/README_ZH.md)**。
> - **找回 2021 年旧版 PyTorch MockingBird (v1)**：完整代码保存在 `v1-legacy` 分支：
>   ```bash
>   git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git
>   ```

## 30 秒本地跑通 v2（免装 Rust · OpenAI 兼容 API · ComfyUI）

```bash
# 0. 免克隆一行 Docker 零 GPU OpenAI TTS API（Swagger: http://127.0.0.1:8780/docs）
docker run -p 8780:8780 ghcr.io/babysor/universal-throat:latest

# 1. 浅克隆（跳过历史大包，省约 420 MB）并 30 秒生成本地 WAV（自动拉取校验 v2.0.2 预编译二进制）
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat
./tools/quickstart.sh                                  # Windows: .\tools\quickstart.ps1

# 2. 启动 OpenAI 兼容本地 TTS 服务（支持 Open WebUI / SillyTavern 零 GPU 接入）
./tools/quickstart.sh --serve
node examples/node-tts/speech.mjs "Every sound comes from air and geometry." --output speech.wav

# 3. 零依赖接入 MCP Server（Claude Code / Cursor / Codex，见 docs/mcp.md）或 ComfyUI / Agent Skill
docker run --rm -i ghcr.io/babysor/universal-throat-mcp:latest   # 或本地: node tools/mcp-server/server.mjs
npx skills add .   # 或远程直装: npx skills add babysor/UniversalThroat
```

👉 **完整中文主页：[docs/README_ZH.md](docs/README_ZH.md)** · **Agent 跨物种喉咙共创：[#1049](https://github.com/babysor/UniversalThroat/issues/1049)** · **English: [README.md](README.md)** · **日本語: [docs/README_JA.md](docs/README_JA.md)** · **新手入门：[#1045](https://github.com/babysor/UniversalThroat/issues/1045)**
