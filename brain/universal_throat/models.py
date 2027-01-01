"""Inference-only PyTorch neural brain architecture reference for Universal Throat EN v1.

Contains the forward-only definitions of the four neural modules exported to ONNX:
  - `MelVoiceEnroller`: 80-mel Slaney 50 Hz Perceiver Resampler for 3s zero-shot voice enrollment.
  - `ProsodyBrain` (C1): Phonetic duration predictor + continuous-F0/voicing/RMS JiT-CFM with APG.
  - `MotorRenderer` (C2): 16-token speaker cross-attention DiT physical vocal-tract motor controller.
  - `AcousticAnalyzer` (B2): Lossless complex STFT + Mel-32 Conformer acoustic-to-physical analyzer.

All modules operate strictly in forward inference mode. Acoustic synthesis is
delegated to the pure-physical forward-only Rust FDTD waveguide solver (`engine/`).
"""
from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple

import torch
from torch import nn
from torch.nn import functional as F

from . import physics_contract as physics
from .features import slaney_power_bank

PAD, SIL, UNK = 0, 1, 2
PUNCT_COUNT = 8
IPA_ATTR_SIZES = (3, 4, PUNCT_COUNT + 1, 2, 2, 2, 47, 11, 4, 3, 5, 16)
DUR_LINEAR_SCALE = 25.0

CTRL_WIDTHS: Dict[str, int] = dict(
    A=36,
    A_vol=36,
    A_min=36,
    ph_len=1,
    or_len=1,
    Av=1,
    sub=1,
    drive=1,
    permission=1,
    pitch=1,
    oq=1,
    skew=1,
    sharpness=1,
    abduction=1,
    aspiration=1,
    gap=1,
    asymmetry=1,
    sonorant=1,
    vowel_gate=1,
    sheen=1,
    open_noise=1,
    jet=1,
    jet_shift=1,
    release=1,
    tail_asp=1,
    tail_creak=1,
)
CTRL_TOTAL_DIM = sum(CTRL_WIDTHS.values())


def shifted_euler_grid(num_steps: int, shift: float = 1.5) -> List[Tuple[float, float]]:
    """Noise-to-data shifted Euler integration schedule for 1..N step CFM rollout."""
    if int(num_steps) != num_steps or num_steps < 1:
        raise ValueError("num_steps must be a positive integer")
    shift = float(shift)
    if not math.isfinite(shift) or shift <= 0.0:
        raise ValueError("shift must be finite and positive")
    if shift == 1.0:
        dt = 1.0 / float(num_steps)
        return [(i * dt, dt) for i in range(num_steps)]
    pts = [
        (i / num_steps) / (shift + (1.0 - shift) * (i / num_steps))
        for i in range(num_steps + 1)
    ]
    return [(pts[i], pts[i + 1] - pts[i]) for i in range(num_steps)]


def _smoothstep(x: torch.Tensor, lo: float = 0.0, hi: float = 1.0) -> torch.Tensor:
    t = ((x - lo) / (hi - lo)).clamp(0.0, 1.0)
    return t.square() * (3.0 - 2.0 * t)


def _centered_tanh_forward(r: torch.Tensor, w: torch.Tensor) -> torch.Tensor:
    """Weighted zero-mean tanh(r - b) solved via damped Newton-bisection in FP64."""
    r64 = r.double()
    w64 = w.double().clamp_min(0.0)
    w_sum = w64.sum(-1, keepdim=True)
    w64 = torch.where(w_sum <= 1e-12, torch.ones_like(w64), w64)
    w_norm = w64 / w64.sum(-1, keepdim=True)
    lo = r64.amin(-1, keepdim=True)
    hi = r64.amax(-1, keepdim=True)
    b = (w_norm * r64).sum(-1, keepdim=True)
    for _ in range(12):
        y = torch.tanh(r64 - b)
        f = (w_norm * y).sum(-1, keepdim=True)
        fp = -(w_norm * (1.0 - y * y)).sum(-1, keepdim=True)
        lo = torch.where(f > 0.0, b, lo)
        hi = torch.where(f < 0.0, b, hi)
        mid = 0.5 * (lo + hi)
        safe_fp = torch.where(fp.abs() > 1e-15, fp, torch.full_like(fp, -1.0))
        cand = b - f / safe_fp
        use_newton = (fp.abs() > 1e-15) & (cand > lo) & (cand < hi)
        b = torch.where(f.abs() <= 1e-12, b, torch.where(use_newton, cand, mid))
    return torch.tanh(r64 - b).to(r.dtype)


def _pack_ctrl(c: Dict[str, torch.Tensor], glot: torch.Tensor) -> torch.Tensor:
    """Pack canonical 200 Hz physical controls into the 136-float solver CTRL plane."""
    g = dict(zip(physics.GLOT_NAMES, glot[:, :, None].unbind(1)))
    bias = g["foldOpenPhaseBias"]
    cut = bias.relu() * g["obstruentProtect"] * (1.0 - c["vowel_gate"])
    phase = (g["openPhase"] + bias).clamp(-0.05, 0.25) - g["openPhase"]
    shift = g["oqDelta"] + phase - cut
    u = (c["oq"] - 0.25) / 0.65
    odds_scale = (4.0 * shift / 0.65).exp()
    oq = 0.25 + 0.65 * u * odds_scale / (1.0 - u + u * odds_scale)
    frames = {
        **physics.FRAME_DEFAULTS,
        **c,
        "oq": oq,
        "voicing": c["permission"],
        "sharp": c["sharpness"],
        "f0_hz": c["F0"],
    }
    frame = torch.stack([torch.zeros_like(c["Psub"]) + frames[n] for n in physics.FRAME_NAMES], -1)
    scalar = torch.stack([c[n] for n in ("ph_len", "or_len", "Av", "sub", "Psub")], -1)
    return torch.cat((c["A"], c["A_vol"], c["A_min"], scalar, frame), -1)


def _pack_spec(
    c: Dict[str, torch.Tensor],
    body: torch.Tensor,
    ticks: int,
    *,
    tick_hz: int = 64000,
) -> torch.Tensor:
    """Pack aeroacoustic noise and jet controls into the 22-float solver SPEC plane."""
    b = dict(zip(physics.BODY_NAMES, body[:, :, None].unbind(1)))
    k = b["k"]
    a = c["A_min"]
    candidates = a[..., 1:].minimum(a[..., :-1])
    legal = (candidates >= physics.CLOSED) & (torch.arange(35, device=a.device) != 17)
    gap, index = candidates.masked_fill(~legal, torch.inf).min(-1)
    live = (gap < 0.9 * k.square()) & (c["jet"] > 0.0) & (c["Psub"] > 0.0)
    gap = torch.where(live, gap, 0.0)
    norm = gap / k.square()
    site = index.to(a.dtype) + 1.0
    ph, oral = c["ph_len"], c["or_len"]
    dx = torch.where(site <= 18.0, ph, oral) / 18.0
    center = torch.where(site <= 18.0, 0.0, ph) + (site - 0.5 - 18.0 * (site > 18.0)) * dx
    behind = (ph + 16.0 * oral / 18.0 - center - 2.5 * c["jet_shift"] * dx) / k
    reach = (0.9 * k / dx + 0.5).floor().clamp_min(1.0)
    target, back = (site + reach).clamp_max(35.0), (site - reach).clamp_min(1.0)
    abd = c["abduction"] / k.square()
    om = a[..., 18:].amin(-1) / k.square()
    lab = 1.0 - _smoothstep(a[..., -1] / k.square())
    vf = (
        _smoothstep(c["permission"], 0.28, 0.58)
        * (1.0 - _smoothstep(abd, 0.12, 0.22))
        * _smoothstep(om, 0.02, 0.07)
        * (1.0 - _smoothstep(om, 0.85, 1.5))
    )
    active = ((1.0 - 0.5 * vf) * (1.0 + (b["voicedNoiseScale"] - 1.0) * vf)).clamp(0.1, 1.25)
    weight = (
        _smoothstep(behind, 1.42, 1.58)
        * (1.0 - _smoothstep(behind, 2.6, 4.0))
        * (1.0 - _smoothstep(norm, 0.2, 0.5))
    )
    bright = weight * (1.0 - _smoothstep(lab, 0.15, 0.3)) * (1.0 - _smoothstep(behind, 1.9, 2.1))
    burst = c["release"] * _smoothstep(abd, 0.0, 0.06)
    wl = _smoothstep(lab, 0.15, 0.55)
    flat = (
        (1.0 - _smoothstep(behind, 1.38, 1.55))
        * _smoothstep(norm, 0.02, 0.06)
        * (wl * (1.0 - _smoothstep(norm, 0.16, 0.20)) + (1.0 - wl) * _smoothstep(behind, -0.10, 0.1))
    )
    comp = (0.75 / norm.clamp_min(0.04)).minimum(torch.where(lab > 0.5, 3.2, 2.8)).clamp_min(1.0)
    comp = torch.where((target == site) & ((lab > 0.5) | (abd > 0.08)), comp, 1.0)
    sg = (
        1.364e-6
        * 2.44474
        / (k**3)
        * (1.0 - _smoothstep(norm, 0.35, 0.9))
        * comp
        * (1.0 + 2.0 * burst)
        * (1.0 - 0.8 * bright)
        * b["constrictionNoiseScale"]
        * c["jet"]
    )
    tg = (
        3.0e-6
        * 1.59133
        / (k**3)
        * weight
        * (1.0 + (1.65 * b["alvBoostScale"] - 1.0) * bright)
        * (1.0 + burst)
        * b["teethNoiseScale"]
        * c["jet"]
    )
    tooth = torch.full_like(site, 34.0)
    route = dict(
        site=site,
        back=back,
        target=target,
        teeth=tooth,
        tf=tooth,
        tf2=tooth + 1.0,
        blend=bright,
        switchable=((lab < 0.3) & (behind > 0.25) & (behind < 1.45)).to(a.dtype),
        enabled=1.0 + (weight > 0.001).to(a.dtype),
        bright=bright,
        gap=gap,
        flat=flat,
        lab=wl,
        burst=burst,
        behind=behind,
        active=active,
        sg=sg,
        tg=tg,
        scale=b["teeth_scale"].expand_as(site),
    )
    values = {n: torch.where(live, x, 0.0) for n, x in route.items()}
    shade = 1.0 - 0.30 * b["sonorantShadeScale"] * c["sonorant"]
    asp = c["s_asp"]
    values["sheen"] = b["sheenBase"] * b["sheenScale"] * c["sheen"] * shade
    values["opened"] = b["sheenBase"] * (b["openAspiration"] + 16.0 * asp) * c["open_noise"] * shade
    values["low"] = 900.0 * (b["openAspLow"] + 22.0 * asp) * c["open_noise"] * shade

    clock = torch.arange(0, ticks, physics.spec_hop(tick_hz), device=body.device) // (tick_hz // 200)
    spec = torch.stack([values[n] for n in physics.SPEC_NAMES], -1).index_select(1, clock)
    if "fast_spec" in c:
        fields = dict(zip(physics.SPEC_NAMES, spec.unbind(-1)))
        residual = c["fast_spec"][:, : clock.numel()].unbind(-1)
        for key, names, r in zip(
            ("sheen", "open_noise", "jet"),
            (("sheen",), ("opened", "low"), ("sg", "tg")),
            residual,
        ):
            scale = 1.0 + (1.0 - 0.5 * c[key].index_select(1, clock)) * r
            for name in names:
                fields[name] = fields[name] * scale
        spec = torch.stack([fields[n] for n in physics.SPEC_NAMES], -1)
    return spec


# ---------------------------------------------------------------------------
# Shared Neural Primitives
# ---------------------------------------------------------------------------


class SwiGLUFFN(nn.Module):
    """SwiGLU feed-forward layer with 64-aligned hidden width."""

    def __init__(self, d_model: int, mult: int = 3):
        super().__init__()
        inner = max(64, int(round(d_model * mult * 2 / 3 / 64)) * 64)
        self.w_gate_up = nn.Linear(d_model, 2 * inner, bias=False)
        self.w_down = nn.Linear(inner, d_model, bias=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        gate, up = self.w_gate_up(x).chunk(2, dim=-1)
        return self.w_down(F.silu(gate) * up)


class RoPEDiTBlock(nn.Module):
    """DiT block with RMSNorm, RoPE, Q/K RMSNorm, speaker-token cross-attention, SwiGLU, and AdaLN."""

    def __init__(self, d_model: int, n_heads: int, ffn_mult: int = 3, use_spk_ca: bool = True):
        super().__init__()
        if d_model % n_heads != 0 or (d_model // n_heads) % 2 != 0:
            raise ValueError("d_model must be divisible by n_heads with an even head_dim")
        self.heads = n_heads
        self.head_dim = d_model // n_heads
        self.register_buffer(
            "inv_freq",
            10000.0 ** (-torch.arange(0, self.head_dim, 2) / self.head_dim),
            persistent=False,
        )
        self.sa_norm = nn.RMSNorm(d_model, eps=1e-6)
        self.q_norm = nn.RMSNorm(self.head_dim, eps=1e-6)
        self.k_norm = nn.RMSNorm(self.head_dim, eps=1e-6)
        self.qkv = nn.Linear(d_model, 3 * d_model, bias=False)
        self.sa_out = nn.Linear(d_model, d_model, bias=False)

        self.use_spk_ca = use_spk_ca
        if use_spk_ca:
            self.ca_norm = nn.RMSNorm(d_model, eps=1e-6)
            self.ca_q = nn.Linear(d_model, d_model, bias=False)
            self.ca_kv = nn.Linear(d_model, 2 * d_model, bias=False)
            self.ca_out = nn.Linear(d_model, d_model, bias=False)

        self.ff_norm = nn.RMSNorm(d_model, eps=1e-6)
        self.ff = SwiGLUFFN(d_model, ffn_mult)
        self.adaln = nn.Sequential(nn.SiLU(), nn.Linear(128, 6 * d_model))

    def _split(self, y: torch.Tensor) -> torch.Tensor:
        return y.unflatten(-1, (self.heads, self.head_dim)).transpose(1, 2)

    def _rope(self, x: torch.Tensor) -> torch.Tensor:
        phase = torch.arange(x.size(2), device=x.device)[:, None] * self.inv_freq
        cos, sin = phase.cos().to(x), phase.sin().to(x)
        even, odd = x[..., ::2], x[..., 1::2]
        return torch.stack((even * cos - odd * sin, even * sin + odd * cos), dim=-1).flatten(-2)

    def forward(
        self,
        x: torch.Tensor,
        cond: torch.Tensor,
        valid: torch.Tensor,
        spk_tokens: Optional[torch.Tensor] = None,
    ) -> torch.Tensor:
        shift_sa, scale_sa, gate_sa, shift_ff, scale_ff, gate_ff = (
            self.adaln(cond).unsqueeze(1).chunk(6, dim=-1)
        )
        h = self.sa_norm(x) * (1.0 + scale_sa) + shift_sa
        q, k, v = (self._split(t) for t in self.qkv(h).chunk(3, dim=-1))
        q = self._rope(self.q_norm(q))
        k = self._rope(self.k_norm(k))
        has_any = valid.any(dim=-1, keepdim=True)
        attn_mask = (valid | ~has_any)[:, None, None, :]
        y = F.scaled_dot_product_attention(q, k, v, attn_mask=attn_mask).transpose(1, 2).flatten(-2)
        y = y.masked_fill(~valid[..., None], 0.0)
        x = x + gate_sa * self.sa_out(y)

        if self.use_spk_ca and spk_tokens is not None:
            cq = self._split(self.ca_q(self.ca_norm(x)))
            ck, cv = (self._split(t) for t in self.ca_kv(spk_tokens).chunk(2, dim=-1))
            cy = F.scaled_dot_product_attention(cq, ck, cv).transpose(1, 2).flatten(-2)
            x = x + self.ca_out(cy)

        hf = self.ff_norm(x) * (1.0 + scale_ff) + shift_ff
        x = x + gate_ff * self.ff(hf)
        return x.masked_fill(~valid[..., None], 0.0)


class RoPEDiTBackbone(nn.Module):
    """Stack of `RoPEDiTBlock` layers with final RMSNorm."""

    def __init__(
        self,
        d_model: int = 256,
        n_layers: int = 4,
        n_heads: int = 4,
        ffn_mult: int = 3,
        use_spk_ca: bool = True,
    ):
        super().__init__()
        self.blocks = nn.ModuleList(
            RoPEDiTBlock(d_model, n_heads, ffn_mult, use_spk_ca=use_spk_ca)
            for _ in range(n_layers)
        )
        self.final_norm = nn.RMSNorm(d_model, eps=1e-6)

    def forward(
        self,
        x: torch.Tensor,
        cond: torch.Tensor,
        valid: torch.Tensor,
        spk_tokens: Optional[torch.Tensor] = None,
    ) -> torch.Tensor:
        for blk in self.blocks:
            x = blk(x, cond, valid, spk_tokens)
        return self.final_norm(x).masked_fill(~valid[..., None], 0.0)


class StaticSpeakerDecoder(nn.Module):
    """Maps 128-D speaker embedding to 78-D anatomical `profile_u` and `(BODY, GLOT, PROP)`."""

    def __init__(
        self,
        spk_dim: int = 128,
        *,
        unlock_phi_trachea: bool = True,
        widened_bounds: bool = True,
        zero_mid_notches: bool = True,
    ):
        super().__init__()
        self.unlock_phi_trachea = bool(unlock_phi_trachea)
        self.widened_bounds = bool(widened_bounds)
        self.zero_mid_notches = bool(zero_mid_notches)
        names, bounds_np, log_space_np = physics.p78_schema(
            unlock_phi_trachea=unlock_phi_trachea,
            widened_bounds=widened_bounds,
        )
        self.names = names
        total = sum(len(g) for g in names)
        self.projection = nn.Linear(spk_dim, total)
        self.register_buffer("bounds", torch.from_numpy(bounds_np), persistent=False)
        self.register_buffer("log_space", torch.from_numpy(log_space_np), persistent=False)
        notch_mask = torch.ones(total, dtype=torch.float64)
        if self.zero_mid_notches:
            for nm in ("buccal", "mod0_b2_scale"):
                notch_mask[self.names[0].index(nm)] = 0.0
        self.register_buffer("_notch_mask", notch_mask, persistent=False)

    def predict_logits(self, z_spk: torch.Tensor) -> torch.Tensor:
        return self.projection(z_spk)

    def profile_u(self, logits: torch.Tensor) -> torch.Tensor:
        u = logits.double().sigmoid()
        return u * self._notch_mask if self.zero_mid_notches else u

    def decode_profile(
        self, u: torch.Tensor
    ) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        u64 = u.double()
        lo, hi = self.bounds.unbind(1)
        start = torch.where(self.log_space, lo, 1.0)
        stop = torch.where(self.log_space, hi, 1.0)
        geom = (start.log() + u64 * (stop / start).log()).exp()
        physical = torch.where(self.log_space, geom, lo + u64 * (hi - lo))
        parts = physical.split([len(g) for g in self.names], -1)
        body, glot, prop = (
            dict(zip(names, values.unbind(-1))) for names, values in zip(self.names, parts)
        )
        k = body["k"]
        glot["k"] = k
        one = torch.ones_like(k)
        zero = torch.zeros_like(k)
        body["L_cm"] = (8.712 + 8.3) * k
        if not self.unlock_phi_trachea:
            body["phi"] = one * (8.712 / 17.012)
            body["trachea_area_scale"] = one
        if self.zero_mid_notches:
            body["buccal"] = zero
            body["mod0_b2_scale"] = zero
        body.update(sublingual=0.35 * one, mix=zero, stopMix=zero)

        def pack(fields: Dict[str, torch.Tensor], order: Tuple[str, ...]) -> torch.Tensor:
            return torch.stack([fields[n] for n in order], -1)

        return (
            pack(body, physics.BODY_NAMES).float(),
            pack(glot, physics.GLOT_NAMES).float(),
            pack(prop, physics.PROP_NAMES),
            u64,
        )


class CanonicalCtrlDecoder(nn.Module):
    """Forward-only physical motor coordinate decoder from 200 Hz latent features."""

    def __init__(self, input_dim: int = 320, *, center_lengths: bool = True, pause_init_fix: bool = True):
        super().__init__()
        self.center_lengths = bool(center_lengths)
        self.pause_init_fix = bool(pause_init_fix)
        self.projection = nn.Linear(input_dim, CTRL_TOTAL_DIM)

    def forward(
        self,
        features: torch.Tensor,
        pitch_carrier: torch.Tensor,
        body: torch.Tensor,
        *,
        valid: Optional[torch.Tensor] = None,
    ) -> Dict[str, torch.Tensor]:
        logits = self.projection(features)
        raw = {
            n: v.squeeze(-1) if width == 1 else v
            for (n, width), v in zip(
                CTRL_WIDTHS.items(), logits.float().split(list(CTRL_WIDTHS.values()), -1)
            )
        }
        k = body[:, physics.BODY_NAMES.index("k"), None].float()
        k2 = k.square()
        lo, hi = physics.DYNAMIC_BOUNDS["area_per_k2"]
        span = math.log(hi / lo)
        center = math.log(1.5 / lo) / span
        bias = math.log(center / (1.0 - center))
        log_area = (2.0 * raw["A"] + bias).sigmoid()
        volume = raw["A_vol"].sigmoid()
        minimum = (raw["A_min"] + 2.0).sigmoid()
        area = k2[..., None] * lo * (span * log_area).exp()
        c: Dict[str, torch.Tensor] = dict(
            A=area,
            A_vol=0.02 + area * (1.0 + 0.5 * volume),
            A_min=area * minimum,
        )

        def unit(name: str, slope: float = 2.0, offset: float = 0.0) -> torch.Tensor:
            return (slope * raw[name] + offset).sigmoid()

        def bounded(name: str, slope: float = 2.0, offset: float = 0.0) -> torch.Tensor:
            lo_b, hi_b = physics.DYNAMIC_BOUNDS[name]
            return lo_b + (hi_b - lo_b) * unit(name, slope, offset)

        perm_offset = 0.0 if self.pause_init_fix else 1.5
        drive_offset = -0.5 if self.pause_init_fix else 0.0
        creak_offset = -2.2 if self.pause_init_fix else 0.0
        perm_u = (2.0 * raw["permission"] + perm_offset).sigmoid()

        length = body[:, physics.BODY_NAMES.index("L_cm"), None]
        phi = body[:, physics.BODY_NAMES.index("phi"), None]
        if self.center_lengths and logits.size(1):
            v_mask = torch.ones_like(perm_u) if valid is None else valid.to(perm_u.dtype)
            w = v_mask * ((perm_u - 0.15) / 0.35).clamp(0.0, 1.0)
            w = torch.where(w.sum(-1, keepdim=True) < 1.0, v_mask, w)
            c["ph_len"] = length * phi * (1.0 + 0.20 * _centered_tanh_forward(raw["ph_len"], w))
            c["or_len"] = length * (1.0 - phi) * (1.0 + 0.20 * _centered_tanh_forward(raw["or_len"], w))
        else:
            c["ph_len"] = length * phi * (1.0 + 0.20 * raw["ph_len"].tanh())
            c["or_len"] = length * (1.0 - phi) * (1.0 + 0.20 * raw["or_len"].tanh())

        c["Av"] = 0.8 * k2 * unit("Av", 3.0, -3.0)
        c["sub"] = 0.35 * k2 * unit("sub", 3.0, -2.0)
        drive = unit("drive", 2.0, drive_offset)
        c["Psub"] = (12552.0 * drive).clamp_min(torch.finfo(drive.dtype).tiny)
        c["effort_pressure"] = c["Psub"] / 980.665
        c["permission"] = perm_u
        c["F0"] = pitch_carrier.float()
        c["oq"] = bounded("oq")
        c["skew"] = bounded("skew")
        c["sharpness"] = bounded("sharpness")
        c["abduction"] = 0.5 * k2 * unit("abduction", 2.0, -3.5)
        c["aspiration"] = bounded("aspiration", 3.0, -1.8)
        c["d_gap"] = 0.20 * raw["gap"].tanh()
        c["s_asym"] = 0.48 * raw["asymmetry"].tanh()
        c["sonorant"] = unit("sonorant")
        c["vowel_gate"] = unit("vowel_gate")
        c["sheen"] = bounded("sheen")
        c["open_noise"] = bounded("open_noise")
        c["jet"] = bounded("jet", 1.0, -1.0)
        c["jet_shift"] = raw["jet_shift"].tanh()
        c["release"] = unit("release", 3.0, -4.0)
        c["tail_asp"] = bounded("tail_asp", 3.0, -1.8)
        c["tail_creak"] = unit("tail_creak", 2.0, creak_offset)

        minimum_a = c["A_min"]
        c["contact"] = 1.0 - _smoothstep(minimum_a.amin(-1) / (0.12 * k2))
        c["closure"] = 1.0 - _smoothstep(minimum_a[..., 18:].amin(-1) / (0.12 * k2))
        c["tail"] = 1.0 - _smoothstep(c["effort_pressure"] / 6.8)
        c["s_asp"] = torch.lerp(c["aspiration"], c["tail_asp"], c["tail"])
        return c


class FastSpecHead(nn.Linear):
    """Sub-frame aeroacoustic modulation residual head."""

    def __init__(self, d_model: int, tick_hz: int = 64000):
        self.hop = tick_hz // 200
        self.spec_hop = physics.spec_hop(tick_hz)
        self.slots = (self.hop + self.spec_hop - 1) // self.spec_hop
        super().__init__((d_model + self.slots - 1) // self.slots, 3)

    def forward(self, h: torch.Tensor) -> torch.Tensor:
        t = torch.arange(0, h.size(1) * self.hop, self.spec_hop, device=h.device)
        index = (t // self.hop) * self.slots + (t % self.hop) // self.spec_hop
        pad = self.slots * self.in_features - h.size(-1)
        if pad:
            h = F.pad(h, (0, pad))
        slots = super().forward(h.reshape(h.size(0), -1, self.in_features))
        return slots.index_select(1, index).float().tanh()


# ---------------------------------------------------------------------------
# 1. MelVoiceEnroller (Zero-Shot Reference Voice Encoder)
# ---------------------------------------------------------------------------


class _PerceiverResamplerBlock(nn.Module):
    def __init__(self, d_model: int, n_heads: int):
        super().__init__()
        self.norm = nn.LayerNorm(d_model)
        self.attn = nn.MultiheadAttention(d_model, n_heads, bias=False, batch_first=True)
        self.ff = nn.Sequential(
            nn.LayerNorm(d_model),
            nn.Linear(d_model, 2 * d_model),
            nn.GELU(),
            nn.Linear(2 * d_model, d_model),
        )

    def forward(
        self, queries: torch.Tensor, frames: torch.Tensor, padding_mask: torch.Tensor
    ) -> torch.Tensor:
        update, _ = self.attn(
            self.norm(queries), frames, frames, key_padding_mask=padding_mask, need_weights=False
        )
        queries = queries + update
        return queries + self.ff(queries)


class MelVoiceEnroller(nn.Module):
    """Perceiver Resampler reference encoder (`mel_enroll.onnx`).

    Resamples 50 Hz Slaney 80-mel power log1p frames into a 128-D speaker
    embedding plus `n_spk_tokens` (16) cross-attention conditioning tokens.
    """

    def __init__(
        self,
        mel_bins: int = 80,
        d_model: int = 320,
        n_spk_tokens: int = 16,
        n_layers: int = 2,
        n_heads: int = 4,
    ):
        super().__init__()
        self.frame_norm = nn.LayerNorm(mel_bins)
        self.conv1 = nn.Conv1d(mel_bins, d_model // 2, 3, padding=1)
        self.conv2 = nn.Conv1d(d_model // 2, d_model, 3, stride=2, padding=1)
        self.queries = nn.Parameter(torch.randn(n_spk_tokens, d_model) * 0.02)
        self.blocks = nn.ModuleList(
            _PerceiverResamplerBlock(d_model, n_heads) for _ in range(n_layers)
        )
        self.norm = nn.LayerNorm(d_model)
        self.speaker = nn.Sequential(nn.Linear(d_model, 128), nn.LayerNorm(128))

    def forward(
        self, ref_mel: torch.Tensor, ref_mask: torch.Tensor
    ) -> Tuple[torch.Tensor, torch.Tensor]:
        if ref_mel.ndim == 3:
            ref_mel, ref_mask = ref_mel[:, None], ref_mask[:, None]
        b = ref_mel.size(0)
        mask = ref_mask.flatten(0, 1).bool()
        x = ref_mel.flatten(0, 1).float().masked_fill(~mask[..., None], 0.0)
        x = self.frame_norm(x).transpose(1, 2).masked_fill(~mask[:, None], 0.0)
        x = F.silu(self.conv1(x)).masked_fill(~mask[:, None], 0.0)
        mask = F.max_pool1d(mask[:, None].float(), 2, stride=2, ceil_mode=True).bool()
        x = F.silu(self.conv2(x)).masked_fill(~mask, 0.0)
        frames = x.transpose(1, 2).reshape(b, -1, x.size(1))
        padding = ~mask.reshape(b, -1)
        tokens = self.queries.expand(b, -1, -1)
        for blk in self.blocks:
            tokens = blk(tokens, frames, padding)
        tokens = self.norm(tokens)
        return self.speaker(tokens.mean(1)), tokens


# ---------------------------------------------------------------------------
# 2. ProsodyBrain (C1 Continuous-F0 CFM + APG)
# ---------------------------------------------------------------------------


class IPAEmbedding(nn.Module):
    """Phonetic symbol + 12 articulatory/prosodic attribute embedding."""

    def __init__(self, vocab_size: int = 45, d_model: int = 192):
        super().__init__()
        self.symbol = nn.Embedding(vocab_size, d_model, padding_idx=PAD)
        self.attrs = nn.Embedding(sum(IPA_ATTR_SIZES), 16)
        self.register_buffer(
            "offsets", torch.tensor((0, *IPA_ATTR_SIZES[:-1])).cumsum(0), persistent=False
        )
        self.register_buffer(
            "attr_max", torch.tensor([s - 1 for s in IPA_ATTR_SIZES]), persistent=False
        )
        width = d_model + 16 * len(IPA_ATTR_SIZES)
        self.project = nn.Sequential(nn.RMSNorm(width, eps=1e-6), nn.Linear(width, d_model))
        self.null_semantic = nn.Parameter(torch.zeros(d_model))

    def forward(self, tokens: torch.Tensor) -> torch.Tensor:
        sym = self.symbol(tokens[..., 0])
        attr_ids = tokens[..., 1:-1].clamp(min=0).minimum(self.attr_max)
        attrs = self.attrs(attr_ids + self.offsets).flatten(-2)
        return self.project(torch.cat((sym, attrs), -1)) + self.null_semantic


class DurationPredictor(nn.Module):
    """Two-layer convolutional phone duration predictor."""

    def __init__(self, d_model: int = 192):
        super().__init__()
        self.convs = nn.ModuleList(nn.Conv1d(d_model, d_model, 3, padding=1) for _ in range(2))
        self.norms = nn.ModuleList(nn.LayerNorm(d_model) for _ in range(2))
        self.out = nn.Linear(d_model, 1)

    def forward(self, x: torch.Tensor, valid: torch.Tensor) -> torch.Tensor:
        for conv, norm in zip(self.convs, self.norms):
            x = conv(x.transpose(1, 2)).transpose(1, 2)
            x = F.silu(norm(x)).masked_fill(~valid[..., None], 0.0)
        return F.softplus(self.out(x).squeeze(-1)).masked_fill(~valid, 0.0)


class LengthRegulator(nn.Module):
    """Expands phone-level encodings onto the 200 Hz frame clock with fractional position."""

    def __init__(self, d_model: int = 192):
        super().__init__()
        self.position = nn.Linear(3, d_model)

    def forward(
        self, x: torch.Tensor, durations: torch.Tensor, max_frames: Optional[int] = None
    ) -> Tuple[torch.Tensor, torch.Tensor]:
        ends = durations.cumsum(1)
        if max_frames is None:
            max_frames = max(1, int(ends[:, -1].max().item()))
        frame = torch.arange(max_frames, device=x.device)[None, :].expand(x.size(0), -1)
        live = frame < ends[:, -1:]
        idx = (frame[..., None] >= ends[:, None, :]).long().sum(-1).clamp_max(x.size(1) - 1)
        n = durations.gather(1, idx)
        pos = (frame - ends.gather(1, idx) + n).float() / n.clamp_min(1)
        features = torch.stack((pos, 1.0 - pos, n.float().log1p()), -1)
        repeated = x.gather(1, idx[..., None].expand(-1, -1, x.size(-1)))
        return (repeated + self.position(features)).masked_fill(~live[..., None], 0.0), live


class ProsodyBrain(nn.Module):
    """C1 Prosody Brain (`c1_prosody.onnx`): IPA durations + 4-step APG JiT-CFM prosody track."""

    def __init__(
        self,
        ipa_vocab_size: int = 45,
        d_model: int = 192,
        n_tok_layers: int = 2,
        n_layers: int = 6,
        n_heads: int = 4,
        ffn_mult: int = 3,
        ref_habit_dim: int = 4,
        t_eps: float = 0.05,
        t_shift: float = 1.5,
    ):
        super().__init__()
        self.t_eps = float(t_eps)
        self.t_shift = float(t_shift)
        self.ref_habit_dim = int(ref_habit_dim)

        self.text = IPAEmbedding(ipa_vocab_size, d_model)
        self.sil = nn.Parameter(torch.zeros(d_model))
        self.null_text = nn.Parameter(torch.zeros(d_model))
        self.null_spk = nn.Parameter(torch.zeros(128))
        self.cond_proj = nn.Sequential(
            nn.Linear(130 + ref_habit_dim, 128), nn.RMSNorm(128, eps=1e-6)
        )
        self.encoder = RoPEDiTBackbone(d_model, n_tok_layers, n_heads, ffn_mult, use_spk_ca=True)
        self.duration = DurationPredictor(d_model)
        self.regulator = LengthRegulator(d_model)

        self.cfm_input = nn.Linear(3, d_model)
        self.cfm_time = nn.Sequential(nn.Linear(1, 128), nn.SiLU(), nn.Linear(128, 128))
        self.cfm_backbone = RoPEDiTBackbone(d_model, n_layers, n_heads, ffn_mult, use_spk_ca=True)
        self.cfm_proj = nn.Linear(d_model, 3)

    def _cond(
        self,
        speaker: torch.Tensor,
        f0_stats: torch.Tensor,
        habits: torch.Tensor,
        tokens: torch.Tensor,
        uncond: bool = False,
    ) -> Tuple[torch.Tensor, torch.Tensor]:
        if uncond:
            speaker = self.null_spk.expand_as(speaker)
            tokens = torch.zeros_like(tokens)
            habits = torch.zeros_like(habits)
        moments = (f0_stats - f0_stats.new_tensor([math.log(150.0), 0.0])) / math.log(2.0)
        if self.ref_habit_dim:
            moments = torch.cat((moments, habits.float()), dim=-1)
        return self.cond_proj(torch.cat((speaker, moments), dim=-1)), tokens

    def _field(
        self,
        x: torch.Tensor,
        t: torch.Tensor,
        frames: torch.Tensor,
        valid: torch.Tensor,
        cond: torch.Tensor,
        tokens: torch.Tensor,
    ) -> Tuple[torch.Tensor, torch.Tensor]:
        h = self.cfm_backbone(frames + self.cfm_input(x), cond + self.cfm_time(t[:, 0]), valid, tokens)
        z_f0, v_logit, z_rms = self.cfm_proj(h).float().unbind(-1)
        return torch.stack((z_f0, v_logit.sigmoid(), z_rms), dim=-1), v_logit

    @staticmethod
    def _apg_orth(v_c: torch.Tensor, v_u: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
        vc = v_c * mask
        dv = (v_c - v_u) * mask
        vc_norm = vc.square().sum(dim=1, keepdim=True).clamp_min(1e-12).sqrt()
        v_hat = vc / vc_norm
        proj = (dv * v_hat).sum(dim=1, keepdim=True) * v_hat
        return (dv - proj) * mask

    @torch.no_grad()
    def forward(
        self,
        ipa_tokens: torch.Tensor,
        speaker: torch.Tensor,
        tokens: torch.Tensor,
        f0_stats: torch.Tensor,
        habits: torch.Tensor,
        *,
        nfe: int = 4,
        cfg_scale: float = 2.0,
    ) -> Tuple[torch.Tensor, torch.Tensor]:
        """Sample phone durations (`[B, P]`) and 200 Hz `[z_f0, voiced, z_rms]` track (`[B, T, 3]`)."""
        sil = ipa_tokens[..., 0] == SIL
        valid = ipa_tokens[..., 0] != PAD
        cond, spk = self._cond(speaker, f0_stats, habits, tokens, uncond=False)
        x = torch.where(sil[..., None], self.sil, self.text(ipa_tokens))
        h = self.encoder(x, cond, valid, spk)
        pred = self.duration(h, valid)
        dur = torch.maximum((pred.exp() - 1.0).round().long(), (~sil & valid).long())
        frames, live = self.regulator(h, dur)

        cond_u, spk_u = self._cond(speaker, f0_stats, habits, tokens, uncond=True)
        h_u = self.encoder(self.null_text.expand_as(x), cond_u, valid, spk_u)
        frames_u, _ = self.regulator(h_u, dur, max_frames=frames.size(1))

        z = torch.randn(*live.shape, 3, device=frames.device)
        live_f = live.unsqueeze(-1).float()
        sched = shifted_euler_grid(nfe, self.t_shift)
        for step_idx, (t_val, dt) in enumerate(sched):
            t = z.new_full((z.size(0), 1, 1), t_val)
            denom = (1.0 - t).clamp_min(self.t_eps)
            clean, logits = self._field(z, t, frames, live, cond, spk)
            clean_u, logits_u = self._field(z, t, frames_u, live, cond_u, spk_u)
            vc = (clean - z) / denom
            vu = (clean_u - z) / denom
            scale = (cfg_scale - 1.0) if step_idx > 0 else 0.0
            vg = vc + scale * self._apg_orth(vc, vu, live_f)
            guided = z + vg * denom
            dl_orth = self._apg_orth(logits.unsqueeze(-1), logits_u.unsqueeze(-1), live_f).squeeze(-1)
            voiced = (logits + scale * dl_orth).sigmoid()
            clean_g = torch.stack((guided[..., 0], voiced, guided[..., 2]), dim=-1)
            z = clean_g if step_idx == len(sched) - 1 else z + ((clean_g - z) / denom) * dt
        return dur.int(), z


# ---------------------------------------------------------------------------
# 3. MotorRenderer (C2 16-Token Cross-Attention Physical Motor Controller)
# ---------------------------------------------------------------------------


class MotorRenderer(nn.Module):
    """C2 Motor Renderer (`c2_renderer.onnx`): IPA + prosody track -> physical solver planes."""

    def __init__(
        self,
        vocab_size: int = 133,
        d_model: int = 320,
        n_layers: int = 8,
        n_heads: int = 5,
        ffn_mult: int = 3,
        ref_habit_dim: int = 4,
        tick_hz: int = 64000,
        fast_spec_head: bool = False,
    ):
        super().__init__()
        self.tick_hz = int(tick_hz)
        self.ref_habit_dim = int(ref_habit_dim)
        self.static = StaticSpeakerDecoder(
            unlock_phi_trachea=True, widened_bounds=True, zero_mid_notches=True
        )
        self.text = nn.EmbeddingBag(vocab_size, d_model, mode="sum", padding_idx=PAD)
        self.text_norm = nn.RMSNorm(d_model, eps=1e-6)
        self.prosody = nn.Linear(3 + ref_habit_dim, d_model)
        self.frame_encoder = RoPEDiTBackbone(d_model, n_layers, n_heads, ffn_mult, use_spk_ca=True)
        self.dynamic = CanonicalCtrlDecoder(d_model, center_lengths=True, pause_init_fix=True)
        self.fast_spec_head = FastSpecHead(d_model, tick_hz) if fast_spec_head else None

    @torch.no_grad()
    def forward(
        self,
        ipa: torch.Tensor,
        track: torch.Tensor,
        profile_u: torch.Tensor,
        speaker: torch.Tensor,
        tokens: torch.Tensor,
        f0_stats: torch.Tensor,
        habits: torch.Tensor,
    ) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        text = F.embedding(ipa, self.text.weight).masked_fill((ipa == PAD)[..., None], 0.0).sum(2)
        features = (
            torch.cat((track, habits[:, None].expand(-1, track.size(1), -1)), -1)
            if self.ref_habit_dim
            else track
        )
        valid = torch.ones_like(track[..., 0], dtype=torch.bool)
        h = self.frame_encoder(self.text_norm(text) + self.prosody(features), speaker, valid, tokens)
        mu, sd = f0_stats.unbind(-1)
        log_hz = mu[:, None] + sd.clamp_min(0.05)[:, None] * track[..., 0]
        pitch = log_hz.clamp(math.log(45.0), math.log(550.0)).exp()
        body, glot, prop, _ = self.static.decode_profile(profile_u)
        c = self.dynamic(h, pitch, body, valid=valid)
        if self.fast_spec_head is not None:
            c["fast_spec"] = self.fast_spec_head(h)
        ticks = h.size(1) * (self.tick_hz // 200)
        spec = _pack_spec(c, body, ticks, tick_hz=self.tick_hz)
        return _pack_ctrl(c, glot), spec, body, glot, prop


# ---------------------------------------------------------------------------
# 4. AcousticAnalyzer (B2 STFT-to-Physical Vocal-Tract Analyzer)
# ---------------------------------------------------------------------------


class _DilatedResidual(nn.Module):
    def __init__(self, d_model: int, dilation: int):
        super().__init__()
        self.norm = nn.LayerNorm(d_model)
        self.conv = nn.Conv1d(d_model, d_model, 3, dilation=dilation, padding=dilation)
        self.gate = nn.Sequential(nn.SiLU(), nn.Linear(d_model, d_model))

    def forward(self, x: torch.Tensor, valid: torch.Tensor) -> torch.Tensor:
        z = self.norm(x).masked_fill(~valid[..., None], 0.0)
        return x + self.gate(self.conv(z.transpose(1, 2)).transpose(1, 2))


class _ConformerBlock(nn.Module):
    def __init__(self, d_model: int, n_heads: int, ffn_mult: int = 4):
        super().__init__()

        def ffn() -> nn.Sequential:
            return nn.Sequential(
                nn.LayerNorm(d_model),
                nn.Linear(d_model, d_model * ffn_mult),
                nn.SiLU(),
                nn.Linear(d_model * ffn_mult, d_model),
            )

        self.before, self.after = ffn(), ffn()
        self.condition = nn.Linear(128, 2 * d_model)
        self.norm = nn.LayerNorm(d_model, elementwise_affine=False)
        self.attn = nn.MultiheadAttention(d_model, n_heads, batch_first=True)
        self.pointwise = nn.Sequential(nn.LayerNorm(d_model), nn.Linear(d_model, 2 * d_model), nn.GLU())
        self.depthwise = nn.Conv1d(d_model, d_model, 15, padding=7, groups=d_model)
        self.out = nn.Sequential(nn.LayerNorm(d_model), nn.SiLU(), nn.Linear(d_model, d_model))
        self.final = nn.LayerNorm(d_model)

    def forward(self, x: torch.Tensor, cond: torch.Tensor, valid: torch.Tensor) -> torch.Tensor:
        x = x + 0.5 * self.before(x)
        scale, shift = self.condition(cond).unsqueeze(1).chunk(2, -1)
        q = self.norm(x) * (1.0 + scale) + shift
        y = self.attn(q, q, q, key_padding_mask=~valid, need_weights=False)[0]
        x = x + y
        h = self.pointwise(x).masked_fill(~valid[..., None], 0.0)
        h = self.depthwise(h.transpose(1, 2)).transpose(1, 2)
        x = x + self.out(h)
        x = self.final(x + 0.5 * self.after(x))
        return x.masked_fill(~valid[..., None], 0.0)


class AcousticAnalyzer(nn.Module):
    """B2 STFT-to-physical analyzer (`b2_stft_analyzer.onnx`) with editable 78-D anatomy."""

    def __init__(
        self,
        d_model: int = 384,
        n_layers: int = 12,
        n_heads: int = 6,
        n_fft: int = 512,
        tick_hz: int = 64000,
    ):
        super().__init__()
        self.tick_hz = int(tick_hz)
        output_sr = tick_hz // 2
        bins = n_fft // 2 + 1
        w = torch.hann_window(n_fft, periodic=True)
        factors = torch.full((bins,), 2.0)
        factors[0] = factors[-1] = 1.0
        self.register_buffer("scale", (factors / (n_fft * w.square().sum())).sqrt(), persistent=False)
        self.stem = nn.Conv1d(3 * bins, d_model, 3, padding=1)
        self.frontend_norm = nn.LayerNorm(d_model)
        self.pitch_proj = nn.Linear(1, d_model)
        self.convs = nn.ModuleList(_DilatedResidual(d_model, r) for r in (1, 2, 4, 8))

        self.register_buffer(
            "bank1024", torch.from_numpy(slaney_power_bank(1024, 80, output_sr)), persistent=False
        )
        self.spk_in_norm = nn.LayerNorm(160)
        self.spk_fc1 = nn.Linear(160, 32)
        self.spk_mid_norm = nn.LayerNorm(32)
        self.spk_fc2 = nn.Linear(32, 128)
        self.spk_out_norm = nn.LayerNorm(128)

        self.static = StaticSpeakerDecoder(
            unlock_phi_trachea=True, widened_bounds=True, zero_mid_notches=True
        )
        self.profile_to_adaln = nn.Sequential(nn.Linear(78, 128), nn.LayerNorm(128))
        self.blocks = nn.ModuleList(_ConformerBlock(d_model, n_heads) for _ in range(n_layers))
        self.dynamic = CanonicalCtrlDecoder(d_model, center_lengths=True, pause_init_fix=True)

    @torch.no_grad()
    def forward(
        self,
        stft: torch.Tensor,
        power1024: torch.Tensor,
        pitch_hz: torch.Tensor,
        profile_delta: torch.Tensor,
    ) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        re, im = (stft * self.scale[:, None]).unbind(-1)
        mag = (re.square() + im.square()).sqrt()
        logmag = torch.log1p(mag / 1e-5) / 5.0
        gate = logmag.clamp(0.0, 1.0)
        features = torch.cat((logmag, gate * (re / (mag + 1e-8)), gate * (im / (mag + 1e-8))), -1)
        x = self.frontend_norm(F.silu(self.stem(features.transpose(1, 2)).transpose(1, 2)))
        x = x + self.pitch_proj((pitch_hz / 150.0).log2().unsqueeze(-1))
        valid = torch.ones_like(pitch_hz, dtype=torch.bool)
        for conv in self.convs:
            x = conv(x, valid)

        mel = torch.log1p(power1024 @ self.bank1024)
        mu = mel.mean(1)
        sigma = (mel - mu[:, None]).square().mean(1).clamp_min(1e-8).sqrt()
        stats = torch.cat((mu, sigma), -1)
        speaker = self.spk_out_norm(
            self.spk_fc2(F.silu(self.spk_mid_norm(self.spk_fc1(self.spk_in_norm(stats)))))
        )
        profile = self.static.profile_u(self.static.predict_logits(speaker)).float()
        edited = (profile + profile_delta).clamp(0.0, 1.0)
        cond = self.profile_to_adaln(2.0 * edited - 1.0)
        h = x
        for blk in self.blocks:
            h = blk(h, cond, valid)
        body, glot, prop, _ = self.static.decode_profile(edited)
        c = self.dynamic(h, pitch_hz, body, valid=valid)
        ticks = h.size(1) * (self.tick_hz // 200)
        spec = _pack_spec(c, body, ticks, tick_hz=self.tick_hz)
        return _pack_ctrl(c, glot), spec, body, glot, prop, profile
