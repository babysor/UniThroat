"""ComfyUI custom node entrypoint for UniThroat (zero VRAM, zero extra pip deps).

Keep this module free of network calls, subprocess execution, and eager PyTorch imports
so ComfyUI startup stays instant (<5 ms) and non-PyTorch environments are unaffected.
"""

try:
    from .tools.comfyui.nodes import (
        UniThroatBeatbox,
        UniThroatCreature,
        UniThroatSpeak,
    )
except ImportError:  # direct unit test execution outside ComfyUI package loader
    from tools.comfyui.nodes import (
        UniThroatBeatbox,
        UniThroatCreature,
        UniThroatSpeak,
    )

NODE_CLASS_MAPPINGS = {
    "UniThroatCreature": UniThroatCreature,
    "UniThroatSpeak": UniThroatSpeak,
    "UniThroatBeatbox": UniThroatBeatbox,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "UniThroatCreature": "UniThroat — Creature Sound (8 Species, 0 VRAM)",
    "UniThroatSpeak": "UniThroat — Speech TTS (0 VRAM, EN/ZH/JA)",
    "UniThroatBeatbox": "UniThroat — FDTD Vocal Beatbox (0 VRAM)",
}

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS"]
