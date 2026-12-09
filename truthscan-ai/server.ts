import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  createSession,
  createUser,
  deleteAnalysisById,
  deleteSession,
  findUserByEmail,
  getAnalysisById,
  getDashboardStats,
  getUserSettings,
  listAnalyses,
  saveAnalysisReport,
  updateUserSettings,
} from './server/db.ts';
import {
  ALLOWED_MEDIA_RULES,
  type AuthenticatedRequest,
  TEMP_UPLOAD_DIR,
  countActiveTempFiles,
  generateSessionToken,
  handleTempFileRetention,
  hashPassword,
  purgeExpiredTempFiles,
  requireAuth,
  validateUploadedFile,
  verifyPassword,
} from './server/services/security.ts';
import {
  type ExtractedVideoFrameInput,
  runAudioForensicPipeline,
  runImageForensicPipeline,
  runVideoForensicPipeline,
} from './server/modules/forensicPipeline.ts';
import { MODEL_BENCHMARKS } from './server/benchmarks.ts';
import { getGeminiClient } from './server/services/geminiClient.ts';
import type { AudioSignalMetrics, ElaSummary } from './shared/types.ts';

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '25mb' }));

// Confined disk storage with randomized UUID filenames (never uses user filename on disk)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TEMP_UPLOAD_DIR),
  filename: (_req, _file, cb) => cb(null, `upload_${crypto.randomUUID()}.bin`),
});

const uploadImage = multer({
  storage,
  limits: { fileSize: ALLOWED_MEDIA_RULES.image.maxBytes },
});
const uploadVideo = multer({
  storage,
  limits: { fileSize: ALLOWED_MEDIA_RULES.video.maxBytes },
});
const uploadAudio = multer({
  storage,
  limits: { fileSize: ALLOWED_MEDIA_RULES.audio.maxBytes },
});

function safeJsonParse<T>(raw: unknown): T | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

// ============================================================================
// Health & Public Benchmarks
// ============================================================================
app.get('/api/health', (_req, res) => {
  const { client } = getGeminiClient();
  res.json({
    status: 'ok',
    service: 'TruthScan AI Forensic API',
    neuralEngineConfigured: Boolean(client),
    tempFilesActive: countActiveTempFiles(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/benchmarks', (_req, res) => {
  res.json({ benchmarks: MODEL_BENCHMARKS });
});

// ============================================================================
// Authentication Endpoints (scrypt + server-verified Bearer tokens)
// ============================================================================
app.post('/api/auth/register', (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const fullName = String(req.body?.fullName ?? '').trim();
    const organization = String(req.body?.organization ?? '').trim() || 'Digital Forensics Lab';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Please provide your full name (2-80 characters).' });
      return;
    }

    const existing = findUserByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const user = createUser({
      id: `usr_${crypto.randomUUID().slice(0, 12)}`,
      email,
      fullName,
      organization: organization.slice(0, 80),
      passwordHash: hash,
      passwordSalt: salt,
    });

    const { rawToken, tokenHash } = generateSessionToken();
    createSession(tokenHash, user.id);
    const settings = getUserSettings(user.id);

    res.status(201).json({ token: rawToken, user, settings });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = findUserByEmail(email);
    if (!row || !verifyPassword(password, row.password_hash, row.password_salt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const { rawToken, tokenHash } = generateSessionToken();
    createSession(tokenHash, row.id);
    const settings = getUserSettings(row.id);

    res.json({
      token: rawToken,
      user: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        organization: row.organization,
        role: row.role,
        createdAt: row.created_at,
      },
      settings,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed.' });
  }
});

// Creates or joins an isolated Analyst Sandbox workspace session for instant evaluation
app.post('/api/auth/sandbox', (_req, res) => {
  try {
    const sandboxEmail = 'analyst@truthscan.local';
    let row = findUserByEmail(sandboxEmail);
    if (!row) {
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      createUser({
        id: 'usr_sandbox_analyst',
        email: sandboxEmail,
        fullName: 'Lead Forensic Analyst',
        organization: 'TruthScan Research Lab',
        role: 'analyst',
        passwordHash: hash,
        passwordSalt: salt,
      });
      row = findUserByEmail(sandboxEmail)!;
    }
    const { rawToken, tokenHash } = generateSessionToken();
    createSession(tokenHash, row.id, 24);
    const settings = getUserSettings(row.id);

    res.json({
      token: rawToken,
      user: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        organization: row.organization,
        role: row.role,
        createdAt: row.created_at,
      },
      settings,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not start analyst session.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const settings = getUserSettings(req.user!.id);
  res.json({ user: req.user, settings });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.tokenHash) {
    deleteSession(req.tokenHash);
  }
  res.json({ ok: true });
});

// ============================================================================
// Dashboard Stats, History & Settings
// ============================================================================
app.get('/api/stats', requireAuth, (req: AuthenticatedRequest, res) => {
  const stats = getDashboardStats(req.user!.id, countActiveTempFiles());
  res.json(stats);
});

app.get('/api/analyses', requireAuth, (req: AuthenticatedRequest, res) => {
  const items = listAnalyses(req.user!.id, {
    mediaType: typeof req.query.mediaType === 'string' ? req.query.mediaType : undefined,
    verdict: typeof req.query.verdict === 'string' ? req.query.verdict : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  res.json({ analyses: items });
});

app.get('/api/analyses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const report = getAnalysisById(req.user!.id, String(req.params.id));
  if (!report) {
    res.status(404).json({ error: 'Analysis report not found.' });
    return;
  }
  res.json({ report });
});

app.delete('/api/analyses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const deleted = deleteAnalysisById(req.user!.id, String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Analysis report not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    settings: getUserSettings(req.user!.id),
    tempFilesActive: countActiveTempFiles(),
  });
});

app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const updated = updateUserSettings(req.user!.id, {
    retentionHours: req.body?.retentionHours,
    strictUncertainThreshold: req.body?.strictUncertainThreshold,
    includeMetadataInPdf: req.body?.includeMetadataInPdf,
    themePreference: req.body?.themePreference,
  });
  res.json({ settings: updated, tempFilesActive: countActiveTempFiles() });
});

app.post('/api/retention/purge', requireAuth, (_req: AuthenticatedRequest, res) => {
  const purgedCount = purgeExpiredTempFiles(true);
  res.json({ ok: true, purgedCount, tempFilesActive: countActiveTempFiles() });
});

// ============================================================================
// Multimodal Forensic Analysis Routes
// ============================================================================
app.post(
  '/api/analyze/image',
  requireAuth,
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    const uploadedPath = req.file?.path;
    try {
      const validation = validateUploadedFile(req.file, 'image');
      if (!validation.ok) {
        if (uploadedPath) handleTempFileRetention(uploadedPath, 0);
        res.status(400).json({ error: validation.error });
        return;
      }

      const settings = getUserSettings(req.user!.id);
      const elaSummary = safeJsonParse<ElaSummary>(req.body?.elaSummary);
      const previewDataUrl =
        typeof req.body?.previewDataUrl === 'string' &&
        req.body.previewDataUrl.startsWith('data:image/') &&
        req.body.previewDataUrl.length < 1_500_000
          ? req.body.previewDataUrl
          : undefined;
      const heatmapDataUrl =
        typeof req.body?.heatmapDataUrl === 'string' &&
        req.body.heatmapDataUrl.startsWith('data:image/') &&
        req.body.heatmapDataUrl.length < 1_500_000
          ? req.body.heatmapDataUrl
          : undefined;

      const tempFilePurged = uploadedPath
        ? handleTempFileRetention(uploadedPath, settings.retentionHours)
        : true;

      const report = await runImageForensicPipeline({
        userId: req.user!.id,
        fileName: validation.safeName,
        mimeType: req.file!.mimetype || 'image/jpeg',
        detectedFormat: validation.detectedFormat,
        buffer: validation.buffer,
        elaSummary,
        previewDataUrl,
        heatmapDataUrl,
        strictUncertainThreshold: settings.strictUncertainThreshold,
        tempFilePurged,
      });

      saveAnalysisReport(report);
      res.status(201).json({ report });
    } catch (err) {
      if (uploadedPath) handleTempFileRetention(uploadedPath, 0);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Image forensic analysis failed.',
      });
    }
  }
);

app.post(
  '/api/analyze/video',
  requireAuth,
  uploadVideo.single('file'),
  async (req: AuthenticatedRequest, res) => {
    const uploadedPath = req.file?.path;
    try {
      const validation = validateUploadedFile(req.file, 'video');
      if (!validation.ok) {
        if (uploadedPath) handleTempFileRetention(uploadedPath, 0);
        res.status(400).json({ error: validation.error });
        return;
      }

      const settings = getUserSettings(req.user!.id);
      const frames = (safeJsonParse<ExtractedVideoFrameInput[]>(req.body?.frames) ?? []).slice(0, 8);
      const durationSec = Number(req.body?.durationSec ?? 0) || 0;
      const resolution =
        typeof req.body?.resolution === 'string' ? req.body.resolution.slice(0, 40) : undefined;

      const tempFilePurged = uploadedPath
        ? handleTempFileRetention(uploadedPath, settings.retentionHours)
        : true;

      const report = await runVideoForensicPipeline({
        userId: req.user!.id,
        fileName: validation.safeName,
        mimeType: req.file!.mimetype || 'video/mp4',
        detectedFormat: validation.detectedFormat,
        buffer: validation.buffer,
        frames,
        durationSec,
        resolution,
        strictUncertainThreshold: settings.strictUncertainThreshold,
        tempFilePurged,
      });

      saveAnalysisReport(report);
      res.status(201).json({ report });
    } catch (err) {
      if (uploadedPath) handleTempFileRetention(uploadedPath, 0);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Video forensic analysis failed.',
      });
    }
  }
);

app.post(
  '/api/analyze/audio',
  requireAuth,
  uploadAudio.single('file'),
  async (req: AuthenticatedRequest, res) => {
    const uploadedPath = req.file?.path;
    try {
      const validation = validateUploadedFile(req.file, 'audio');
      if (!validation.ok) {
        if (uploadedPath) handleTempFileRetention(uploadedPath, 0);
        res.status(400).json({ error: validation.error });
        return;
      }

      const settings = getUserSettings(req.user!.id);
      const audioMetrics = safeJsonParse<AudioSignalMetrics>(req.body?.audioMetrics);
      const spectrogramDataUrl =
        typeof req.body?.spectrogramDataUrl === 'string' &&
        req.body.spectrogramDataUrl.startsWith('data:image/') &&
        req.body.spectrogramDataUrl.length < 1_500_000
          ? req.body.spectrogramDataUrl
          : undefined;

      const tempFilePurged = uploadedPath
        ? handleTempFileRetention(uploadedPath, settings.retentionHours)
        : true;

      const report = await runAudioForensicPipeline({
        userId: req.user!.id,
        fileName: validation.safeName,
        mimeType: req.file!.mimetype || 'audio/mpeg',
        detectedFormat: validation.detectedFormat,
        buffer: validation.buffer,
        audioMetrics,
        spectrogramDataUrl,
        strictUncertainThreshold: settings.strictUncertainThreshold,
        tempFilePurged,
      });

      saveAnalysisReport(report);
      res.status(201).json({ report });
    } catch (err) {
      if (uploadedPath) handleTempFileRetention(uploadedPath, 0);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Audio forensic analysis failed.',
      });
    }
  }
);

// Multer & API error handler
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size limit.' });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error.',
    });
  }
);

// ============================================================================
// Vite Dev Middleware / Production Static Hosting
// ============================================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TruthScan AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
