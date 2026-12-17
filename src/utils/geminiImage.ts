import { CustomCard, CustomPinNote, StoredImageBlob } from '../types/storyboard';

const SUPPORTED_RASTER_MIME_TYPES: Record<string, string> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/webp': 'image/webp',
};

const REQUEST_TIMEOUT_MS = 60000;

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

export function buildSteeredImageEditPrompt(
  steerPrompt: string,
  revisedTitle: string,
  revisedBody: string,
  pinsForParentCard: CustomPinNote[]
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

  return sections.join('\n');
}

export async function blobToSourceImage(blob: Blob): Promise<SourceImageInput> {
  const normalizedMime = SUPPORTED_RASTER_MIME_TYPES[blob.type.toLowerCase().trim()] ?? 'image/png';
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return {
    mimeType: normalizedMime,
    data: window.btoa(binary),
  };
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
  sourceImage?: SourceImageInput | null
): Promise<StoredImageBlob[]> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await window.fetch('/api/gemini/image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(sourceImage ? { prompt, sourceImage } : { prompt }),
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
