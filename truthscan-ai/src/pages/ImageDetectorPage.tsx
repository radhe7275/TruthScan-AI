import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AlertCircle, Image as ImageIcon, Loader2, ShieldCheck, Upload } from 'lucide-react';
import type { AnalysisReport } from '../../shared/types';
import { api } from '../lib/api';
import { computeImageElaAndNoise, type ImageDspResult } from '../lib/forensicDsp';
import { formatBytes } from '../lib/formatters';

const SAMPLE_IMAGE_URL = '/src/assets/images/sample_test_portrait_1796768754890.jpg';
const ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_BYTES = 15 * 1024 * 1024;

interface ImageDetectorPageProps {
  onAnalysisComplete: (report: AnalysisReport) => void;
}

export function ImageDetectorPage({ onAnalysisComplete }: ImageDetectorPageProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dsp, setDsp] = useState<ImageDspResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [stage, setStage] = useState<'idle' | 'dsp' | 'analyzing'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const processSelectedFile = async (selected: File) => {
    setError(null);
    const lower = selected.name.toLowerCase();
    if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
      setError('Unsupported image format. Please upload JPG, JPEG, PNG, or WEBP.');
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('File exceeds the 15 MB limit for image analysis.');
      return;
    }

    setFile(selected);
    setDsp(null);
    setStage('dsp');
    setStatusMessage('Computing pixel-level Error Level Analysis (ELA) and noise residuals...');

    try {
      const result = await computeImageElaAndNoise(selected);
      setDsp(result);
      setStage('idle');
      setStatusMessage('');
    } catch (err) {
      setStage('idle');
      setError(err instanceof Error ? err.message : 'Failed to decode image for forensic DSP.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void processSelectedFile(f);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void processSelectedFile(f);
  };

  const handleLoadSample = async () => {
    setError(null);
    setStage('dsp');
    setStatusMessage('Loading sample portrait asset...');
    try {
      const res = await fetch(SAMPLE_IMAGE_URL);
      if (!res.ok) throw new Error('Sample image asset could not be loaded.');
      const blob = await res.blob();
      const sampleFile = new File([blob], 'sample_documentary_portrait.jpg', {
        type: 'image/jpeg',
      });
      await processSelectedFile(sampleFile);
    } catch (err) {
      setStage('idle');
      setError(err instanceof Error ? err.message : 'Failed to load sample image.');
    }
  };

  const handleRunAnalysis = async () => {
    if (!file) return;
    setError(null);
    setStage('analyzing');
    setStatusMessage(
      'Validating binary headers, extracting EXIF/XMP provenance, and running multimodal visual & facial forensics...'
    );

    try {
      const { report } = await api.analyzeImage({
        file,
        elaSummary: dsp?.elaSummary,
        previewDataUrl: dsp?.previewDataUrl,
        heatmapDataUrl: dsp?.heatmapDataUrl,
      });
      onAnalysisComplete(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image forensic analysis failed.');
      setStage('idle');
      setStatusMessage('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            AI Image & Face Manipulation Detector
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspects EXIF/PNG provenance, Error Level Analysis (ELA) heatmaps, texture artifacts,
            and facial manipulation indicators.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadSample}
          disabled={stage !== 'idle'}
          className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:border-blue-500 bg-white dark:bg-[#0C1222] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Load Sample Portrait
        </button>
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

      {/* Upload Dropzone */}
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
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
        <Upload className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-3" />
        <p className="font-display text-base font-semibold text-slate-950 dark:text-white">
          Drop an image here or click to select
        </p>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Supported formats: JPG, JPEG, PNG, WEBP · Maximum size 15 MB · Magic-byte verified
        </p>
      </div>

      {/* Preview + Pre-scan ELA Diagnostics */}
      {file && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <ImageIcon className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                  {file.name}
                </p>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {formatBytes(file.size)}
                  {dsp ? ` · ${dsp.width} × ${dsp.height} px` : ''}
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
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Run Full Forensic Scan</span>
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

          {dsp && (
            <div className="p-6 grid lg:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Uploaded Source Image
                </p>
                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-[4/3] flex items-center justify-center">
                  <img
                    src={dsp.previewDataUrl}
                    alt={file.name}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Pre-Scan Error Level Analysis (ELA) Heatmap
                </p>
                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#060913] aspect-[4/3] flex items-center justify-center">
                  <img
                    src={dsp.heatmapDataUrl}
                    alt="Error Level Analysis forensic heatmap"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              </div>

              <div className="lg:col-span-2 grid sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Mean ELA Differential</p>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                    {dsp.elaSummary.meanError.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">High-Variance Pixels</p>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                    {(dsp.elaSummary.highVarianceRatio * 100).toFixed(2)}%
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Laplacian Noise Index</p>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                    {dsp.elaSummary.noiseResidualScore.toFixed(1)} / 100
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Compression Profile</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-200">
                    {dsp.elaSummary.compressionConsistency}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
