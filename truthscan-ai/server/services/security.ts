import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { findSessionUser } from '../db.ts';
import type { MediaType, UserProfile } from '../../shared/types.ts';

export const TEMP_UPLOAD_DIR = path.resolve(
  process.env.TEMP_STORAGE_DIR || path.join(os.tmpdir(), 'truthscan_uploads')
);

if (!fs.existsSync(TEMP_UPLOAD_DIR)) {
  fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true, mode: 0o700 });
}

export const ALLOWED_MEDIA_RULES: Record<
  MediaType,
  {
    extensions: string[];
    mimeTypes: string[];
    maxBytes: number;
  }
> = {
  image: {
    extensions: ['.jpg', '.jpeg', '.png', '.webp'],
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 15 * 1024 * 1024, // 15 MB
  },
  video: {
    extensions: ['.mp4', '.mov', '.avi'],
    mimeTypes: ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/avi'],
    maxBytes: 50 * 1024 * 1024, // 50 MB
  },
  audio: {
    extensions: ['.mp3', '.wav', '.m4a'],
    mimeTypes: [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/wave',
      'audio/mp4',
      'audio/x-m4a',
      'audio/m4a',
    ],
    maxBytes: 25 * 1024 * 1024, // 25 MB
  },
};

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  tokenHash?: string;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 16) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }
  const tokenHash = hashToken(rawToken);
  const user = findSessionUser(tokenHash);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = user;
  req.tokenHash = tokenHash;
  next();
}

export function sanitizeDisplayFilename(originalName: string): string {
  const base = path.basename(originalName || 'unnamed_file');
  return base.replace(/[^\w.\-() ]+/g, '_').slice(0, 140) || 'unnamed_file';
}

export function confineTempPath(fileName: string): string {
  const resolved = path.resolve(TEMP_UPLOAD_DIR, fileName);
  if (!resolved.startsWith(TEMP_UPLOAD_DIR + path.sep)) {
    throw new Error('Blocked invalid temporary storage path.');
  }
  return resolved;
}

/**
 * Verifies actual binary magic-byte signatures so disguised executables or scripts
 * renamed with media extensions are rejected before any forensic processing.
 */
export function verifyMagicBytes(buffer: Buffer, mediaType: MediaType): { valid: boolean; detectedFormat: string; error?: string } {
  if (!buffer || buffer.length < 12) {
    return { valid: false, detectedFormat: 'unknown', error: 'File is empty or truncated (< 12 bytes).' };
  }

  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];
  const ascii4 = buffer.subarray(0, 4).toString('ascii');
  const ascii8to12 = buffer.subarray(8, 12).toString('ascii');
  const ascii4to8 = buffer.subarray(4, 8).toString('ascii');

  if (mediaType === 'image') {
    // JPEG: FF D8 FF
    if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) {
      return { valid: true, detectedFormat: 'JPEG' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) {
      return { valid: true, detectedFormat: 'PNG' };
    }
    // WEBP: RIFF....WEBP
    if (ascii4 === 'RIFF' && ascii8to12 === 'WEBP') {
      return { valid: true, detectedFormat: 'WEBP' };
    }
    return {
      valid: false,
      detectedFormat: 'invalid',
      error: 'Binary signature does not match JPEG, PNG, or WEBP. Potential file spoofing blocked.',
    };
  }

  if (mediaType === 'video') {
    // MP4 / MOV ISO Base Media File Format: ....ftyp
    if (ascii4to8 === 'ftyp') {
      const brand = buffer.subarray(8, 12).toString('ascii').trim();
      const fmt = brand.startsWith('qt') ? 'MOV (QuickTime)' : 'MP4 (ISO BMFF)';
      return { valid: true, detectedFormat: fmt };
    }
    // AVI: RIFF....AVI 
    if (ascii4 === 'RIFF' && ascii8to12 === 'AVI ') {
      return { valid: true, detectedFormat: 'AVI (RIFF)' };
    }
    // QuickTime wide/mdat atom fallback
    if (['moov', 'mdat', 'wide', 'free'].includes(ascii4to8)) {
      return { valid: true, detectedFormat: 'MOV (QuickTime)' };
    }
    return {
      valid: false,
      detectedFormat: 'invalid',
      error: 'Binary signature does not match MP4, MOV, or AVI container headers.',
    };
  }

  if (mediaType === 'audio') {
    // WAV: RIFF....WAVE
    if (ascii4 === 'RIFF' && ascii8to12 === 'WAVE') {
      return { valid: true, detectedFormat: 'WAV (RIFF PCM)' };
    }
    // MP3 with ID3v2 header
    if (ascii4.startsWith('ID3')) {
      return { valid: true, detectedFormat: 'MP3 (ID3v2)' };
    }
    // Raw MP3 frame sync (11 set bits: 0xFF 0xE0..0xFF)
    if (b0 === 0xff && (b1 & 0xe0) === 0xe0) {
      return { valid: true, detectedFormat: 'MP3 (MPEG Audio)' };
    }
    // M4A ISO Base Media (....ftypM4A / mp42 / isom)
    if (ascii4to8 === 'ftyp') {
      return { valid: true, detectedFormat: 'M4A (AAC / ISO BMFF)' };
    }
    return {
      valid: false,
      detectedFormat: 'invalid',
      error: 'Binary signature does not match MP3, WAV, or M4A audio formats.',
    };
  }

  return { valid: false, detectedFormat: 'unknown', error: 'Unsupported media category.' };
}

export function validateUploadedFile(
  file: Express.Multer.File | undefined,
  mediaType: MediaType
): { ok: true; buffer: Buffer; detectedFormat: string; safeName: string } | { ok: false; error: string } {
  if (!file) {
    return { ok: false, error: 'No media file was uploaded.' };
  }
  const rules = ALLOWED_MEDIA_RULES[mediaType];
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!rules.extensions.includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file extension "${ext || '(none)'}". Allowed: ${rules.extensions.join(', ')}.`,
    };
  }
  if (file.size > rules.maxBytes) {
    return {
      ok: false,
      error: `File exceeds maximum limit of ${Math.round(rules.maxBytes / (1024 * 1024))} MB.`,
    };
  }
  if (!file.path) {
    return { ok: false, error: 'Temporary file handle missing.' };
  }
  const confined = confineTempPath(path.basename(file.path));
  const buffer = fs.readFileSync(confined);
  const sig = verifyMagicBytes(buffer, mediaType);
  if (!sig.valid) {
    return { ok: false, error: sig.error || 'Invalid binary file header.' };
  }
  return {
    ok: true,
    buffer,
    detectedFormat: sig.detectedFormat,
    safeName: sanitizeDisplayFilename(file.originalname),
  };
}

// Track temporary files scheduled for retention expiration
const retainedFiles = new Map<string, number>(); // filePath -> deleteAtTimestamp

export function handleTempFileRetention(filePath: string, retentionHours: number): boolean {
  const confined = confineTempPath(path.basename(filePath));
  if (retentionHours <= 0) {
    try {
      if (fs.existsSync(confined)) fs.unlinkSync(confined);
    } catch {
      // ignore cleanup error
    }
    retainedFiles.delete(confined);
    return true; // immediately purged
  }
  const deleteAt = Date.now() + retentionHours * 60 * 60 * 1000;
  retainedFiles.set(confined, deleteAt);
  return false;
}

export function countActiveTempFiles(): number {
  try {
    return fs.readdirSync(TEMP_UPLOAD_DIR).length;
  } catch {
    return 0;
  }
}

export function purgeExpiredTempFiles(forceAll = false): number {
  let purged = 0;
  const now = Date.now();
  try {
    const entries = fs.readdirSync(TEMP_UPLOAD_DIR);
    for (const name of entries) {
      const fullPath = confineTempPath(name);
      const expiry = retainedFiles.get(fullPath);
      if (forceAll || !expiry || expiry <= now) {
        try {
          fs.unlinkSync(fullPath);
          retainedFiles.delete(fullPath);
          purged += 1;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
  return purged;
}

// Run periodic cleanup every 10 minutes
setInterval(() => {
  purgeExpiredTempFiles(false);
}, 10 * 60 * 1000).unref();
