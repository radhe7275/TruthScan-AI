import { useEffect, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  AlertTriangle,
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Film,
  HelpCircle,
  Image as ImageIcon,
} from 'lucide-react';
import type { DashboardStats } from '../../shared/types';
import { api } from '../lib/api';
import { formatBytes, formatDateTime, getVerdictPresentation } from '../lib/formatters';
import type { WorkspaceRoute } from '../components/WorkspaceLayout';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

interface DashboardPageProps {
  theme: 'dark' | 'light';
  onNavigate: (route: WorkspaceRoute) => void;
  onInspectReport: (id: string) => void;
}

export function DashboardPage({ theme, onNavigate, onInspectReport }: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .stats()
      .then((data) => {
        setStats(data);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load metrics.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] animate-pulse" />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="p-6 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const axisColor = theme === 'dark' ? '#94A3B8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  const mediaChartData = {
    labels: ['Images', 'Videos', 'Audio'],
    datasets: [
      {
        data: [stats.byMediaType.image, stats.byMediaType.video, stats.byMediaType.audio],
        backgroundColor: ['#3B82F6', '#7C3AED', '#0EA5E9'],
        borderWidth: 0,
      },
    ],
  };

  const verdictChartData = {
    labels: ['AI-Generated / Edited', 'Deepfake', 'Likely Authentic', 'Uncertain'],
    datasets: [
      {
        label: 'Files',
        data: [
          Math.max(0, stats.aiDetected - stats.deepfakeDetected),
          stats.deepfakeDetected,
          stats.likelyAuthentic,
          stats.uncertainCount,
        ],
        backgroundColor: ['#7C3AED', '#E11D48', '#10B981', '#64748B'],
        borderRadius: 6,
        maxBarThickness: 44,
      },
    ],
  };

  return (
    <div className="space-y-8">
      {/* KPI Overview Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0C1222] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Files Analyzed
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-950 dark:text-white">
            {stats.totalAnalyzed}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {stats.byMediaType.image} img · {stats.byMediaType.video} vid · {stats.byMediaType.audio}{' '}
            aud
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            AI / Deepfake Flagged
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-violet-600 dark:text-violet-400">
            {stats.aiDetected}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Includes {stats.deepfakeDetected} deepfake · {stats.aiEditedDetected} edited
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Likely Authentic
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.likelyAuthentic}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Human-created / camera-recorded
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Uncertain Results
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-700 dark:text-slate-300">
            {stats.uncertainCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Insufficient or conflicting evidence
          </p>
        </div>
      </section>

      {/* Quick Detector Launchers */}
      <section className="grid md:grid-cols-3 gap-4">
        {[
          {
            route: 'image' as const,
            icon: ImageIcon,
            title: 'Analyze Image',
            desc: 'EXIF provenance, ELA heatmap, noise residuals, and facial artifact inspection.',
            formats: 'JPG, JPEG, PNG, WEBP',
          },
          {
            route: 'video' as const,
            icon: Film,
            title: 'Analyze Video',
            desc: 'Keyframe extraction, temporal deepfake faces, facial motion, and lip-sync checks.',
            formats: 'MP4, MOV, AVI',
          },
          {
            route: 'audio' as const,
            icon: AudioWaveform,
            title: 'Analyze Audio',
            desc: 'STFT spectrogram, acoustic roll-off telemetry, TTS vocoder, and voice-clone detection.',
            formats: 'MP3, WAV, M4A, Mic',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className="group text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] hover:border-blue-500/60 dark:hover:border-blue-500/60 transition-colors flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors" />
                </div>
                <h2 className="mt-3 font-display text-base font-semibold text-slate-950 dark:text-white">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
              <p className="mt-4 text-[11px] font-mono text-slate-500 dark:text-slate-500">
                {item.formats}
              </p>
            </button>
          );
        })}
      </section>

      {/* Statistics Charts */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Verdict Distribution
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Breakdown across your completed forensic evaluations
          </p>
          <div className="mt-5 h-60">
            {stats.totalAnalyzed > 0 ? (
              <Bar
                data={verdictChartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    x: {
                      ticks: { color: axisColor, font: { size: 11 } },
                      grid: { display: false },
                    },
                    y: {
                      beginAtZero: true,
                      ticks: { color: axisColor, precision: 0, font: { size: 11 } },
                      grid: { color: gridColor },
                    },
                  },
                }}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Run your first image, video, or audio scan to populate verdict statistics.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Media Type Share
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Proportion of image, video, and audio files scanned
          </p>
          <div className="mt-5 h-60 flex items-center justify-center">
            {stats.totalAnalyzed > 0 ? (
              <Doughnut
                data={mediaChartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '66%',
                  plugins: {
                    legend: {
                      position: 'bottom',
                      labels: { color: axisColor, boxWidth: 10, padding: 16, font: { size: 11 } },
                    },
                  },
                }}
              />
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No files analyzed in this workspace yet.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Recent Analyses Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Recent Analyses
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select any case to review full evidence, heatmaps, and export PDF
            </p>
          </div>
          {stats.recentAnalyses.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              View All History
            </button>
          )}
        </div>

        {stats.recentAnalyses.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No forensic analyses recorded yet
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Upload an image, video, or audio recording—or test with the built-in sample portrait in
              the Image Detector—to generate your first evidence-based forensic report.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('image')}
              className="mt-5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
            >
              Start First Image Scan
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6 font-medium">File</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Assessment</th>
                  <th className="py-3 px-4 font-medium text-right">AI Likelihood</th>
                  <th className="py-3 px-4 font-medium text-right">Size</th>
                  <th className="py-3 px-6 font-medium text-right">Analyzed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {stats.recentAnalyses.map((item) => {
                  const vp = getVerdictPresentation(item.verdict);
                  const VerdictIcon =
                    item.verdict === 'Human-created / camera-recorded'
                      ? CheckCircle2
                      : item.verdict === 'Uncertain / insufficient evidence'
                        ? HelpCircle
                        : AlertTriangle;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onInspectReport(item.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                    >
                      <td className="py-3 px-6">
                        <p className="font-medium text-slate-900 dark:text-white truncate max-w-[260px]">
                          {item.fileName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {item.id}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize text-slate-600 dark:text-slate-300">
                        {item.mediaType}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${vp.textClass}`}
                        >
                          <VerdictIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{vp.shortLabel}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100">
                        {item.aiLikelihood === null ? 'N/A' : `${item.aiLikelihood}%`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {formatBytes(item.fileSizeBytes)}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTime(item.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
