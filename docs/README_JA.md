<div align="center">

[English](../README.md) · [简体中文](README_ZH.md) · **日本語**
&nbsp;&nbsp;|&nbsp;&nbsp;
[3D Studio](https://babysor.github.io/UniversalThroat/) · [リリースノート 1.0](RELEASE_NOTES_v1.0.md) · [クイックスタート](#quick-start) · [エコシステム連携](#integrations) · [アーキテクチャ](#architecture)

<br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4">
  <img src="banner.jpg" alt="Universal Throat — 映像を再生（音声オン）" width="100%" />
</a>

<h3>Universal Throat — 演奏できる 3D 物理声道</h3>

**Rust · WASM SIMD128 · WebGPU** で動作するリアルタイム物理声道エンジン —— **100% オフライン**・**オーディオスレッド確保 0 B**・録音サンプルゼロ。

[![3D Studio を試す](https://img.shields.io/badge/3D_Studio_を試す-インストール不要-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![映像を再生](https://img.shields.io/badge/映像を再生-音声オン-C4452D?style=for-the-badge&logo=youtube&logoColor=white)](https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4)
&nbsp;
[![ビルド済み CLI v2.0.2](https://img.shields.io/badge/CLI_ダウンロード-v2.0.2-181715?style=for-the-badge&logo=rust&logoColor=white)](https://github.com/babysor/UniversalThroat/releases/latest)

<sub>
ブラウザで今すぐ試す：
<a href="https://babysor.github.io/UniversalThroat/?mode=en-v1&amp;lang=ja"><strong>EN v1 純物理エンジン (NEW)</strong></a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=speak">読み上げ・5秒クローン</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=sing">声を演奏 (67 B)</a> ·
<a href="https://babysor.github.io/UniversalThroat/?duet=newyear&amp;lang=ja">2027 猫×犬デュエット</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=bestiary">8種の生物 &amp; 犬猫品種</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=beatbox">FDTD ビートボックス</a>
&nbsp;·&nbsp;
<a href="https://github.com/babysor/UniversalThroat/stargazers"><img src="https://img.shields.io/github/stars/babysor/UniversalThroat?style=flat&amp;color=D97706&amp;label=%E2%98%85%20Star" alt="GitHub Stars" align="absmiddle" /></a>
<a href="https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml"><img src="https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml/badge.svg" alt="Rust Engine CI" align="absmiddle" /></a>
</sub>

</div>

---

## なぜ発声器官そのものをシミュレートするのか？

数 GB のニューラルボコーダーで波形を予測する代わりに、**Universal Throat** は決定論的な **96–192 kHz 分岐スタガードグリッド FDTD 気道**（肺、動的ジッパー声門／鳥類の双声鳴管、軟組織壁、側腔、舌、顎、唇）をリアルタイムで直接解きます：

- **NEW — EN v1 純物理 Route A 推論スイート（`?mode=en-v1` · [Release Notes 1.0](RELEASE_NOTES_v1.0.md)）**：ボコーダーゼロの英語 TTS（`c1_prosody.onnx` 12 MB + `c2_renderer.onnx` 28 MB）、**3 秒ゼロショット音声クローン**（`mel_enroll.onnx` 5.1 MB → `18 KB` `VoiceAssetCard`）、**音響→物理声道ミミック**（`b2_stft_analyzer.onnx` 14 MB）、**78 次元リアルタイム解剖ラボ**を `159 KB` のゼロ確保 Rust/WASM 64 kHz FDTD 声道で実行（MIT 公開重みを [`weights/`](../weights/)・[`engine/`](../engine/)・[`brain/`](../brain/) に同梱）。
- **多言語オフライン Studio**：純物理 V7 英語（オンデマンド約 12 MB、`0.42%` held16 WER）に加え、オフラインの**日本語・中国語**・任意 **IPA** 発話と 5 秒 WebGPU 物理音声クローン（約 700 B `.voice.json`、スタジオ Top-1 ID `97.2%`）に対応。
- **67 バイトで演奏できる人声**：歌唱中に `M`（閉唇ハミング）／`O`（丸唇）／`X`（口鼻閉鎖）をリアルタイム入力し、3 声部合唱 WAV として書き出し可能（例：[`Atlas-Hum.json`](examples/Atlas-Hum.json)）。
- **人間を超えて・Agent 対応**：純物理ビートボックス、**8 種の生物 / 15 品種の犬猫**、**15 秒以内のペット動画アップロード自動トリミングクローン**（複数サンプル統合＋オフライン声道 X 線デコーダ）、**26 種の [オープン動物エソグラム](pet-ethogram.md)**（`ekekek`・ゴロゴロ甘え・ハスキーおしゃべり・遊びくしゃみ・ハァハァ・左右鳴管デュエット）、**ブラウザ 2 系統リアルタイム猫×犬デュエット＆会話**（[`?duet=jingle`](https://babysor.github.io/UniversalThroat/?duet=jingle&lang=ja)）、および **[Agent 異種声道 RFC (#1049)](https://github.com/babysor/UniversalThroat/issues/1049)**。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniversalThroat/">
        <img src="assets/demo-ct-airway.gif" alt="リアルタイム 3D CT 半透明声道と FDTD 気流シミュレーション" width="100%" />
      </a>
      <sub><strong>リアルタイム 3D CT 声道 &amp; 気流粒子</strong> — 舌の立体運動と空力粒子</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniversalThroat/">
        <img src="assets/demo-13-parts.gif" alt="13 の結合解剖構造とリアルタイム EMG・音響テレメトリ" width="100%" />
      </a>
      <sub><strong>13 の解剖構造 &amp; テレメトリ</strong> — 梨状陥凹・喉頭蓋谷・リアルタイム F0 / F1 / F2</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-ja.mp4">
        <img src="assets/demo-cat-clone-ja.jpg" alt="作者の飼い猫 0.7 秒鳴き声の物理声道クローン実演：A/B 類似度比較 → 挨拶・甘え声 → 歓喜の歌（クリックして 8 秒音声付きデモを再生）" width="100%" />
      </a>
      <sub><strong>作者の飼い猫 · 0.7 秒 物理声道クローン実演（クリックで 8 秒音声付き再生）</strong> — 実録 → A/B クローン類似度比較 → 同じ声道でごあいさつ・甘え声 →「歓喜の歌」歌唱、100% ブラウザ WASM 駆動 · <a href="https://babysor.github.io/UniversalThroat/?mode=bestiary&amp;lang=ja">15秒以内のペット動画で試す ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-ja.mp4">
        <img src="assets/demo-cat-dog-duet-ja.jpg" alt="猫 × 犬 物理声道デュエット実演：猫の声道クローン + 犬の声道クローン → 純物理 FDTD ビート付きジングルベル合唱（クリックして 12 秒音声付きデモを再生）" width="100%" />
      </a>
      <sub><strong>猫 × 犬 物理声道デュエット（クリックで 12 秒音声付き再生）</strong> — 猫と犬それぞれの物理声道をクローン → 純物理 FDTD ビートボックスに乗せて「ジングルベル」2声合唱、録音切り貼りゼロ · <a href="https://babysor.github.io/UniversalThroat/?duet=jingle&amp;lang=ja">ライブ猫×犬デュエットを試す ↗</a></sub>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>
## クイックスタート

> `--depth 1` を付けると旧履歴をスキップし、約 420 MB 節約できます。

### 1. EN v1 純物理 Route A（TTS・3 秒クローン・物理ミミック）
独立したゼロ確保 Rust FDTD エンジン（`engine/`）と MIT 同梱 ONNX 重み（`weights/`）でローカル実行できます：

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat
(cd engine && cargo test --release && cargo build --release --bin ut-clean)
pip install -e brain

python -m universal_throat.infer --mode tts --text "Every sound comes from air and geometry." --voice en_01 --out tts.wav
python -m universal_throat.infer --mode clone --text "Cloned into a physical throat." --ref speaker_3s.wav --out cloned.wav
python -m universal_throat.infer --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav
```

### 2. 多言語ネイティブ CLI（30 秒・Rust 不要）
Linux (`x86_64`)・macOS (`arm64` / `x86_64`)・Windows (`x86_64`) 向けビルド済みバイナリを初回自動取得・SHA-256 検証します：

```bash
./tools/quickstart.sh          # macOS / Linux / Git Bash -> quickstart.wav
# Windows PowerShell: .\tools\quickstart.ps1
```

`chimera-cli` や 6 キャラクターパックを直接実行することもできます：
```bash
cargo run --release -p chimera-cli -- render text speech "Every sound comes from air and geometry." female --conformer
cargo run --release -p chimera-cli -- render creature-call wolf howl wolf_howl --bio-cavity
python3 examples/character_voices/render_scene.py   # 約 400 B の 6 キャラクター音声 + ミックス
```

<a id="rest-api"></a>
### 3. OpenAI 互換ローカル TTS API（GPU 不要）

```bash
# クローン不要の 1 行 Docker（CPU のみ、Swagger UI: http://127.0.0.1:8780/docs）：
docker run -p 8780:8780 ghcr.io/babysor/universal-throat:latest
# またはリポジトリからローカル起動：
./tools/quickstart.sh --serve
# または Docker Compose で Open WebUI を起動（http://localhost:3000）：
docker compose -f tools/docker/docker-compose.openwebui.yml up --build
```

```bash
# 日本語 TTS
curl -X POST http://127.0.0.1:8780/v1/audio/speech \
  -H "Content-Type: application/json" \
  -d '{"input":"すべての音は、空気と幾何学から生まれます。","voice":"ja_haruka"}' \
  --output speech_ja.wav

# Node 18+ / Bun 依存ゼロ実行例（examples/node-tts/）
node examples/node-tts/speech.mjs "Every sound comes from air and geometry." --voice nova --output speech.wav
```

<a id="integrations"></a>
### 4. エコシステム連携・ローカル開発

| 連携 / ターゲット | コマンド・ガイド |
| :--- | :--- |
| **依存ゼロ MCP Server** *（Claude Code / Cursor / Codex）* | `node tools/mcp-server/server.mjs` · [docs/mcp.md](mcp.md) · [Agent RFC #1049](https://github.com/babysor/UniversalThroat/issues/1049) |
| **ComfyUI カスタムノード** *（VRAM 0 MB・追加 pip 不要）* | `cd ComfyUI/custom_nodes && git clone --depth 1 https://github.com/babysor/UniversalThroat.git` · [docs/comfyui.md](comfyui.md) |
| **Open WebUI &amp; SillyTavern** | [docs/open-webui.md](open-webui.md) · [docs/sillytavern.md](sillytavern.md) · [6 キャラクターパック](../examples/character_voices/README.md) |
| **AI エージェント音声スキル** *（Claude Code / Cursor / Codex）* | `npx skills add .` *（または `npx skills add babysor/UniversalThroat`）* |
| **オフライン NPC 一括生成** | `python3 examples/batch_npc_voices.py` |
| **DAW プラグイン** *（CLAP / VST3 / AU）* | `cargo build --profile plugin -p chimera-plugin` |
| **ローカル 3D Studio** *（Rust `wasm32` + Bun）* | `cd web && bun install && bun run dev` · `bun run test` |

<details>
<summary><strong>REST API 全エンドポイントと音声クローン CLI</strong></summary>

<br />

| エンドポイント | 説明 |
| :--- | :--- |
| `GET /health` | エンジン・Conformer・音声クローン状態の確認 |
| `GET /v1/voices` | 基本声道、英語 6・中国語 5・日本語 4 プリセット、6 キャラクター、カスタムクローン一覧 |
| `POST /v1/audio/speech` | OpenAI 互換 TTS（`EN`/`ZH`/`JA`/`IPA`、5 感情、`.voice.json`、`wav`/`mp3`/`ogg`/`flac`） |
| `POST /v1/voices/clone` | 2〜15 秒音声から約 700 B の `.voice.json` を抽出し `voice_id` を登録 |
| `POST /v1/audio/sing` | 歌詞 + MIDI `[note, beats]` による物理歌唱合成 |
| `POST /v1/audio/beatbox` | プリセットまたはステップ記法による純物理ビートボックス |
| `POST /v1/audio/creature` | 異種生物発声（`songbird`, `seal`, `alligator`, `elephant`, `wolf`, `cat`, `elk`, `frog`） |

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone -F "file=@reference.wav" -F "mode=fast" -F "name=my_voice"
cargo run --release -p chimera-cli -- diagnose
cargo run --release -p chimera --example bench
```

</details>

---

<a id="architecture"></a>
## アーキテクチャ &amp; ベンチマーク

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-ja-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/architecture-ja-light.svg" />
  <img alt="Universal Throat システムアーキテクチャ：制御フロントエンド、96-192 kHz FDTD 物理コア + WebGPU 声学腔体、ブラウザ/DAW/API サーフェス" src="assets/architecture-ja-light.svg" width="100%" />
</picture>

| 指標 | 結果 | 検証方法 |
| :--- | :--- | :--- |
| **純物理 V7 英語（ブラウザ既定）** | ニューラル後処理 `0 B` · **0.42%** held16 WER · **約 12 MB** オンデマンド | `cargo test --release -p chimera --test v7_unified` |
| **発話品質（`CHCV0008` / Seed-TTS-Eval EN）** | **`UTMOSv2 3.693`**（80 文）· **2.09% norm WER**（1,088 文）· **16–0–0** CJK ブラインド全勝 | 学習時 MOS/UTMOS 損失 `0.00` |
| **5 秒物理音声クローン（約 700 B `.voice.json`）** | スタジオ **97.2%** Top-1 ID（`0.8103` WavLM-SV、性別 `100%`） | 100% クライアント側 WebGPU / CPU |
| **リアルタイム・エンジン契約** | オーディオスレッド確保 **0 B** · **16–96 kHz** ゼロ NaN · 1 コア **約 35%**（`96 kHz`） | `core_alloc`, `realtime`, `the_voice_holds` |

👉 技術解説：**[How We Simulated a 3D Physical Vocal Tract in Rust Without a Neural Vocoder](engineering-no-vocoder-fdtd.md)**

<details>
<summary><strong>詳細ベンチマーク表・13 構造 CGS 物理スタック・リポジトリ構成</strong></summary>

<br />

### 詳細評価（48 kHz 本番 Rust、`0.00` MOS/UTMOS 損失）

| 評価スイート | 指標 | 結果 | 備考 |
| :--- | :--- | :---: | :--- |
| **80 文英語（`sentences.tsv`）** | `UTMOSv2`（ALL80 / F40 / M40 / Held） | **3.6928 / 3.7029 / 3.6827 / 3.6472** | `UTMOST 4.1868` · `WER 1.66%` |
| **40 文未知表現（`expr40`）** | `UTMOSv2` / WER | **3.6390** / **0.62%** | 未知表現テスト |
| **公式 `Seed-TTS-Eval EN`（1,088 文）** | `whisper-large-v3` Mean / Corpus / Norm WER | **2.413% / 2.397% / 2.091%** | `UTMOSv2 3.6357` · **81.43%** 完全一致 |
| **スタジオクローン 6 プリセット（`PRE6`）** | `UTMOSv2` / `UTMOST`（`DEV6` · `VAL12`） | **3.5477 / 3.8733** · **3.5315 / 3.8675** | `ML / MF / MH / FI / FA / FC` |
| **中国語・日本語（`CHCL0003` LoRA）** | ブラインド A/B 対 Plan A · SHEET | ZH **8–0–0**（`1.30%` CER, `4.061`）· JA **8–0–0**（`4.109`） | 英語出力ビット完全一致 |
| **物理音声クローン（未知文）** | Top-1 ID / `WavLM-SV` / 性別 | スタジオ **97.2% / 0.810** · クリーン **50.0% / 0.767** · 実環境 **40.0% / 0.724** | 性別 `100%` · EN→ZH 検証済 |
| **CSD 50 曲歌唱（純 FDTD）** | 総合距離（↓） | **0.557** *（欠損音符 0）* | 腔体完全バイパス |

### 13 構造 CGS 物理コア
CGS 流体力学（$\rho = 1.14\times 10^{-3}\,\text{g/cm}^3$, $c = 35\,000\,\text{cm/s}$, $\mu = 1.86\times 10^{-4}\,\text{P}$）で直接計算：Birkholz–Titze 動的ジッパー声門、$Re^2$ ピッチ同期ジェット吸気雑音、Borda–Carnot 非線形損失付き分岐スタガードグリッド FDTD、Ishizaka–Flanagan 軟組織壁と RC 粘熱損失、650 Hz 咽頭粘膜共鳴器、Kolmogorov 乱流＋切歯摩擦音源、鼻腔、両側梨状陥凹、喉頭蓋谷、蝶形骨洞、3D 有限頭部バッフル放射。

### リポジトリ構成
- `engine/` — **EN v1 純物理 Route A** 独立 Rust FDTD 物理声道ソルバー（`rust_ut_clean` / `ut-clean` CLI + `159 KB` ゼロ確保 WASM ABI）
- `brain/` — 推論専用 Python パッケージ（`universal_throat`：PyTorch 参照定義、78 次元 `physics_contract`、`VoiceAssetCard` I/O、ONNX Runtime CLI）
- `weights/` — MIT 公開 FP16 ONNX チェックポイント（`c1_prosody.onnx`, `c2_renderer.onnx`, `b2_stft_analyzer.onnx`, `mel_enroll.onnx`）、`models.json`、英語 8 プリセットカード
- `crates/chimera/` — ヒープ確保ゼロの Rust FDTD 物理声道コア、純物理 V7 Unified、G2P／韻律、8 種生物音響
- `crates/chimera-wasm/` — Web Worker / AudioWorklet 向け WASM SIMD128 C-ABI ブリッジ
- `crates/chimera-cli/` — ネイティブ CLI レンダラー・デーモン・音響診断ツール
- `crates/chimera-plugin/` — クロスプラットフォーム CLAP / VST3 / AU DAW プラグイン
- `web/` — 3 言語（`EN / 中文 / 日本語`）React 3D Studio、WebGPU シェーダー、オンデマンド `.gz` 資産、テストスイート
- `tools/` — OpenAI 互換 FastAPI サーバー（`tools/api-server/`）、ComfyUI ノード（`tools/comfyui/`）、Docker Compose（`tools/docker/`）
- `examples/` — 6 キャラクター `.voice.json` パック、Node/Bun 例、一括 NPC 生成スクリプト
- `docs/` — 多言語ドキュメント、連携ガイド、技術解説

</details>

---

## コミュニティ・v1 アーカイブ・ライセンス

- **参加する**：**[Agent 異種声道 RFC (#1049)](https://github.com/babysor/UniversalThroat/issues/1049)** · **[スタートガイド &amp; ロードマップ (#1045)](https://github.com/babysor/UniversalThroat/issues/1045)** · **[Good First Issues](https://github.com/babysor/UniversalThroat/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)** · **[ショーケース (#1044)](https://github.com/babysor/UniversalThroat/issues/1044)** · **[第 9 種投票 (#1039)](https://github.com/babysor/UniversalThroat/issues/1039)**
- **2021 年 PyTorch MockingBird (v1) をお探しの方**：[`v1-legacy`](https://github.com/babysor/UniversalThroat/tree/v1-legacy) ブランチに無改変で保存されています（`git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git`）。
- **謝辞**：物理声道合成の原点となった **[CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)**（Jameson Hodge 氏）に深く感謝します。
- **ライセンス**：ソースコードは **[MIT License](../LICENSE)** で公開されています（著作権保護された音声は一切含まれません）。サードパーティ資産：[CMUdict](../web/public/data/CMUDICT-LICENSE.txt) · [Mandarin Pinyin](../web/public/data/MANDARIN-PINYIN-LICENSE.txt) · [OpenJTalk Dic](../web/public/data/OPENJTALK-DIC-LICENSE.txt) · [UD NLP](../web/public/data/NLP-UD-LICENSE.txt) · [BodyParts3D CT](../web/public/models/ATTRIBUTION.md)。
