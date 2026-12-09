import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  AudioWaveform,
  FileCheck2,
  Film,
  Image as ImageIcon,
  Layers,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { ModelBenchmarkMetric } from '../../shared/types';
import { api } from '../lib/api';

const HERO_IMAGE = '/src/assets/images/hero_forensic_lab_1796768754714.jpg';
const LENS_IMAGE = '/src/assets/images/forensic_lens_visual_1796768753953.jpg';

interface LandingPageProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onEnterAuth: (mode: 'login' | 'register') => void;
  onQuickSandbox: () => Promise<void>;
  sandboxLoading: boolean;
}

export function LandingPage({
  theme,
  onToggleTheme,
  onEnterAuth,
  onQuickSandbox,
  sandboxLoading,
}: LandingPageProps) {
  const [benchmarks, setBenchmarks] = useState<ModelBenchmarkMetric[]>([]);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [lensImgFailed, setLensImgFailed] = useState(false);

  useEffect(() => {
    api
      .benchmarks()
      .then((res) => setBenchmarks(res.benchmarks))
      .catch(() => setBenchmarks([]));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#060913] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/90 dark:bg-[#060913]/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            TruthScan AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#capabilities"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#methodology"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Methodology
            </a>
            <a
              href="#benchmarks"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Benchmarks
            </a>
            <a
              href="#security"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onEnterAuth('login')}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              Open Console
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-[1280px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-xs font-mono text-blue-600 dark:text-blue-400 mb-4 tracking-wide">
                Multimodal Digital Media Forensics · Image · Video · Audio
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-950 dark:text-white leading-[1.08] max-w-xl"
                style={{
                  fontSize: 'clamp(2.35rem, 4.2vw, 3.65rem)',
                  textWrap: 'balance',
                }}
              >
                Detect the Fake. Reveal the Truth.
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-[60ch]">
                TruthScan AI inspects images, videos, and audio recordings across multiple forensic
                layers — combining binary provenance parsing, Error Level Analysis, STFT audio
                spectrograms, and neural artifact detectors into transparent, evidence-based
                assessments.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onQuickSandbox}
                  disabled={sandboxLoading}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                >
                  <span>{sandboxLoading ? 'Starting Forensic Lab...' : 'Launch Forensic Scanner'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onEnterAuth('register')}
                  className="px-5 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Create Analyst Account
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Probabilistic evidence — never claims 100% certainty</span>
                <span aria-hidden="true">·</span>
                <span>Explicit Uncertain abstention band</span>
                <span aria-hidden="true">·</span>
                <span>Downloadable PDF dossiers</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.05 }}
              className="lg:col-span-6"
            >
              <div className="relative h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="TruthScan AI digital media forensic analysis studio workstation"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-[#0B1224] via-[#111B36] to-[#0A0F1E] text-slate-300">
                    <ShieldCheck className="w-12 h-12 text-blue-400 mb-3" />
                    <p className="font-display text-lg font-semibold">TruthScan Forensic Workstation</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060913]/90 via-[#060913]/45 to-transparent p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
                    <span className="font-medium">Unified Multimodal Forensic Pipeline</span>
                    <span className="font-mono text-slate-300">EXIF · ELA · Keyframes · STFT · ViT</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Full-width 4-Column Specification Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0C1222] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Supported Formats</p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                JPG, PNG, WEBP, MP4, MOV, AVI, MP3, WAV, M4A
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Classification Taxonomy</p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                5 Evidence-Backed Verdicts
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Upload Security</p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                Magic-Byte + SHA-256 Sandbox
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Retention Default</p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                Immediate Temp File Purge
              </p>
            </div>
          </div>
        </section>

        {/* Capabilities Asymmetric Bento */}
        <section
          id="capabilities"
          className="border-t border-slate-200 dark:border-slate-800/80 py-16 lg:py-24"
        >
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="max-w-2xl">
              <h2
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Four forensic inspection layers built for real-world media
              </h2>
              <p className="mt-4 text-slate-600 dark:text-slate-300 leading-relaxed">
                Single-model detectors fail under social media re-compression or novel generators.
                TruthScan AI evaluates container provenance, pixel or frequency signals, and neural
                semantics independently before fusing evidence.
              </p>
            </div>

            <div className="mt-12 grid lg:grid-cols-12 gap-6 items-stretch">
              {/* Featured Visual Anchor */}
              <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] flex flex-col">
                <div className="h-60 sm:h-72 overflow-hidden bg-slate-900">
                  {!lensImgFailed ? (
                    <img
                      src={LENS_IMAGE}
                      alt="Optical sensor and glass prism forensic analysis visual"
                      referrerPolicy="no-referrer"
                      onError={() => setLensImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-900 text-blue-400">
                      <ImageIcon className="w-10 h-10" />
                    </div>
                  )}
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                      01. AI Image & Face Manipulation Forensics
                    </h3>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Parses raw EXIF, XMP, PNG text workflows, and C2PA container markers; computes
                      real pixel-level Error Level Analysis (ELA) heatmaps and Laplacian noise
                      residuals; and localizes suspicious facial or anatomical artifacts with
                      bounding-box overlays.
                    </p>
                  </div>
                  <p className="mt-5 text-xs font-mono text-slate-500 dark:text-slate-400">
                    EXIF / PNG Chunk Parser · ELA Heatmap · Vision Artifact & Face Inspector
                  </p>
                </div>
              </div>

              {/* Right 3 Capabilities */}
              <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] flex flex-col justify-between">
                  <div>
                    <Film className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-4" />
                    <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                      02. Frame-by-Frame Video Deepfake Analysis
                    </h3>
                    <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Extracts sequential keyframes with inter-frame luminance deltas to pinpoint
                      face-swap seams, identity drift, lip-sync anomalies, and generative physics
                      warping — indexed by exact timestamp.
                    </p>
                  </div>
                  <p className="mt-5 text-xs font-mono text-slate-500 dark:text-slate-400">
                    MP4 · MOV · AVI · Suspicious Timestamps
                  </p>
                </div>

                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] flex flex-col justify-between">
                  <div>
                    <AudioWaveform className="w-5 h-5 text-violet-600 dark:text-violet-400 mb-4" />
                    <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                      03. Audio Spectrogram & Voice-Clone Detection
                    </h3>
                    <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Computes an in-browser STFT spectrogram, 85% spectral roll-off, spectral
                      flatness, and dynamic range alongside multimodal vocoder and prosody
                      inspection for TTS and cloned speech.
                    </p>
                  </div>
                  <p className="mt-5 text-xs font-mono text-slate-500 dark:text-slate-400">
                    MP3 · WAV · M4A · Live Mic Recorder
                  </p>
                </div>

                <div className="sm:col-span-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div className="max-w-xl">
                    <div className="flex items-center gap-2.5 mb-2">
                      <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                        04. Calibrated Multi-Model Evidence Fusion
                      </h3>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Every model outputs an independent score, confidence level, and plain-language
                      evidence trail. When signals conflict, compression destroys evidence, or a
                      model is unavailable, TruthScan AI reports Uncertain rather than guessing.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onQuickSandbox}
                    className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Inspect Pipeline
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Verdict Methodology */}
        <section
          id="methodology"
          className="border-t border-slate-200 dark:border-slate-800/80 py-16 lg:py-20 bg-white dark:bg-[#090E1C]"
        >
          <div className="max-w-[1280px] mx-auto px-6">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Five transparent forensic verdicts
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
              Real-world media is rarely binary. TruthScan AI separates fully synthetic media from
              localized editing, biometric deepfakes, authentic camera recordings, and inconclusive
              evidence.
            </p>

            <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                {
                  title: 'AI-generated',
                  desc: 'Strong visual, acoustic, or provenance indicators of full generative synthesis.',
                },
                {
                  title: 'Human-created / camera-recorded',
                  desc: 'Natural sensor noise, optical coherence, or authentic speech acoustics.',
                },
                {
                  title: 'AI-edited or manipulated',
                  desc: 'Localized inpainting, splicing, or generative retouching on base media.',
                },
                {
                  title: 'Deepfake',
                  desc: 'Facial identity swapping, lip-sync distortion, or voice cloning artifacts.',
                },
                {
                  title: 'Uncertain / insufficient evidence',
                  desc: 'Abstention class when models disagree, media is degraded, or engines are offline.',
                },
              ].map((item, idx) => (
                <div
                  key={item.title}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0C1222]"
                >
                  <span className="font-mono text-xs text-slate-400">0{idx + 1}</span>
                  <h3 className="mt-2 font-display text-sm font-semibold text-slate-950 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Published Evaluation Benchmarks */}
        <section
          id="benchmarks"
          className="border-t border-slate-200 dark:border-slate-800/80 py-16 lg:py-20"
        >
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                  Model evaluation benchmarks & documented limitations
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                  Validation metrics measured across standard forensic datasets using Precision,
                  Recall, F1-Score, and ROC-AUC. Real-world accuracy depends on compression,
                  resolution, and generator novelty.
                </p>
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Validation Reference Suite · Extensible Registry
              </p>
            </div>

            <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Detection Module</th>
                    <th className="py-3.5 px-4 font-medium">Validation Dataset</th>
                    <th className="py-3.5 px-4 font-medium text-right">Precision</th>
                    <th className="py-3.5 px-4 font-medium text-right">Recall</th>
                    <th className="py-3.5 px-4 font-medium text-right">F1-Score</th>
                    <th className="py-3.5 px-5 font-medium text-right">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {benchmarks.map((b) => (
                    <tr
                      key={b.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {b.modelName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {b.architecture}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {b.dataset}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {(b.precision * 100).toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {(b.recall * 100).toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                        {(b.f1Score * 100).toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-violet-600 dark:text-violet-400">
                        {b.rocAuc.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Security & Privacy */}
        <section
          id="security"
          className="border-t border-slate-200 dark:border-slate-800/80 py-16 lg:py-20 bg-white dark:bg-[#090E1C]"
        >
          <div className="max-w-[1280px] mx-auto px-6 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                Security-first ingestion and temporary file governance
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Uploaded media is treated as untrusted input at every stage. Files are inspected
                strictly as static binary buffers, never executed, and automatically purged
                according to your workspace retention policy.
              </p>
            </div>
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
              {[
                {
                  icon: Lock,
                  title: 'Magic-Byte Header Validation',
                  desc: 'Rejects disguised scripts or executables renamed with image, video, or audio extensions.',
                },
                {
                  icon: FileCheck2,
                  title: 'Confined Temp Storage & Auto-Purge',
                  desc: 'Randomized filenames inside an isolated directory with immediate or scheduled TTL deletion.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Server-Verified Sessions',
                  desc: 'Passwords hashed with scrypt; API keys and forensic inference remain strictly server-side.',
                },
                {
                  icon: Layers,
                  title: 'Extensible Detector Architecture',
                  desc: 'Modular Python FastAPI & Node.js adapters designed to plug in future ViT, CNN, and AASIST models.',
                },
              ].map((s) => (
                <div
                  key={s.title}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0C1222]"
                >
                  <s.icon className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-3" />
                  <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                    {s.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-8">
        <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-slate-900 dark:text-slate-200">
              TruthScan AI
            </span>
            <span aria-hidden="true">·</span>
            <span>Detect the Fake. Reveal the Truth.</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
            </button>
            <button
              type="button"
              onClick={() => onEnterAuth('login')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
