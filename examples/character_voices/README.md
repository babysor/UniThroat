# 6-Character Physical Voice Pack (`~400 B` per voice)

Six original, zero-sample vocal-tract geometry presets spanning 96 Hz–252 Hz. Every `.voice.json` file is ~350–450 bytes of plain JSON describing pharynx/oral tract lengths, larynx height, epilarynx ring, nasal coupling, breathiness, and glottal tension — **no audio recordings, no GPU, and no neural vocoder**.

Each file works identically across:
- **`chimera` CLI** (`--profile examples/character_voices/<name>.voice.json`)
- **OpenAI-compatible API / Open WebUI / SillyTavern** (auto-preloaded on `./tools/quickstart.sh --serve`)
- **ComfyUI** (`UniThroatSpeak` custom node)
- **Browser 3D Studio** (`https://babysor.github.io/UniThroat/`)

| Voice ID | Archetype | Target F0 | Key Physical Anatomy | File |
| :--- | :--- | :---: | :--- | :--- |
| `iron_commander` | Deep resonant baritone | 96 Hz | Long pharynx (`1.12×`), low larynx (`-0.35`), strong epilarynx (`0.62`) | [iron_commander.voice.json](iron_commander.voice.json) |
| `velvet_rogue` | Warm, breathy contralto | 176 Hz | Open aspiration (`1.45`), breathiness (`0.14`), phrase creak (`0.18`) | [velvet_rogue.voice.json](velvet_rogue.voice.json) |
| `arcane_scholar` | Crisp, slightly nasal tenor | 124 Hz | Nasal coupling (`1.32`), velum bias (`0.11`), higher tension (`0.62`) | [arcane_scholar.voice.json](arcane_scholar.voice.json) |
| `bright_companion` | Clear, energetic soprano | 228 Hz | Shorter tract (`0.93×`), elevated larynx (`+0.22`), bright radiation | [bright_companion.voice.json](bright_companion.voice.json) |
| `cyber_dispatcher` | Tight, dry neutral alto | 192 Hz | Low breathiness (`0.01`), high tension (`0.66`), crisp articulation | [cyber_dispatcher.voice.json](cyber_dispatcher.voice.json) |
| `young_alchemist` | Youthful expressive voice | 252 Hz | Blended `child: 0.55`, compact tract (`0.88×`), brisk cadence | [young_alchemist.voice.json](young_alchemist.voice.json) |

## Render the Full 6-Character Scene (+ Wolf Howl)

```bash
python3 examples/character_voices/render_scene.py
# Writes 7 individual 48 kHz WAVs + out/character_voices/scene_mix.wav
```

## Use in SillyTavern

1. Start `./tools/quickstart.sh --serve` (all 6 IDs load automatically on `/v1/voices`).
2. Add to **Available Voices**:
   ```text
   iron_commander,velvet_rogue,arcane_scholar,bright_companion,cyber_dispatcher,young_alchemist
   ```
3. Or paste [sillytavern_voicemap.json](sillytavern_voicemap.json) into SillyTavern's **Voice Map**.

## Share Your Own `.voice.json`

Sculpt a character in the [Browser 3D Studio](https://babysor.github.io/UniThroat/) or clone a 5-second clip locally, then post your ~700 B JSON in **[Showcase #1044](https://github.com/babysor/UniThroat/issues/1044)**.
