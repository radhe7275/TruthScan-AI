"""TruthScan AI — FastAPI + MongoDB Reference Backend Server."""

from __future__ import annotations

import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient

from audio_detector import AudioForensicDetector
from deepfake_detector import DeepfakeFaceDetector
from evidence_fusion import fuse_evidence
from image_detector import ImageForensicDetector
from metadata_analyzer import analyze_metadata
from video_detector import VideoForensicDetector

app = FastAPI(title="TruthScan AI Forensic API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("APP_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

TEMP_DIR = Path(os.getenv("TEMP_STORAGE_DIR", Path(tempfile.gettempdir()) / "truthscan_py"))
TEMP_DIR.mkdir(parents=True, exist_ok=True)

mongo_uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017/truthscan_ai")
mongo_client = AsyncIOMotorClient(mongo_uri)
db = mongo_client.get_default_database()

image_detector = ImageForensicDetector()
deepfake_detector = DeepfakeFaceDetector()
video_detector = VideoForensicDetector(deepfake_detector)
audio_detector = AudioForensicDetector()


async def _save_temp(upload: UploadFile, allowed_exts: set[str], max_bytes: int) -> Path:
    suffix = Path(upload.filename or "").suffix.lower()
    if suffix not in allowed_exts:
        raise HTTPException(status_code=400, detail=f"Unsupported extension '{suffix}'.")
    data = await upload.read()
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds size limit.")
    target = (TEMP_DIR / f"{uuid.uuid4().hex}{suffix}").resolve()
    if not str(target).startswith(str(TEMP_DIR.resolve()) + os.sep):
        raise HTTPException(status_code=400, detail="Invalid temp file path.")
    target.write_bytes(data)
    return target


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "TruthScan AI FastAPI Backend"}


@app.post("/api/analyze/image")
async def analyze_image(file: UploadFile = File(...)):
    temp_path = await _save_temp(file, {".jpg", ".jpeg", ".png", ".webp"}, 15 * 1024 * 1024)
    try:
        meta = analyze_metadata(temp_path, "image")
        ela = image_detector.compute_ela(temp_path)
        vit_pred = image_detector.predict(temp_path)
        face_pred = deepfake_detector.predict_image_file(temp_path)
        fused = fuse_evidence(
            media_type="image",
            model_predictions=[vit_pred, face_pred],
            metadata=meta,
            deepfake_flagged=bool((face_pred.get("ai_probability") or 0) >= 65.0),
        )
        doc = {
            "case_id": f"TS-{uuid.uuid4().hex[:8].upper()}",
            "file_name": Path(file.filename or "image").name,
            "media_type": "image",
            "metadata": meta,
            "ela": ela,
            "model_predictions": [vit_pred, face_pred],
            **fused,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            await db.analyses.insert_one({**doc})
        except Exception:
            pass
        return doc
    finally:
        temp_path.unlink(missing_ok=True)


@app.post("/api/analyze/video")
async def analyze_video(file: UploadFile = File(...)):
    temp_path = await _save_temp(file, {".mp4", ".mov", ".avi"}, 50 * 1024 * 1024)
    try:
        meta = analyze_metadata(temp_path, "video")
        vid = video_detector.analyze(temp_path)
        pred = {
            "id": "video_frame_deepfake",
            "name": "OpenCV + ViT Frame Deepfake Ensemble",
            "status": vid.get("status", "unavailable"),
            "ai_probability": vid.get("average_deepfake_probability"),
            "confidence": 72.0 if vid.get("average_deepfake_probability") is not None else None,
            "weight": 0.7,
        }
        fused = fuse_evidence("video", [pred], meta, deepfake_flagged=bool(vid.get("suspicious_timestamps")))
        return {"metadata": meta, "video": vid, "model_predictions": [pred], **fused}
    finally:
        temp_path.unlink(missing_ok=True)


@app.post("/api/analyze/audio")
async def analyze_audio(file: UploadFile = File(...)):
    temp_path = await _save_temp(file, {".mp3", ".wav", ".m4a"}, 25 * 1024 * 1024)
    try:
        meta = analyze_metadata(temp_path, "audio")
        dsp = audio_detector.extract_acoustic_features(temp_path)
        pred = audio_detector.predict(temp_path)
        fused = fuse_evidence("audio", [pred], meta)
        return {"metadata": meta, "acoustic_dsp": dsp, "model_predictions": [pred], **fused}
    finally:
        temp_path.unlink(missing_ok=True)
