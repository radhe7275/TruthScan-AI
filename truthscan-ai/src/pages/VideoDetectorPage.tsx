import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AlertCircle, Film, Loader2, ShieldCheck, Upload } from 'lucide-react';
import type { AnalysisReport } from '../../shared/types';
import { api } from '../lib/api';
import { extractVideoKeyframes, type VideoExtractionResult } from '../lib/forensicDsp';
import { formatBytes } from '../lib/formatters';

const ALLOWED_EXTS = ['.mp4', '.mov', '.avi'];
const MAX_BYTES = 50 * 1024 * 1024;

interface VideoDetectorPageProps {
  onAnalysisComplete: (report: AnalysisReport) => void;
}

export function VideoDetectorPage({ onAnalysisComplete }: VideoDetectorPageProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [extracted, setExtracted] = useState<VideoExtractionResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [stage, setStage] = useState<'idle' | 'extracting' | 'analyzing'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const processVideo = async (selected: File) => {
    setError(null);
    const lower = selected.name.toLowerCase();
    if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
      setError('Unsupported video format. Please upload MP4, MOV, or AVI.');
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('File exceeds the 50 MB limit for video analysis.');
      return;
    }

    setFile(selected);
    setExtracted(null);
    setStage('extracting');
    setStatusMessage('Sampling sequential video keyframes and measuring inter-frame temporal deltas...');

    try {
      const result = await extractVideoKeyframes(selected, 6);
      setExtracted(result);
      setStage('idle');
      setStatusMessage('');
    } catch (err) {
      setStage('idle');
      setStatusMessage('');
      setError(
        err instanceof Error
          ? `${err.message} You can still run container metadata inspection, or transcode to H.264 MP4 for frame-by-frame analysis.`
          : 'Could not extract keyframes from this video.'
      );
      setExtracted({ frames: [], durationSec: 0, resolution: 'Unavailable' });
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void processVideo(f);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void processVideo(f);
  };

  const handleRunAnalysis = async () => {
    if (!file) return;
    setError(null);
    setStage('analyzing');
    setStatusMessage(
      'Validating video container headers and running frame-by-frame deepfake face, facial motion, and lip-sync forensics...'
    );

    try {
      const { report } = await api.analyzeVideo({
        file,
        frames: extracted?.frames ?? [],
        durationSec: extracted?.durationSec ?? 0,
        resolution: extracted?.resolution,
      });
      onAnalysisComplete(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video forensic analysis failed.');
      setStage('idle');
      setStatusMessage('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
          AI Video & Deepfake Frame Detector
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Samples sequential frames to inspect deepfake face boundaries, suspicious facial
          movements, lip-sync anomalies, and generative video physics artifacts.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
          dragActive
            ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/20'
            : 'border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0C1222] hover:border-blue-500/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".mp4,.mov,.avi,video/mp4,video/quicktime,video/x-msvideo"
          onChange={handleFileChange}
          className="hidden"
        />
        <Upload className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-3" />
        <p className="font-display text-base font-semibold text-slate-950 dark:text-white">
          Drop a video clip here or click to select
        </p>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Supported formats: MP4, MOV, AVI · Maximum size 50 MB · Keyframe temporal extraction
        </p>
      </div>

      {file && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Film className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                  {file.name}
                </p>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {formatBytes(file.size)}
                  {extracted && extracted.durationSec > 0
                    ? ` · ${extracted.durationSec.toFixed(1)}s · ${extracted.resolution} · ${extracted.frames.length} keyframes`
                    : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={stage !== 'idle'}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {stage !== 'idle' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{stage === 'extracting' ? 'Extracting Frames...' : 'Analyzing...'}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Run Frame-by-Frame Scan</span>
                </>
              )}
            </button>
          </div>

          {statusMessage && (
            <div className="px-6 py-3 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200/70 dark:border-blue-900/60 flex items-center gap-2.5 text-xs text-blue-800 dark:text-blue-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {extracted && extracted.frames.length > 0 && (
            <div className="p-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                Extracted Keyframes Queued for Temporal & Deepfake Inspection
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {extracted.frames.map((frame) => (
                  <div
                    key={frame.frameIndex}
                    className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950"
                  >
                    <img
                      src={`data:image/jpeg;base64,${frame.base64Jpeg}`}
                      alt={`Frame ${frame.frameIndex} at ${frame.timestampLabel}`}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-video object-cover"
                    />
                    <div className="px-2.5 py-1.5 bg-white dark:bg-[#090E1C] flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-900 dark:text-slate-200">
                        {frame.timestampLabel}
                      </span>
                      <span className="text-slate-500">Δ {frame.temporalDelta}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
