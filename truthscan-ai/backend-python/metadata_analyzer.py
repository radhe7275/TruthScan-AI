"""Binary provenance & EXIF/PNG/container metadata inspector for TruthScan AI."""

from __future__ import annotations

import hashlib
import math
import re
from pathlib import Path
from typing import Any, Dict, List

from PIL import Image, ExifTags

AI_SIGNATURES = [
    ("Midjourney", re.compile(r"midjourney", re.I)),
    ("Stable Diffusion", re.compile(r"stable[\s_-]?diffusion|automatic1111|cfg scale:", re.I)),
    ("ComfyUI", re.compile(r"comfyui|ksampler", re.I)),
    ("OpenAI / DALL-E", re.compile(r"dall[\s-]?e|openai|trainedalgorithmicmedia", re.I)),
    ("Adobe Firefly", re.compile(r"adobe firefly|generative fill", re.I)),
    ("ElevenLabs / Neural TTS", re.compile(r"elevenlabs|play\.ht|xtts|bark tts", re.I)),
    ("C2PA Content Credentials", re.compile(r"c2pa|contentauthenticity|jumbf", re.I)),
]


def _byte_entropy(data: bytes) -> float:
    sample = data[:65536]
    if not sample:
        return 0.0
    counts = [0] * 256
    for b in sample:
        counts[b] += 1
    total = len(sample)
    entropy = 0.0
    for c in counts:
        if c:
            p = c / total
            entropy -= p * math.log2(p)
    return round(entropy, 3)


def analyze_metadata(file_path: Path, media_type: str) -> Dict[str, Any]:
    raw = file_path.read_bytes()
    sha256 = hashlib.sha256(raw).hexdigest()
    entropy = _byte_entropy(raw)
    searchable = (raw[:131072] + raw[-32768:]).decode("latin-1", errors="ignore")

    ai_markers: List[str] = [label for label, rx in AI_SIGNATURES if rx.search(searchable)]
    raw_tags: Dict[str, str] = {"ByteEntropy": f"{entropy} bits/byte"}
    has_exif = False
    camera_model = None

    if media_type == "image":
        try:
            with Image.open(file_path) as img:
                raw_tags["Dimensions"] = f"{img.width}x{img.height}"
                raw_tags["Format"] = str(img.format)
                for k, v in (img.info or {}).items():
                    if isinstance(v, (str, int, float)):
                        raw_tags[f"Info:{k}"] = str(v)[:200]
                exif = img.getexif()
                if exif:
                    has_exif = True
                    for tag_id, val in exif.items():
                        tag_name = ExifTags.TAGS.get(tag_id, str(tag_id))
                        raw_tags[f"EXIF:{tag_name}"] = str(val)[:160]
                        if tag_name in ("Make", "Model"):
                            camera_model = f"{camera_model or ''} {val}".strip()
        except Exception as exc:
            raw_tags["ExifParseNote"] = f"Could not decode EXIF: {exc}"

    anomalies: List[str] = []
    if any(m != "C2PA Content Credentials" for m in ai_markers):
        anomalies.append(f"AI provenance markers detected: {', '.join(ai_markers)}")
    if media_type == "image" and not has_exif:
        anomalies.append("No camera EXIF block detected (non-conclusive alone).")

    return {
        "sha256": sha256,
        "entropy": entropy,
        "has_exif": has_exif,
        "camera_model": camera_model,
        "ai_markers": ai_markers,
        "raw_tags": raw_tags,
        "anomalies": anomalies,
    }
