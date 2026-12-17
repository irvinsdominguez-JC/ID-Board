import {
  CustomCard,
  CustomPinNote,
  ImageAnnotationItem,
  ImageMarkupState,
  StoredImageBlob,
} from '../types/storyboard';

const SUPPORTED_RASTER_MIME_TYPES: Record<string, string> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/webp': 'image/webp',
};

const REQUEST_TIMEOUT_MS = 60000;
export const MAX_SOURCE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB raw fits safely under 15 MB JSON limit

interface ServerImageResponse {
  images?: Array<{
    mimeType?: string;
    data?: string;
  }>;
  error?: string;
}

interface ServerSteerResponse {
  title?: string;
  body?: string;
  error?: string;
}

export interface SourceImageInput {
  mimeType: string;
  data: string;
}

export class GeminiImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiImageError';
  }
}

export function getExtensionForMimeType(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

export function normalizeSupportedImageMimeType(rawMime: string): string | null {
  const cleaned = rawMime.toLowerCase().trim();
  return SUPPORTED_RASTER_MIME_TYPES[cleaned] ?? null;
}

export function hasActiveImageMarkup(markup?: ImageMarkupState | null): boolean {
  if (!markup) return false;
  return markup.annotations.length > 0 || markup.instruction.trim().length > 0;
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(1, Math.max(0, val));
}

function pct(val: number): number {
  return Math.round(clamp01(val) * 100);
}

export function describeNormalizedRegion(cx: number, cy: number): string {
  const x = clamp01(cx);
  const y = clamp01(cy);
  const vertical = y < 0.33 ? 'top' : y > 0.67 ? 'bottom' : 'middle';
  const horizontal = x < 0.33 ? 'left' : x > 0.67 ? 'right' : 'center';
  if (vertical === 'middle' && horizontal === 'center') return 'center';
  return `${vertical}-${horizontal}`;
}

export function getAnnotationBounds(item: ImageAnnotationItem): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
} {
  if (item.tool === 'box' && item.box) {
    const minX = clamp01(item.box.x);
    const minY = clamp01(item.box.y);
    const maxX = clamp01(item.box.x + item.box.width);
    const maxY = clamp01(item.box.y + item.box.height);
    return {
      minX,
      minY,
      maxX,
      maxY,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
    };
  }

  const pts = item.points ?? [];
  if (pts.length === 0) {
    return { minX: 0.5, minY: 0.5, maxX: 0.5, maxY: 0.5, centerX: 0.5, centerY: 0.5 };
  }
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const pt of pts) {
    const px = clamp01(pt.x);
    const py = clamp01(pt.y);
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

export function buildMarkupSummaryForAI(
  annotations: ImageAnnotationItem[],
  instruction?: string
): string {
  const lines: string[] = [];
  const trimmedInstruction = (instruction ?? '').trim();

  if (trimmedInstruction) {
    lines.push(`Overall Image Markup Request: ${trimmedInstruction}`);
  }

  if (annotations.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('Spatial Image Annotations (mapped to Image 2 numbered markers):');
    annotations.forEach((ann, idx) => {
      const markerNum = idx + 1;
      const bounds = getAnnotationBounds(ann);
      const region = describeNormalizedRegion(bounds.centerX, bounds.centerY);
      const coordsDesc = `x ${pct(bounds.minX)}%-${pct(bounds.maxX)}%, y ${pct(bounds.minY)}%-${pct(bounds.maxY)}% (${region})`;
      const noteText = (ann.note ?? '').trim();

      if (ann.tool === 'box') {
        lines.push(
          `#${markerNum} Box region [${coordsDesc}]${
            noteText
              ? `: ${noteText}`
              : ': Target bounding box indicating the exact area to edit.'
          }`
        );
      } else if (ann.tool === 'highlight') {
        lines.push(
          `#${markerNum} Highlighted region [${coordsDesc}]${
            noteText
              ? `: ${noteText}`
              : ': Highlighted area of emphasis/modification.'
          }`
        );
      } else {
        lines.push(
          `#${markerNum} Drawn freehand sketch/guide [${coordsDesc}]${
            noteText
              ? `: ${noteText}`
              : ': Sketched path indicating where to add, reshape, or modify visual elements.'
          }`
        );
      }
    });
  }

  return lines.join('\n');
}

function appendMarkupPromptSection(sections: string[], markup?: ImageMarkupState | null): void {
  if (!hasActiveImageMarkup(markup) || !markup) return;

  const hasVisualMarks = markup.annotations.length > 0;
  sections.push('');
  sections.push('Visual Image Markup & Spatial Guide:');
  if (hasVisualMarks) {
    sections.push(
      'Two images are attached: Image 1 is the clean original reference image to edit and preserve. Image 2 overlays the user’s visual annotations on top of Image 1 (drawn freehand lines = sketched shapes/guides, translucent strokes = highlighted areas, numbered boxes = exact target regions).'
    );
  } else {
    sections.push('Apply the user’s image markup instruction below to the supplied reference image.');
  }

  const summary = buildMarkupSummaryForAI(markup.annotations, markup.instruction);
  if (summary) {
    sections.push(summary);
  }

  if (hasVisualMarks) {
    sections.push(
      'CRITICAL OUTPUT RULE: Apply the requested changes specifically at the marked locations in Image 1 and preserve everything outside those areas. Do NOT draw, keep, or render any colored annotation boxes, highlight strokes, drawn guide lines, or #1/#2 number badges in the final generated image.'
    );
  }
}

/**
 * Builds an isolated 2D concept image prompt from ONLY a single custom card's
 * saved title, saved body, and its own non-empty pinned notes.
 */
export function buildCardImagePrompt(
  card: Pick<CustomCard, 'id' | 'title' | 'body'>,
  pinsForCard: CustomPinNote[]
): string {
  const nonEmptyPins = pinsForCard
    .filter((pin) => pin.cardId === card.id && pin.text.trim().length > 0)
    .map((pin) => pin.text.trim());

  const sections: string[] = [
    'Create a 2D concept illustration for this single storyboard card.',
    '',
    'Card Title:',
    card.title.trim() || 'Untitled card',
    '',
    'Card Description:',
    card.body.trim() || '(No body text provided)',
  ];

  if (nonEmptyPins.length > 0) {
    sections.push('');
    sections.push('Visual Direction (Pinned Notes on This Card):');
    nonEmptyPins.forEach((note, idx) => {
      sections.push(`${idx + 1}. ${note}`);
    });
  }

  return sections.join('\n');
}

/**
 * Builds an isolated image-edit prompt from ONLY this single card's saved title,
 * saved body, its own non-empty pinned notes, and optional image markup on that image.
 */
export function buildCardImageEditPrompt(
  card: Pick<CustomCard, 'id' | 'title' | 'body'>,
  pinsForCard: CustomPinNote[],
  markup?: ImageMarkupState | null
): string {
  const nonEmptyPins = pinsForCard
    .filter((pin) => pin.cardId === card.id && pin.text.trim().length > 0)
    .map((pin) => pin.text.trim());

  const hasMarkup = hasActiveImageMarkup(markup);

  const sections: string[] = [
    hasMarkup
      ? 'Edit the supplied reference image by applying the user’s visual image markup and any changes described in this card and its pinned notes.'
      : 'Edit the supplied reference image by applying only the changes described in this card and its pinned notes.',
    'Retain the existing subject, pose, framing, composition, style, and all other details unless this card, its pinned notes, or the image markup explicitly ask to change them.',
    '',
    'Card Title:',
    card.title.trim() || 'Untitled card',
    '',
    'Card Description & Requested Changes:',
    card.body.trim() || '(No body text provided)',
  ];

  if (nonEmptyPins.length > 0) {
    sections.push('');
    sections.push('Visual Direction (Pinned Notes on This Card):');
    nonEmptyPins.forEach((note, idx) => {
      sections.push(`${idx + 1}. ${note}`);
    });
  }

  appendMarkupPromptSection(sections, markup);

  return sections.join('\n');
}

export function buildSteeredImageEditPrompt(
  steerPrompt: string,
  revisedTitle: string,
  revisedBody: string,
  pinsForParentCard: CustomPinNote[],
  markup?: ImageMarkupState | null
): string {
  const nonEmptyPins = pinsForParentCard
    .map((pin) => pin.text.trim())
    .filter((text) => text.length > 0);

  const sections: string[] = [
    'Edit the provided concept image for this storyboard card according to the user steering instruction below. Keep the core subject, character, and composition intact except for the requested change.',
    '',
    'Steering Instruction (Primary Change):',
    steerPrompt.trim(),
    '',
    'Updated Card Title:',
    revisedTitle.trim() || 'Branched card',
    '',
    'Updated Card Description:',
    revisedBody.trim() || '(No description)',
  ];

  if (nonEmptyPins.length > 0) {
    sections.push('');
    sections.push('Existing Visual Notes on Parent Card:');
    nonEmptyPins.forEach((note, idx) => {
      sections.push(`${idx + 1}. ${note}`);
    });
  }

  appendMarkupPromptSection(sections, markup);

  return sections.join('\n');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new GeminiImageError('Could not load reference image dimensions for markup.'));
      }
    };
    img.onerror = () => {
      reject(new GeminiImageError('Could not read reference image to render markup overlay.'));
    };
    img.src = src;
  });
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: string,
  scaleFactor: number
): void {
  const radius = Math.max(12, Math.round(13 * scaleFactor));
  const clampedX = Math.max(radius + 4, Math.min(ctx.canvas.width - radius - 4, x));
  const clampedY = Math.max(radius + 4, Math.min(ctx.canvas.height - radius - 4, y));

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0B0E14';
  ctx.beginPath();
  ctx.arc(clampedX, clampedY, radius + 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(clampedX, clampedY, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0B0E14';
  ctx.font = `700 ${Math.max(11, Math.round(12 * scaleFactor))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, clampedX, clampedY + 0.5);
  ctx.restore();
}

/**
 * Composites user draw, highlight, and box annotations on top of a copy of the clean image
 * so Gemini can visually see the exact spatial location of every stroke and box.
 */
export async function renderAnnotatedImageToSourceInput(
  imageUrl: string,
  annotations: ImageAnnotationItem[]
): Promise<SourceImageInput> {
  const img = await loadImageElement(imageUrl);
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new GeminiImageError('Browser canvas is unavailable to render image markup.');
  }

  ctx.drawImage(img, 0, 0, width, height);

  const minDim = Math.min(width, height);
  const badgeScale = Math.max(0.85, Math.min(1.6, minDim / 640));

  annotations.forEach((ann, idx) => {
    const markerLabel = `${idx + 1}`;
    const color = ann.color || '#38BDF8';

    if (ann.tool === 'box' && ann.box) {
      const bx = clamp01(ann.box.x) * width;
      const by = clamp01(ann.box.y) * height;
      const bw = Math.max(2, clamp01(ann.box.width) * width);
      const bh = Math.max(2, clamp01(ann.box.height) * height);
      const strokeW = Math.max(3, minDim * 0.006);

      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = color;
      ctx.fillRect(bx, by, bw, bh);

      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#0B0E14';
      ctx.lineWidth = strokeW + 3;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeW;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();

      drawBadge(ctx, bx, by, markerLabel, color, badgeScale);
      return;
    }

    const pts = ann.points ?? [];
    if (pts.length === 0) return;

    const firstX = clamp01(pts[0].x) * width;
    const firstY = clamp01(pts[0].y) * height;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawPath = () => {
      ctx.beginPath();
      ctx.moveTo(firstX, firstY);
      if (pts.length === 1) {
        ctx.lineTo(firstX + 0.5, firstY + 0.5);
      } else {
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(clamp01(pts[i].x) * width, clamp01(pts[i].y) * height);
        }
      }
      ctx.stroke();
    };

    if (ann.tool === 'highlight') {
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(18, minDim * 0.044);
      drawPath();
    } else {
      const drawW = Math.max(4, minDim * 0.0085);
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#0B0E14';
      ctx.lineWidth = drawW + 3;
      drawPath();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = drawW;
      drawPath();
    }
    ctx.restore();

    drawBadge(ctx, firstX, firstY, markerLabel, color, badgeScale);
  });

  const renderedBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(
      (b) => {
        if (b) {
          resolve(b);
          return;
        }
        canvas.toBlob((pngFallback) => resolve(pngFallback), 'image/png');
      },
      'image/jpeg',
      0.88
    );
  });

  if (!renderedBlob) {
    throw new GeminiImageError('Failed to encode annotated image guide.');
  }

  return validateAndEncodeReferenceBlob(renderedBlob, renderedBlob.type || 'image/jpeg');
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return window.btoa(binary);
}

/**
 * Validates a saved reference Blob and encodes its raw bytes once with its actual
 * supported raster MIME type. Never emits blob: or data: URLs.
 */
export async function validateAndEncodeReferenceBlob(
  blob: unknown,
  fallbackMimeType?: string
): Promise<SourceImageInput> {
  if (!(blob instanceof Blob)) {
    throw new GeminiImageError(
      'Saved reference image is missing or unreadable. Choose Start fresh to generate a new image.'
    );
  }

  if (!Number.isFinite(blob.size) || blob.size <= 0) {
    throw new GeminiImageError(
      'Saved reference image is empty or unreadable. Choose Start fresh to generate a new image.'
    );
  }

  if (blob.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new GeminiImageError(
      'Saved reference image exceeds the 10 MB upload limit. Choose Start fresh to generate a new image.'
    );
  }

  const rawBlobMime = (blob.type || '').toLowerCase().trim();
  const rawFallbackMime = (fallbackMimeType || '').toLowerCase().trim();
  const effectiveRawMime = rawBlobMime || rawFallbackMime;
  const normalizedMime = normalizeSupportedImageMimeType(effectiveRawMime);

  if (!normalizedMime) {
    throw new GeminiImageError(
      `Saved reference image format (${effectiveRawMime || 'unknown'}) is not supported. Supported formats are PNG, JPEG, and WebP. Choose Start fresh to generate a new image.`
    );
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await blob.arrayBuffer();
  } catch {
    throw new GeminiImageError(
      'Saved reference image bytes could not be read. Choose Start fresh to generate a new image.'
    );
  }

  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new GeminiImageError(
      'Saved reference image is empty or unreadable. Choose Start fresh to generate a new image.'
    );
  }

  if (bytes.byteLength > MAX_SOURCE_IMAGE_BYTES) {
    throw new GeminiImageError(
      'Saved reference image exceeds the 10 MB upload limit. Choose Start fresh to generate a new image.'
    );
  }

  const base64Data = encodeBytesToBase64(bytes);
  if (!base64Data || base64Data.startsWith('data:') || base64Data.startsWith('blob:')) {
    throw new GeminiImageError(
      'Saved reference image could not be encoded. Choose Start fresh to generate a new image.'
    );
  }

  return {
    mimeType: normalizedMime,
    data: base64Data,
  };
}

export async function blobToSourceImage(blob: Blob): Promise<SourceImageInput> {
  return validateAndEncodeReferenceBlob(blob, blob.type || 'image/png');
}

function decodeBase64ToBlob(base64Data: string, mimeType: string): Blob | null {
  try {
    const cleaned = base64Data.replace(/\s+/g, '');
    if (!cleaned) return null;
    const binary = window.atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    if (bytes.byteLength === 0) return null;
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

export async function steerGeminiCard(params: {
  title: string;
  body: string;
  pins: string[];
  steerPrompt: string;
  imageMarkupSummary?: string;
}): Promise<{ title: string; body: string }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await window.fetch('/api/gemini/steer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GeminiImageError('Steering request timed out. Try again.');
    }
    throw new GeminiImageError(
      'Network error contacting the steering service. Check your connection and try again.'
    );
  }

  window.clearTimeout(timeoutId);

  let parsed: ServerSteerResponse | null = null;
  try {
    parsed = (await response.json()) as ServerSteerResponse;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    throw new GeminiImageError(
      parsed?.error || `Steering request failed with HTTP ${response.status}.`
    );
  }

  if (!parsed || typeof parsed.title !== 'string' || typeof parsed.body !== 'string') {
    throw new GeminiImageError('Steering service returned an unreadable response.');
  }

  return {
    title: parsed.title.trim() || params.title || 'Branched card',
    body: parsed.body.trim(),
  };
}

export async function generateGeminiCardImage(
  prompt: string,
  sourceImage?: SourceImageInput | null,
  annotationImage?: SourceImageInput | null
): Promise<StoredImageBlob[]> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const payload: {
    prompt: string;
    sourceImage?: SourceImageInput;
    annotationImage?: SourceImageInput;
  } = { prompt };

  if (sourceImage) {
    payload.sourceImage = sourceImage;
    if (annotationImage) {
      payload.annotationImage = annotationImage;
    }
  }

  let response: Response;
  try {
    response = await window.fetch('/api/gemini/image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GeminiImageError('Request timed out before an image was returned.');
    }
    throw new GeminiImageError(
      'Network error contacting the image service. Check your connection and try again.'
    );
  }

  window.clearTimeout(timeoutId);

  let parsed: ServerImageResponse | null = null;
  try {
    parsed = (await response.json()) as ServerImageResponse;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    if (response.status === 413) {
      throw new GeminiImageError(
        'Reference image is too large for the image service. Choose Start fresh to generate a new image.'
      );
    }
    throw new GeminiImageError(
      parsed?.error || `Image request failed with HTTP ${response.status}.`
    );
  }

  if (!parsed || !Array.isArray(parsed.images)) {
    throw new GeminiImageError('Image service returned an unreadable response.');
  }

  const collected: StoredImageBlob[] = [];
  for (const item of parsed.images) {
    if (!item || typeof item.data !== 'string') continue;
    const rawMime = (item.mimeType ?? '').toLowerCase().trim();
    const normalizedMime = SUPPORTED_RASTER_MIME_TYPES[rawMime];
    if (!normalizedMime) continue;

    const blob = decodeBase64ToBlob(item.data, normalizedMime);
    if (blob) {
      collected.push({ mimeType: normalizedMime, blob });
    }
  }

  if (collected.length === 0) {
    throw new GeminiImageError(
      'No usable image output was returned. Adjust the card text or pins and try again.'
    );
  }

  return collected;
}
