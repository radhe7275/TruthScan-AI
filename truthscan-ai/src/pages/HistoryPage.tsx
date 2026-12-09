import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Search,
  Trash2,
} from 'lucide-react';
import type { AnalysisSummary, VerdictCategory } from '../../shared/types';
import { api } from '../lib/api';
import { formatBytes, formatDateTime, getVerdictPresentation } from '../lib/formatters';
import type { WorkspaceRoute } from '../components/WorkspaceLayout';

interface HistoryPageProps {
  onInspectReport: (id: string) => void;
  onNavigate: (route: WorkspaceRoute) => void;
}

export function HistoryPage({ onInspectReport, onNavigate }: HistoryPageProps) {
  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video' | 'audio'>('all');
  const [verdictFilter, setVerdictFilter] = useState<'all' | VerdictCategory>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await api.listAnalyses({
        mediaType: mediaFilter,
        verdict: verdictFilter,
        search,
      });
      setAnalyses(res.analyses);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadHistory();
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaFilter, verdictFilter, search]);

  const handleDelete = async (id: string) => {
    try {
      await api.deleteAnalysis(id);
      setAnalyses((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete record.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
          Analysis History
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Search, filter, and reopen past forensic reports by filename, SHA-256 fingerprint, media
          type, or verdict.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start">
          {(['all', 'image', 'video', 'audio'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMediaFilter(m)}
              className={`px-3.5 py-1.5 text-xs font-medium capitalize rounded-md transition-colors whitespace-nowrap ${
                mediaFilter === m
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m === 'all' ? 'All Media' : m}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename or SHA-256..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0C1222] text-slate-950 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={verdictFilter}
            onChange={(e) => setVerdictFilter(e.target.value as 'all' | VerdictCategory)}
            aria-label="Filter by verdict"
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0C1222] text-slate-950 dark:text-white focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Verdicts</option>
            <option value="AI-generated">AI-generated</option>
            <option value="Deepfake">Deepfake</option>
            <option value="AI-edited or manipulated">AI-edited or manipulated</option>
            <option value="Human-created / camera-recorded">Human-created / camera-recorded</option>
            <option value="Uncertain / insufficient evidence">Uncertain / insufficient evidence</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-10 rounded bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : analyses.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-950 dark:text-white">
              No matching forensic records found
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Adjust your search filters or scan a new file.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('image')}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
            >
              Scan New Media
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5 font-medium">Case & File</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Verdict</th>
                  <th className="py-3 px-4 font-medium text-right">AI Likelihood</th>
                  <th className="py-3 px-4 font-medium text-right">Confidence</th>
                  <th className="py-3 px-4 font-medium text-right">Size</th>
                  <th className="py-3 px-4 font-medium text-right">Timestamp</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {analyses.map((item) => {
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
                      <td className="py-3 px-5">
                        <p className="font-medium text-slate-950 dark:text-white truncate max-w-[230px]">
                          {item.fileName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {item.id} · {item.sha256.slice(0, 10)}…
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
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-950 dark:text-white">
                        {item.aiLikelihood === null ? 'N/A' : `${item.aiLikelihood}%`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                        {item.confidenceScore}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                        {formatBytes(item.fileSizeBytes)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(item.createdAt)}
                      </td>
                      <td
                        className="py-3 px-5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          aria-label={`Delete ${item.fileName}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
