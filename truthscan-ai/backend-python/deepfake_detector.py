"""Deepfake Face Manipulation Detector using OpenCV face detection + pretrained ViT."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict

import cv2
from PIL import Image

try:
    from transformers import pipeline as hf_pipeline
except ImportError:
    hf_pipeline = None


class DeepfakeFaceDetector:
    def __init__(self, model_id: str = "prithivMLmods/Deep-Fake-Detector-Model") -> None:
        self.model_id = model_id
        self._clf = None
        self._load_error: str | None = None
        self._face_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        if hf_pipeline is None:
            self._load_error = "transformers / torch not installed."
        else:
            try:
                self._clf = hf_pipeline("image-classification", model=model_id)
            except Exception as exc:
                self._load_error = f"Deepfake model unavailable: {exc}"

    def predict_frame_bgr(self, frame_bgr) -> Dict[str, Any]:
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        faces = self._face_cascade.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(48, 48))
        if len(faces) == 0:
            return {
                "id": "deepfake_face_vit",
                "name": f"Deepfake Face Detector ({self.model_id})",
                "status": "not_applicable",
                "ai_probability": None,
                "confidence": None,
                "weight": 0.0,
                "faces_detected": 0,
            }

        if self._clf is None:
            return {
                "id": "deepfake_face_vit",
                "name": f"Deepfake Face Detector ({self.model_id})",
                "status": "unavailable",
                "ai_probability": None,
                "confidence": None,
                "weight": 0.35,
                "faces_detected": len(faces),
                "unavailable_reason": self._load_error,
            }

        x, y, w, h = sorted(faces, key=lambda f: f[2] * f[3], reverse=True)[0]
        crop_rgb = cv2.cvtColor(frame_bgr[y : y + h, x : x + w], cv2.COLOR_BGR2RGB)
        outputs = self._clf(Image.fromarray(crop_rgb))
        fake_prob = 50.0
        for item in outputs:
            if "fake" in str(item.get("label", "")).lower():
                fake_prob = round(min(96.0, max(4.0, float(item["score"]) * 100.0)), 1)
                break

        return {
            "id": "deepfake_face_vit",
            "name": f"Deepfake Face Detector ({self.model_id})",
            "status": "completed",
            "ai_probability": fake_prob,
            "confidence": round(min(90.0, abs(fake_prob - 50.0) * 1.3 + 35.0), 1),
            "weight": 0.35,
            "faces_detected": len(faces),
        }

    def predict_image_file(self, file_path: Path) -> Dict[str, Any]:
        frame = cv2.imread(str(file_path))
        if frame is None:
            return {
                "id": "deepfake_face_vit",
                "name": f"Deepfake Face Detector ({self.model_id})",
                "status": "error",
                "ai_probability": None,
                "confidence": None,
                "weight": 0.35,
                "unavailable_reason": "OpenCV failed to decode image.",
            }
        return self.predict_frame_bgr(frame)
