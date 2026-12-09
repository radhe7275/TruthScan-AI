import type {
  EvidenceItem,
  MediaType,
  MetadataForensics,
  ModelPrediction,
  VerdictCategory,
} from '../../shared/types.ts';

export interface FusionResult {
  aiLikelihood: number | null;
  confidenceScore: number;
  verdict: VerdictCategory;
  executiveSummary: string;
  limitations: string[];
}

function clampScore(value: number, min = 4, max = 96): number {
  return Math.round(Math.max(min, Math.min(max, value)) * 10) / 10;
}

/**
 * Deterministic, transparent multi-model evidence fusion engine.
 * - Never claims 100% certainty (capped strictly at 4% - 96%).
 * - Explicitly outputs "Uncertain / insufficient evidence" if neural models are
 *   unavailable, if active models disagree widely, or if the score sits in the
 *   ambiguous middle band.
 */
export function fuseForensicEvidence(params: {
  mediaType: MediaType;
  modelPredictions: ModelPrediction[];
  metadata: MetadataForensics;
  evidence: EvidenceItem[];
  deepfakeDetectedFlag: boolean;
  aiEditedFlag: boolean;
  strictUncertainThreshold: boolean;
}): FusionResult {
  const {
    mediaType,
    modelPredictions,
    metadata,
    deepfakeDetectedFlag,
    aiEditedFlag,
    strictUncertainThreshold,
  } = params;

  const activeModels = modelPredictions.filter(
    (m) => m.status === 'completed' && typeof m.aiProbability === 'number'
  );
  const unavailableModels = modelPredictions.filter(
    (m) => m.status === 'unavailable' || m.status === 'error'
  );

  const baseLimitations = getStandardLimitations(mediaType, unavailableModels);

  // If no neural model ran and only weak metadata exists, refuse to fabricate certainty
  const hasNeuralModel = activeModels.some(
    (m) => m.id.includes('neural') || m.id.includes('vision') || m.id.includes('deepfake') || m.id.includes('acoustic_ai')
  );

  const hasExplicitAiMarker = metadata.aiGeneratorMarkers.some(
    (m) => m !== 'C2PA / Content Credentials'
  );

  if (activeModels.length === 0) {
    return {
      aiLikelihood: null,
      confidenceScore: 0,
      verdict: 'Uncertain / insufficient evidence',
      executiveSummary:
        'No forensic detection models were available to score this file. TruthScan AI does not substitute simulated scores when detection engines are offline.',
      limitations: baseLimitations,
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  let weightedConfidence = 0;

  for (const m of activeModels) {
    const prob = m.aiProbability ?? 50;
    const conf = m.confidence ?? 55;
    const effectiveWeight = m.weight * (0.4 + 0.6 * (conf / 100));
    weightedSum += prob * effectiveWeight;
    weightedConfidence += conf * effectiveWeight;
    totalWeight += effectiveWeight;
  }

  let fusedProb = totalWeight > 0 ? weightedSum / totalWeight : 50;
  let fusedConf = totalWeight > 0 ? weightedConfidence / totalWeight : 40;

  // Strong explicit AI generator marker in binary metadata boosts reliability
  if (hasExplicitAiMarker) {
    fusedProb = Math.max(fusedProb, 88);
    fusedConf = Math.min(94, Math.max(fusedConf, 84));
  }

  // Measure inter-model disagreement (standard deviation across completed models)
  let disagreementSpread = 0;
  if (activeModels.length >= 2) {
    const probs = activeModels.map((m) => m.aiProbability ?? 50);
    const mean = probs.reduce((a, b) => a + b, 0) / probs.length;
    const variance = probs.reduce((acc, p) => acc + (p - mean) ** 2, 0) / probs.length;
    disagreementSpread = Math.sqrt(variance);
  }

  if (disagreementSpread > 26 && !hasExplicitAiMarker) {
    fusedConf = Math.max(32, fusedConf - disagreementSpread * 0.65);
  }

  // Never allow 100% certainty
  const aiLikelihood = clampScore(fusedProb, 4, 96);
  const confidenceScore = clampScore(fusedConf, 22, 95);

  const uncertainLower = strictUncertainThreshold ? 36 : 40;
  const uncertainUpper = strictUncertainThreshold ? 64 : 60;

  let verdict: VerdictCategory;

  if (!hasNeuralModel && !hasExplicitAiMarker) {
    verdict = 'Uncertain / insufficient evidence';
  } else if (
    (aiLikelihood >= uncertainLower && aiLikelihood <= uncertainUpper) ||
    (confidenceScore < 48 && !hasExplicitAiMarker)
  ) {
    verdict = 'Uncertain / insufficient evidence';
  } else if (deepfakeDetectedFlag && aiLikelihood >= 58) {
    verdict = 'Deepfake';
  } else if (aiEditedFlag && aiLikelihood >= 52 && aiLikelihood < 82) {
    verdict = 'AI-edited or manipulated';
  } else if (aiLikelihood > uncertainUpper) {
    verdict = 'AI-generated';
  } else {
    verdict = 'Human-created / camera-recorded';
  }

  const executiveSummary = buildExecutiveSummary({
    verdict,
    aiLikelihood,
    confidenceScore,
    mediaType,
    hasNeuralModel,
    disagreementSpread,
    unavailableCount: unavailableModels.length,
    hasExplicitAiMarker,
  });

  return {
    aiLikelihood,
    confidenceScore,
    verdict,
    executiveSummary,
    limitations: baseLimitations,
  };
}

function buildExecutiveSummary(args: {
  verdict: VerdictCategory;
  aiLikelihood: number;
  confidenceScore: number;
  mediaType: MediaType;
  hasNeuralModel: boolean;
  disagreementSpread: number;
  unavailableCount: number;
  hasExplicitAiMarker: boolean;
}): string {
  const {
    verdict,
    aiLikelihood,
    confidenceScore,
    mediaType,
    hasNeuralModel,
    disagreementSpread,
    unavailableCount,
    hasExplicitAiMarker,
  } = args;

  const unavailableNote =
    unavailableCount > 0
      ? ` Note: ${unavailableCount} detection engine(s) were unavailable during this scan, reducing overall ensemble coverage.`
      : '';

  if (!hasNeuralModel && !hasExplicitAiMarker) {
    return `Only structural metadata and deterministic signal diagnostics completed for this ${mediaType} file. Because neural inspection models were unavailable, TruthScan AI classifies this item as Uncertain / insufficient evidence.${unavailableNote}`;
  }

  switch (verdict) {
    case 'Deepfake':
      return `Multi-model forensic fusion indicates elevated indicators of facial manipulation or identity synthesis (${aiLikelihood}% estimated synthetic likelihood, ${confidenceScore}% ensemble confidence). Review the highlighted facial regions and temporal artifacts before making consequential decisions.${unavailableNote}`;
    case 'AI-generated':
      return `Combined forensic signals point toward synthetic generation (${aiLikelihood}% estimated AI likelihood, ${confidenceScore}% ensemble confidence).${hasExplicitAiMarker ? ' Explicit AI tool metadata markers were also discovered in the file header.' : ''} Treat this assessment as probabilistic evidence rather than absolute proof.${unavailableNote}`;
    case 'AI-edited or manipulated':
      return `Forensic engines detected localized synthetic editing, retouching, or post-capture manipulation (${aiLikelihood}% manipulation likelihood, ${confidenceScore}% confidence) alongside partially natural underlying content.${unavailableNote}`;
    case 'Human-created / camera-recorded':
      return `Forensic analysis found predominantly natural capture characteristics (${aiLikelihood}% estimated AI likelihood, ${confidenceScore}% ensemble confidence) with no strong synthetic artifacts. Absence of detected artifacts does not guarantee authenticity if media was heavily re-compressed or created by newer unseen generators.${unavailableNote}`;
    default:
      return `Evidence across forensic engines is inconclusive (${aiLikelihood}% estimated AI likelihood, ${confidenceScore}% confidence${disagreementSpread > 22 ? `, model spread ±${Math.round(disagreementSpread)}%` : ''}). Heavy compression, low resolution, or conflicting cues prevent a reliable classification.${unavailableNote}`;
  }
}

function getStandardLimitations(
  mediaType: MediaType,
  unavailableModels: ModelPrediction[]
): string[] {
  const list: string[] = [
    'Probabilistic assessment only: no forensic detector achieves 100% accuracy across all generative architectures.',
    'Social media re-compression, screenshots, resizing, and transcoding strip EXIF headers and alter frequency-domain noise residuals.',
    'Newly released generative models may produce artifacts outside the training distribution of existing detectors.',
  ];

  if (mediaType === 'image') {
    list.push(
      'Error Level Analysis (ELA) highlights compression-level differentials; uniform re-saving at low JPEG quality can mask or mimic localized edits.'
    );
  } else if (mediaType === 'video') {
    list.push(
      'Frame-sampled inspection analyzes key timestamps rather than every raw bitstream macroblock; subtle single-frame glitches between sampled intervals may be missed.'
    );
  } else if (mediaType === 'audio') {
    list.push(
      'Aggressive lossy codecs (low-bitrate MP3/AAC), VoIP noise suppression, and studio autotune can resemble neural vocoder spectral smoothing.'
    );
  }

  for (const m of unavailableModels) {
    list.push(
      `${m.name} was unavailable during this run${m.unavailableReason ? ` (${m.unavailableReason})` : ''}.`
    );
  }

  return list;
}
