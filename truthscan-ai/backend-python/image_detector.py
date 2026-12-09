"""AI Image Detector using Hugging Face Vision Transformer + Error Level Analysis (ELA)."""

from __future__ import annotations

import base64
import io
from pathlib import Path
from typing import Any, Dict

import numpy as np
from PIL import Image, ImageChops, ImageEnhance

try:
    from transformers import pipeline as hf_pipeline
except ImportError:
    hf_pipeline = None


class ImageForensicDetector:
    """Wraps a legitimate pretrained Hugging Face ViT/CNN AI-image detector plus real ELA.
    If weights cannot be downloaded or PyTorch is unavailable, explicitly reports
    status='unavailable' rather than fabricating scores.
    """

    def __init__(self, model_id: str = "umm-maybe/AI-image-detector") -> None:
        self.model_id = model_id
        self._clf = None
        self._load_error: str | None = None
        if hf_pipeline is None:
            self._load_error = "transformers / torch not installed in environment."
        else:
            try:
                self._clf = hf_pipeline("image-classification", model=model_id)
            except Exception as exc:
                self._load_error = f"Model {model_id} unavailable: {exc}"

    def compute_ela(self, file_path: Path, quality: int = 90) -> Dict[str, Any]:
        with Image.open(file_path) as orig:
            rgb = orig.convert("RGB")
            buf = io.BytesIO()
            rgb.save(buf, "JPEG", quality=quality)
            buf.seek(0)
            recomp = Image.open(buf).convert("RGB")
            diff = ImageChops.difference(rgb, recomp)
            arr = np.asarray(diff, dtype=np.float32)
            mean_err = float(arr.mean())
            high_var_ratio = float((arr.mean(axis=2) > 12.0).mean())

            enhanced = ImageEnhance.Brightness(diff).enhance(14.0)
            out_buf = io.BytesIO()
            enhanced.save(out_buf, format="JPEG", quality=80)
            heatmap_b64 = base64.b64encode(out_buf.getvalue()).decode("ascii")

        return {
            "mean_error": round(mean_err, 2),
            "high_variance_ratio": round(high_var_ratio, 4),
            "heatmap_data_url": f"data:image/jpeg;base64,{heatmap_b64}",
        }

    def predict(self, file_path: Path) -> Dict[str, Any]:
        if self._clf is None:
            return {
                "id": "hf_vit_image",
                "name": f"Vision Transformer ({self.model_id})",
                "status": "unavailable",
                "ai_probability": None,
                "confidence": None,
                "weight": 0.55,
                "unavailable_reason": self._load_error,
            }

        with Image.open(file_path) as img:
            results = self._clf(img.convert("RGB"))

        ai_prob = 50.0
        for item in results:
            label = str(item.get("label", "")).lower()
            if "artificial" in label or "ai" in label or "fake" in label:
                ai_prob = round(min(96.0, max(4.0, float(item["score"]) * 100.0)), 1)
                break

        return {
            "id": "hf_vit_image",
            "name": f"Vision Transformer ({self.model_id})",
            "status": "completed",
            "ai_probability": ai_prob,
            "confidence": round(min(92.0, abs(ai_prob - 50.0) * 1.4 + 35.0), 1),
            "weight": 0.55,
            "raw_outputs": results,
        }
