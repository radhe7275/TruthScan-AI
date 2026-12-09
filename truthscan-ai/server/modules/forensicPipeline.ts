import crypto from 'crypto';
import { Type } from '@google/genai';
import type {
  AnalysisReport,
  AudioSignalMetrics,
  ElaSummary,
  EvidenceItem,
  MetadataForensics,
  ModelPrediction,
  SuspiciousRegion,
  VideoFrameFinding,
} from '../../shared/types.ts';
import { FORENSIC_MULTIMODAL_MODEL, getGeminiClient } from '../services/geminiClient.ts';
import { analyzeBinaryMetadata } from './metadataAnalyzer.ts';
import { fuseForensicEvidence } from './evidenceFusion.ts';

function buildMetadataModelPrediction(metadata: MetadataForensics): ModelPrediction {
  const hasExplicitAi = metadata.aiGeneratorMarkers.some(
    (m) => m !== 'C2PA / Content Credentials'
  );
  const findings: string[] = [];
  let prob = 50;
  let confidence = 32;

  if (hasExplicitAi) {
    prob = 93;
    confidence = 88;
    findings.push(`Explicit AI generator markers found: ${metadata.aiGeneratorMarkers.join(', ')}`);
  } else if (metadata.cameraMakeModel && metadata.hasExif) {
    prob = 18;
    confidence = 62;
    findings.push(`Camera hardware EXIF signature present: ${metadata.cameraMakeModel}`);
  } else if (metadata.softwareSignature) {
    prob = 58;
    confidence = 44;
    findings.push(`Editing/transcoding software detected: ${metadata.softwareSignature}`);
  } else if (!metadata.hasExif) {
    prob = 54;
    confidence = 26;
    findings.push('No EXIF/camera capture block present (ambiguous — common on stripped web media and AI exports).');
  }

  if (metadata.hasC2paOrProvenance) {
    findings.push('C2PA / Content Credentials manifest tokens identified in container headers.');
  }
  findings.push(`SHA-256 fingerprint computed (${metadata.sha256.slice(0, 16)}...) · Byte entropy ${metadata.entropy} bits/byte.`);

  return {
    id: 'metadata_provenance',
    name: 'Metadata & Provenance Parser',
    architecture: 'Deterministic Binary EXIF/XMP/PNG/RIFF/ISO-BMFF Inspector',
    status: 'completed',
    aiProbability: prob,
    confidence,
    weight: hasExplicitAi ? 0.45 : 0.15,
    summary: hasExplicitAi
      ? `Explicit AI synthesis provenance tags discovered (${metadata.aiGeneratorMarkers.join(', ')}).`
      : metadata.cameraMakeModel
        ? `Hardware camera capture metadata detected (${metadata.cameraMakeModel}), though EXIF headers can be forged or stripped.`
        : 'Metadata headers lack verifiable camera provenance; insufficient alone to determine origin.',
    findings,
  };
}

function buildElaModelPrediction(ela?: ElaSummary): ModelPrediction {
  if (!ela) {
    return {
      id: 'pixel_ela_dsp',
      name: 'Error Level & Noise Residual Analyzer',
      architecture: 'Deterministic JPEG Re-compression Differential & Laplacian High-Pass DSP',
      status: 'unavailable',
      aiProbability: null,
      confidence: null,
      weight: 0.2,
      summary: 'Client pixel-domain ELA statistics were not supplied for this file.',
      findings: [],
      unavailableReason: 'Pixel-domain ELA buffer was not provided.',
    };
  }

  // Interpret real ELA + noise residual signals cautiously (non-conclusive alone)
  let prob = 46;
  let confidence = 42;
  const findings: string[] = [
    `Mean ELA differential: ${ela.meanError.toFixed(2)} (peak ${ela.maxError.toFixed(1)})`,
    `High-variance anomaly pixel ratio: ${(ela.highVarianceRatio * 100).toFixed(2)}%`,
    `High-frequency noise residual index: ${ela.noiseResidualScore.toFixed(1)} / 100`,
    `Compression uniformity: ${ela.compressionConsistency}`,
  ];

  if (ela.highVarianceRatio > 0.14) {
    prob = 71;
    confidence = 58;
    findings.push('Localized compression variance spikes suggest potential splicing, inpainting, or selective retouching.');
  } else if (ela.noiseResidualScore < 14) {
    prob = 66;
    confidence = 52;
    findings.push('Unusually low micro-texture noise floor consistent with neural diffusion smoothing or heavy denoising.');
  } else if (ela.meanError >= 4 && ela.meanError <= 18 && ela.noiseResidualScore >= 24) {
    prob = 31;
    confidence = 48;
    findings.push('Uniform sensor-like high-frequency noise distribution across color channels.');
  }

  return {
    id: 'pixel_ela_dsp',
    name: 'Error Level & Noise Residual Analyzer',
    architecture: 'Deterministic JPEG ELA & High-Frequency Laplacian DSP',
    status: 'completed',
    aiProbability: prob,
    confidence,
    weight: 0.2,
    summary: `Pixel-domain ELA (${ela.compressionConsistency}) and high-frequency residual diagnostics completed.`,
    findings,
  };
}

function buildAudioDspModelPrediction(metrics?: AudioSignalMetrics): ModelPrediction {
  if (!metrics) {
    return {
      id: 'audio_signal_dsp',
      name: 'Acoustic Signal & Spectrogram DSP',
      architecture: 'Web Audio STFT Spectral Flatness, Roll-Off & Dynamic Range Analyzer',
      status: 'unavailable',
      aiProbability: null,
      confidence: null,
      weight: 0.2,
      summary: 'Client acoustic DSP metrics were not provided.',
      findings: [],
      unavailableReason: 'Decoded PCM spectrogram metrics were not provided.',
    };
  }

  let prob = 45;
  let confidence = 40;
  const findings: string[] = [
    `Duration: ${metrics.durationSec.toFixed(2)}s · Sample Rate: ${metrics.sampleRate} Hz · Channels: ${metrics.channels}`,
    `Spectral roll-off (85% energy): ${Math.round(metrics.spectralRolloffHz)} Hz · Spectral flatness: ${metrics.spectralFlatness.toFixed(3)}`,
    `Dynamic range: ${metrics.dynamicRangeDb.toFixed(1)} dB · Silence ratio: ${(metrics.silenceRatio * 100).toFixed(1)}% · Zero-crossing rate: ${metrics.zeroCrossingRate.toFixed(4)}`,
  ];

  // Neural TTS / vocoders often exhibit hard high-frequency band cutoffs or unnaturally clean silence floors
  if (metrics.spectralRolloffHz < 4200 && metrics.sampleRate >= 22050) {
    prob = 64;
    confidence = 50;
    findings.push('Sharp upper-frequency energy cutoff detected (common in neural vocoders or low-bitrate telephony codecs).');
  } else if (metrics.dynamicRangeDb > 38 && metrics.silenceRatio < 0.03) {
    prob = 60;
    confidence = 46;
    findings.push('Low natural pause ratio and tightly gated noise floor observed.');
  } else if (metrics.spectralRolloffHz > 7000 && metrics.dynamicRangeDb >= 18 && metrics.dynamicRangeDb <= 36) {
    prob = 34;
    confidence = 45;
    findings.push('Broadband frequency roll-off and natural room-tone dynamic range observed.');
  }

  return {
    id: 'audio_signal_dsp',
    name: 'Acoustic Signal & Spectrogram DSP',
    architecture: 'Deterministic STFT Spectral Flatness & Band-Energy Diagnostics',
    status: 'completed',
    aiProbability: prob,
    confidence,
    weight: 0.2,
    summary: `Analyzed ${metrics.durationSec.toFixed(1)}s waveform at ${metrics.sampleRate} Hz (roll-off ${Math.round(metrics.spectralRolloffHz)} Hz).`,
    findings,
  };
}

export async function runImageForensicPipeline(params: {
  userId: string;
  fileName: string;
  mimeType: string;
  detectedFormat: string;
  buffer: Buffer;
  elaSummary?: ElaSummary;
  previewDataUrl?: string;
  heatmapDataUrl?: string;
  strictUncertainThreshold: boolean;
  tempFilePurged: boolean;
}): Promise<AnalysisReport> {
  const startedAt = Date.now();
  const metadata = analyzeBinaryMetadata(
    params.buffer,
    'image',
    params.mimeType,
    params.detectedFormat
  );

  const modelPredictions: ModelPrediction[] = [
    buildMetadataModelPrediction(metadata),
    buildElaModelPrediction(params.elaSummary),
  ];

  const evidence: EvidenceItem[] = [];
  for (const anomaly of metadata.anomalies) {
    evidence.push({
      category: 'Metadata',
      severity: metadata.aiGeneratorMarkers.some((m) => m !== 'C2PA / Content Credentials')
        ? 'high'
        : 'low',
      title: 'Container & Provenance Signal',
      detail: anomaly,
    });
  }

  if (params.elaSummary) {
    evidence.push({
      category: 'Signal DSP',
      severity: params.elaSummary.highVarianceRatio > 0.14 ? 'medium' : 'info',
      title: 'Error Level & Noise Residual Profile',
      detail: `Mean ELA ${params.elaSummary.meanError.toFixed(2)}, high-variance pixel ratio ${(params.elaSummary.highVarianceRatio * 100).toFixed(2)}%, compression profile: ${params.elaSummary.compressionConsistency}.`,
    });
  }

  let suspiciousRegions: SuspiciousRegion[] = [];
  let deepfakeDetectedFlag = false;
  let aiEditedFlag = false;

  const { client, unavailableReason } = getGeminiClient();
  if (!client) {
    modelPredictions.push(
      {
        id: 'vision_artifact_neural',
        name: 'Visual Artifact & Texture Forensics Engine',
        architecture: `Multimodal Vision Transformer (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'unavailable',
        aiProbability: null,
        confidence: null,
        weight: 0.45,
        summary: 'Neural image forensics engine is unavailable.',
        findings: [],
        unavailableReason,
      },
      {
        id: 'deepfake_face_neural',
        name: 'Face Manipulation & Deepfake Detector',
        architecture: `Facial Forgery & Specular Consistency Analyzer (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'unavailable',
        aiProbability: null,
        confidence: null,
        weight: 0.2,
        summary: 'Facial deepfake inspection engine is unavailable.',
        findings: [],
        unavailableReason,
      }
    );
  } else {
    try {
      const response = await client.models.generateContent({
        model: FORENSIC_MULTIMODAL_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType,
                data: params.buffer.toString('base64'),
              },
            },
            {
              text: `You are an objective digital media forensics expert performing rigorous authentication inspection on an uploaded image.
Examine pixel textures, optical physics, lighting/shadow geometry, anatomical structures (hands, teeth, ears, jewelry, text glyphs, background perspective), compression coherence, and facial manipulation / deepfake blending cues.

IMPORTANT SCIENTIFIC RULES:
- Never claim 100% certainty. Scores must be calibrated between 5 and 95.
- If the image is ambiguous, low-resolution, heavily compressed, or lacks clear synthetic tells, report a middle-band probability (40-60) and lower confidence so the fusion system classifies it as Uncertain.
- Only mark hasHumanFace=true if a clear human face is visible. If no face is present, set faceManipulationProbability to 0 and explain that face analysis is not applicable.
- For suspiciousRegions, provide up to 4 normalized bounding boxes [ymin, xmin, ymax, xmax] in 0..1000 coordinates ONLY where genuinely suspicious visual anomalies or manipulation cues exist (empty array if image looks naturally photographed).
- Metadata context already extracted from file bytes: format=${metadata.format}, hasExif=${metadata.hasExif}, camera=${metadata.cameraMakeModel ?? 'none'}, software=${metadata.softwareSignature ?? 'none'}, aiMarkers=${metadata.aiGeneratorMarkers.join(', ') || 'none'}.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              visualArtifactAiProbability: { type: Type.NUMBER, description: '0-100 likelihood of AI generation based on visual texture, geometry, lighting, and diffusion/GAN artifacts.' },
              visualArtifactConfidence: { type: Type.NUMBER, description: '0-100 calibrated confidence in visual artifact analysis.' },
              visualSummary: { type: Type.STRING },
              visualFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
              isLikelyAiEditedOrInpainted: { type: Type.BOOLEAN },
              hasHumanFace: { type: Type.BOOLEAN },
              faceManipulationProbability: { type: Type.NUMBER, description: '0-100 likelihood of deepfake face swap or AI facial manipulation (0 if no face).' },
              faceConfidence: { type: Type.NUMBER },
              faceSummary: { type: Type.STRING },
              faceFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
              suspiciousRegions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    severity: { type: Type.STRING, description: 'low, medium, or high' },
                    ymin: { type: Type.INTEGER },
                    xmin: { type: Type.INTEGER },
                    ymax: { type: Type.INTEGER },
                    xmax: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        visualArtifactAiProbability?: number;
        visualArtifactConfidence?: number;
        visualSummary?: string;
        visualFindings?: string[];
        isLikelyAiEditedOrInpainted?: boolean;
        hasHumanFace?: boolean;
        faceManipulationProbability?: number;
        faceConfidence?: number;
        faceSummary?: string;
        faceFindings?: string[];
        suspiciousRegions?: Array<{
          label?: string;
          severity?: string;
          ymin?: number;
          xmin?: number;
          ymax?: number;
          xmax?: number;
          explanation?: string;
        }>;
      };

      const visProb = Math.max(4, Math.min(96, Number(parsed.visualArtifactAiProbability ?? 50)));
      const visConf = Math.max(25, Math.min(95, Number(parsed.visualArtifactConfidence ?? 60)));
      aiEditedFlag = Boolean(parsed.isLikelyAiEditedOrInpainted);

      modelPredictions.push({
        id: 'vision_artifact_neural',
        name: 'Visual Artifact & Texture Forensics Engine',
        architecture: `Multimodal Vision Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'completed',
        aiProbability: Math.round(visProb * 10) / 10,
        confidence: Math.round(visConf * 10) / 10,
        weight: 0.45,
        summary: parsed.visualSummary || 'Visual artifact inspection completed.',
        findings: Array.isArray(parsed.visualFindings) ? parsed.visualFindings.slice(0, 6) : [],
      });

      for (const f of (parsed.visualFindings ?? []).slice(0, 4)) {
        evidence.push({
          category: 'Visual Artifacts',
          severity: visProb >= 70 ? 'high' : visProb >= 50 ? 'medium' : 'info',
          title: 'Visual & Optical Inspection',
          detail: f,
        });
      }

      if (parsed.hasHumanFace) {
        const faceProb = Math.max(4, Math.min(96, Number(parsed.faceManipulationProbability ?? 50)));
        const faceConf = Math.max(25, Math.min(95, Number(parsed.faceConfidence ?? 55)));
        if (faceProb >= 66) deepfakeDetectedFlag = true;

        modelPredictions.push({
          id: 'deepfake_face_neural',
          name: 'Face Manipulation & Deepfake Detector',
          architecture: `Facial Blending & Biometric Coherence Engine (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'completed',
          aiProbability: Math.round(faceProb * 10) / 10,
          confidence: Math.round(faceConf * 10) / 10,
          weight: 0.25,
          summary: parsed.faceSummary || 'Facial manipulation analysis completed.',
          findings: Array.isArray(parsed.faceFindings) ? parsed.faceFindings.slice(0, 5) : [],
        });

        for (const f of (parsed.faceFindings ?? []).slice(0, 3)) {
          evidence.push({
            category: 'Face / Deepfake',
            severity: faceProb >= 66 ? 'high' : faceProb >= 45 ? 'medium' : 'info',
            title: 'Facial Biometric Consistency',
            detail: f,
          });
        }
      } else {
        modelPredictions.push({
          id: 'deepfake_face_neural',
          name: 'Face Manipulation & Deepfake Detector',
          architecture: `Facial Blending & Biometric Coherence Engine (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'not_applicable',
          aiProbability: null,
          confidence: null,
          weight: 0,
          summary: 'No human face detected in frame; facial deepfake model marked Not Applicable.',
          findings: ['No prominent human face region detected for biometric inspection.'],
        });
      }

      if (Array.isArray(parsed.suspiciousRegions)) {
        suspiciousRegions = parsed.suspiciousRegions
          .filter(
            (r) =>
              typeof r.ymin === 'number' &&
              typeof r.xmin === 'number' &&
              typeof r.ymax === 'number' &&
              typeof r.xmax === 'number' &&
              r.ymax > r.ymin &&
              r.xmax > r.xmin
          )
          .slice(0, 4)
          .map((r) => ({
            label: r.label || 'Suspicious Region',
            severity:
              r.severity === 'high' || r.severity === 'medium' || r.severity === 'low'
                ? r.severity
                : 'medium',
            box2d: [
              Math.max(0, Math.min(1000, r.ymin!)),
              Math.max(0, Math.min(1000, r.xmin!)),
              Math.max(0, Math.min(1000, r.ymax!)),
              Math.max(0, Math.min(1000, r.xmax!)),
            ],
            explanation: r.explanation || 'Visual anomaly flagged during inspection.',
          }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream multimodal vision request failed.';
      modelPredictions.push(
        {
          id: 'vision_artifact_neural',
          name: 'Visual Artifact & Texture Forensics Engine',
          architecture: `Multimodal Vision Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'error',
          aiProbability: null,
          confidence: null,
          weight: 0.45,
          summary: 'Visual neural detector encountered an API error and did not produce a score.',
          findings: [],
          unavailableReason: msg,
        },
        {
          id: 'deepfake_face_neural',
          name: 'Face Manipulation & Deepfake Detector',
          architecture: `Facial Blending & Biometric Coherence Engine (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'unavailable',
          aiProbability: null,
          confidence: null,
          weight: 0.25,
          summary: 'Skipped because neural vision backend returned an error.',
          findings: [],
          unavailableReason: msg,
        }
      );
    }
  }

  const fusion = fuseForensicEvidence({
    mediaType: 'image',
    modelPredictions,
    metadata,
    evidence,
    deepfakeDetectedFlag,
    aiEditedFlag,
    strictUncertainThreshold: params.strictUncertainThreshold,
  });

  return {
    id: `TS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    userId: params.userId,
    fileName: params.fileName,
    mediaType: 'image',
    mimeType: params.mimeType,
    fileSizeBytes: params.buffer.length,
    sha256: metadata.sha256,
    aiLikelihood: fusion.aiLikelihood,
    confidenceScore: fusion.confidenceScore,
    verdict: fusion.verdict,
    executiveSummary: fusion.executiveSummary,
    modelPredictions,
    evidence,
    limitations: fusion.limitations,
    metadata,
    suspiciousRegions,
    elaSummary: params.elaSummary,
    previewDataUrl: params.previewDataUrl,
    heatmapDataUrl: params.heatmapDataUrl,
    createdAt: new Date().toISOString(),
    processingTimeMs: Date.now() - startedAt,
    tempFilePurged: params.tempFilePurged,
  };
}

export interface ExtractedVideoFrameInput {
  frameIndex: number;
  timestampSec: number;
  timestampLabel: string;
  base64Jpeg: string;
  temporalDelta?: number;
}

export async function runVideoForensicPipeline(params: {
  userId: string;
  fileName: string;
  mimeType: string;
  detectedFormat: string;
  buffer: Buffer;
  frames: ExtractedVideoFrameInput[];
  durationSec: number;
  resolution?: string;
  strictUncertainThreshold: boolean;
  tempFilePurged: boolean;
}): Promise<AnalysisReport> {
  const startedAt = Date.now();
  const metadata = analyzeBinaryMetadata(
    params.buffer,
    'video',
    params.mimeType,
    params.detectedFormat
  );
  if (params.resolution) {
    metadata.dimensions = params.resolution;
  }
  if (params.durationSec > 0) {
    metadata.rawTags['Duration'] = `${params.durationSec.toFixed(2)}s`;
  }
  metadata.rawTags['SampledKeyframes'] = `${params.frames.length} frames`;

  const modelPredictions: ModelPrediction[] = [buildMetadataModelPrediction(metadata)];
  const evidence: EvidenceItem[] = [];

  for (const anomaly of metadata.anomalies) {
    evidence.push({
      category: 'Metadata',
      severity: metadata.aiGeneratorMarkers.some((m) => m !== 'C2PA / Content Credentials')
        ? 'high'
        : 'low',
      title: 'Video Container Provenance',
      detail: anomaly,
    });
  }

  let videoFrames: VideoFrameFinding[] = [];
  let deepfakeDetectedFlag = false;
  let aiEditedFlag = false;

  const { client, unavailableReason } = getGeminiClient();

  if (!client || params.frames.length === 0) {
    const reason =
      !client
        ? unavailableReason
        : 'No decodable video keyframes were extracted in the browser (codec may be unsupported).';
    modelPredictions.push(
      {
        id: 'video_temporal_neural',
        name: 'Temporal Frame-by-Frame AI Video Detector',
        architecture: `Multi-Frame Vision Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'unavailable',
        aiProbability: null,
        confidence: null,
        weight: 0.45,
        summary: 'Frame-by-frame video detector unavailable.',
        findings: [],
        unavailableReason: reason,
      },
      {
        id: 'video_deepfake_neural',
        name: 'Deepfake Face & Lip-Sync Analyzer',
        architecture: `Facial Dynamics & Mouth-Region Consistency (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'unavailable',
        aiProbability: null,
        confidence: null,
        weight: 0.35,
        summary: 'Deepfake facial movement analyzer unavailable.',
        findings: [],
        unavailableReason: reason,
      }
    );
  } else {
    try {
      const selectedFrames = params.frames.slice(0, 8);
      const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];

      for (const f of selectedFrames) {
        parts.push({
          text: `Keyframe #${f.frameIndex} at timestamp ${f.timestampLabel} (${f.timestampSec.toFixed(2)}s, inter-frame pixel delta: ${f.temporalDelta?.toFixed(2) ?? 'n/a'}):`,
        });
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: f.base64Jpeg,
          },
        });
      }

      parts.push({
        text: `You are a video deepfake & synthetic video forensics specialist. Analyze the ${selectedFrames.length} sequential keyframes extracted from "${params.fileName}" (duration ${params.durationSec.toFixed(1)}s).
Inspect:
1. Deepfake face-swap boundaries, identity drift across frames, eye blinking/gaze anomalies, and skin texture flicker.
2. Suspicious facial movements and mouth/lip-sync geometry inconsistencies across consecutive frames.
3. AI-generated video artifacts (warping backgrounds, melting limbs/objects, physics violations, temporal morphing).
Return calibrated scores (4 to 96, never 100%). If no human face appears across the frames, set hasHumanFaces=false.`,
      });

      const response = await client.models.generateContent({
        model: FORENSIC_MULTIMODAL_MODEL,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              temporalAiProbability: { type: Type.NUMBER },
              temporalConfidence: { type: Type.NUMBER },
              temporalSummary: { type: Type.STRING },
              temporalFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
              hasHumanFaces: { type: Type.BOOLEAN },
              deepfakeProbability: { type: Type.NUMBER },
              deepfakeConfidence: { type: Type.NUMBER },
              deepfakeSummary: { type: Type.STRING },
              deepfakeFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
              lipSyncInconsistencyDetected: { type: Type.BOOLEAN },
              facialMovementAnomalyDetected: { type: Type.BOOLEAN },
              isLikelyAiEdited: { type: Type.BOOLEAN },
              perFrameAnalysis: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    frameIndex: { type: Type.INTEGER },
                    aiScore: { type: Type.NUMBER },
                    deepfakeFaceScore: { type: Type.NUMBER },
                    lipSyncAnomaly: { type: Type.BOOLEAN },
                    facialMovementAnomaly: { type: Type.BOOLEAN },
                    notes: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        temporalAiProbability?: number;
        temporalConfidence?: number;
        temporalSummary?: string;
        temporalFindings?: string[];
        hasHumanFaces?: boolean;
        deepfakeProbability?: number;
        deepfakeConfidence?: number;
        deepfakeSummary?: string;
        deepfakeFindings?: string[];
        lipSyncInconsistencyDetected?: boolean;
        facialMovementAnomalyDetected?: boolean;
        isLikelyAiEdited?: boolean;
        perFrameAnalysis?: Array<{
          frameIndex?: number;
          aiScore?: number;
          deepfakeFaceScore?: number;
          lipSyncAnomaly?: boolean;
          facialMovementAnomaly?: boolean;
          notes?: string;
        }>;
      };

      const tempProb = Math.max(4, Math.min(96, Number(parsed.temporalAiProbability ?? 50)));
      const tempConf = Math.max(25, Math.min(95, Number(parsed.temporalConfidence ?? 58)));
      aiEditedFlag = Boolean(parsed.isLikelyAiEdited);

      modelPredictions.push({
        id: 'video_temporal_neural',
        name: 'Temporal Frame-by-Frame AI Video Detector',
        architecture: `Sequential Keyframe Vision Transformer (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'completed',
        aiProbability: Math.round(tempProb * 10) / 10,
        confidence: Math.round(tempConf * 10) / 10,
        weight: 0.45,
        summary: parsed.temporalSummary || 'Temporal frame analysis completed.',
        findings: Array.isArray(parsed.temporalFindings) ? parsed.temporalFindings.slice(0, 6) : [],
      });

      for (const f of (parsed.temporalFindings ?? []).slice(0, 4)) {
        evidence.push({
          category: 'Temporal / Motion',
          severity: tempProb >= 68 ? 'high' : tempProb >= 48 ? 'medium' : 'info',
          title: 'Inter-Frame Coherence & Generative Artifacts',
          detail: f,
        });
      }

      if (parsed.hasHumanFaces) {
        const dfProb = Math.max(4, Math.min(96, Number(parsed.deepfakeProbability ?? 50)));
        const dfConf = Math.max(25, Math.min(95, Number(parsed.deepfakeConfidence ?? 56)));
        if (dfProb >= 64) deepfakeDetectedFlag = true;

        modelPredictions.push({
          id: 'video_deepfake_neural',
          name: 'Deepfake Face & Lip-Sync Analyzer',
          architecture: `Facial Motion & Lip-Sync Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'completed',
          aiProbability: Math.round(dfProb * 10) / 10,
          confidence: Math.round(dfConf * 10) / 10,
          weight: 0.35,
          summary: parsed.deepfakeSummary || 'Deepfake face & lip-sync analysis completed.',
          findings: Array.isArray(parsed.deepfakeFindings) ? parsed.deepfakeFindings.slice(0, 5) : [],
        });

        for (const f of (parsed.deepfakeFindings ?? []).slice(0, 3)) {
          evidence.push({
            category: 'Face / Deepfake',
            severity: dfProb >= 64 ? 'high' : dfProb >= 45 ? 'medium' : 'info',
            title: 'Facial Movement & Lip-Sync Evaluation',
            detail: f,
          });
        }
      } else {
        modelPredictions.push({
          id: 'video_deepfake_neural',
          name: 'Deepfake Face & Lip-Sync Analyzer',
          architecture: `Facial Motion & Lip-Sync Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'not_applicable',
          aiProbability: null,
          confidence: null,
          weight: 0,
          summary: 'No clear human speaking faces detected across sampled keyframes.',
          findings: ['Facial deepfake and lip-sync checks marked Not Applicable.'],
        });
      }

      const frameMap = new Map(
        (parsed.perFrameAnalysis ?? []).map((item) => [item.frameIndex, item])
      );

      videoFrames = selectedFrames.map((sf) => {
        const ai = frameMap.get(sf.frameIndex);
        return {
          frameIndex: sf.frameIndex,
          timestampSec: sf.timestampSec,
          timestampLabel: sf.timestampLabel,
          aiScore: Math.round(Math.max(4, Math.min(96, Number(ai?.aiScore ?? tempProb)))),
          deepfakeFaceScore: parsed.hasHumanFaces
            ? Math.round(Math.max(4, Math.min(96, Number(ai?.deepfakeFaceScore ?? parsed.deepfakeProbability ?? 50))))
            : null,
          lipSyncAnomaly: Boolean(ai?.lipSyncAnomaly),
          facialMovementAnomaly: Boolean(ai?.facialMovementAnomaly),
          notes: ai?.notes || 'Frame evaluated within temporal sequence.',
          thumbnailDataUrl: `data:image/jpeg;base64,${sf.base64Jpeg}`,
        };
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video neural analysis failed.';
      modelPredictions.push(
        {
          id: 'video_temporal_neural',
          name: 'Temporal Frame-by-Frame AI Video Detector',
          architecture: `Sequential Keyframe Vision Transformer (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'error',
          aiProbability: null,
          confidence: null,
          weight: 0.45,
          summary: 'Video neural model returned an error.',
          findings: [],
          unavailableReason: msg,
        },
        {
          id: 'video_deepfake_neural',
          name: 'Deepfake Face & Lip-Sync Analyzer',
          architecture: `Facial Motion & Lip-Sync Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'unavailable',
          aiProbability: null,
          confidence: null,
          weight: 0.35,
          summary: 'Skipped due to upstream video model error.',
          findings: [],
          unavailableReason: msg,
        }
      );
    }
  }

  const fusion = fuseForensicEvidence({
    mediaType: 'video',
    modelPredictions,
    metadata,
    evidence,
    deepfakeDetectedFlag,
    aiEditedFlag,
    strictUncertainThreshold: params.strictUncertainThreshold,
  });

  return {
    id: `TS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    userId: params.userId,
    fileName: params.fileName,
    mediaType: 'video',
    mimeType: params.mimeType,
    fileSizeBytes: params.buffer.length,
    sha256: metadata.sha256,
    aiLikelihood: fusion.aiLikelihood,
    confidenceScore: fusion.confidenceScore,
    verdict: fusion.verdict,
    executiveSummary: fusion.executiveSummary,
    modelPredictions,
    evidence,
    limitations: fusion.limitations,
    metadata,
    videoFrames,
    previewDataUrl: videoFrames[0]?.thumbnailDataUrl,
    createdAt: new Date().toISOString(),
    processingTimeMs: Date.now() - startedAt,
    tempFilePurged: params.tempFilePurged,
  };
}

export async function runAudioForensicPipeline(params: {
  userId: string;
  fileName: string;
  mimeType: string;
  detectedFormat: string;
  buffer: Buffer;
  audioMetrics?: AudioSignalMetrics;
  spectrogramDataUrl?: string;
  strictUncertainThreshold: boolean;
  tempFilePurged: boolean;
}): Promise<AnalysisReport> {
  const startedAt = Date.now();
  const metadata = analyzeBinaryMetadata(
    params.buffer,
    'audio',
    params.mimeType,
    params.detectedFormat
  );

  if (params.audioMetrics) {
    metadata.rawTags['Duration'] = `${params.audioMetrics.durationSec.toFixed(2)}s`;
    metadata.rawTags['SampleRate'] = `${params.audioMetrics.sampleRate} Hz`;
    metadata.rawTags['Channels'] = String(params.audioMetrics.channels);
  }

  const modelPredictions: ModelPrediction[] = [
    buildMetadataModelPrediction(metadata),
    buildAudioDspModelPrediction(params.audioMetrics),
  ];

  const evidence: EvidenceItem[] = [];
  for (const anomaly of metadata.anomalies) {
    evidence.push({
      category: 'Metadata',
      severity: metadata.aiGeneratorMarkers.some((m) => m !== 'C2PA / Content Credentials')
        ? 'high'
        : 'low',
      title: 'Audio Container & Encoder Tag',
      detail: anomaly,
    });
  }

  if (params.audioMetrics) {
    evidence.push({
      category: 'Signal DSP',
      severity: params.audioMetrics.spectralRolloffHz < 4200 ? 'medium' : 'info',
      title: 'STFT Spectrogram & Dynamic Range',
      detail: `85% spectral roll-off at ${Math.round(params.audioMetrics.spectralRolloffHz)} Hz, dynamic range ${params.audioMetrics.dynamicRangeDb.toFixed(1)} dB, spectral flatness ${params.audioMetrics.spectralFlatness.toFixed(3)}.`,
    });
  }

  let deepfakeDetectedFlag = false;
  let aiEditedFlag = false;

  const { client, unavailableReason } = getGeminiClient();

  if (!client) {
    modelPredictions.push(
      {
        id: 'acoustic_ai_speech',
        name: 'Synthetic Speech & Vocoder Detector',
        architecture: `Multimodal Acoustic Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'unavailable',
        aiProbability: null,
        confidence: null,
        weight: 0.45,
        summary: 'Neural speech detection engine is unavailable.',
        findings: [],
        unavailableReason,
      },
      {
        id: 'voice_cloning_neural',
        name: 'Voice Cloning & Prosody Forensics',
        architecture: `Neural Voice-Clone & Micro-Cadence Analyzer (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'unavailable',
        aiProbability: null,
        confidence: null,
        weight: 0.25,
        summary: 'Voice cloning engine is unavailable.',
        findings: [],
        unavailableReason,
      }
    );
  } else if (params.buffer.length > 18 * 1024 * 1024) {
    modelPredictions.push({
      id: 'acoustic_ai_speech',
      name: 'Synthetic Speech & Vocoder Detector',
      architecture: `Multimodal Acoustic Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
      status: 'unavailable',
      aiProbability: null,
      confidence: null,
      weight: 0.45,
      summary: 'Audio file exceeds 18 MB inline neural analysis payload limit.',
      findings: [],
      unavailableReason: 'Trim clip under 18 MB for full multimodal acoustic inspection.',
    });
  } else {
    try {
      const normalizedMime =
        params.mimeType === 'audio/x-wav' || params.mimeType === 'audio/wave'
          ? 'audio/wav'
          : params.mimeType === 'audio/mp3'
            ? 'audio/mpeg'
            : params.mimeType === 'audio/x-m4a' || params.mimeType === 'audio/m4a'
              ? 'audio/mp4'
              : params.mimeType;

      const response = await client.models.generateContent({
        model: FORENSIC_MULTIMODAL_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: params.buffer.toString('base64'),
              },
            },
            {
              text: `You are an audio forensics & anti-spoofing specialist evaluating an uploaded audio recording for AI-generated speech (TTS), voice cloning, or audio splicing manipulation.
Examine carefully:
1. Neural vocoder artifacts (metallic phase buzz, unnatural harmonic smoothness, breathlessness, over-regular pitch contours).
2. Prosody, micro-pauses, breathing cadence, room reverb consistency, and phonetic transitions.
3. Signs of voice cloning or audio splicing/editing.
4. If the clip contains mostly music, ambient noise, or very short/degraded speech where origin cannot be determined, mark hasClearSpeech appropriately and provide middle-band scores (40-60) with lower confidence so the verdict becomes Uncertain.
Never claim 100% certainty (keep probabilities within 4..96).
Measured DSP context: ${params.audioMetrics ? `duration=${params.audioMetrics.durationSec.toFixed(1)}s, sampleRate=${params.audioMetrics.sampleRate}Hz, rolloff=${Math.round(params.audioMetrics.spectralRolloffHz)}Hz, dynamicRange=${params.audioMetrics.dynamicRangeDb.toFixed(1)}dB` : 'unavailable'}.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hasClearSpeech: { type: Type.BOOLEAN },
              syntheticSpeechProbability: { type: Type.NUMBER },
              syntheticSpeechConfidence: { type: Type.NUMBER },
              speechSummary: { type: Type.STRING },
              speechFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
              voiceCloningProbability: { type: Type.NUMBER },
              voiceCloningConfidence: { type: Type.NUMBER },
              voiceCloningSummary: { type: Type.STRING },
              voiceCloningFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
              isLikelySplicedOrEdited: { type: Type.BOOLEAN },
              transcriptExcerpt: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        hasClearSpeech?: boolean;
        syntheticSpeechProbability?: number;
        syntheticSpeechConfidence?: number;
        speechSummary?: string;
        speechFindings?: string[];
        voiceCloningProbability?: number;
        voiceCloningConfidence?: number;
        voiceCloningSummary?: string;
        voiceCloningFindings?: string[];
        isLikelySplicedOrEdited?: boolean;
        transcriptExcerpt?: string;
      };

      const speechProb = Math.max(4, Math.min(96, Number(parsed.syntheticSpeechProbability ?? 50)));
      const speechConf = Math.max(25, Math.min(95, Number(parsed.syntheticSpeechConfidence ?? 58)));
      aiEditedFlag = Boolean(parsed.isLikelySplicedOrEdited);

      if (parsed.transcriptExcerpt) {
        metadata.rawTags['SpeechExcerpt'] = parsed.transcriptExcerpt.slice(0, 140);
      }

      modelPredictions.push({
        id: 'acoustic_ai_speech',
        name: 'Synthetic Speech & Vocoder Detector',
        architecture: `Multimodal Acoustic Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
        status: 'completed',
        aiProbability: Math.round(speechProb * 10) / 10,
        confidence: Math.round(speechConf * 10) / 10,
        weight: 0.45,
        summary: parsed.speechSummary || 'Acoustic speech artifact inspection completed.',
        findings: Array.isArray(parsed.speechFindings) ? parsed.speechFindings.slice(0, 6) : [],
      });

      for (const f of (parsed.speechFindings ?? []).slice(0, 4)) {
        evidence.push({
          category: 'Acoustic / Speech',
          severity: speechProb >= 68 ? 'high' : speechProb >= 48 ? 'medium' : 'info',
          title: 'Vocoder & Spectral Coherence',
          detail: f,
        });
      }

      if (parsed.hasClearSpeech) {
        const cloneProb = Math.max(4, Math.min(96, Number(parsed.voiceCloningProbability ?? 50)));
        const cloneConf = Math.max(25, Math.min(95, Number(parsed.voiceCloningConfidence ?? 54)));
        if (cloneProb >= 72) deepfakeDetectedFlag = true;

        modelPredictions.push({
          id: 'voice_cloning_neural',
          name: 'Voice Cloning & Prosody Forensics',
          architecture: `Prosodic Micro-Cadence & Cloning Inspector (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'completed',
          aiProbability: Math.round(cloneProb * 10) / 10,
          confidence: Math.round(cloneConf * 10) / 10,
          weight: 0.25,
          summary: parsed.voiceCloningSummary || 'Voice cloning prosody inspection completed.',
          findings: Array.isArray(parsed.voiceCloningFindings)
            ? parsed.voiceCloningFindings.slice(0, 5)
            : [],
        });

        for (const f of (parsed.voiceCloningFindings ?? []).slice(0, 3)) {
          evidence.push({
            category: 'Acoustic / Speech',
            severity: cloneProb >= 68 ? 'high' : cloneProb >= 48 ? 'medium' : 'info',
            title: 'Voice Cloning & Cadence Analysis',
            detail: f,
          });
        }
      } else {
        modelPredictions.push({
          id: 'voice_cloning_neural',
          name: 'Voice Cloning & Prosody Forensics',
          architecture: `Prosodic Micro-Cadence & Cloning Inspector (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'not_applicable',
          aiProbability: null,
          confidence: null,
          weight: 0,
          summary: 'Insufficient clear human speech detected to assess voice cloning.',
          findings: ['Voice cloning inspection marked Not Applicable.'],
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio neural forensics failed.';
      modelPredictions.push(
        {
          id: 'acoustic_ai_speech',
          name: 'Synthetic Speech & Vocoder Detector',
          architecture: `Multimodal Acoustic Forensics (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'error',
          aiProbability: null,
          confidence: null,
          weight: 0.45,
          summary: 'Acoustic neural model returned an error.',
          findings: [],
          unavailableReason: msg,
        },
        {
          id: 'voice_cloning_neural',
          name: 'Voice Cloning & Prosody Forensics',
          architecture: `Prosodic Micro-Cadence & Cloning Inspector (${FORENSIC_MULTIMODAL_MODEL})`,
          status: 'unavailable',
          aiProbability: null,
          confidence: null,
          weight: 0.25,
          summary: 'Skipped due to upstream acoustic model error.',
          findings: [],
          unavailableReason: msg,
        }
      );
    }
  }

  const fusion = fuseForensicEvidence({
    mediaType: 'audio',
    modelPredictions,
    metadata,
    evidence,
    deepfakeDetectedFlag,
    aiEditedFlag,
    strictUncertainThreshold: params.strictUncertainThreshold,
  });

  return {
    id: `TS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    userId: params.userId,
    fileName: params.fileName,
    mediaType: 'audio',
    mimeType: params.mimeType,
    fileSizeBytes: params.buffer.length,
    sha256: metadata.sha256,
    aiLikelihood: fusion.aiLikelihood,
    confidenceScore: fusion.confidenceScore,
    verdict: fusion.verdict,
    executiveSummary: fusion.executiveSummary,
    modelPredictions,
    evidence,
    limitations: fusion.limitations,
    metadata,
    audioMetrics: params.audioMetrics,
    spectrogramDataUrl: params.spectrogramDataUrl,
    createdAt: new Date().toISOString(),
    processingTimeMs: Date.now() - startedAt,
    tempFilePurged: params.tempFilePurged,
  };
}
