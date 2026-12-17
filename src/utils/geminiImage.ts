import { CustomCard, CustomPinNote, StoredImageBlob } from '../types/storyboard';

export const GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
export const GEMINI_IMAGE_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`;

const SUPPORTED_RASTER_MIME_TYPES: Record<string, string> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/webp': 'image/webp',
};

const REQUEST_TIMEOUT_MS = 45000;

interface GeminiInlineData {
  mimeType?: string;
  mime_type?: string;
  data?: string;
}

interface GeminiPart {
  thought?: boolean;
  text?: string;
  inlineData?: GeminiInlineData;
  inline_data?: GeminiInlineData;
}

interface GeminiCandidate {
  finishReason?: string;
  content?: {
    parts?: GeminiPart[];
  };
}

interface GeminiGenerateContentResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    code?: number;
    status?: string;
    message?: string;
  };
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

function sanitizeMessage(message: string, apiKey: string): string {
  if (!apiKey) return message;
  return message.split(apiKey).join('[redacted]');
}

function mapHttpErrorToMessage(
  status: number,
  body: GeminiGenerateContentResponse | null,
  apiKey: string
): string {
  const apiStatus = (body?.error?.status ?? '').toUpperCase();
  const apiMsg = sanitizeMessage(body?.error?.message ?? '', apiKey);
  const lowerMsg = apiMsg.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    apiStatus === 'UNAUTHENTICATED' ||
    apiStatus === 'PERMISSION_DENIED' ||
    lowerMsg.includes('api key not valid') ||
    lowerMsg.includes('api_key_invalid') ||
    lowerMsg.includes('invalid api key')
  ) {
    return 'Gemini API key was rejected. Check or replace your key in Settings.';
  }

  if (
    status === 429 ||
    status === 402 ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    lowerMsg.includes('quota') ||
    lowerMsg.includes('billing') ||
    lowerMsg.includes('rate limit')
  ) {
    return 'Gemini API quota or billing limit reached. Check your Google AI Studio billing and limits.';
  }

  if (status >= 500) {
    return 'Gemini image service encountered a temporary server error. Try again shortly.';
  }

  if (apiMsg) {
    return `Gemini request failed (${status}): ${apiMsg}`;
  }

  return `Gemini request failed with HTTP ${status}.`;
}

export async function generateGeminiCardImage(
  prompt: string,
  apiKey: string
): Promise<StoredImageBlob[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiImageError('Add a Gemini API key in Settings before running an image.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await window.fetch(GEMINI_IMAGE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            imageSize: '1K',
          },
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GeminiImageError('Request timed out before Gemini returned an image.');
    }
    throw new GeminiImageError(
      'Network error contacting Google Gemini API. Check your connection and try again.'
    );
  }

  window.clearTimeout(timeoutId);

  let parsed: GeminiGenerateContentResponse | null = null;
  try {
    parsed = (await response.json()) as GeminiGenerateContentResponse;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    throw new GeminiImageError(mapHttpErrorToMessage(response.status, parsed, trimmedKey));
  }

  if (!parsed) {
    throw new GeminiImageError('Gemini returned an unreadable response.');
  }

  if (parsed.error) {
    throw new GeminiImageError(mapHttpErrorToMessage(response.status, parsed, trimmedKey));
  }

  const candidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
  const collected: StoredImageBlob[] = [];

  for (const candidate of candidates) {
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content!.parts! : [];
    for (const part of parts) {
      if (!part || part.thought === true) {
        continue;
      }

      const inline = part.inlineData ?? part.inline_data;
      if (!inline || typeof inline.data !== 'string') {
        continue;
      }

      const rawMime = (inline.mimeType ?? inline.mime_type ?? '').toLowerCase().trim();
      const normalizedMime = SUPPORTED_RASTER_MIME_TYPES[rawMime];
      if (!normalizedMime) {
        continue;
      }

      const blob = decodeBase64ToBlob(inline.data, normalizedMime);
      if (blob) {
        collected.push({ mimeType: normalizedMime, blob });
      }
    }
  }

  if (collected.length === 0) {
    const blockReason = parsed.promptFeedback?.blockReason;
    const finishReasons = candidates
      .map((c) => c.finishReason ?? '')
      .filter(Boolean)
      .join(', ');

    if (
      blockReason ||
      /SAFETY|PROHIBITED|BLOCKLIST|RECITATION/i.test(finishReasons)
    ) {
      throw new GeminiImageError(
        'Image generation was blocked by Gemini safety filters. Adjust the card text or pins and try again.'
      );
    }

    throw new GeminiImageError(
      'Gemini returned no usable image output. Adjust the card text or pins and try again.'
    );
  }

  return collected;
}
