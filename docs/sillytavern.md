# UniThroat + SillyTavern (Zero-VRAM Character Voices)

Give your [SillyTavern](https://github.com/SillyTavern/SillyTavern) characters **100% local, CPU-only voices** — including **23 built-in character presets** (`baritone`, `warm_alto`, `breathy_soprano`, `nasal_narrator`, `crisp_tenor`, studio EN/ZH/JA voices) and **5-second `~700 B` physical voice cloning** — without taking a single megabyte of VRAM away from your local RP LLM.

---

## 1. Start UniThroat Locally

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
./tools/quickstart.sh --serve
```

*(Requires Rust `cargo`, Python 3, and `ffmpeg` for SillyTavern's `mp3` audio requests. Or run `docker build -f tools/docker/Dockerfile -t unithroat . && docker run -p 8780:8780 unithroat`, which includes `ffmpeg`.)*

---

## 2. Configure SillyTavern (`OpenAI Compatible` TTS)

In SillyTavern, open **Extensions (cube icon) → TTS**:

1. Set **Select TTS Provider** to **`OpenAI Compatible`**
2. Fill in the provider settings:

| SillyTavern Field | Value |
| :--- | :--- |
| **Provider Endpoint** | `http://127.0.0.1:8780/v1/audio/speech` *(full path including `/v1/audio/speech`)* |
| **API Key** | Leave empty or set any placeholder (e.g. `local`) |
| **Model** | `unithroat` *(or leave default `tts-1`)* |
| **Available Voices** | `nova,shimmer,onyx,fable,alloy,echo,baritone,crisp_tenor,warm_alto,breathy_soprano,nasal_narrator,child,zh_qinghe,zh_chenye,ja_haruka,ja_kenji` |
| **Speed** | `1.0` *(accepts SillyTavern's full `0.25–4.0` slider; clamped internally to `0.5–1.8`)* |

3. Under **Voice Map**, assign any character to a distinct voice (e.g. `baritone` for a gruff knight, `breathy_soprano` or `nova` for a companion, `nasal_narrator` for the narrator, `ja_haruka` for Japanese characters).
4. Click the preview icon next to any voice to hear it immediately.

---

## 3. Built-in 6-Character Physical Voice Pack (`~400 B` each)

The server auto-preloads 6 original character vocal-tract profiles from [`examples/character_voices/`](../examples/character_voices/README.md):

```text
iron_commander,velvet_rogue,arcane_scholar,bright_companion,cyber_dispatcher,young_alchemist
```

Append any of these IDs to SillyTavern's **Available Voices** list (or paste [`examples/character_voices/sillytavern_voicemap.json`](../examples/character_voices/sillytavern_voicemap.json) into **Voice Map**), or render the full 6-character audio reel locally via `python3 examples/character_voices/render_scene.py`.

---

## 4. Give Any Character a Custom ~700 B Cloned Voice

Register a 2–15 second reference clip locally (zero audio samples stored in the engine — only 87 physical vocal-tract geometry parameters):

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone \
  -F "file=@character_ref.wav" -F "mode=fast" -F "name=captain_thorne"
```

Append the returned `voice_id` to SillyTavern's **Available Voices** comma-separated list, then pick it in **Voice Map**.

---

## Honest Notes & Tradeoffs

- **Best fit:** short-to-medium dialogue replies, multi-character voice variety on CPU-only/VRAM-constrained machines, and zero-GPU voice cloning.
- **Limitation:** very long multi-paragraph narration sounds more mechanical than large GPU neural TTS models. Try the browser demo first (100% offline) to judge the timbre before cloning: **[babysor.github.io/UniThroat](https://babysor.github.io/UniThroat/)**.
