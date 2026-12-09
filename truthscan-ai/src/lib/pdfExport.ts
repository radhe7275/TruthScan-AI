import { jsPDF } from 'jspdf';
import type { AnalysisReport } from '../../shared/types';
import { formatBytes, formatDateTime } from './formatters';

export function exportForensicReportPdf(
  report: AnalysisReport,
  includeMetadata = true
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 52) {
      doc.addPage();
      y = 48;
    }
  };

  // Header Banner
  doc.setFillColor(10, 16, 32);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('TruthScan AI — Forensic Media Analysis Report', margin, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(186, 200, 224);
  doc.text(
    `Case ID: ${report.id}   |   Analyzed: ${formatDateTime(report.createdAt)}   |   Detect the Fake. Reveal the Truth.`,
    margin,
    60
  );

  y = 112;

  // Verdict Summary Box
  doc.setFillColor(245, 247, 252);
  doc.setDrawColor(210, 220, 235);
  doc.roundedRect(margin, y, maxWidth, 86, 6, 6, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`Final Assessment: ${report.verdict}`, margin + 14, y + 24);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  const likelihoodText =
    report.aiLikelihood === null
      ? 'Unavailable (neural models offline)'
      : `${report.aiLikelihood}% estimated synthetic likelihood`;
  doc.text(
    `AI Likelihood: ${likelihoodText}   |   Ensemble Confidence: ${report.confidenceScore}% (never 100%)`,
    margin + 14,
    y + 42
  );
  const summaryLines = doc.splitTextToSize(report.executiveSummary, maxWidth - 28);
  doc.text(summaryLines.slice(0, 3), margin + 14, y + 58);

  y += 106;

  // File Information
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('1. File & Integrity Profile', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const fileLines = [
    `File Name: ${report.fileName}`,
    `Media Type / Format: ${report.mediaType.toUpperCase()} (${report.metadata.format} · ${report.mimeType})`,
    `File Size: ${formatBytes(report.fileSizeBytes)}${report.metadata.dimensions ? `   |   Dimensions: ${report.metadata.dimensions}` : ''}`,
    `SHA-256 Digest: ${report.sha256}`,
    `Processing Time: ${(report.processingTimeMs / 1000).toFixed(2)}s   |   Temporary File Purged: ${report.tempFilePurged ? 'Yes (immediate)' : 'Scheduled per retention policy'}`,
  ];
  for (const line of fileLines) {
    ensureSpace(16);
    doc.text(line, margin, y);
    y += 14;
  }

  y += 12;

  // Visual Evidence (Heatmap / Spectrogram) if available
  const visualUrl = report.heatmapDataUrl || report.spectrogramDataUrl || report.previewDataUrl;
  if (visualUrl && (visualUrl.startsWith('data:image/jpeg') || visualUrl.startsWith('data:image/png'))) {
    ensureSpace(170);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(
      report.mediaType === 'audio'
        ? '2. Acoustic STFT Spectrogram'
        : report.heatmapDataUrl
          ? '2. Error Level Analysis (ELA) Forensic Heatmap'
          : '2. Extracted Visual Keyframe',
      margin,
      y
    );
    y += 12;
    try {
      const imgType = visualUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(visualUrl, imgType, margin, y, 260, 130);
      y += 146;
    } catch {
      y += 8;
    }
  }

  // Model-Wise Predictions
  ensureSpace(80);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Model-Wise Forensic Breakdown', margin, y);
  y += 16;

  for (const m of report.modelPredictions) {
    ensureSpace(58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const scoreStr =
      m.status === 'completed' && m.aiProbability !== null
        ? `AI Likelihood: ${m.aiProbability}% (Confidence ${m.confidence}%)`
        : `Status: ${m.status.toUpperCase()}`;
    doc.text(`${m.name} — ${scoreStr}`, margin, y);
    y += 13;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(`${m.architecture}. ${m.summary}`, maxWidth);
    doc.text(wrapped, margin + 8, y);
    y += wrapped.length * 12 + 8;
  }

  // Suspicious Evidence
  if (report.evidence.length > 0) {
    ensureSpace(70);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('4. Key Forensic Evidence', margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    for (const ev of report.evidence.slice(0, 12)) {
      const lines = doc.splitTextToSize(
        `[${ev.category} · ${ev.severity.toUpperCase()}] ${ev.title}: ${ev.detail}`,
        maxWidth
      );
      ensureSpace(lines.length * 12 + 8);
      doc.text(lines, margin, y);
      y += lines.length * 12 + 6;
    }
  }

  // Metadata tags (optional per settings)
  if (includeMetadata && Object.keys(report.metadata.rawTags).length > 0) {
    ensureSpace(64);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('5. Extracted Container & Provenance Tags', margin, y);
    y += 16;

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    for (const [k, v] of Object.entries(report.metadata.rawTags).slice(0, 14)) {
      const lines = doc.splitTextToSize(`${k}: ${v}`, maxWidth);
      ensureSpace(lines.length * 11 + 4);
      doc.text(lines, margin, y);
      y += lines.length * 11 + 3;
    }
  }

  // Detection Limitations
  ensureSpace(70);
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('6. Detection Limitations & Methodology Disclaimer', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  for (const lim of report.limitations) {
    const lines = doc.splitTextToSize(`• ${lim}`, maxWidth);
    ensureSpace(lines.length * 12 + 6);
    doc.text(lines, margin, y);
    y += lines.length * 12 + 4;
  }

  const safeFile = report.fileName.replace(/[^\w.-]+/g, '_').slice(0, 40);
  doc.save(`TruthScan_${report.id}_${safeFile}.pdf`);
}
