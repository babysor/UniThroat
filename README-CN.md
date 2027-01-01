<div align="center">

# UniThroat · 克隆万物的声音

**我录下了自家猫 0.7 秒的一声「喵」，克隆了它的声音。然后，我给它找了只狗对唱。**

[![在线体验 3D Studio](https://img.shields.io/badge/在线体验_3D_Studio-零安装直玩-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniThroat/)
&nbsp;
[![声音透视](https://img.shields.io/badge/Voice_X--Ray-声音透视-C4452D?style=for-the-badge)](https://babysor.github.io/UniThroat/?mode=speak&sub=mimic&lang=zh)
&nbsp;
[![1.0 发版说明](https://img.shields.io/badge/Release_Notes-1.0-181715?style=for-the-badge)](docs/RELEASE_NOTES_v1.0.md)
&nbsp;
[![完整中文文档](https://img.shields.io/badge/完整中文文档-README__ZH.md-3A5BC7?style=for-the-badge)](docs/README_ZH.md)
&nbsp;
[![GitHub Stars](https://img.shields.io/github/stars/babysor/UniThroat?style=for-the-badge&color=D97706&label=%E2%98%85%20Star)](https://github.com/babysor/UniThroat/stargazers)

<br /><br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-zh.mp4">
  <img src="docs/assets/demo-cat-clone-zh.jpg" alt="作者自家猫 0.7 秒物理喉咙克隆实测：原声快速 A/B 对比 → 不同表达 → 唱《欢乐颂》（点击播放 8 秒有声视频）" width="100%" />
</a>

<sub><strong>原声、克隆声，再听猫唱《欢乐颂》。</strong> <a href="https://babysor.github.io/UniThroat/?mode=bestiary&amp;lang=zh">上传猫狗视频试试 ↗</a></sub>

<br /><br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-zh.mp4">
  <img src="docs/assets/demo-cat-dog-duet-zh.jpg" alt="猫狗物理喉咙双声部合唱《铃儿响叮当》：猫声道克隆 + 犬声道克隆 → 纯物理 FDTD 鼓点双声部合唱（点击播放 12 秒有声视频）" width="100%" />
</a>

<sub><strong>猫狗合唱《铃儿响叮当》。</strong> <a href="https://babysor.github.io/UniThroat/?duet=newyear&amp;lang=zh">2027 元旦《新年好》猫狗合唱 ↗</a> · <a href="https://babysor.github.io/UniThroat/?duet=jingle&amp;lang=zh">铃儿响叮当 / 对话 ↗</a></sub>

</div>

---

**声音透视 · Voice X-Ray**　录一句「我一直在等你」，慢放，看舌肌、双唇、下颌和声带如何配合。动作根据录音模拟。

**情绪完全白盒**　改变「你回来了」的尾音、语速、气声和声带张力，听一句话里的惊喜、疑问和释然。

**物理发声，0 神经网络**　模拟气流和振动，直接生成声音。录音分析和发音规划仍会使用神经网络。

## 30 秒本地跑通 v2（免装 Rust · OpenAI 兼容 API · ComfyUI）

```bash
# 0. 免克隆一行 Docker 零 GPU OpenAI TTS API（Swagger: http://127.0.0.1:8780/docs）
docker run -p 8780:8780 ghcr.io/babysor/unithroat:latest

# 1. 浅克隆（跳过历史大包，省约 420 MB）并 30 秒生成本地 WAV（自动拉取校验 v2.0.2 预编译二进制）
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
./tools/quickstart.sh                                  # Windows: .\tools\quickstart.ps1

# 2. 启动 OpenAI 兼容本地 TTS 服务（支持 Open WebUI / SillyTavern 零 GPU 接入）
./tools/quickstart.sh --serve
node examples/node-tts/speech.mjs "Every sound comes from air and geometry." --output speech.wav

# 3. 零依赖接入 MCP Server（Claude Code / Cursor / Codex，见 docs/mcp.md）或 ComfyUI / Agent Skill
docker run --rm -i ghcr.io/babysor/unithroat-mcp:latest   # 或本地: node tools/mcp-server/server.mjs
npx skills add .   # 或远程直装: npx skills add babysor/UniThroat
```

👉 **完整中文主页：[docs/README_ZH.md](docs/README_ZH.md)** · **Agent 跨物种喉咙共创：[#1049](https://github.com/babysor/UniThroat/issues/1049)** · **English: [README.md](README.md)** · **日本語: [docs/README_JA.md](docs/README_JA.md)** · **新手入门：[#1045](https://github.com/babysor/UniThroat/issues/1045)**

旧版 MockingBird 的代码保存在 [v1-legacy 分支](https://github.com/babysor/UniThroat/tree/v1-legacy)。
