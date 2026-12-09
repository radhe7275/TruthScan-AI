import crypto from 'crypto';
import type { MediaType, MetadataForensics } from '../../shared/types.ts';

const AI_MARKER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Midjourney', regex: /midjourney/i },
  { label: 'Stable Diffusion / AUTOMATIC1111', regex: /stable[\s_-]?diffusion|automatic1111|negative prompt:|cfg scale:/i },
  { label: 'ComfyUI Workflow', regex: /comfyui|"class_type"\s*:\s*"ksampler"/i },
  { label: 'OpenAI DALL-E / ChatGPT Image', regex: /dall[\s-]?e|openai|trainedalgorithmicmedia|chatgpt image/i },
  { label: 'Adobe Firefly / Generative Fill', regex: /adobe firefly|generative fill|firefly/i },
  { label: 'Google Imagen / SynthID / Gemini', regex: /imagen|synthid|made with google ai/i },
  { label: 'Flux / Black Forest Labs', regex: /black forest labs|flux\.1/i },
  { label: 'Runway / Sora / Pika / Kling Video', regex: /runwayml|sora|pika\.art|klingai|luma dream machine/i },
  { label: 'ElevenLabs / Neural TTS', regex: /elevenlabs|murf\.ai|play\.ht|bark tts|xtts|vits|sunov/i },
  { label: 'C2PA / Content Credentials', regex: /c2pa|jumb|contentauthenticity|digitalsourcetype/i },
];

const EDITING_SOFTWARE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Adobe Photoshop', regex: /adobe photoshop/i },
  { label: 'Adobe Premiere / After Effects', regex: /adobe premiere|after effects/i },
  { label: 'GIMP', regex: /\bgimp\b/i },
  { label: 'FFmpeg / Lavf', regex: /lavf\d+|ffmpeg/i },
  { label: 'Audacity', regex: /audacity/i },
  { label: 'CapCut / ByteDance', regex: /capcut/i },
  { label: 'DaVinci Resolve', regex: /davinci resolve/i },
  { label: 'LAME MP3 Encoder', regex: /lame\d+\.\d+/i },
];

const CAMERA_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Apple iPhone', regex: /apple[\x00-\x20]+iphone[^\x00\r\n]{0,30}/i },
  { label: 'Canon EOS / PowerShot', regex: /canon[\x00-\x20]+(?:eos|powershot)[^\x00\r\n]{0,30}/i },
  { label: 'Nikon', regex: /nikon[\x00-\x20]+(?:corporation|z\s?\d|d\d)[^\x00\r\n]{0,30}/i },
  { label: 'Sony ILCE / Alpha', regex: /sony[\x00-\x20]+(?:ilce|dsc|zv)[^\x00\r\n]{0,30}/i },
  { label: 'Fujifilm', regex: /fujifilm[\x00-\x20]+[a-z0-9\- ]{2,25}/i },
  { label: 'Google Pixel', regex: /google[\x00-\x20]+pixel[^\x00\r\n]{0,25}/i },
  { label: 'Samsung Galaxy', regex: /samsung[\x00-\x20]+sm-[a-z0-9]+/i },
  { label: 'Leica Camera', regex: /leica[\x00-\x20]+(?:camera|m\d|q\d|sl\d)[^\x00\r\n]{0,25}/i },
];

function computeByteEntropy(buffer: Buffer): number {
  const sampleLen = Math.min(buffer.length, 65536);
  if (sampleLen === 0) return 0;
  const freq = new Uint32Array(256);
  for (let i = 0; i < sampleLen; i++) {
    freq[buffer[i]]++;
  }
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (freq[i] > 0) {
      const p = freq[i] / sampleLen;
      entropy -= p * Math.log2(p);
    }
  }
  return Number(entropy.toFixed(3));
}

function parsePngMetadata(buffer: Buffer): {
  dimensions?: string;
  tags: Record<string, string>;
  hasExif: boolean;
} {
  const tags: Record<string, string> = {};
  let dimensions: string | undefined;
  let hasExif = false;

  if (buffer.length >= 24 && buffer.subarray(12, 16).toString('ascii') === 'IHDR') {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    dimensions = `${width} × ${height} px`;
    tags['ColorDepth'] = `${buffer[24]}-bit`;
  }

  let offset = 8;
  let chunkCount = 0;
  while (offset + 8 <= buffer.length && chunkCount < 200) {
    chunkCount++;
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + length, buffer.length);

    if (type === 'eXIf') {
      hasExif = true;
      tags['PNG_EXIF_Chunk'] = `${length} bytes`;
    } else if ((type === 'tEXt' || type === 'iTXt') && length > 0 && length < 32768) {
      const chunkBuf = buffer.subarray(dataStart, dataEnd);
      const nullIdx = chunkBuf.indexOf(0);
      if (nullIdx > 0 && nullIdx < 80) {
        const key = chunkBuf.subarray(0, nullIdx).toString('latin1').trim();
        const val = chunkBuf
          .subarray(nullIdx + 1)
          .toString('utf8')
          .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ')
          .trim()
          .slice(0, 220);
        if (key && val) {
          tags[`PNG:${key}`] = val;
        }
      }
    }
    if (type === 'IEND') break;
    offset = dataEnd + 4;
  }

  return { dimensions, tags, hasExif };
}

function parseJpegMetadata(buffer: Buffer): {
  dimensions?: string;
  tags: Record<string, string>;
  hasExif: boolean;
  appSegments: string[];
} {
  const tags: Record<string, string> = {};
  const appSegments: string[] = [];
  let dimensions: string | undefined;
  let hasExif = false;

  let offset = 2;
  let segments = 0;
  while (offset + 4 <= buffer.length && segments < 120) {
    segments++;
    if (buffer[offset] !== 0xff) break;
    const marker = buffer[offset + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
    if (marker >= 0xd0 && marker <= 0xd8) {
      offset += 2;
      continue;
    }
    const segLen = buffer.readUInt16BE(offset + 2);
    if (segLen < 2 || offset + 2 + segLen > buffer.length) break;

    const segData = buffer.subarray(offset + 4, offset + 2 + segLen);
    if (marker === 0xe0) {
      appSegments.push('APP0 (JFIF)');
    } else if (marker === 0xe1) {
      const header = segData.subarray(0, 6).toString('ascii');
      if (header.startsWith('Exif')) {
        hasExif = true;
        appSegments.push('APP1 (EXIF)');
        tags['EXIF_Segment'] = `Present (${segLen} bytes)`;
      } else if (segData.subarray(0, 29).toString('ascii').includes('ns.adobe.com/xap')) {
        appSegments.push('APP1 (XMP)');
        tags['XMP_Packet'] = `Present (${segLen} bytes)`;
      }
    } else if (marker === 0xe2) {
      const iccCheck = segData.subarray(0, 12).toString('ascii');
      if (iccCheck.includes('ICC_PROFILE')) {
        appSegments.push('APP2 (ICC)');
      } else if (segData.toString('latin1').includes('jumb')) {
        appSegments.push('APP2 (JUMBF/C2PA)');
        tags['JUMBF_Container'] = 'Present (Potential C2PA Manifest)';
      }
    } else if (marker === 0xed) {
      appSegments.push('APP13 (IPTC/Photoshop)');
    } else if ((marker === 0xc0 || marker === 0xc2) && segData.length >= 5) {
      const height = segData.readUInt16BE(1);
      const width = segData.readUInt16BE(3);
      dimensions = `${width} × ${height} px`;
      tags['JPEG_Encoding'] = marker === 0xc2 ? 'Progressive DCT' : 'Baseline DCT';
    }

    offset += 2 + segLen;
  }

  if (appSegments.length > 0) {
    tags['JPEG_Segments'] = Array.from(new Set(appSegments)).join(', ');
  }

  return { dimensions, tags, hasExif, appSegments };
}

function parseWavMetadata(buffer: Buffer): { tags: Record<string, string> } {
  const tags: Record<string, string> = {};
  if (buffer.length >= 44 && buffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    let offset = 12;
    while (offset + 8 <= buffer.length) {
      const id = buffer.subarray(offset, offset + 4).toString('ascii');
      const size = buffer.readUInt32LE(offset + 4);
      if (id === 'fmt ' && offset + 24 <= buffer.length) {
        const audioFormat = buffer.readUInt16LE(offset + 8);
        const channels = buffer.readUInt16LE(offset + 10);
        const sampleRate = buffer.readUInt32LE(offset + 12);
        const bitsPerSample = buffer.readUInt16LE(offset + 22);
        tags['AudioCodec'] = audioFormat === 1 ? 'Uncompressed PCM' : `Format Code ${audioFormat}`;
        tags['Channels'] = String(channels);
        tags['SampleRate'] = `${sampleRate} Hz`;
        tags['BitDepth'] = `${bitsPerSample}-bit`;
      } else if (id === 'data' && tags['SampleRate']) {
        const sr = Number.parseInt(tags['SampleRate'], 10) || 44100;
        const ch = Number.parseInt(tags['Channels'], 10) || 1;
        const bd = Number.parseInt(tags['BitDepth'], 10) || 16;
        const bytesPerSec = sr * ch * (bd / 8);
        if (bytesPerSec > 0) {
          tags['EstimatedDuration'] = `${(size / bytesPerSec).toFixed(2)}s`;
        }
      }
      offset += 8 + size + (size % 2);
      if (size === 0) break;
    }
  }
  return { tags };
}

export function analyzeBinaryMetadata(
  buffer: Buffer,
  mediaType: MediaType,
  mimeType: string,
  detectedFormat: string
): MetadataForensics {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const entropy = computeByteEntropy(buffer);

  // Inspect header + tail text windows (up to 160 KB total) for EXIF/XMP/C2PA/encoder strings
  const headText = buffer.subarray(0, Math.min(buffer.length, 131072)).toString('latin1');
  const tailText =
    buffer.length > 131072
      ? buffer.subarray(Math.max(0, buffer.length - 32768)).toString('latin1')
      : '';
  const searchable = `${headText}\n${tailText}`;

  const rawTags: Record<string, string> = {
    ContainerFormat: detectedFormat,
    ByteEntropy: `${entropy} bits/byte`,
  };
  let dimensions: string | undefined;
  let hasExif = false;

  if (detectedFormat === 'PNG') {
    const png = parsePngMetadata(buffer);
    dimensions = png.dimensions;
    hasExif = png.hasExif;
    Object.assign(rawTags, png.tags);
  } else if (detectedFormat === 'JPEG') {
    const jpg = parseJpegMetadata(buffer);
    dimensions = jpg.dimensions;
    hasExif = jpg.hasExif;
    Object.assign(rawTags, jpg.tags);
  } else if (detectedFormat === 'WEBP') {
    hasExif = searchable.includes('EXIF') || searchable.includes('XMP ');
    rawTags['WebP_Chunks'] = hasExif ? 'EXIF/XMP chunk present' : 'Stripped / minimal VP8/VP8L';
  } else if (detectedFormat.startsWith('WAV')) {
    const wav = parseWavMetadata(buffer);
    Object.assign(rawTags, wav.tags);
  } else if (detectedFormat.startsWith('MP3')) {
    if (buffer.subarray(0, 3).toString('ascii') === 'ID3') {
      rawTags['ID3_Version'] = `ID3v2.${buffer[3]}.${buffer[4]}`;
    }
  } else if (detectedFormat.startsWith('MP4') || detectedFormat.startsWith('MOV') || detectedFormat.startsWith('M4A')) {
    const majorBrand = buffer.subarray(8, 12).toString('ascii').replace(/[^\x20-\x7e]/g, '');
    if (majorBrand) rawTags['ISO_MajorBrand'] = majorBrand;
  }

  const aiGeneratorMarkers: string[] = [];
  for (const pat of AI_MARKER_PATTERNS) {
    if (pat.regex.test(searchable)) {
      aiGeneratorMarkers.push(pat.label);
    }
  }

  const hasC2paOrProvenance =
    aiGeneratorMarkers.includes('C2PA / Content Credentials') ||
    /c2pa|contentauthenticity|jumbf/i.test(searchable);

  let softwareSignature: string | undefined;
  for (const pat of EDITING_SOFTWARE_PATTERNS) {
    if (pat.regex.test(searchable)) {
      softwareSignature = pat.label;
      rawTags['DetectedSoftware'] = pat.label;
      break;
    }
  }

  let cameraMakeModel: string | undefined;
  for (const pat of CAMERA_PATTERNS) {
    const match = searchable.match(pat.regex);
    if (match) {
      cameraMakeModel = match[0].replace(/[\x00-\x1f]+/g, ' ').trim();
      rawTags['CameraHardware'] = cameraMakeModel;
      break;
    }
  }

  const anomalies: string[] = [];
  if (aiGeneratorMarkers.some((m) => m !== 'C2PA / Content Credentials')) {
    anomalies.push(
      `Explicit AI generation provenance markers detected in binary metadata: ${aiGeneratorMarkers.join(', ')}.`
    );
  }
  if (mediaType === 'image' && !hasExif && !cameraMakeModel) {
    anomalies.push(
      'No camera EXIF or hardware capture block found. Common in AI-generated exports, screenshots, or social-media re-encoded media (non-conclusive alone).'
    );
  }
  if (softwareSignature) {
    anomalies.push(
      `Post-processing or re-encoding software signature identified (${softwareSignature}), indicating transcoding or editing after capture.`
    );
  }
  if (hasC2paOrProvenance) {
    anomalies.push(
      'C2PA / Content Credentials container tokens detected in file headers (cryptographic signature chain requires external trust-list verification).'
    );
  }

  return {
    format: detectedFormat,
    mimeType,
    fileSizeBytes: buffer.length,
    sha256,
    entropy,
    dimensions,
    hasExif,
    hasC2paOrProvenance,
    cameraMakeModel,
    softwareSignature,
    aiGeneratorMarkers,
    rawTags,
    anomalies,
  };
}
