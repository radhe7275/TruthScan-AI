"""Audio Anti-Spoofing & Spectrogram Forensic Detector (Librosa + AASIST/Wav2Vec2)."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict

import librosa
import numpy as np

try:
    from transformers import pipeline as hf_pipeline
except ImportError:
    hf_pipeline = None


class AudioForensicDetector:
    """Combines Librosa STFT acoustic telemetry with a Hugging Face audio anti-spoofing
    backbone (Wav2Vec2 / AASIST-compatible checkpoint). Explicitly reports unavailable
    when weights are missing instead of fabricating scores.
    """

    def __init__(self, model_id: str = "MelodyMachine/Deepfake-audio-detection-V2") -> None:
        self.model_id = model_id
        self._clf = None
        self._load_error: str | None = None
        if hf_pipeline is None:
            self._load_error = "transformers / torch not installed."
        else:
            try:
                self._clf = hf_pipeline("audio-classification", model=model_id)
            except Exception as exc:
                self._load_error = f"Audio model {model_id} unavailable: {exc}"

    def extract_acoustic_features(self, file_path: Path) -> Dict[str, Any]:
        y, sr = librosa.load(str(file_path), sr=16000, mono=True)
        duration = float(librosa.get_duration(y=y, sr=sr))
        zcr = float(np.mean(librosa.feature.zero_crossing_rate(y)))
        flatness = float(np.mean(librosa.feature.spectral_flatness(y=y)))
        rolloff = float(np.mean(librosa.feature.spectral_rolloff(y=y, sr=sr, roll_percent=0.85)))
        rms = float(np.sqrt(np.mean(y**2)))
        return {
            "duration_sec": round(duration, 2),
            "sample_rate": int(sr),
            "zero_crossing_rate": round(zcr, 4),
            "spectral_flatness": round(flatness, 4),
            "spectral_rolloff_hz": round(rolloff, 1),
            "rms_amplitude": round(rms, 5),
        }

    def predict(self, file_path: Path) -> Dict[str, Any]:
        if self._clf is None:
            return {
                "id": "aasist_wav2vec_audio",
                "name": f"Audio Anti-Spoofing ({self.model_id})",
                "status": "unavailable",
                "ai_probability": None,
                "confidence": None,
                "weight": 0.6,
                "unavailable_reason": self._load_error,
            }

        outputs = self._clf(str(file_path))
        fake_prob = 50.0
        for item in outputs:
            label = str(item.get("label", "")).lower()
            if "fake" in label or "spoof" in label or "ai" in label:
                fake_prob = round(min(96.0, max(4.0, float(item["score"]) * 100.0)), 1)
                break

        return {
            "id": "aasist_wav2vec_audio",
            "name": f"Audio Anti-Spoofing ({self.model_id})",
            "status": "completed",
            "ai_probability": fake_prob,
            "confidence": round(min(92.0, abs(fake_prob - 50.0) * 1.4 + 35.0), 1),
            "weight": 0.6,
            "raw_outputs": outputs,
        }
