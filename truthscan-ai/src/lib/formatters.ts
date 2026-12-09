import type { VerdictCategory } from '../../shared/types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** idx;
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function getVerdictPresentation(verdict: VerdictCategory): {
  shortLabel: string;
  textClass: string;
  barClass: string;
  surfaceClass: string;
} {
  switch (verdict) {
    case 'Deepfake':
      return {
        shortLabel: 'Deepfake Detected',
        textClass: 'text-rose-600 dark:text-rose-400',
        barClass: 'bg-rose-600 dark:bg-rose-500',
        surfaceClass: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60',
      };
    case 'AI-generated':
      return {
        shortLabel: 'Likely AI-Generated',
        textClass: 'text-violet-700 dark:text-violet-400',
        barClass: 'bg-violet-600 dark:bg-violet-500',
        surfaceClass:
          'bg-violet-50/70 dark:bg-violet-950/30 border-violet-200 dark:border-violet-900/60',
      };
    case 'AI-edited or manipulated':
      return {
        shortLabel: 'AI-Edited / Manipulated',
        textClass: 'text-amber-700 dark:text-amber-400',
        barClass: 'bg-amber-600 dark:bg-amber-500',
        surfaceClass:
          'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60',
      };
    case 'Human-created / camera-recorded':
      return {
        shortLabel: 'Likely Authentic',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        barClass: 'bg-emerald-600 dark:bg-emerald-500',
        surfaceClass:
          'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60',
      };
    default:
      return {
        shortLabel: 'Uncertain Evidence',
        textClass: 'text-slate-700 dark:text-slate-300',
        barClass: 'bg-slate-500 dark:bg-slate-400',
        surfaceClass:
          'bg-slate-100/80 dark:bg-slate-900/70 border-slate-300 dark:border-slate-700',
      };
  }
}
