# Open Pet Ethogram & Physical Vocal Grammar (`docs/pet-ethogram.md`)

**Universal Throat** exposes a declarative, zero-allocation physical vocalization architecture so contributors, bioacoustics researchers, and AI Agent builders can expand cat, dog, and songbird expressions **without writing Rust FDTD code**.

## 1. Available Physical Discrete Events (Zero-Alloc, `CHBC0005`-Compatible)

Triggered via `"!<event>": <0.1..1.0>` inside any `CallKey[]` timeline (`crates/chimera/src/creatures/types.rs`):

| Species | Event Key | Physical Mechanism | Primary Use Case |
| :--- | :--- | :--- | :--- |
| `cat` | `!click` | 4 ms anterior oral jaw/tooth impulse + 15 ms staccato glottal chop | Bird-watching `ekekek` chattering |
| `cat` | `!spit` | 20 ms explosive palatal air burst | Defensive spit-hiss onset |
| `wolf` / `dog` | `!sneeze` | 58 ms broadband unvoiced nasal + oral air burst (filtered by breed muzzle) | Canine **play-sneeze** ("I'm just playing!") |
| `wolf` / `dog` | `!sniff` | 40 ms focused nasal-cavity airflow rush | Curious sniffing |
| `wolf` / `dog` | `!pant` | 95 ms relaxed open-mouth unvoiced aspiration | Happy relaxed dog panting |
| `songbird` | `!snap` | 2.8 ms hard keratin beak-snap impulse | Mobbing / warning beak click |

## 2. Built-in 26-Expression Ethogram Repertoire (`web/src/ui/creatureEthogram.ts`)

Every expression automatically inherits the active individual pet's cloned `CreatureBodyProfile` (`tractScale`, `muzzleRatio`, `pitchScale`, `eqGainsDb`, `refEmb`) and supports continuous **`Arousal (0..1)`** and **`Urgency (0..1)`** modulation plus **2–4 call sequence composition**:

- **Cat (10):** `cat_greeting_trill`, `cat_question_meow`, `cat_maternal_mrrp`, `cat_feed_triple`, `cat_purr_meow` *(McComb solicitation purr bifurcation)*, `cat_long_plea`, `cat_closed_door`, `cat_ekekek`, `cat_yowl`, `cat_spit_hiss`.
- **Dog (10):** `dog_play_yap`, `dog_play_sneeze`, `dog_happy_pant`, `dog_husky_talk` *(continuous `tongue oo↔aa` + `mouth` speech)*, `dog_curious_sniff`, `dog_whimper_yawn`, `dog_content_sigh`, `dog_head_tilt_whine`, `dog_alert_boof`, `dog_pack_howl`.
- **Songbird (6):** `bird_antiphonal_duet` *(L/R syrinx self-duet)*, `bird_contact_peep`, `bird_begging_peeps`, `bird_cardinal_drop`, `bird_hawk_seet`, `bird_mobbing_chak`.

## 3. Acoustic X-Ray Decoder & Animal Welfare Boundaries

Rather than pretending to do literal word-for-word pet translation, the offline browser decoder (`decodeAnimalVocalization`) separates:
1. **Measurable Acoustic Readout:** median F0, pitch slope (semitones), call duration, vocal-tract scale, and voice regime.
2. **Ethogram Top-2 Behavioral Hypotheses:** calibrated probabilities grounded in bioacoustics literature, paired with an explicit reminder to read body posture and context.
3. **Optional Playful Paraphrase:** clearly separated behind a user toggle.
4. **Animal Welfare Guardrail:** when defensive high-arousal `hiss` or `growl` signatures are detected, stressful playback is suppressed and only calm/non-threatening replies are offered.

## 4. Contributing a New Pet Dialect or Expression (No Rust Needed!)

Add an entry to `ETHOGRAM_LIBRARY` in `web/src/ui/creatureEthogram.ts` with trilingual labels (`zh`, `en`, `ja`), `safeForPlayback`, and a `CallKey[]` trajectory — then run `bun test tests/creature-ethogram.test.ts` and open a PR referencing **[#1049](https://github.com/babysor/UniversalThroat/issues/1049)**!
