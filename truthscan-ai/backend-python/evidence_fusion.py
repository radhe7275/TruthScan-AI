"""Multi-model Bayesian / weighted evidence fusion with calibrated uncertainty band."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional


def clamp(val: float, low: float = 4.0, high: float = 96.0) -> float:
    return round(max(low, min(high, val)), 1)


def fuse_evidence(
    media_type: str,
    model_predictions: List[Dict[str, Any]],
    metadata: Dict[str, Any],
    deepfake_flagged: bool = False,
    ai_edited_flagged: bool = False,
    strict_uncertain: bool = True,
) -> Dict[str, Any]:
    completed = [
        m for m in model_predictions if m.get("status") == "completed" and m.get("ai_probability") is not None
    ]
    unavailable = [m for m in model_predictions if m.get("status") in ("unavailable", "error")]

    limitations = [
        "Probabilistic output only — no detector guarantees 100% accuracy.",
        "Re-compression, cropping, screenshots, and transcoding alter forensic artifacts.",
        "Unseen generative architectures may fall outside pretrained decision boundaries.",
    ]
    for m in unavailable:
        limitations.append(f"{m['name']} unavailable: {m.get('unavailable_reason', 'not loaded')}")

    if not completed:
        return {
            "ai_likelihood": None,
            "confidence": 0.0,
            "verdict": "Uncertain / insufficient evidence",
            "limitations": limitations,
        }

    w_sum = 0.0
    p_sum = 0.0
    c_sum = 0.0
    for m in completed:
        prob = float(m["ai_probability"])
        conf = float(m.get("confidence", 55.0))
        eff_w = float(m.get("weight", 0.25)) * (0.4 + 0.6 * (conf / 100.0))
        p_sum += prob * eff_w
        c_sum += conf * eff_w
        w_sum += eff_w

    fused_prob = p_sum / w_sum if w_sum > 0 else 50.0
    fused_conf = c_sum / w_sum if w_sum > 0 else 40.0

    explicit_ai = any(x != "C2PA Content Credentials" for x in metadata.get("ai_markers", []))
    if explicit_ai:
        fused_prob = max(fused_prob, 88.0)
        fused_conf = max(fused_conf, 84.0)

    if len(completed) >= 2:
        probs = [float(m["ai_probability"]) for m in completed]
        mean = sum(probs) / len(probs)
        std = math.sqrt(sum((p - mean) ** 2 for p in probs) / len(probs))
        if std > 25.0 and not explicit_ai:
            fused_conf = max(30.0, fused_conf - std * 0.65)

    ai_likelihood: Optional[float] = clamp(fused_prob, 4.0, 96.0)
    confidence = clamp(fused_conf, 22.0, 95.0)
    lo, hi = (36.0, 64.0) if strict_uncertain else (40.0, 60.0)

    if (lo <= ai_likelihood <= hi) or (confidence < 48.0 and not explicit_ai):
        verdict = "Uncertain / insufficient evidence"
    elif deepfake_flagged and ai_likelihood >= 58.0:
        verdict = "Deepfake"
    elif ai_edited_flagged and 52.0 <= ai_likelihood < 82.0:
        verdict = "AI-edited or manipulated"
    elif ai_likelihood > hi:
        verdict = "AI-generated"
    else:
        verdict = "Human-created / camera-recorded"

    return {
        "ai_likelihood": ai_likelihood,
        "confidence": confidence,
        "verdict": verdict,
        "limitations": limitations,
    }
