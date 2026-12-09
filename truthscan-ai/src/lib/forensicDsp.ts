import type { AudioSignalMetrics, ElaSummary } from '../../shared/types';

export interface ImageDspResult {
  elaSummary: ElaSummary;
  previewDataUrl: string;
  heatmapDataUrl: string;
  width: number;
  height: number;
}

/**
 * Computes genuine pixel-level Error Level Analysis (ELA) by re-encoding the
 * image at JPEG quality 0.90, computing the amplified RGB differential, and
 * measuring Laplacian high-frequency noise residuals.
 */
export async function computeImageElaAndNoise(file: File): Promise<ImageDspResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(16, Math.round(img.naturalWidth * scale));
    const height = Math.max(16, Math.round(img.naturalHeight * scale));

    const origCanvas = document.createElement('canvas');
    origCanvas.width = width;
    origCanvas.height = height;
    const origCtx = origCanvas.getContext('2d', { willReadFrequently: true });
    if (!origCtx) throw new Error('Canvas 2D context unavailable.');
    origCtx.drawImage(img, 0, 0, width, height);

    const previewDataUrl = origCanvas.toDataURL('image/jpeg', 0.84);
    const origData = origCtx.getImageData(0, 0, width, height);

    // Recompress at JPEG Q=90 to inspect differential compression error levels
    const recompUrl = origCanvas.toDataURL('image/jpeg', 0.9);
    const recompImg = await loadImage(recompUrl);
    const recompCanvas = document.createElement('canvas');
    recompCanvas.width = width;
    recompCanvas.height = height;
    const recompCtx = recompCanvas.getContext('2d', { willReadFrequently: true })!;
    recompCtx.drawImage(recompImg, 0, 0, width, height);
    const recompData = recompCtx.getImageData(0, 0, width, height);

    const heatCanvas = document.createElement('canvas');
    heatCanvas.width = width;
    heatCanvas.height = height;
    const heatCtx = heatCanvas.getContext('2d')!;
    const heatImg = heatCtx.createImageData(width, height);

    const totalPixels = width * height;
    let sumErr = 0;
    let maxErr = 0;
    let highVariancePixels = 0;

    // Also compute grayscale array for Laplacian high-pass noise residual
    const gray = new Float32Array(totalPixels);

    for (let i = 0, p = 0; i < origData.data.length; i += 4, p++) {
      const dr = Math.abs(origData.data[i] - recompData.data[i]);
      const dg = Math.abs(origData.data[i + 1] - recompData.data[i + 1]);
      const db = Math.abs(origData.data[i + 2] - recompData.data[i + 2]);
      const err = (dr + dg + db) / 3;
      sumErr += err;
      if (err > maxErr) maxErr = err;
      if (err > 12) highVariancePixels++;

      gray[p] = 0.299 * origData.data[i] + 0.587 * origData.data[i + 1] + 0.114 * origData.data[i + 2];

      // Map amplified error (x14) to forensic thermal-blue/violet/amber palette
      const norm = Math.min(1, (err * 14) / 255);
      const [r, g, b] = forensicColorMap(norm);
      heatImg.data[i] = r;
      heatImg.data[i + 1] = g;
      heatImg.data[i + 2] = b;
      heatImg.data[i + 3] = 255;
    }

    heatCtx.putImageData(heatImg, 0, 0);
    const heatmapDataUrl = heatCanvas.toDataURL('image/jpeg', 0.82);

    // Compute Laplacian 3x3 high-frequency residual energy
    let lapSum = 0;
    let lapCount = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const lap = Math.abs(
          4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - width] - gray[idx + width]
        );
        lapSum += lap;
        lapCount++;
      }
    }
    const meanLaplacian = lapCount > 0 ? lapSum / lapCount : 0;
    const noiseResidualScore = Math.min(100, Math.round(meanLaplacian * 2.8 * 10) / 10);

    const meanError = Math.round((sumErr / totalPixels) * 100) / 100;
    const highVarianceRatio = Math.round((highVariancePixels / totalPixels) * 10000) / 10000;

    let compressionConsistency = 'Uniform compression profile';
    if (highVarianceRatio > 0.14) {
      compressionConsistency = 'Localized high-error variance clusters (potential edit/splice)';
    } else if (meanError < 2.2) {
      compressionConsistency = 'Very low differential (uniformly re-saved or smooth synthetic output)';
    } else if (highVarianceRatio > 0.06) {
      compressionConsistency = 'Moderate edge & detail error variance';
    }

    return {
      elaSummary: {
        meanError,
        maxError: Math.round(maxErr * 10) / 10,
        highVarianceRatio,
        noiseResidualScore,
        compressionConsistency,
      },
      previewDataUrl,
      heatmapDataUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function forensicColorMap(t: number): [number, number, number] {
  // Deep navy -> electric cobalt -> violet -> amber -> bright crimson
  if (t < 0.25) {
    const k = t / 0.25;
    return [Math.round(8 + k * 20), Math.round(14 + k * 42), Math.round(34 + k * 120)];
  }
  if (t < 0.5) {
    const k = (t - 0.25) / 0.25;
    return [Math.round(28 + k * 96), Math.round(56 + k * 20), Math.round(154 + k * 80)];
  }
  if (t < 0.75) {
    const k = (t - 0.5) / 0.25;
    return [Math.round(124 + k * 116), Math.round(76 + k * 84), Math.round(234 - k * 170)];
  }
  const k = (t - 0.75) / 0.25;
  return [Math.round(240 + k * 15), Math.round(160 - k * 110), Math.round(64 - k * 34)];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image file.'));
    img.src = src;
  });
}

export interface ClientExtractedFrame {
  frameIndex: number;
  timestampSec: number;
  timestampLabel: string;
  base64Jpeg: string;
  temporalDelta: number;
}

export interface VideoExtractionResult {
  frames: ClientExtractedFrame[];
  durationSec: number;
  resolution: string;
}

function formatTimestamp(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/**
 * Extracts real evenly-spaced keyframes from a browser-playable video file and
 * calculates frame-to-frame luminance delta across consecutive keyframes.
 */
export async function extractVideoKeyframes(
  file: File,
  targetFrames = 6
): Promise<VideoExtractionResult> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out loading video metadata.')), 12000);
      video.onloadedmetadata = () => {
        clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Browser could not decode this video codec (try H.264 MP4 or MOV).'));
      };
    });

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, 512 / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale));
    const ch = Math.max(64, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    const count = Math.min(targetFrames, Math.max(3, Math.floor(durationSec * 1.5)));
    const frames: ClientExtractedFrame[] = [];
    let prevGray: Float32Array | null = null;

    for (let i = 0; i < count; i++) {
      const ratio = count === 1 ? 0.5 : (i + 0.5) / count;
      const t = Math.min(Math.max(0.05, ratio * durationSec), Math.max(0.05, durationSec - 0.05));

      await seekVideo(video, t);
      ctx.drawImage(video, 0, 0, cw, ch);

      const imgData = ctx.getImageData(0, 0, cw, ch).data;
      const currGray = new Float32Array(cw * ch);
      let deltaSum = 0;
      for (let p = 0, idx = 0; p < currGray.length; p++, idx += 4) {
        const g = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
        currGray[p] = g;
        if (prevGray) {
          deltaSum += Math.abs(g - prevGray[p]);
        }
      }
      const temporalDelta = prevGray ? Math.round((deltaSum / currGray.length) * 100) / 100 : 0;
      prevGray = currGray;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      const base64Jpeg = dataUrl.split(',')[1] || '';

      frames.push({
        frameIndex: i + 1,
        timestampSec: Math.round(t * 100) / 100,
        timestampLabel: formatTimestamp(t),
        base64Jpeg,
        temporalDelta,
      });
    }

    return {
      frames,
      durationSec: Math.round(durationSec * 100) / 100,
      resolution: `${vw} × ${vh} px`,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      video.onseeked = null;
      resolve();
    };
    const timer = setTimeout(done, 2500);
    video.onseeked = () => {
      clearTimeout(timer);
      done();
    };
    try {
      video.currentTime = timeSec;
    } catch {
      clearTimeout(timer);
      done();
    }
  });
}

export interface AudioDspResult {
  audioMetrics: AudioSignalMetrics;
  spectrogramDataUrl: string;
}

/**
 * Decodes uploaded audio via Web Audio API, computes a genuine STFT spectrogram
 * canvas via radix-2 Cooley-Tukey FFT, and extracts forensic acoustic metrics.
 */
export async function analyzeAudioWaveformAndSpectrogram(file: File): Promise<AudioDspResult> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const sampleRate = audioBuffer.sampleRate;
    const channels = audioBuffer.numberOfChannels;
    const durationSec = audioBuffer.duration;
    const channelData = audioBuffer.getChannelData(0);

    // Time-domain telemetry
    let sumSq = 0;
    let peak = 0;
    let zeroCrossings = 0;
    let clippedSamples = 0;
    let silentSamples = 0;

    for (let i = 0; i < channelData.length; i++) {
      const s = channelData[i];
      const absS = Math.abs(s);
      sumSq += s * s;
      if (absS > peak) peak = absS;
      if (absS >= 0.99) clippedSamples++;
      if (absS < 0.008) silentSamples++;
      if (i > 0 && ((s >= 0 && channelData[i - 1] < 0) || (s < 0 && channelData[i - 1] >= 0))) {
        zeroCrossings++;
      }
    }

    const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
    const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
    const peakDb = peak > 1e-6 ? 20 * Math.log10(peak) : -96;
    const zeroCrossingRate = zeroCrossings / Math.max(1, channelData.length);
    const clippingRatio = clippedSamples / Math.max(1, channelData.length);
    const silenceRatio = silentSamples / Math.max(1, channelData.length);

    // Compute STFT spectrogram (N = 512 FFT, 180 columns across clip)
    const fftSize = 512;
    const halfBins = fftSize / 2;
    const numCols = 180;
    const maxStart = Math.max(1, channelData.length - fftSize);

    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 240;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#060913';
    g.fillRect(0, 0, canvas.width, canvas.height);

    // Precompute Hann window
    const hann = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    }

    let flatnessSum = 0;
    let rolloffSum = 0;
    let validFrames = 0;

    const colWidth = canvas.width / numCols;
    const rowHeight = canvas.height / halfBins;

    for (let c = 0; c < numCols; c++) {
      const start = Math.floor((c / numCols) * maxStart);
      const re = new Float32Array(fftSize);
      const im = new Float32Array(fftSize);
      for (let i = 0; i < fftSize; i++) {
        re[i] = (channelData[start + i] ?? 0) * hann[i];
      }
      fftRadix2(re, im);

      const mag = new Float32Array(halfBins);
      let totalEnergy = 0;
      let logSum = 0;
      let arithSum = 0;

      for (let b = 0; b < halfBins; b++) {
        const m = Math.sqrt(re[b] * re[b] + im[b] * im[b]) / fftSize;
        mag[b] = m;
        const energy = m * m;
        totalEnergy += energy;
        const safeM = Math.max(m, 1e-8);
        logSum += Math.log(safeM);
        arithSum += safeM;

        const db = 20 * Math.log10(safeM);
        const norm = Math.max(0, Math.min(1, (db + 90) / 70));
        const [r, gr, bl] = forensicColorMap(norm);
        g.fillStyle = `rgb(${r},${gr},${bl})`;
        const y = canvas.height - (b + 1) * rowHeight;
        g.fillRect(c * colWidth, y, Math.ceil(colWidth), Math.ceil(rowHeight));
      }

      if (totalEnergy > 1e-10) {
        validFrames++;
        const geomMean = Math.exp(logSum / halfBins);
        const arithMean = arithSum / halfBins;
        flatnessSum += geomMean / Math.max(arithMean, 1e-8);

        let cum = 0;
        const target = totalEnergy * 0.85;
        let rollBin = halfBins - 1;
        for (let b = 0; b < halfBins; b++) {
          cum += mag[b] * mag[b];
          if (cum >= target) {
            rollBin = b;
            break;
          }
        }
        rolloffSum += (rollBin / halfBins) * (sampleRate / 2);
      }
    }

    // Add subtle frequency axis grid lines on spectrogram
    g.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    g.lineWidth = 1;
    g.font = '11px "JetBrains Mono", monospace';
    g.fillStyle = 'rgba(226, 232, 240, 0.78)';
    const nyquist = sampleRate / 2;
    [0.25, 0.5, 0.75].forEach((frac) => {
      const y = Math.round(canvas.height * (1 - frac));
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(canvas.width, y);
      g.stroke();
      g.fillText(`${((nyquist * frac) / 1000).toFixed(1)} kHz`, 8, y - 4);
    });

    const spectralFlatness = validFrames > 0 ? flatnessSum / validFrames : 0;
    const spectralRolloffHz = validFrames > 0 ? rolloffSum / validFrames : 0;
    const dynamicRangeDb = Math.max(0, peakDb - Math.max(-72, rmsDb - 14));

    return {
      audioMetrics: {
        durationSec: Math.round(durationSec * 100) / 100,
        sampleRate,
        channels,
        rmsDb: Math.round(rmsDb * 10) / 10,
        peakDb: Math.round(peakDb * 10) / 10,
        zeroCrossingRate: Math.round(zeroCrossingRate * 10000) / 10000,
        spectralFlatness: Math.round(spectralFlatness * 1000) / 1000,
        spectralRolloffHz: Math.round(spectralRolloffHz),
        dynamicRangeDb: Math.round(dynamicRangeDb * 10) / 10,
        clippingRatio: Math.round(clippingRatio * 10000) / 10000,
        silenceRatio: Math.round(silenceRatio * 1000) / 1000,
      },
      spectrogramDataUrl: canvas.toDataURL('image/png'),
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nextRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextRe;
      }
    }
  }
}

/**
 * Encodes Float32 PCM chunks into a genuine RIFF/WAV Blob for microphone voice testing.
 */
export function encodePcmToWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
