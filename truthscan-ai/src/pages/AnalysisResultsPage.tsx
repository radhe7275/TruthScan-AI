import { useState } from 'react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  HelpCircle,
  Info,
  ShieldAlert,
} from 'lucide-react';
import type { AnalysisReport } from '../../shared/types';
import { formatBytes, formatDateTime, getVerdictPresentation } from '../lib/formatters';
import { exportForensicReportPdf } from '../lib/pdfExport';
import type { WorkspaceRoute } from '../components/WorkspaceLayout';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Tooltip,
  Legend
);

interface AnalysisResultsPageProps {
  report: AnalysisReport | null;
  theme: 'dark' | 'light';
  includeMetadataInPdf: boolean;
  onNavigate: (route: WorkspaceRoute) => void;
}

export function AnalysisResultsPage({
  report,
  theme,
  includeMetadataInPdf,
  onNavigate,
}: AnalysisResultsPageProps) {
  const [imageViewMode, setImageViewMode] = useState<'overlay' | 'ela' | 'split'>('overlay');
  const [showRawMetadata, setShowRawMetadata] = useState(false);

  if (!report) {
    return (
      <div className="p-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] text-center">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          No analysis selected
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Upload an image, video, or audio file to run a forensic evaluation, or choose a completed
          case from your Analysis History.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('image')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
          >
            Scan Image
          </button>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:border-blue-500 transition-colors"
          >
            Open History
          </button>
        </div>
      </div>
    );
  }

  const vp = getVerdictPresentation(report.verdict);
  const VerdictIcon =
    report.verdict === 'Human-created / camera-recorded'
      ? CheckCircle2
      : report.verdict === 'Uncertain / insufficient evidence'
        ? HelpCircle
        : report.verdict === 'Deepfake'
          ? ShieldAlert
          : AlertTriangle;

  const axisColor = theme === 'dark' ? '#94A3B8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  const completedModels = report.modelPredictions.filter(
    (m) => m.status === 'completed' && m.aiProbability !== null
  );

  const modelChartData = {
    labels: completedModels.map((m) => m.name),
    datasets: [
      {
        label: 'AI Likelihood (%)',
        data: completedModels.map((m) => m.aiProbability ?? 0),
        backgroundColor: completedModels.map((m) =>
          (m.aiProbability ?? 0) >= 65
            ? '#7C3AED'
            : (m.aiProbability ?? 0) <= 35
              ? '#10B981'
              : '#64748B'
        ),
        borderRadius: 5,
        maxBarThickness: 28,
      },
    ],
  };

  const handleDownloadJson = () => {
    const clean = { ...report, previewDataUrl: undefined, heatmapDataUrl: undefined, spectrogramDataUrl: undefined };
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TruthScan_${report.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Action & Case Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Case {report.id} · Analyzed {formatDateTime(report.createdAt)} ·{' '}
            {(report.processingTimeMs / 1000).toFixed(2)}s
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white break-all">
            {report.fileName}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0C1222] hover:border-blue-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => exportForensicReportPdf(report, includeMetadataInPdf)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF Report</span>
          </button>
        </div>
      </div>

      {/* Verdict Summary Banner */}
      <section className={`p-6 rounded-xl border ${vp.surfaceClass}`}>
        <div className="grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8">
            <div className={`inline-flex items-center gap-2 text-sm font-semibold ${vp.textClass}`}>
              <VerdictIcon className="w-5 h-5 shrink-0" />
              <span>Final Forensic Assessment</span>
            </div>
            <h3 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
              {report.verdict}
            </h3>
            <p className="mt-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
              {report.executiveSummary}
            </p>
          </div>

          <div className="lg:col-span-4 grid grid-cols-2 gap-4 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-slate-300/60 dark:border-slate-700/60">
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">AI Likelihood</p>
              <p className={`mt-1 font-mono text-3xl font-bold tabular-nums ${vp.textClass}`}>
                {report.aiLikelihood === null ? 'N/A' : `${report.aiLikelihood}%`}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Bounded 4%–96%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">Ensemble Confidence</p>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                {report.confidenceScore}%
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Never 100% certain
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* File Metadata Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0C1222] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 text-xs">
        <div className="p-4">
          <p className="text-slate-500 dark:text-slate-400">Media Format</p>
          <p className="mt-1 font-mono font-semibold text-slate-950 dark:text-white">
            {report.metadata.format}
          </p>
        </div>
        <div className="p-4">
          <p className="text-slate-500 dark:text-slate-400">File Size</p>
          <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
            {formatBytes(report.fileSizeBytes)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-slate-500 dark:text-slate-400">Dimensions / Entropy</p>
          <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
            {report.metadata.dimensions || `${report.metadata.entropy} b/B`}
          </p>
        </div>
        <div className="p-4">
          <p className="text-slate-500 dark:text-slate-400">SHA-256 Digest</p>
          <p
            className="mt-1 font-mono text-slate-900 dark:text-slate-200 truncate"
            title={report.sha256}
          >
            {report.sha256.slice(0, 18)}…
          </p>
        </div>
        <div className="p-4">
          <p className="text-slate-500 dark:text-slate-400">Temp Storage Status</p>
          <p className="mt-1 font-medium text-emerald-700 dark:text-emerald-400">
            {report.tempFilePurged ? 'Purged immediately' : 'Scheduled retention TTL'}
          </p>
        </div>
      </section>

      {/* Modality-Specific Visual Forensic Inspection */}
      {report.mediaType === 'image' && (report.previewDataUrl || report.heatmapDataUrl) && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                Visual & Heatmap Forensic Inspection
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compare localized suspicious regions against pixel-level Error Level Analysis (ELA)
              </p>
            </div>
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'overlay', label: 'Suspicious Regions' },
                  { id: 'ela', label: 'ELA Heatmap' },
                  { id: 'split', label: 'Side by Side' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setImageViewMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    imageViewMode === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`grid gap-6 ${imageViewMode === 'split' ? 'lg:grid-cols-2' : 'grid-cols-1'}`}
          >
            {(imageViewMode === 'overlay' || imageViewMode === 'split') && report.previewDataUrl && (
              <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#060913] flex items-center justify-center max-h-[460px]">
                <div className="relative inline-block">
                  <img
                    src={report.previewDataUrl}
                    alt={report.fileName}
                    referrerPolicy="no-referrer"
                    className="max-h-[450px] w-auto object-contain block"
                  />
                  {(report.suspiciousRegions ?? []).map((reg, idx) => {
                    const [ymin, xmin, ymax, xmax] = reg.box2d;
                    const borderColor =
                      reg.severity === 'high'
                        ? 'border-rose-500 bg-rose-500/15'
                        : reg.severity === 'medium'
                          ? 'border-amber-400 bg-amber-400/15'
                          : 'border-blue-400 bg-blue-400/10';
                    return (
                      <div
                        key={`${reg.label}-${idx}`}
                        title={`${reg.label}: ${reg.explanation}`}
                        style={{
                          top: `${ymin / 10}%`,
                          left: `${xmin / 10}%`,
                          height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                          width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                        }}
                        className={`absolute border-2 ${borderColor}`}
                      >
                        <span className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono bg-slate-950/90 text-white whitespace-nowrap">
                          {reg.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(imageViewMode === 'ela' || imageViewMode === 'split') && report.heatmapDataUrl && (
              <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#060913] flex items-center justify-center max-h-[460px]">
                <img
                  src={report.heatmapDataUrl}
                  alt="Error Level Analysis forensic heatmap"
                  referrerPolicy="no-referrer"
                  className="max-h-[450px] w-auto object-contain"
                />
              </div>
            )}
          </div>

          {report.suspiciousRegions && report.suspiciousRegions.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 gap-3">
              {report.suspiciousRegions.map((reg, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <p className="font-semibold text-slate-950 dark:text-white">
                    {reg.label}{' '}
                    <span className="font-mono font-normal text-slate-500">
                      · {reg.severity} priority
                    </span>
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {reg.explanation}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Video Frame-by-Frame Timeline */}
      {report.mediaType === 'video' && report.videoFrames && report.videoFrames.length > 0 && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] space-y-6">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Frame-by-Frame Deepfake & Artifact Timeline
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Suspicious score trajectory across extracted video timestamps
            </p>
          </div>

          <div className="h-56">
            <Line
              data={{
                labels: report.videoFrames.map((f) => f.timestampLabel),
                datasets: [
                  {
                    label: 'AI Artifact Score (%)',
                    data: report.videoFrames.map((f) => f.aiScore),
                    borderColor: '#3B82F6',
                    backgroundColor: 'rgba(59,130,246,0.18)',
                    tension: 0.25,
                  },
                  ...(report.videoFrames.some((f) => f.deepfakeFaceScore !== null)
                    ? [
                        {
                          label: 'Deepfake Face Score (%)',
                          data: report.videoFrames.map((f) => f.deepfakeFaceScore ?? 0),
                          borderColor: '#E11D48',
                          backgroundColor: 'rgba(225,29,72,0.18)',
                          tension: 0.25,
                        },
                      ]
                    : []),
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  y: { min: 0, max: 100, ticks: { color: axisColor }, grid: { color: gridColor } },
                  x: { ticks: { color: axisColor }, grid: { display: false } },
                },
                plugins: {
                  legend: { labels: { color: axisColor, font: { size: 11 } } },
                },
              }}
            />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {report.videoFrames.map((f) => (
              <div
                key={f.frameIndex}
                className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090E1C]"
              >
                {f.thumbnailDataUrl && (
                  <img
                    src={f.thumbnailDataUrl}
                    alt={`Keyframe at ${f.timestampLabel}`}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-video object-cover bg-slate-950"
                  />
                )}
                <div className="p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      Frame #{f.frameIndex} · {f.timestampLabel}
                    </span>
                    <span
                      className={
                        f.aiScore >= 65
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-slate-600 dark:text-slate-300'
                      }
                    >
                      AI {f.aiScore}%
                    </span>
                  </div>
                  {(f.lipSyncAnomaly || f.facialMovementAnomaly) && (
                    <p className="text-amber-700 dark:text-amber-400 font-medium">
                      {[
                        f.lipSyncAnomaly ? 'Lip-sync inconsistency' : null,
                        f.facialMovementAnomaly ? 'Facial motion anomaly' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{f.notes}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Audio Spectrogram & Acoustic Telemetry */}
      {report.mediaType === 'audio' && (report.spectrogramDataUrl || report.audioMetrics) && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Audio Spectrogram & Signal Telemetry
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Time-frequency spectral energy distribution and acoustic dynamics
            </p>
          </div>
          {report.spectrogramDataUrl && (
            <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#060913]">
              <img
                src={report.spectrogramDataUrl}
                alt="STFT spectrogram"
                referrerPolicy="no-referrer"
                className="w-full h-52 object-cover"
              />
            </div>
          )}
          {report.audioMetrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Duration / Sample Rate</p>
                <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {report.audioMetrics.durationSec.toFixed(2)}s · {report.audioMetrics.sampleRate} Hz
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">85% Spectral Roll-Off</p>
                <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {report.audioMetrics.spectralRolloffHz} Hz
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">RMS / Peak Level</p>
                <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {report.audioMetrics.rmsDb} dB / {report.audioMetrics.peakDb} dB
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Spectral Flatness / ZCR</p>
                <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {report.audioMetrics.spectralFlatness.toFixed(3)} ·{' '}
                  {report.audioMetrics.zeroCrossingRate.toFixed(4)}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Model-Wise Predictions & Chart */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
          <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Model-Wise Predictions
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Independent engine outputs prior to weighted evidence fusion
          </p>

          <div className="mt-5 divide-y divide-slate-200 dark:divide-slate-800">
            {report.modelPredictions.map((m) => (
              <div key={m.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-950 dark:text-white">{m.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{m.architecture}</p>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs">
                    {m.status === 'completed' && m.aiProbability !== null ? (
                      <>
                        <span className="font-semibold text-slate-950 dark:text-white">
                          AI {m.aiProbability}%
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 ml-2">
                          (Conf {m.confidence}%)
                        </span>
                      </>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400 font-medium uppercase">
                        {m.status.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                </div>

                {m.status === 'completed' && m.aiProbability !== null && (
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        m.aiProbability >= 65
                          ? 'bg-violet-600 dark:bg-violet-500'
                          : m.aiProbability <= 35
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-slate-500'
                      }`}
                      style={{ width: `${m.aiProbability}%` }}
                    />
                  </div>
                )}

                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {m.summary}
                </p>
                {m.unavailableReason && (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                    Reason: {m.unavailableReason}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Ensemble Score Comparison
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Active completed models contributing to the fused verdict
            </p>
            <div className="mt-5 h-60">
              {completedModels.length > 0 ? (
                <Bar
                  data={modelChartData}
                  options={{
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: {
                        min: 0,
                        max: 100,
                        ticks: { color: axisColor, font: { size: 11 } },
                        grid: { color: gridColor },
                      },
                      y: {
                        ticks: { color: axisColor, font: { size: 11 } },
                        grid: { display: false },
                      },
                    },
                  }}
                />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No completed model scores available.
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowRawMetadata((v) => !v)}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              {showRawMetadata
                ? 'Hide Raw Container & EXIF Tags'
                : `Inspect Extracted Container Tags (${Object.keys(report.metadata.rawTags).length})`}
            </button>
            {showRawMetadata && (
              <div className="mt-3 max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060913] p-3 font-mono text-[11px] space-y-1.5">
                {Object.entries(report.metadata.rawTags).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">{k}</span>
                    <span className="text-slate-900 dark:text-slate-200 text-right break-all">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Suspicious Evidence & Detection Limitations */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
          <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Evidence Trail
          </h3>
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {report.evidence.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No specific anomalous indicators recorded.
              </p>
            ) : (
              report.evidence.map((item, idx) => (
                <div key={idx} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {item.category} · {item.severity}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Detection Limitations
            </h3>
          </div>
          <ul className="mt-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
            {report.limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
