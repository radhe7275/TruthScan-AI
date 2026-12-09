export type MediaType = 'image' | 'video' | 'audio';

export type VerdictCategory =
  | 'AI-generated'
  | 'Human-created / camera-recorded'
  | 'AI-edited or manipulated'
  | 'Deepfake'
  | 'Uncertain / insufficient evidence';

export type ModelStatus = 'completed' | 'unavailable' | 'not_applicable' | 'error';

export interface ModelPrediction {
  id: string;
  name: string;
  architecture: string;
  status: ModelStatus;
  aiProbability: number | null;
  confidence: number | null;
  weight: number;
  summary: string;
  findings: string[];
  unavailableReason?: string;
}

export interface SuspiciousRegion {
  label: string;
  severity: 'low' | 'medium' | 'high';
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1000 coordinates */
  box2d: [number, number, number, number];
  explanation: string;
}

export interface VideoFrameFinding {
  frameIndex: number;
  timestampSec: number;
  timestampLabel: string;
  aiScore: number;
  deepfakeFaceScore: number | null;
  lipSyncAnomaly: boolean;
  facialMovementAnomaly: boolean;
  notes: string;
  thumbnailDataUrl?: string;
}

export interface AudioSignalMetrics {
  durationSec: number;
  sampleRate: number;
  channels: number;
  rmsDb: number;
  peakDb: number;
  zeroCrossingRate: number;
  spectralFlatness: number;
  spectralRolloffHz: number;
  dynamicRangeDb: number;
  clippingRatio: number;
  silenceRatio: number;
}

export interface ElaSummary {
  meanError: number;
  maxError: number;
  highVarianceRatio: number;
  noiseResidualScore: number;
  compressionConsistency: string;
}

export interface MetadataForensics {
  format: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  entropy: number;
  dimensions?: string;
  hasExif: boolean;
  hasC2paOrProvenance: boolean;
  cameraMakeModel?: string;
  softwareSignature?: string;
  aiGeneratorMarkers: string[];
  rawTags: Record<string, string>;
  anomalies: string[];
}

export interface EvidenceItem {
  category:
    | 'Metadata'
    | 'Visual Artifacts'
    | 'Face / Deepfake'
    | 'Temporal / Motion'
    | 'Acoustic / Speech'
    | 'Signal DSP';
  severity: 'info' | 'low' | 'medium' | 'high';
  title: string;
  detail: string;
}

export interface AnalysisReport {
  id: string;
  userId: string;
  fileName: string;
  mediaType: MediaType;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  aiLikelihood: number | null;
  confidenceScore: number;
  verdict: VerdictCategory;
  executiveSummary: string;
  modelPredictions: ModelPrediction[];
  evidence: EvidenceItem[];
  limitations: string[];
  metadata: MetadataForensics;
  suspiciousRegions?: SuspiciousRegion[];
  videoFrames?: VideoFrameFinding[];
  audioMetrics?: AudioSignalMetrics;
  elaSummary?: ElaSummary;
  previewDataUrl?: string;
  heatmapDataUrl?: string;
  spectrogramDataUrl?: string;
  createdAt: string;
  processingTimeMs: number;
  tempFilePurged: boolean;
}

export interface AnalysisSummary {
  id: string;
  fileName: string;
  mediaType: MediaType;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  aiLikelihood: number | null;
  confidenceScore: number;
  verdict: VerdictCategory;
  createdAt: string;
  processingTimeMs: number;
  tempFilePurged: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  organization: string;
  role: 'analyst' | 'admin';
  createdAt: string;
}

export interface UserSettings {
  retentionHours: number; // 0 = immediate purge after analysis, 1, 24, 168
  strictUncertainThreshold: boolean;
  includeMetadataInPdf: boolean;
  themePreference: 'dark' | 'light';
}

export interface DashboardStats {
  totalAnalyzed: number;
  aiDetected: number;
  deepfakeDetected: number;
  aiEditedDetected: number;
  likelyAuthentic: number;
  uncertainCount: number;
  byMediaType: {
    image: number;
    video: number;
    audio: number;
  };
  recentTrend: Array<{
    date: string;
    total: number;
    aiFlagged: number;
    authentic: number;
  }>;
  recentAnalyses: AnalysisSummary[];
  tempFilesActive: number;
}

export interface ModelBenchmarkMetric {
  id: string;
  modelName: string;
  modality: MediaType | 'fusion';
  architecture: string;
  dataset: string;
  precision: number;
  recall: number;
  f1Score: number;
  rocAuc: number;
  knownLimitations: string[];
}
