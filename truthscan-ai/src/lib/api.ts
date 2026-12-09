import type {
  AnalysisReport,
  AnalysisSummary,
  AudioSignalMetrics,
  DashboardStats,
  ElaSummary,
  ModelBenchmarkMetric,
  UserProfile,
  UserSettings,
} from '../../shared/types';
import type { ClientExtractedFrame } from './forensicDsp';

// Bearer session token is kept strictly in JS memory (never written to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`
    );
  }
  return data as T;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
  settings: UserSettings;
}

export const api = {
  health: () =>
    apiFetch<{
      status: string;
      service: string;
      neuralEngineConfigured: boolean;
      tempFilesActive: number;
      timestamp: string;
    }>('/api/health'),

  benchmarks: () => apiFetch<{ benchmarks: ModelBenchmarkMetric[] }>('/api/benchmarks'),

  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    organization: string;
  }) =>
    apiFetch<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sandboxLogin: () =>
    apiFetch<AuthResponse>('/api/auth/sandbox', {
      method: 'POST',
    }),

  me: () => apiFetch<{ user: UserProfile; settings: UserSettings }>('/api/auth/me'),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  stats: () => apiFetch<DashboardStats>('/api/stats'),

  listAnalyses: (filters?: { mediaType?: string; verdict?: string; search?: string }) => {
    const params = new URLSearchParams();
    if (filters?.mediaType && filters.mediaType !== 'all') {
      params.set('mediaType', filters.mediaType);
    }
    if (filters?.verdict && filters.verdict !== 'all') {
      params.set('verdict', filters.verdict);
    }
    if (filters?.search?.trim()) {
      params.set('search', filters.search.trim());
    }
    const qs = params.toString();
    return apiFetch<{ analyses: AnalysisSummary[] }>(`/api/analyses${qs ? `?${qs}` : ''}`);
  },

  getAnalysis: (id: string) =>
    apiFetch<{ report: AnalysisReport }>(`/api/analyses/${encodeURIComponent(id)}`),

  deleteAnalysis: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getSettings: () =>
    apiFetch<{ settings: UserSettings; tempFilesActive: number }>('/api/settings'),

  updateSettings: (patch: Partial<UserSettings>) =>
    apiFetch<{ settings: UserSettings; tempFilesActive: number }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  purgeTempStorage: () =>
    apiFetch<{ ok: boolean; purgedCount: number; tempFilesActive: number }>(
      '/api/retention/purge',
      { method: 'POST' }
    ),

  analyzeImage: (params: {
    file: File;
    elaSummary?: ElaSummary;
    previewDataUrl?: string;
    heatmapDataUrl?: string;
  }) => {
    const fd = new FormData();
    fd.append('file', params.file);
    if (params.elaSummary) fd.append('elaSummary', JSON.stringify(params.elaSummary));
    if (params.previewDataUrl) fd.append('previewDataUrl', params.previewDataUrl);
    if (params.heatmapDataUrl) fd.append('heatmapDataUrl', params.heatmapDataUrl);
    return apiFetch<{ report: AnalysisReport }>('/api/analyze/image', {
      method: 'POST',
      body: fd,
    });
  },

  analyzeVideo: (params: {
    file: File;
    frames: ClientExtractedFrame[];
    durationSec: number;
    resolution?: string;
  }) => {
    const fd = new FormData();
    fd.append('file', params.file);
    fd.append('frames', JSON.stringify(params.frames));
    fd.append('durationSec', String(params.durationSec));
    if (params.resolution) fd.append('resolution', params.resolution);
    return apiFetch<{ report: AnalysisReport }>('/api/analyze/video', {
      method: 'POST',
      body: fd,
    });
  },

  analyzeAudio: (params: {
    file: File;
    audioMetrics?: AudioSignalMetrics;
    spectrogramDataUrl?: string;
  }) => {
    const fd = new FormData();
    fd.append('file', params.file);
    if (params.audioMetrics) fd.append('audioMetrics', JSON.stringify(params.audioMetrics));
    if (params.spectrogramDataUrl) fd.append('spectrogramDataUrl', params.spectrogramDataUrl);
    return apiFetch<{ report: AnalysisReport }>('/api/analyze/audio', {
      method: 'POST',
      body: fd,
    });
  },
};
