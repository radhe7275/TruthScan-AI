import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  Loader2,
  Mic,
  ShieldCheck,
  Square,
  Upload,
} from 'lucide-react';
import type { AnalysisReport } from '../../shared/types';
import { api } from '../lib/api';
import {
  analyzeAudioWaveformAndSpectrogram,
  encodePcmToWavBlob,
  type AudioDspResult,
} from '../lib/forensicDsp';
import { formatBytes } from '../lib/formatters';

const ALLOWED_EXTS = ['.mp3', '.wav', '.m4a'];
const MAX_BYTES = 25 * 1024 * 1024;

interface AudioDetectorPageProps {
  onAnalysisComplete: (report: AnalysisReport) => void;
}

export function AudioDetectorPage({ onAnalysisComplete }: AudioDetectorPageProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [dsp, setDsp] = useState<AudioDspResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [stage, setStage] = useState<'idle' | 'dsp' | 'analyzing'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Real in-browser WAV microphone recorder
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recRefs = useRef<{
    stream?: MediaStream;
    ctx?: AudioContext;
    chunks: Float32Array[];
    sampleRate: number;
    timer?: number;
  }>({ chunks: [], sampleRate: 44100 });

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (recRefs.current.timer) window.clearInterval(recRefs.current.timer);
      recRefs.current.stream?.getTracks().forEach((t) => t.stop());
      void recRefs.current.ctx?.close().catch(() => undefined);
    };
  }, [audioUrl]);

  const processAudio = async (selected: File) => {
    setError(null);
    const lower = selected.name.toLowerCase();
    if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
      setError('Unsupported audio format. Please upload MP3, WAV, or M4A.');
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('File exceeds the 25 MB limit for audio analysis.');
      return;
    }

    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(URL.createObjectURL(selected));
    setFile(selected);
    setDsp(null);
    setStage('dsp');
    setStatusMessage('Decoding audio waveform and computing STFT frequency spectrogram...');

    try {
      const result = await analyzeAudioWaveformAndSpectrogram(selected);
      setDsp(result);
      setStage('idle');
      setStatusMessage('');
    } catch (err) {
      setStage('idle');
      setStatusMessage('');
      setError(err instanceof Error ? err.message : 'Unable to decode audio waveform.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void processAudio(f);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void processAudio(f);
  };

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);

      recRefs.current = {
        stream,
        ctx,
        chunks: [],
        sampleRate: ctx.sampleRate,
      };

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        recRefs.current.chunks.push(new Float32Array(input));
      };

      source.connect(processor);
      processor.connect(ctx.destination);

      setRecording(true);
      setRecordSeconds(0);
      recRefs.current.timer = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Microphone permission denied or unavailable: ${err.message}`
          : 'Could not access microphone.'
      );
    }
  };

  const stopRecording = async () => {
    setRecording(false);
    if (recRefs.current.timer) {
      window.clearInterval(recRefs.current.timer);
    }
    recRefs.current.stream?.getTracks().forEach((t) => t.stop());
    await recRefs.current.ctx?.close().catch(() => undefined);

    const totalLen = recRefs.current.chunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLen < 1000) {
      setError('Recording was too short. Please record at least 2 seconds of speech.');
      return;
    }

    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of recRefs.current.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const wavBlob = encodePcmToWavBlob(merged, recRefs.current.sampleRate);
    const wavFile = new File([wavBlob], `microphone_sample_${Date.now()}.wav`, {
      type: 'audio/wav',
    });
    await processAudio(wavFile);
  };

  const handleRunAnalysis = async () => {
    if (!file) return;
    setError(null);
    setStage('analyzing');
    setStatusMessage(
      'Validating audio container headers and running multimodal synthetic speech, vocoder, and voice-cloning forensics...'
    );

    try {
      const { report } = await api.analyzeAudio({
        file,
        audioMetrics: dsp?.audioMetrics,
        spectrogramDataUrl: dsp?.spectrogramDataUrl,
      });
      onAnalysisComplete(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio forensic analysis failed.');
      setStage('idle');
      setStatusMessage('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            AI Audio & Voice Cloning Detector
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Analyzes STFT spectrograms, frequency roll-off, dynamic range, neural vocoder artifacts,
            and voice-cloning prosody patterns.
          </p>
        </div>

        <button
          type="button"
          onClick={recording ? stopRecording : startRecording}
          disabled={stage !== 'idle'}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            recording
              ? 'bg-rose-600 hover:bg-rose-500 text-white'
              : 'text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:border-blue-500 bg-white dark:bg-[#0C1222]'
          }`}
        >
          {recording ? (
            <>
              <Square className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">Stop Recording ({recordSeconds}s)</span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" />
              <span>Record Live WAV Sample</span>
            </>
          )}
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
          accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4"
          onChange={handleFileChange}
          className="hidden"
        />
        <Upload className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-3" />
        <p className="font-display text-base font-semibold text-slate-950 dark:text-white">
          Drop an audio file here or click to select
        </p>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Supported formats: MP3, WAV, M4A · Maximum size 25 MB · Client STFT Spectrogram + Neural
          Forensics
        </p>
      </div>

      {file && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <AudioWaveform className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                  {file.name}
                </p>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {formatBytes(file.size)}
                  {dsp
                    ? ` · ${dsp.audioMetrics.durationSec.toFixed(1)}s · ${dsp.audioMetrics.sampleRate} Hz`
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
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Run Audio Forensic Scan</span>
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

          <div className="p-6 space-y-5">
            {audioUrl && (
              <audio controls src={audioUrl} className="w-full" />
            )}

            {dsp && (
              <>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    STFT Time-Frequency Spectrogram (512-pt Hann FFT)
                  </p>
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#060913]">
                    <img
                      src={dsp.spectrogramDataUrl}
                      alt="STFT audio spectrogram"
                      referrerPolicy="no-referrer"
                      className="w-full h-48 sm:h-56 object-cover"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">85% Spectral Roll-Off</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                      {dsp.audioMetrics.spectralRolloffHz} Hz
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Spectral Flatness</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                      {dsp.audioMetrics.spectralFlatness.toFixed(3)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Dynamic Range</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                      {dsp.audioMetrics.dynamicRangeDb.toFixed(1)} dB
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Silence Floor Ratio</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                      {(dsp.audioMetrics.silenceRatio * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
