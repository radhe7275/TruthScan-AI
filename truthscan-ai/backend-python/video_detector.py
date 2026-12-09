"""Frame-by-frame Video Deepfake & Temporal Artifact Detector using OpenCV."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List

import cv2

from deepfake_detector import DeepfakeFaceDetector


class VideoForensicDetector:
    def __init__(self, face_detector: DeepfakeFaceDetector) -> None:
        self.face_detector = face_detector

    def analyze(self, file_path: Path, max_frames: int = 12) -> Dict[str, Any]:
        cap = cv2.VideoCapture(str(file_path))
        if not cap.isOpened():
            return {
                "status": "error",
                "error": "Unable to open video container with OpenCV/FFmpeg.",
                "frames": [],
            }

        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        step = max(1, total_frames // max_frames) if total_frames > 0 else 25

        frame_results: List[Dict[str, Any]] = []
        idx = 0
        sampled = 0
        while sampled < max_frames:
            cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
            ok, frame = cap.read()
            if not ok:
                break
            timestamp_sec = round(idx / fps, 2)
            pred = self.face_detector.predict_frame_bgr(frame)
            frame_results.append(
                {
                    "frame_index": sampled + 1,
                    "timestamp_sec": timestamp_sec,
                    "faces_detected": pred.get("faces_detected", 0),
                    "deepfake_probability": pred.get("ai_probability"),
                    "status": pred.get("status"),
                }
            )
            idx += step
            sampled += 1

        cap.release()
        scored = [f["deepfake_probability"] for f in frame_results if f["deepfake_probability"] is not None]
        suspicious_timestamps = [
            f["timestamp_sec"] for f in frame_results if (f["deepfake_probability"] or 0) >= 65.0
        ]

        return {
            "status": "completed" if scored else "unavailable",
            "fps": round(fps, 2),
            "total_frames": total_frames,
            "average_deepfake_probability": round(sum(scored) / len(scored), 1) if scored else None,
            "suspicious_timestamps": suspicious_timestamps,
            "frames": frame_results,
        }
