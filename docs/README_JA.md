<div align="center">

[English](../README.md) · [简体中文](README_ZH.md) · **日本語**
&nbsp;&nbsp;|&nbsp;&nbsp;
[3D Studio](https://babysor.github.io/UniThroat/) · [リリースノート 1.0](RELEASE_NOTES_v1.0.md) · [クイックスタート](#quick-start) · [エコシステム連携](#integrations) · [アーキテクチャ](#architecture)

<br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4">
  <img src="banner.jpg" alt="UniThroat — 映像を再生（音声オン）" width="100%" />
</a>

<h3>UniThroat · あらゆる声をクローンする</h3>

うちの猫の「ニャー」を **0.7 秒**だけ録音。その声をクローンして、犬とデュエットさせてみました。

[![3D Studio を試す](https://img.shields.io/badge/3D_Studio_を試す-インストール不要-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniThroat/)
&nbsp;
[![映像を再生](https://img.shields.io/badge/映像を再生-音声オン-C4452D?style=for-the-badge&logo=youtube&logoColor=white)](https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4)
&nbsp;
[![ビルド済み CLI v2.0.2](https://img.shields.io/badge/CLI_ダウンロード-v2.0.2-181715?style=for-the-badge&logo=rust&logoColor=white)](https://github.com/babysor/UniThroat/releases/latest)

<sub>
ブラウザで今すぐ試す：
<a href="https://babysor.github.io/UniThroat/?mode=speak&amp;sub=mimic&amp;lang=ja">Voice X-Ray</a> ·
<a href="https://babysor.github.io/UniThroat/?mode=speak">自分の声をクローン</a> ·
<a href="https://babysor.github.io/UniThroat/?mode=sing">声を演奏</a> ·
<a href="https://babysor.github.io/UniThroat/?duet=newyear&amp;lang=ja"><strong>2027 猫と犬のデュエット</strong></a> ·
<a href="https://babysor.github.io/UniThroat/?mode=bestiary">8 種の動物の声</a> ·
<a href="https://babysor.github.io/UniThroat/?mode=beatbox">ビートボックス</a>
&nbsp;·&nbsp;
<a href="https://github.com/babysor/UniThroat/stargazers"><img src="https://img.shields.io/github/stars/babysor/UniThroat?style=flat&amp;color=D97706&amp;label=%E2%98%85%20Star" alt="GitHub Stars" align="absmiddle" /></a>
<a href="https://github.com/babysor/UniThroat/actions/workflows/ci.yml"><img src="https://github.com/babysor/UniThroat/actions/workflows/ci.yml/badge.svg" alt="Rust Engine CI" align="absmiddle" /></a>
</sub>

</div>

---

## ひと鳴きから、一曲まるごと。

[元の鳴き声とクローンを聴き比べる](https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-ja.mp4)。次は[あなたの家の猫や犬の動画](https://babysor.github.io/UniThroat/?mode=bestiary&tab=clone&lang=ja)で。いつもの鳴き声で挨拶したり、歌ったり、ほかの動物とデュエットしたりできます。

- **自分の声をクローン。** EN v1 で声を 3 秒録音すると、まだ口にしたことのない英語のセリフも、自分の声で話せます。
- **Voice X-Ray で声の動きを見る。** 「ずっと待ってたよ」と言って、スロー再生。録音から推定した舌、あご、唇、声帯の動きを追えます。
- **感情を細かく調整。** 「帰ってきたんだ！」と「帰ってきたの？」。声の高さ、話す速さ、息の混ざり方、声帯の張りを一つずつ変えられます。
- **発声に使うニューラルネットワークはゼロ。** 声の波形は声道内の空気の流れと振動を物理シミュレーションして作ります。録音の分析や発話の設計にはニューラルネットワークを使います。

[動物の鳴き声 26 種](pet-ethogram.md) · [声を演奏する](examples/Atlas-Hum.json) · [エージェントに動物の声を](https://github.com/babysor/UniThroat/issues/1049)

<table>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-ja.mp4">
        <img src="assets/demo-cat-clone-ja.jpg" alt="作者の飼い猫 0.7 秒鳴き声の物理声道クローン実演：A/B 類似度比較 → 挨拶・甘え声 → 歓喜の歌（クリックして 8 秒音声付きデモを再生）" width="100%" />
      </a>
      <sub>わずか 0.7 秒の鳴き声から、猫が「歓喜の歌」を歌うまで。 <a href="https://babysor.github.io/UniThroat/?mode=bestiary&amp;lang=ja">15秒以内のペット動画で試す ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-ja.mp4">
        <img src="assets/demo-cat-dog-duet-ja.jpg" alt="猫 × 犬 物理声道デュエット実演：猫の声道クローン + 犬の声道クローン → 純物理 FDTD ビート付きジングルベル合唱（クリックして 12 秒音声付きデモを再生）" width="100%" />
      </a>
      <sub>猫と犬が「ジングルベル」をデュエット。音を出してお楽しみください。 <a href="https://babysor.github.io/UniThroat/?duet=jingle&amp;lang=ja">ライブ猫×犬デュエットを試す ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniThroat/">
        <img src="assets/demo-ct-airway.gif" alt="リアルタイム 3D CT 半透明声道と FDTD 気流シミュレーション" width="100%" />
      </a>
      <sub>舌の動きと空気の流れを追う。</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniThroat/">
        <img src="assets/demo-13-parts.gif" alt="13 の結合解剖構造と筋活動のシミュレーション・音響テレメトリ" width="100%" />
      </a>
      <sub>声帯から唇まで、動きをじっくり観察。</sub>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>
## クイックスタート

> `--depth 1` を付けると旧履歴をスキップし、約 420 MB 節約できます。

### 1. EN v1 純物理 Route A（TTS・3 秒クローン・Voice X-Ray）
独立したゼロ確保 Rust FDTD エンジン（`engine/`）と MIT 同梱 ONNX 重み（`weights/`）でローカル実行できます：

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
(cd engine && cargo test --release && cargo build --release --bin ut-clean)
pip install -e brain

unithroat --mode tts --text "I have been waiting for you." --voice en_01 --out tts.wav
unithroat --mode clone --text "Do you remember my voice?" --ref speaker_3s.wav --out cloned.wav
unithroat --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav
```

### 2. 多言語ネイティブ CLI（30 秒・Rust 不要）
Linux (`x86_64`)・macOS (`arm64` / `x86_64`)・Windows (`x86_64`) 向けビルド済みバイナリを初回自動取得・SHA-256 検証します：

```bash
./tools/quickstart.sh          # macOS / Linux / Git Bash -> quickstart.wav
# Windows PowerShell: .\tools\quickstart.ps1
```

`chimera-cli` や 6 キャラクターパックを直接実行することもできます：
```bash
cargo run --release -p chimera-cli -- render text speech "I have been waiting for you." female --conformer
cargo run --release -p chimera-cli -- render creature-call wolf howl wolf_howl --bio-cavity
python3 examples/character_voices/render_scene.py   # 約 400 B の 6 キャラクター音声 + ミックス
```

<a id="rest-api"></a>
### 3. OpenAI 互換ローカル TTS API（GPU 不要）

```bash
# クローン不要の 1 行 Docker（CPU のみ、Swagger UI: http://127.0.0.1:8780/docs）：
docker run -p 8780:8780 ghcr.io/babysor/unithroat:latest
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
node examples/node-tts/speech.mjs "I have been waiting for you." --voice nova --output speech.wav
```

<a id="integrations"></a>
### 4. エコシステム連携・ローカル開発

| 連携 / ターゲット | コマンド・ガイド |
| :--- | :--- |
| **依存ゼロ MCP Server** *（Claude Code / Cursor / Codex）* | `node tools/mcp-server/server.mjs` · [docs/mcp.md](mcp.md) · [Agent RFC #1049](https://github.com/babysor/UniThroat/issues/1049) |
| **ComfyUI カスタムノード** *（VRAM 0 MB・追加 pip 不要）* | `cd ComfyUI/custom_nodes && git clone --depth 1 https://github.com/babysor/UniThroat.git` · [docs/comfyui.md](comfyui.md) |
| **Open WebUI &amp; SillyTavern** | [docs/open-webui.md](open-webui.md) · [docs/sillytavern.md](sillytavern.md) · [6 キャラクターパック](../examples/character_voices/README.md) |
| **AI エージェント音声スキル** *（Claude Code / Cursor / Codex）* | `npx skills add .` *（または `npx skills add babysor/UniThroat`）* |
| **オフライン NPC 一括生成** | `python3 examples/batch_npc_voices.py` |
| **DAW プラグイン** *（CLAP / VST3 / AU）* | `cargo build --profile plugin -p chimera-plugin` |
| **ローカル 3D Studio** *（Rust `wasm32` + Bun）* | `cd web && bun install && bun run dev` · `bun run test` |

<details>
<summary><strong>REST API 全エンドポイントと音声クローン CLI</strong></summary>

<br />

| エンドポイント | 説明 |
| :--- | :--- |
| `GET /health` | Pure-Physical Route A EN v1（`ut-clean` + ONNX）と legacy Chimera エンジンの状態確認 |
| `GET /v1/voices` | Route A EN v1 ボイスカード 8 種（`en_01`–`en_08`）、クローンカード、中/日本語・キャラクター一覧 |
| `POST /v1/audio/speech` | OpenAI 互換 TTS — **Pure-Physical Route A EN v1 デフォルト**（`32 kHz` FDTD、ニューラルボコーダー不要）+ 中/日フォールバック |
| `POST /v1/voices/clone` | インプロセス 3 秒ボイスクローン（`mel_enroll.onnx`）-> `VoiceAssetCard` + `voice_id` |
| `POST /v1/audio/mimic` | Voice X-Ray — `b2_stft_analyzer` で 78 次元声道軌跡に分解し純 FDTD で再合成 |
| `POST /v1/audio/sing` | 歌詞 + MIDI `[note, beats]` による物理歌唱合成 |
| `POST /v1/audio/beatbox` | プリセットまたはステップ記法による純物理ビートボックス |
| `POST /v1/audio/creature` | 異種生物発声（`songbird`, `seal`, `alligator`, `elephant`, `wolf`, `cat`, `elk`, `frog`） |

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone -F "file=@reference_3s.wav" -F "name=my_voice"
curl -X POST http://127.0.0.1:8780/v1/audio/mimic -F "file=@speech.wav" --output mimic.wav
cargo run --release -p chimera-cli -- diagnose
```

</details>

---

<a id="architecture"></a>
## アーキテクチャ &amp; ベンチマーク

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-ja-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/architecture-ja-light.svg" />
  <img alt="UniThroat システムアーキテクチャ：制御フロントエンド、96-192 kHz FDTD 物理コア + WebGPU 声学腔体、ブラウザ/DAW/API サーフェス" src="assets/architecture-ja-light.svg" width="100%" />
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

- **参加する**：**[Agent 異種声道 RFC (#1049)](https://github.com/babysor/UniThroat/issues/1049)** · **[スタートガイド &amp; ロードマップ (#1045)](https://github.com/babysor/UniThroat/issues/1045)** · **[Good First Issues](https://github.com/babysor/UniThroat/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)** · **[ショーケース (#1044)](https://github.com/babysor/UniThroat/issues/1044)** · **[第 9 種投票 (#1039)](https://github.com/babysor/UniThroat/issues/1039)**
- **2021 年 PyTorch MockingBird (v1) をお探しの方**：[`v1-legacy`](https://github.com/babysor/UniThroat/tree/v1-legacy) ブランチに無改変で保存されています（`git clone --depth 1 -b v1-legacy https://github.com/babysor/UniThroat.git`）。
- **謝辞**：物理声道合成の原点となった **[CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)**（Jameson Hodge 氏）に深く感謝します。
- **ライセンス**：ソースコードは **[MIT License](../LICENSE)** で公開されています（著作権保護された音声は一切含まれません）。サードパーティ資産：[CMUdict](../web/public/data/CMUDICT-LICENSE.txt) · [Mandarin Pinyin](../web/public/data/MANDARIN-PINYIN-LICENSE.txt) · [OpenJTalk Dic](../web/public/data/OPENJTALK-DIC-LICENSE.txt) · [UD NLP](../web/public/data/NLP-UD-LICENSE.txt) · [BodyParts3D CT](../web/public/models/ATTRIBUTION.md)。
