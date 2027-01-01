"""Forward-only physical contract and 78-D anatomical parameter decoder for Route A.

Defines the wire schema, physical parameter bounds, neutral vocal-tract anchors,
and exact `decode_profile` mapping shared with the Rust FDTD waveguide engine.
"""
from __future__ import annotations

import math
from typing import Dict, Tuple

import numpy as np

CONTRACT_VERSION = "ut_clean.route_a.1"
TICK_HZ_DEFAULT = 64000
CONTROL_HZ = 200
CLOSED = 0.0002
GRID = (18, 18)
LEVEL = 1.0
NOISE_SCALE = 1.732

CTRL_WIDTH = 136
SPEC_WIDTH = 22
WHITE_WIDTH = 5

BODY_NAMES: Tuple[str, ...] = (
    "L_cm",
    "phi",
    "k",
    "pharynx_R",
    "oral_R",
    "wall_mass_scale",
    "trachea_area_scale",
    "trachea_rad",
    "glottal_len",
    "glottal_slit",
    "lip_baffle",
    "wall_rad_hp_hz",
    "fossa_len",
    "fossa_area",
    "fossa_asym",
    "teeth_scale",
    "vallecula",
    "ventricle",
    "sublingual",
    "buccal",
    "maxillary",
    "sphenoid",
    "mucosa_hz",
    "mucosa_Q",
    "mucosa_R",
    "oral_mucosa",
    "thermal_g",
    "thermal_hz",
    "thermal_lo_g",
    "thermal_lo_hz",
    "visc_hi_scale",
    "visc_hi_hz",
    "teethNoiseScale",
    "constrictionNoiseScale",
    "alvBoostScale",
    "jetVortex",
    "mix",
    "stopMix",
    "voicedNoiseScale",
    "openAspiration",
    "openAspLow",
    "aspirationHz",
    "sheenScale",
    "sheenBandScale",
    "sonorantShadeScale",
    "v6AspDiss",
    "sheenBase",
    "mod0_b2_scale",
    "mod0_b3_scale",
)

GLOT_NAMES: Tuple[str, ...] = (
    "zipperWedgeMs",
    "returnFilletMs",
    "posteriorGap",
    "glottalReturnAsym",
    "closureRebound",
    "v6OqCap",
    "openSkew",
    "femaleContactWiden",
    "subglottalCouple",
    "mucosalLag",
    "tension",
    "brightness",
    "skew2",
    "oqDyn",
    "oqDelta",
    "foldOpenPhaseBias",
    "obstruentProtect",
    "highF0Smooth",
    "sonorantShadeScale",
    "dpCouple",
    "onsetCouple",
    "amplitude",
    "k",
    "openPhase",
    "adductionBias",
)

PROP_NAMES: Tuple[str, ...] = (
    "hp_hz",
    "chest_tilt",
    "chest_freq_hz",
    "mid_hz",
    "mid_db",
    "directivity_db",
    "hf_air_hz",
    "prop_wet",
    "prop_velvet",
)

FRAME_NAMES: Tuple[str, ...] = (
    "f0_hz",
    "oq",
    "skew",
    "sharp",
    "effort_pressure",
    "voicing",
    "abduction",
    "closure",
    "d_asym",
    "d_gap",
    "tail",
    "contact",
    "sonorant",
    "vowel_gate",
    "s_oq",
    "s_asym",
    "s_asp",
    "period_scale",
    "cycle_amp",
    "source_drift",
    "return_jitter",
    "fry",
    "tail_creak",
)

FRAME_DEFAULTS: Dict[str, float] = {
    **dict.fromkeys(FRAME_NAMES[5:], 0.0),
    "voicing": 1.0,
    "vowel_gate": 1.0,
    "period_scale": 1.0,
    "cycle_amp": 1.0,
}

SPEC_NAMES: Tuple[str, ...] = (
    "sheen",
    "opened",
    "low",
    "site",
    "back",
    "target",
    "teeth",
    "tf",
    "tf2",
    "blend",
    "switchable",
    "enabled",
    "bright",
    "gap",
    "flat",
    "lab",
    "burst",
    "behind",
    "active",
    "sg",
    "tg",
    "scale",
)

BODY_BOUNDS: Dict[str, Tuple[float, float]] = dict(
    k=(0.74, 1.1),
    pharynx_R=(770.0, 5280.0),
    oral_R=(455.0, 3120.0),
    wall_mass_scale=(0.4, 1.6),
    lip_baffle=(0.2, 2.2),
    teeth_scale=(0.72, 1.35),
    mucosa_hz=(450.0, 950.0),
    mucosa_R=(2520.0, 43200.0),
    oral_mucosa=(0.0, 1.0),
    thermal_g=(0.0, 9e-5),
    thermal_hz=(1100.0, 6500.0),
    visc_hi_scale=(0.0, 3.0),
    teethNoiseScale=(0.35, 1.8),
    constrictionNoiseScale=(0.35, 1.8),
    alvBoostScale=(0.25, 1.5),
    jetVortex=(0.0, 1.0),
    voicedNoiseScale=(0.25, 2.2),
    openAspiration=(0.0, 5.0),
    openAspLow=(0.0, 2.5),
    aspirationHz=(900.0, 4800.0),
    sheenScale=(0.0, 3.0),
    sheenBandScale=(0.45, 1.65),
    v6AspDiss=(0.0, 1.5),
    fossa_len=(0.96, 3.2),
    fossa_area=(0.36, 1.8),
    fossa_asym=(0.72, 1.38),
    vallecula=(0.005, 0.6),
    ventricle=(0.005, 0.6),
    buccal=(0.0, 0.35),
    maxillary=(0.01, 0.4),
    sphenoid=(0.005, 0.4),
    glottal_len=(0.10, 0.50),
    glottal_slit=(0.4, 2.4),
    wall_rad_hp_hz=(15.0, 250.0),
    mucosa_Q=(0.3, 2.0),
    thermal_lo_g=(0.0, 1.2e-4),
    thermal_lo_hz=(180.0, 2400.0),
    visc_hi_hz=(900.0, 6000.0),
    sheenBase=(5.0, 120.0),
    sonorantShadeScale=(0.0, 1.8),
    mod0_b2_scale=(0.0, 0.8),
    mod0_b3_scale=(0.0, 0.8),
    trachea_rad=(0.005, 0.25),
)

EXTRA_STATIC_BOUNDS: Dict[str, Tuple[float, float]] = dict(
    phi=(0.36, 0.60),
    trachea_area_scale=(0.50, 1.80),
)

GLOT_BOUNDS: Dict[str, Tuple[float, float]] = dict(
    zipperWedgeMs=(0.06, 0.55),
    returnFilletMs=(0.02, 0.28),
    posteriorGap=(0.0, 0.10),
    glottalReturnAsym=(-0.58, 0.40),
    closureRebound=(0.0, 1.0),
    openSkew=(0.55, 1.85),
    mucosalLag=(-0.06, 0.08),
    tension=(0.15, 0.85),
    brightness=(0.0, 0.8),
    skew2=(0.38, 0.92),
    sonorantShadeScale=(0.0, 1.8),
    onsetCouple=(0.0, 1.5),
    amplitude=(0.02, 1.0),
    adductionBias=(-0.34, 0.24),
    subglottalCouple=(0.0, 1.5),
    dpCouple=(0.0, 1.5),
    oqDyn=(0.4, 2.4),
    oqDelta=(-0.18, 0.18),
    foldOpenPhaseBias=(-0.18, 0.18),
    openPhase=(-0.05, 0.25),
    highF0Smooth=(0.0, 1.0),
    femaleContactWiden=(0.0, 1.5),
    obstruentProtect=(0.0, 1.0),
    v6OqCap=(0.65, 0.88),
    k=BODY_BOUNDS["k"],
)

PROP_BOUNDS: Dict[str, Tuple[float, float]] = dict(
    hp_hz=(20.0, 350.0),
    chest_tilt=(-2.3, 0.8),
    chest_freq_hz=(110.0, 340.0),
    mid_hz=(450.0, 2000.0),
    mid_db=(-6.0, 3.0),
    directivity_db=(-6.0, 6.0),
    hf_air_hz=(6000.0, 20160.0),
    prop_wet=(0.0, 0.45),
    prop_velvet=(0.0, 1.0),
)

P78_BOUNDS_OVERRIDES: Dict[str, Dict[str, Tuple[float, float]]] = dict(
    body=dict(constrictionNoiseScale=(0.35, 3.0), buccal=(0.0, 0.15)),
    glot=dict(v6OqCap=(0.65, 0.94), openSkew=(0.45, 1.85)),
    prop=dict(chest_tilt=(-2.3, 1.5), mid_hz=(250.0, 2000.0)),
)

DYNAMIC_BOUNDS: Dict[str, Tuple[float, float]] = dict(
    area_per_k2=(0.25 * CLOSED, 1.5 * math.exp(1.7)),
    volume_ratio=(1.0, 1.5),
    minimum_ratio=(0.0, 1.0),
    length_ratio=(0.8, 1.2),
    Av_per_k2=(0.0, 0.8),
    sub_per_k2=(0.0, 0.35),
    Psub=(0.0, 12552.0),
    permission=(0.0, 1.0),
    pitch_octaves=(-0.5, 0.5),
    oq=(0.25, 0.90),
    skew=(0.45, 0.80),
    sharpness=(0.24, 0.96),
    abduction_per_k2=(0.0, 0.5),
    aspiration=(0.0, 0.085),
    gap=(-0.20, 0.20),
    asymmetry=(-0.48, 0.48),
    sonorant=(0.0, 1.0),
    vowel_gate=(0.0, 1.0),
    sheen=(0.0, 2.0),
    open_noise=(0.0, 2.0),
    jet=(0.0, 2.0),
    jet_shift=(-1.0, 1.0),
    release=(0.0, 1.0),
    tail_asp=(0.0, 0.085),
    tail_creak=(0.0, 1.0),
)

NEUTRAL_STATIC_ANCHORS: Dict[str, Dict[str, float]] = dict(
    body=dict(
        k=0.95,
        pharynx_R=1962.587,
        oral_R=1513.6095,
        wall_mass_scale=1.177365,
        trachea_rad=0.047855,
        glottal_len=0.25,
        glottal_slit=1.26,
        lip_baffle=0.7813,
        wall_rad_hp_hz=52.0848,
        fossa_len=1.514994,
        fossa_area=1.26675,
        fossa_asym=1.038795,
        teeth_scale=1.0271,
        vallecula=0.1474356,
        ventricle=0.14215,
        buccal=0.000195,
        maxillary=0.12,
        sphenoid=0.0817825,
        mucosa_hz=716.39125,
        mucosa_Q=0.9,
        mucosa_R=24664.05,
        oral_mucosa=0.52108,
        thermal_g=5.245e-05,
        thermal_hz=1941.291,
        thermal_lo_g=4.378e-05,
        thermal_lo_hz=847.5234,
        visc_hi_scale=0.216425,
        visc_hi_hz=2410.769015,
        teethNoiseScale=1.10972,
        constrictionNoiseScale=0.9724,
        alvBoostScale=1.0639,
        jetVortex=0.58983,
        voicedNoiseScale=1.31413,
        openAspiration=0.05283,
        openAspLow=0.178565,
        aspirationHz=1678.950565,
        sheenScale=0.782425,
        sheenBandScale=0.757845,
        sonorantShadeScale=0.561055,
        v6AspDiss=1.048075,
        sheenBase=46.0,
        mod0_b2_scale=0.06958,
        mod0_b3_scale=0.0525,
        phi=8.712 / 17.012,
        trachea_area_scale=1.0,
    ),
    glot=dict(
        zipperWedgeMs=0.37,
        returnFilletMs=0.064315,
        posteriorGap=0.01507,
        glottalReturnAsym=0.244125,
        closureRebound=0.135285,
        v6OqCap=0.86276,
        openSkew=0.985115,
        femaleContactWiden=0.70311,
        subglottalCouple=0.636065,
        mucosalLag=-0.00517,
        tension=0.41499,
        brightness=0.451445,
        skew2=0.57756,
        oqDyn=0.910215,
        oqDelta=0.11701,
        foldOpenPhaseBias=0.01,
        obstruentProtect=0.13519,
        highF0Smooth=0.138645,
        sonorantShadeScale=0.561055,
        dpCouple=0.8,
        onsetCouple=0.75,
        amplitude=0.136255,
        openPhase=0.065,
        adductionBias=0.025,
    ),
    prop=dict(
        hp_hz=74.252025,
        chest_tilt=0.36553,
        chest_freq_hz=291.42403,
        mid_hz=799.647765,
        mid_db=0.286425,
        directivity_db=1.13685,
        hf_air_hz=15262.490775,
        prop_wet=0.09071,
        prop_velvet=0.18704,
    ),
)


def spec_hop(tick_hz: int = TICK_HZ_DEFAULT) -> int:
    """SPEC plane hop size in solver ticks."""
    if tick_hz == 64000:
        return 160
    if tick_hz == 96000:
        return 128
    raise ValueError(f"Unsupported tick_hz: {tick_hz} (expected 64000 or 96000)")


def p78_schema(
    *,
    unlock_phi_trachea: bool = True,
    widened_bounds: bool = True,
) -> Tuple[Tuple[Tuple[str, ...], Tuple[str, ...], Tuple[str, ...]], np.ndarray, np.ndarray]:
    """Return ordered `(names, bounds[78, 2], log_space[78])` for the 78-D anatomical profile."""
    body = dict(BODY_BOUNDS)
    glot = {name: v for name, v in GLOT_BOUNDS.items() if name != "k"}
    prop = dict(PROP_BOUNDS)
    if unlock_phi_trachea:
        body.update(EXTRA_STATIC_BOUNDS)
    if widened_bounds:
        body.update(P78_BOUNDS_OVERRIDES["body"])
        glot.update(P78_BOUNDS_OVERRIDES["glot"])
        prop.update(P78_BOUNDS_OVERRIDES["prop"])
    names = (tuple(body.keys()), tuple(glot.keys()), tuple(prop.keys()))
    bounds = np.asarray(
        [v for group in (body, glot, prop) for v in group.values()],
        dtype=np.float64,
    )
    lo, hi = bounds[:, 0], bounds[:, 1]
    log_space = (lo > 0.0) & (hi >= 2.0 * lo)
    return names, bounds, log_space


def neutral_profile_u(*, zero_mid_notches: bool = True) -> np.ndarray:
    """Return the neutral adult 78-D anatomical profile in `[0, 1]`."""
    names, bounds, log_space = p78_schema(unlock_phi_trachea=True, widened_bounds=True)
    vals = []
    for group_key, group_names in zip(("body", "glot", "prop"), names):
        for name in group_names:
            vals.append(float(NEUTRAL_STATIC_ANCHORS[group_key][name]))
    target = np.asarray(vals, dtype=np.float64)
    lo, hi = bounds[:, 0], bounds[:, 1]
    u_lin = (target - lo) / (hi - lo)
    u_log = (np.log(np.maximum(target, 1e-12)) - np.log(np.maximum(lo, 1e-12))) / np.maximum(
        np.log(np.maximum(hi, 1e-12)) - np.log(np.maximum(lo, 1e-12)),
        1e-12,
    )
    u = np.clip(np.where(log_space, u_log, u_lin), 0.0, 1.0)
    if zero_mid_notches:
        for nm in ("buccal", "mod0_b2_scale"):
            u[names[0].index(nm)] = 0.0
    return u.astype(np.float32)


def decode_profile(
    profile_u: np.ndarray,
    *,
    unlock_phi_trachea: bool = True,
    widened_bounds: bool = True,
    zero_mid_notches: bool = True,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Decode normalized anatomical parameters `profile_u` in `[0, 1]^78` into wire planes.

    Returns:
        `(body [..., 49] float32, glot [..., 25] float32, prop [..., 9] float64, u [..., 78] float64)`
    """
    names, bounds, log_space = p78_schema(
        unlock_phi_trachea=unlock_phi_trachea,
        widened_bounds=widened_bounds,
    )
    u = np.asarray(profile_u, dtype=np.float64)
    expected_dim = sum(len(g) for g in names)
    if u.shape[-1] != expected_dim:
        raise ValueError(f"Expected profile_u last dimension {expected_dim}, got {u.shape[-1]}")

    lo, hi = bounds[:, 0], bounds[:, 1]
    start = np.where(log_space, lo, 1.0)
    stop = np.where(log_space, hi, 1.0)
    geom = np.exp(np.log(start) + u * np.log(stop / start))
    physical = np.where(log_space, geom, lo + u * (hi - lo))

    n_body, n_glot = len(names[0]), len(names[1])
    body_vals = physical[..., :n_body]
    glot_vals = physical[..., n_body : n_body + n_glot]
    prop_vals = physical[..., n_body + n_glot :]

    body = {name: body_vals[..., i] for i, name in enumerate(names[0])}
    glot = {name: glot_vals[..., i] for i, name in enumerate(names[1])}
    prop = {name: prop_vals[..., i] for i, name in enumerate(names[2])}

    k = body["k"]
    glot["k"] = k
    ones = np.ones_like(k)
    zeros = np.zeros_like(k)
    body["L_cm"] = (8.712 + 8.3) * k
    if not unlock_phi_trachea:
        body["phi"] = ones * (8.712 / 17.012)
        body["trachea_area_scale"] = ones
    if zero_mid_notches:
        body["buccal"] = zeros
        body["mod0_b2_scale"] = zeros
    body["sublingual"] = 0.35 * ones
    body["mix"] = zeros
    body["stopMix"] = zeros

    body_arr = np.stack([body[n] for n in BODY_NAMES], axis=-1).astype(np.float32)
    glot_arr = np.stack([glot[n] for n in GLOT_NAMES], axis=-1).astype(np.float32)
    prop_arr = np.stack([prop[n] for n in PROP_NAMES], axis=-1).astype(np.float64)
    return body_arr, glot_arr, prop_arr, u
