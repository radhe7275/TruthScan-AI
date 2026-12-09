import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  AnalysisReport,
  AnalysisSummary,
  DashboardStats,
  UserProfile,
  UserSettings,
} from '../shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'truthscan.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    organization TEXT NOT NULL DEFAULT 'Independent Lab',
    role TEXT NOT NULL DEFAULT 'analyst',
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    retention_hours INTEGER NOT NULL DEFAULT 0,
    strict_uncertain_threshold INTEGER NOT NULL DEFAULT 1,
    include_metadata_in_pdf INTEGER NOT NULL DEFAULT 1,
    theme_preference TEXT NOT NULL DEFAULT 'dark',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS analyses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    ai_likelihood REAL,
    confidence_score REAL NOT NULL,
    verdict TEXT NOT NULL,
    report_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    processing_time_ms INTEGER NOT NULL,
    temp_file_purged INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_analyses_user_created ON analyses(user_id, created_at DESC);
`);

export interface DbUserRow {
  id: string;
  email: string;
  full_name: string;
  organization: string;
  role: 'analyst' | 'admin';
  password_hash: string;
  password_salt: string;
  created_at: string;
}

export function createUser(params: {
  id: string;
  email: string;
  fullName: string;
  organization: string;
  role?: 'analyst' | 'admin';
  passwordHash: string;
  passwordSalt: string;
}): UserProfile {
  const createdAt = new Date().toISOString();
  const role = params.role ?? 'analyst';

  const insertUser = db.prepare(`
    INSERT INTO users (id, email, full_name, organization, role, password_hash, password_salt, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSettings = db.prepare(`
    INSERT INTO user_settings (user_id, retention_hours, strict_uncertain_threshold, include_metadata_in_pdf, theme_preference)
    VALUES (?, 0, 1, 1, 'dark')
  `);

  const tx = db.transaction(() => {
    insertUser.run(
      params.id,
      params.email.toLowerCase(),
      params.fullName,
      params.organization || 'Forensic Research Unit',
      role,
      params.passwordHash,
      params.passwordSalt,
      createdAt
    );
    insertSettings.run(params.id);
  });

  tx();

  return {
    id: params.id,
    email: params.email.toLowerCase(),
    fullName: params.fullName,
    organization: params.organization || 'Forensic Research Unit',
    role,
    createdAt,
  };
}

export function findUserByEmail(email: string): DbUserRow | undefined {
  return db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.toLowerCase()) as DbUserRow | undefined;
}

export function findUserById(id: string): UserProfile | undefined {
  const row = db
    .prepare('SELECT id, email, full_name, organization, role, created_at FROM users WHERE id = ?')
    .get(id) as
    | {
        id: string;
        email: string;
        full_name: string;
        organization: string;
        role: 'analyst' | 'admin';
        created_at: string;
      }
    | undefined;
  if (!row) return undefined;
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    organization: row.organization,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function createSession(tokenHash: string, userId: string, ttlHours = 72): void {
  const now = new Date();
  const expires = new Date(now.getTime() + ttlHours * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
}

export function findSessionUser(tokenHash: string): UserProfile | undefined {
  const row = db
    .prepare(`
      SELECT u.id, u.email, u.full_name, u.organization, u.role, u.created_at, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as
    | {
        id: string;
        email: string;
        full_name: string;
        organization: string;
        role: 'analyst' | 'admin';
        created_at: string;
        expires_at: string;
      }
    | undefined;

  if (!row) return undefined;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return undefined;
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    organization: row.organization,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function deleteSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function getUserSettings(userId: string): UserSettings {
  const row = db
    .prepare('SELECT * FROM user_settings WHERE user_id = ?')
    .get(userId) as
    | {
        retention_hours: number;
        strict_uncertain_threshold: number;
        include_metadata_in_pdf: number;
        theme_preference: 'dark' | 'light';
      }
    | undefined;

  if (!row) {
    return {
      retentionHours: 0,
      strictUncertainThreshold: true,
      includeMetadataInPdf: true,
      themePreference: 'dark',
    };
  }

  return {
    retentionHours: row.retention_hours,
    strictUncertainThreshold: Boolean(row.strict_uncertain_threshold),
    includeMetadataInPdf: Boolean(row.include_metadata_in_pdf),
    themePreference: row.theme_preference === 'light' ? 'light' : 'dark',
  };
}

export function updateUserSettings(userId: string, patch: Partial<UserSettings>): UserSettings {
  const current = getUserSettings(userId);
  const next: UserSettings = {
    retentionHours:
      typeof patch.retentionHours === 'number' && [0, 1, 24, 168].includes(patch.retentionHours)
        ? patch.retentionHours
        : current.retentionHours,
    strictUncertainThreshold:
      typeof patch.strictUncertainThreshold === 'boolean'
        ? patch.strictUncertainThreshold
        : current.strictUncertainThreshold,
    includeMetadataInPdf:
      typeof patch.includeMetadataInPdf === 'boolean'
        ? patch.includeMetadataInPdf
        : current.includeMetadataInPdf,
    themePreference:
      patch.themePreference === 'light' || patch.themePreference === 'dark'
        ? patch.themePreference
        : current.themePreference,
  };

  db.prepare(`
    INSERT INTO user_settings (user_id, retention_hours, strict_uncertain_threshold, include_metadata_in_pdf, theme_preference)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      retention_hours = excluded.retention_hours,
      strict_uncertain_threshold = excluded.strict_uncertain_threshold,
      include_metadata_in_pdf = excluded.include_metadata_in_pdf,
      theme_preference = excluded.theme_preference
  `).run(
    userId,
    next.retentionHours,
    next.strictUncertainThreshold ? 1 : 0,
    next.includeMetadataInPdf ? 1 : 0,
    next.themePreference
  );

  return next;
}

export function saveAnalysisReport(report: AnalysisReport): void {
  db.prepare(`
    INSERT INTO analyses (
      id, user_id, file_name, media_type, mime_type, file_size_bytes, sha256,
      ai_likelihood, confidence_score, verdict, report_json, created_at,
      processing_time_ms, temp_file_purged
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    report.id,
    report.userId,
    report.fileName,
    report.mediaType,
    report.mimeType,
    report.fileSizeBytes,
    report.sha256,
    report.aiLikelihood,
    report.confidenceScore,
    report.verdict,
    JSON.stringify(report),
    report.createdAt,
    report.processingTimeMs,
    report.tempFilePurged ? 1 : 0
  );
}

export function listAnalyses(
  userId: string,
  filters?: { mediaType?: string; verdict?: string; search?: string }
): AnalysisSummary[] {
  const conditions: string[] = ['user_id = ?'];
  const params: unknown[] = [userId];

  if (filters?.mediaType && ['image', 'video', 'audio'].includes(filters.mediaType)) {
    conditions.push('media_type = ?');
    params.push(filters.mediaType);
  }
  if (filters?.verdict && filters.verdict !== 'all') {
    conditions.push('verdict = ?');
    params.push(filters.verdict);
  }
  if (filters?.search && filters.search.trim().length > 0) {
    conditions.push('(file_name LIKE ? OR sha256 LIKE ?)');
    const q = `%${filters.search.trim()}%`;
    params.push(q, q);
  }

  const sql = `
    SELECT id, file_name, media_type, mime_type, file_size_bytes, sha256,
           ai_likelihood, confidence_score, verdict, created_at, processing_time_ms, temp_file_purged
    FROM analyses
    WHERE ${conditions.join(' AND ')}
    ORDER BY created_at DESC
    LIMIT 200
  `;

  const rows = db.prepare(sql).all(...params) as Array<{
    id: string;
    file_name: string;
    media_type: 'image' | 'video' | 'audio';
    mime_type: string;
    file_size_bytes: number;
    sha256: string;
    ai_likelihood: number | null;
    confidence_score: number;
    verdict: AnalysisSummary['verdict'];
    created_at: string;
    processing_time_ms: number;
    temp_file_purged: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    mediaType: r.media_type,
    mimeType: r.mime_type,
    fileSizeBytes: r.file_size_bytes,
    sha256: r.sha256,
    aiLikelihood: r.ai_likelihood,
    confidenceScore: r.confidence_score,
    verdict: r.verdict,
    createdAt: r.created_at,
    processingTimeMs: r.processing_time_ms,
    tempFilePurged: Boolean(r.temp_file_purged),
  }));
}

export function getAnalysisById(userId: string, id: string): AnalysisReport | undefined {
  const row = db
    .prepare('SELECT report_json FROM analyses WHERE id = ? AND user_id = ?')
    .get(id, userId) as { report_json: string } | undefined;
  if (!row) return undefined;
  return JSON.parse(row.report_json) as AnalysisReport;
}

export function deleteAnalysisById(userId: string, id: string): boolean {
  const res = db
    .prepare('DELETE FROM analyses WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return res.changes > 0;
}

export function getDashboardStats(userId: string, tempFilesActive: number): DashboardStats {
  const rows = db
    .prepare(`
      SELECT id, file_name, media_type, mime_type, file_size_bytes, sha256,
             ai_likelihood, confidence_score, verdict, created_at, processing_time_ms, temp_file_purged
      FROM analyses
      WHERE user_id = ?
      ORDER BY created_at DESC
    `)
    .all(userId) as Array<{
      id: string;
      file_name: string;
      media_type: 'image' | 'video' | 'audio';
      mime_type: string;
      file_size_bytes: number;
      sha256: string;
      ai_likelihood: number | null;
      confidence_score: number;
      verdict: AnalysisSummary['verdict'];
      created_at: string;
      processing_time_ms: number;
      temp_file_purged: number;
    }>;

  let aiDetected = 0;
  let deepfakeDetected = 0;
  let aiEditedDetected = 0;
  let likelyAuthentic = 0;
  let uncertainCount = 0;
  const byMediaType = { image: 0, video: 0, audio: 0 };

  const trendMap = new Map<string, { total: number; aiFlagged: number; authentic: number }>();

  for (const row of rows) {
    byMediaType[row.media_type] += 1;
    const isAi =
      row.verdict === 'AI-generated' ||
      row.verdict === 'Deepfake' ||
      row.verdict === 'AI-edited or manipulated';

    if (row.verdict === 'AI-generated') aiDetected += 1;
    else if (row.verdict === 'Deepfake') deepfakeDetected += 1;
    else if (row.verdict === 'AI-edited or manipulated') aiEditedDetected += 1;
    else if (row.verdict === 'Human-created / camera-recorded') likelyAuthentic += 1;
    else uncertainCount += 1;

    const dateKey = row.created_at.slice(0, 10);
    const entry = trendMap.get(dateKey) ?? { total: 0, aiFlagged: 0, authentic: 0 };
    entry.total += 1;
    if (isAi) entry.aiFlagged += 1;
    if (row.verdict === 'Human-created / camera-recorded') entry.authentic += 1;
    trendMap.set(dateKey, entry);
  }

  const recentTrend = Array.from(trendMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-10)
    .map(([date, v]) => ({ date, ...v }));

  const recentAnalyses: AnalysisSummary[] = rows.slice(0, 8).map((r) => ({
    id: r.id,
    fileName: r.file_name,
    mediaType: r.media_type,
    mimeType: r.mime_type,
    fileSizeBytes: r.file_size_bytes,
    sha256: r.sha256,
    aiLikelihood: r.ai_likelihood,
    confidenceScore: r.confidence_score,
    verdict: r.verdict,
    createdAt: r.created_at,
    processingTimeMs: r.processing_time_ms,
    tempFilePurged: Boolean(r.temp_file_purged),
  }));

  return {
    totalAnalyzed: rows.length,
    aiDetected: aiDetected + deepfakeDetected + aiEditedDetected,
    deepfakeDetected,
    aiEditedDetected,
    likelyAuthentic,
    uncertainCount,
    byMediaType,
    recentTrend,
    recentAnalyses,
    tempFilesActive,
  };
}
