import { useEffect, useState } from 'react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import type { AnalysisSummary, ModelBenchmarkMetric } from '../../shared/types';
import { api } from '../lib/api';
import { formatDateTime, getVerdictPresentation } from '../lib/formatters';
import { exportForensicReportPdf } from '../lib/pdfExport';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

interface ReportsPageProps {
  theme: 'dark' | 'light';
  includeMetadataInPdf: boolean;
  onInspectReport: (id: string) => void;
}

export function ReportsPage({
  theme,
  includeMetadataInPdf,
  onInspectReport,
}: ReportsPageProps) {
  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [benchmarks, setBenchmarks] = useState<ModelBenchmarkMetric[]>([]);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.listAnalyses(), api.benchmarks()])
      .then(([aRes, bRes]) => {
        setAnalyses(aRes.analyses);
        setBenchmarks(bRes.benchmarks);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleQuickPdf = async (id: string) => {
    setExportingId(id);
    try {
      const { report } = await api.getAnalysis(id);
      exportForensicReportPdf(report, includeMetadataInPdf);
    } finally {
      setExportingId(null);
    }
  };

  const axisColor = theme === 'dark' ? '#94A3B8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  const benchmarkChartData = {
    labels: benchmarks.map((b) =>
      b.modality === 'fusion' ? 'Evidence Fusion' : b.modelName.split('(')[0].trim().slice(0, 26)
    ),
    datasets: [
      {
        label: 'Precision',
        data: benchmarks.map((b) => Number((b.precision * 100).toFixed(1))),
        backgroundColor: '#3B82F6',
        borderRadius: 4,
      },
      {
        label: 'Recall',
        data: benchmarks.map((b) => Number((b.recall * 100).toFixed(1))),
        backgroundColor: '#0EA5E9',
        borderRadius: 4,
      },
      {
        label: 'F1-Score',
        data: benchmarks.map((b) => Number((b.f1Score * 100).toFixed(1))),
        backgroundColor: '#7C3AED',
        borderRadius: 4,
      },
      {
        label: 'ROC-AUC',
        data: benchmarks.map((b) => Number((b.rocAuc * 100).toFixed(1))),
        backgroundColor: '#10B981',
        borderRadius: 4,
      },
    ],
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
          Forensic Reports & Model Evaluation
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Export PDF forensic dossiers for completed scans and review Precision, Recall, F1-Score,
          and ROC-AUC evaluation benchmarks.
        </p>
      </div>

      {/* Downloadable PDF Dossier Library */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Generated Case Reports
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            One-click PDF export including file fingerprint, model scores, evidence, and limitations
          </p>
        </div>

        {loading ? (
          <div className="p-8 text-xs text-slate-500">Loading reports...</div>
        ) : analyses.length === 0 ? (
          <div className="p-8 text-xs text-slate-500 dark:text-slate-400">
            No case reports yet. Complete an image, video, or audio scan to export PDF dossiers.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {analyses.slice(0, 15).map((item) => {
              const vp = getVerdictPresentation(item.verdict);
              return (
                <div
                  key={item.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span>{item.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{item.mediaType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(item.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-950 dark:text-white truncate">
                      {item.fileName}
                    </p>
                    <p className={`mt-0.5 text-xs font-medium ${vp.textClass}`}>
                      {item.verdict}
                      {item.aiLikelihood !== null
                        ? ` (${item.aiLikelihood}% AI likelihood · ${item.confidenceScore}% confidence)`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspectReport(item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Inspect</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickPdf(item.id)}
                      disabled={exportingId === item.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {exportingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Download PDF</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Model Evaluation Benchmarks */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] space-y-6">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Model Evaluation Benchmarks (Precision, Recall, F1-Score, ROC-AUC)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Published validation benchmarks across GenImage, CASIA v2.0, FaceForensics++, Celeb-DF,
            and ASVspoof 2021 DF. Values represent controlled validation performance and are not
            guaranteed on unseen generators or degraded re-uploads.
          </p>
        </div>

        <div className="h-64">
          {benchmarks.length > 0 && (
            <Bar
              data={benchmarkChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  y: {
                    min: 50,
                    max: 100,
                    ticks: { color: axisColor, font: { size: 11 } },
                    grid: { color: gridColor },
                  },
                  x: {
                    ticks: { color: axisColor, font: { size: 11 } },
                    grid: { display: false },
                  },
                },
                plugins: {
                  legend: { labels: { color: axisColor, font: { size: 11 } } },
                },
              }}
            />
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          {benchmarks.map((b) => (
            <div
              key={b.id}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090E1C] text-xs space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-950 dark:text-white">{b.modelName}</p>
                <span className="font-mono text-blue-600 dark:text-blue-400 shrink-0">
                  AUC {b.rocAuc.toFixed(3)}
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Precision {(b.precision * 100).toFixed(1)}% · Recall {(b.recall * 100).toFixed(1)}%
                · F1 {(b.f1Score * 100).toFixed(1)}%
              </p>
              <p className="text-slate-500 dark:text-slate-400">Dataset: {b.dataset}</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                {b.knownLimitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
