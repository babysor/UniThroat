"""Unit tests for the Universal Throat EN v1 inference brain package."""
from __future__ import annotations

import json
import math
from pathlib import Path
import unittest

import numpy as np

from universal_throat import (
    BODY_NAMES,
    C1_CARD_BYTES,
    C2_CARD_BYTES,
    DYNAMIC_BOUNDS,
    GLOT_NAMES,
    PROP_NAMES,
    decode_profile,
    load_manifest,
    load_voice_card,
    neutral_card,
    neutral_profile_u,
    p78_schema,
    read_c1_card,
    read_c2_card,
    write_c1_card,
    write_c2_card,
)
from universal_throat.physics_contract import CLOSED
from universal_throat.features import (
    extract_b2_features,
    extract_f0_stats,
    extract_pitch_200hz,
    extract_ref_habits,
    extract_ref_mel,
    slaney_power_bank,
)
from universal_throat.text_frontend import (
    encode_c1_tokens,
    encode_c2_frames,
    insert_boundary_pauses,
    text_to_phones,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
WEIGHTS_DIR = REPO_ROOT / "weights"


class PhysicsContractTests(unittest.TestCase):
    def test_p78_schema_and_decode_profile(self) -> None:
        names, bounds, log_space = p78_schema()
        self.assertEqual(len(names[0]), 45)
        self.assertEqual(len(names[1]), 24)
        self.assertEqual(len(names[2]), 9)
        self.assertEqual(bounds.shape, (78, 2))
        self.assertEqual(log_space.shape, (78,))

        u = neutral_profile_u()
        self.assertEqual(u.shape, (78,))
        self.assertTrue(np.all((u >= 0.0) & (u <= 1.0)))

        body, glot, prop, u64 = decode_profile(u)
        self.assertEqual(body.shape, (len(BODY_NAMES),))
        self.assertEqual(glot.shape, (len(GLOT_NAMES),))
        self.assertEqual(prop.shape, (len(PROP_NAMES),))
        self.assertEqual(body.dtype, np.float32)
        self.assertEqual(prop.dtype, np.float64)
        self.assertEqual(u64.shape, (78,))
        # Shared anatomical scale k must match between BODY and GLOT.
        self.assertAlmostEqual(
            float(body[BODY_NAMES.index("k")]),
            float(glot[GLOT_NAMES.index("k")]),
            places=6,
        )
        # Zero-mid-notches invariant.
        self.assertEqual(float(body[BODY_NAMES.index("buccal")]), 0.0)
        self.assertEqual(float(body[BODY_NAMES.index("mod0_b2_scale")]), 0.0)

        # Endpoint check against EN v1 bounds.
        b0, _, p0, _ = decode_profile(np.zeros(78, dtype=np.float32))
        b1, _, p1, _ = decode_profile(np.ones(78, dtype=np.float32))
        self.assertAlmostEqual(float(p0[0]), 20.0, places=4)
        self.assertAlmostEqual(float(p1[0]), 350.0, places=4)
        self.assertAlmostEqual(float(p0[1]), -2.3, places=4)
        self.assertAlmostEqual(float(p1[1]), 1.5, places=4)
        self.assertAlmostEqual(float(b0[BODY_NAMES.index("k")]), 0.74, places=4)
        self.assertAlmostEqual(float(b1[BODY_NAMES.index("k")]), 1.10, places=4)
        # Closure floor must match Rust solver CLOSED = 0.0002 and route_a.json area_per_k2[0] = 5e-5.
        self.assertEqual(CLOSED, 0.0002)
        self.assertAlmostEqual(DYNAMIC_BOUNDS["area_per_k2"][0], 5e-5, places=12)


class VoiceCardTests(unittest.TestCase):
    def test_roundtrip_binary_cards(self) -> None:
        card = neutral_card(180.0)
        c2_bytes = write_c2_card(card.profile_u, card.speaker, card.tokens, card.f0_stats)
        c1_bytes = write_c1_card(card.profile_u, card.c1_speaker, card.c1_tokens, card.f0_stats)
        self.assertEqual(len(c2_bytes), C2_CARD_BYTES)
        self.assertEqual(len(c1_bytes), C1_CARD_BYTES)

        dec2 = read_c2_card(c2_bytes)
        dec1 = read_c1_card(c1_bytes)
        np.testing.assert_allclose(dec2["profile_u"], card.profile_u, atol=1e-6)
        np.testing.assert_allclose(dec1["profile_u"], card.profile_u, atol=1e-6)
        np.testing.assert_allclose(dec2["f0_stats"], card.f0_stats, atol=1e-6)
        self.assertEqual(dec2["tokens"].shape, (16, 320))
        self.assertEqual(dec1["tokens"].shape, (16, 192))

    def test_load_staged_manifest_and_cards(self) -> None:
        cards_dir = WEIGHTS_DIR / "cards"
        if not (cards_dir / "manifest.json").is_file():
            self.skipTest("weights/cards/manifest.json not present")
        entries = load_manifest(cards_dir / "manifest.json")
        self.assertEqual(len(entries), 8)
        for entry in entries:
            self.assertNotIn("speaker_id", entry)
            self.assertNotIn("ref_ids", entry)
            self.assertNotIn("max_abs_diff", entry)
            card = load_voice_card(cards_dir, entry["card_id"])
            self.assertEqual(card.profile_u.shape, (78,))
            self.assertEqual(card.tokens.shape, (16, 320))
            self.assertEqual(card.c1_tokens.shape, (16, 192))
            self.assertEqual(card.ref_habits.shape, (4,))


class FeatureAndTextTests(unittest.TestCase):
    def test_slaney_mel_pitch_habits_and_b2(self) -> None:
        sr = 32000
        t = np.arange(sr, dtype=np.float32) / sr
        # Synthetic 160 Hz harmonic tone
        audio = (0.3 * np.sin(2.0 * math.pi * 160.0 * t) + 0.15 * np.sin(4.0 * math.pi * 160.0 * t)).astype(np.float32)
        bank = slaney_power_bank(1024, 80, sr)
        self.assertEqual(bank.shape, (513, 80))
        ref_mel, ref_mask, power = extract_ref_mel(audio)
        self.assertEqual(ref_mel.shape, (1, 50, 80))
        self.assertEqual(ref_mask.shape, (1, 50))
        self.assertTrue(np.isfinite(ref_mel).all())

        f0, voiced = extract_pitch_200hz(audio, sr)
        self.assertEqual(f0.shape, (200,))
        self.assertGreater(float(voiced.mean()), 0.8)
        self.assertAlmostEqual(float(np.median(f0[voiced])), 160.0, delta=5.0)

        f0_stats = extract_f0_stats(f0, voiced)
        self.assertAlmostEqual(math.exp(float(f0_stats[0])), 160.0, delta=5.0)

        habits = extract_ref_habits(audio, power, f0, voiced)
        self.assertEqual(habits.shape, (4,))
        self.assertTrue(np.isfinite(habits).all())

        b2 = extract_b2_features(audio, sr, n_fft=512, tick_hz=64000)
        self.assertEqual(b2["stft"].shape, (1, 200, 257, 2))
        self.assertEqual(b2["power1024"].shape, (1, 200, 513))
        self.assertEqual(b2["pitch_hz"].shape, (1, 200))

    def test_text_frontend_encoding(self) -> None:
        models_json = WEIGHTS_DIR / "models.json"
        if not models_json.is_file():
            self.skipTest("weights/models.json not present")
        meta = json.loads(models_json.read_text(encoding="utf-8"))
        phones = text_to_phones("Hello world, it is 2026!")
        paused = insert_boundary_pauses(phones)
        c1_ids = encode_c1_tokens(paused, meta["c1"]["vocab"])
        self.assertEqual(c1_ids.ndim, 3)
        self.assertEqual(c1_ids.shape[2], 14)
        c2_ids = encode_c2_frames(paused, [4] * len(paused), meta["c2"]["vocab"])
        self.assertEqual(c2_ids.shape, (1, 4 * len(paused), 11))


class OptionalTorchModelsTests(unittest.TestCase):
    def test_forward_shapes(self) -> None:
        try:
            import torch
        except ImportError:
            self.skipTest("torch not installed")
        from universal_throat.models import (
            AcousticAnalyzer,
            MelVoiceEnroller,
            MotorRenderer,
            ProsodyBrain,
        )

        enroller = MelVoiceEnroller(d_model=64, n_spk_tokens=16, n_layers=1, n_heads=4).eval()
        spk, toks = enroller(torch.randn(1, 20, 80), torch.ones(1, 20, dtype=torch.bool))
        self.assertEqual(tuple(spk.shape), (1, 128))
        self.assertEqual(tuple(toks.shape), (1, 16, 64))

        c1 = ProsodyBrain(ipa_vocab_size=45, d_model=64, n_tok_layers=1, n_layers=1, n_heads=4).eval()
        ipa_toks = torch.zeros(1, 5, 14, dtype=torch.long)
        ipa_toks[0, :, 0] = torch.tensor([1, 10, 11, 12, 1])
        durs, track = c1(
            ipa_toks, spk, toks, torch.tensor([[5.0, 0.2]]), torch.zeros(1, 4), nfe=1
        )
        self.assertEqual(tuple(durs.shape), (1, 5))
        self.assertEqual(track.shape[0], 1)
        self.assertEqual(track.shape[2], 3)

        c2 = MotorRenderer(vocab_size=133, d_model=64, n_layers=1, n_heads=4, tick_hz=64000).eval()
        ctrl, spec, body, glot, prop = c2(
            torch.ones(1, 10, 11, dtype=torch.long),
            torch.randn(1, 10, 3),
            torch.full((1, 78), 0.5),
            spk,
            toks,
            torch.tensor([[5.0, 0.2]]),
            torch.zeros(1, 4),
        )
        self.assertEqual(tuple(ctrl.shape), (1, 10, 136))
        self.assertEqual(tuple(spec.shape), (1, 20, 22))
        self.assertEqual(tuple(body.shape), (1, 49))
        self.assertEqual(tuple(glot.shape), (1, 25))
        self.assertEqual(tuple(prop.shape), (1, 9))

        b2 = AcousticAnalyzer(d_model=64, n_layers=1, n_heads=4, n_fft=512, tick_hz=64000).eval()
        ctrl_b, spec_b, _, _, _, prof_b = b2(
            torch.randn(1, 10, 257, 2),
            torch.rand(1, 10, 513),
            torch.full((1, 10), 150.0),
            torch.zeros(1, 78),
        )
        self.assertEqual(tuple(ctrl_b.shape), (1, 10, 136))
        self.assertEqual(tuple(spec_b.shape), (1, 20, 22))
        self.assertEqual(tuple(prof_b.shape), (1, 78))


if __name__ == "__main__":
    unittest.main()
