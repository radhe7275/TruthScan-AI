# TruthScan AI — Universal AI Content Detector

**Detect the Fake. Reveal the Truth.**

TruthScan AI is a multimodal digital media forensics platform designed to inspect **images (JPG, JPEG, PNG, WEBP)**, **videos (MP4, MOV, AVI)**, and **audio (MP3, WAV, M4A)** for indicators of AI synthesis, manipulation, deepfake faces, and voice cloning.

It never claims 100% accuracy. Every report presents independent model scores, visual/acoustic evidence (Error Level Analysis heatmaps, suspicious region bounding boxes, frame timelines, STFT spectrograms), container provenance tags, explicit detection limitations, and an **Uncertain / insufficient evidence** abstention verdict whenever evidence is weak or conflicting.

---

## Architecture Overview

```text
truthscan-ai/
├── server.ts                        # Live Express + Vite server (port 3000)
├── shared/types.ts                  # Shared forensic report & API types
├── server/
│   ├── db.ts                        # Parameterized SQLite persistence (users, sessions, analyses, settings)
│   ├── benchmarks.ts                # Model evaluation metrics (Precision, Recall, F1, ROC-AUC)
│   ├── services/
│   │   ├── geminiClient.ts          # Server-side @google/genai multimodal client
│   │   └── security.ts              # scrypt auth, Bearer tokens, magic-byte validation, temp retention purge
│   └── modules/
│       ├── metadataAnalyzer.ts      # Binary EXIF, XMP, PNG tEXt/iTXt, RIFF, ISO-BMFF & C2PA parser
│       ├── evidenceFusion.ts        # Weighted Bayesian fusion & calibrated abstention engine
│       └── forensicPipeline.ts      # Image, Video & Audio multimodal forensic pipelines
├── src/
│   ├── lib/
│   │   ├── api.ts                   # Typed API client (in-memory Bearer session)
│   │   ├── forensicDsp.ts           # Real ELA heatmap, Laplacian noise, video keyframes, STFT spectrogram, WAV encoder
│   │   ├── pdfExport.ts             # Downloadable forensic PDF dossier generator (jsPDF)
│   │   └── formatters.ts            # Tabular & accessible verdict helpers
│   ├── components/WorkspaceLayout.tsx
│   └── pages/                       # All 10 pages: Landing, Auth, Dashboard, Image/Video/Audio Detectors, Results, History, Reports, Settings
└── backend-python/                  # Complete Python FastAPI + MongoDB + PyTorch/HuggingFace/OpenCV/Librosa reference backend
    ├── main.py
    ├── image_detector.py
    ├── video_detector.py
    ├── audio_detector.py
    ├── deepfake_detector.py
    ├── metadata_analyzer.py
    ├── evidence_fusion.py
    └── requirements.txt
```

---

## Quick Start (Full-Stack Live App)

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (or AI Studio Settings > Secrets)
npm run dev
```

Open `http://localhost:3000`.

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```

---

## Optional Python FastAPI + MongoDB Backend Setup

```bash
cd backend-python
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

---

## REST API Reference

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server & neural engine availability check |
| `GET` | `/api/benchmarks` | Public | Precision, Recall, F1-Score, ROC-AUC benchmark suite |
| `POST` | `/api/auth/register` | Public | Create analyst account (`scrypt` password hashing) |
| `POST` | `/api/auth/login` | Public | Sign in and obtain Bearer session token |
| `POST` | `/api/auth/sandbox` | Public | Start an isolated instant analyst session |
| `GET` | `/api/stats` | Bearer | Dashboard KPI totals, media breakdown, recent cases |
| `POST` | `/api/analyze/image` | Bearer | Analyze JPG/PNG/WEBP (max 15 MB) |
| `POST` | `/api/analyze/video` | Bearer | Analyze MP4/MOV/AVI + extracted keyframes (max 50 MB) |
| `POST` | `/api/analyze/audio` | Bearer | Analyze MP3/WAV/M4A + STFT metrics (max 25 MB) |
| `GET` | `/api/analyses` | Bearer | Filterable history (`mediaType`, `verdict`, `search`) |
| `GET` | `/api/analyses/:id` | Bearer | Full forensic report including visuals and evidence |
| `DELETE` | `/api/analyses/:id` | Bearer | Permanently delete a stored case report |
| `PUT` | `/api/settings` | Bearer | Update temporary file retention & fusion thresholds |
| `POST` | `/api/retention/purge` | Bearer | Immediately purge all temporary uploaded files |

---

## Security Controls

- **Magic-Byte Verification**: Every uploaded image, video, and audio buffer is checked against its binary container header (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`, `ftyp`, `RIFF....AVI `, `RIFF....WAVE`, `ID3` / MPEG sync) before processing.
- **Confined Temporary Storage**: Files are written with random UUID names inside an isolated temp directory, never executed, and purged immediately (default) or on a scheduled TTL.
- **Honest Unavailable Reporting**: If `GEMINI_API_KEY` or a PyTorch model checkpoint is unavailable, TruthScan AI explicitly marks that engine `unavailable` and outputs `Uncertain / insufficient evidence` rather than generating fabricated scores.
