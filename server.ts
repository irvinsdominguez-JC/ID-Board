import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
const GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';

const SUPPORTED_RASTER_MIME_TYPES: Record<string, string> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/webp': 'image/webp',
};

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function mapGeminiError(err: unknown, context: 'image' | 'steer'): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('billing') ||
    lower.includes('rate limit') ||
    lower.includes('429')
  ) {
    return {
      status: 429,
      message:
        'Gemini API quota or billing limit reached. Check your key in Settings > Secrets.',
    };
  }

  if (lower.includes('safety') || lower.includes('prohibited') || lower.includes('blocked')) {
    return {
      status: 422,
      message:
        context === 'image'
          ? 'Image generation was blocked by Gemini safety filters. Adjust the prompt, card text, or pins and try again.'
          : 'Steering request was blocked by Gemini safety filters. Adjust your direction prompt and try again.',
    };
  }

  if (lower.includes('timeout') || lower.includes('abort') || lower.includes('econn')) {
    return {
      status: 504,
      message:
        context === 'image'
          ? 'Request timed out before Gemini returned an image.'
          : 'Request timed out before Gemini returned a steered card.',
    };
  }

  return {
    status: 502,
    message:
      context === 'image'
        ? 'Failed to generate concept image from Gemini. Try again shortly.'
        : 'Failed to steer card direction with Gemini. Try again shortly.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/gemini/steer', async (req: Request, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const steerPrompt =
      typeof req.body?.steerPrompt === 'string' ? req.body.steerPrompt.trim() : '';
    const imageMarkupSummary =
      typeof req.body?.imageMarkupSummary === 'string'
        ? req.body.imageMarkupSummary.trim().slice(0, 4000)
        : '';
    const rawPins: unknown[] = Array.isArray(req.body?.pins) ? req.body.pins : [];
    const pins: string[] = rawPins
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim())
      .slice(0, 20);

    if (!steerPrompt) {
      res.status(400).json({ error: 'A steering prompt is required.' });
      return;
    }

    if (steerPrompt.length > 4000) {
      res.status(400).json({ error: 'Steering prompt is too long.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const promptSections = [
      `Original Card Title:\n${title || 'Untitled card'}`,
      `Original Card Body:\n${body || '(No body text provided)'}`,
    ];
    if (pins.length > 0) {
      promptSections.push(
        `Pinned Notes on Original Card:\n${pins.map((p, idx) => `${idx + 1}. ${p}`).join('\n')}`
      );
    }
    if (imageMarkupSummary) {
      promptSections.push(`Visual Markup on Original Image:\n${imageMarkupSummary}`);
    }
    promptSections.push(`User Steering Direction:\n${steerPrompt}`);

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        system_instruction:
          'You revise a single storyboard card into a new branched card that follows the user steering direction. Preserve the card’s core subject and useful details while applying the requested change cleanly and concisely. Return JSON with "title" (concise card title, max ~70 chars) and "body" (clear multiline card description reflecting the updated direction). Do not include markdown fences or commentary outside JSON.',
        input: promptSections.join('\n\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Concise title for the branched storyboard card.',
              },
              body: {
                type: 'string',
                description: 'Updated multiline body reflecting the user steering direction.',
              },
            },
            required: ['title', 'body'],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() ?? '';
      let parsed: { title?: unknown; body?: unknown } | null = null;
      try {
        parsed = JSON.parse(rawText) as { title?: unknown; body?: unknown };
      } catch {
        parsed = null;
      }

      const nextTitle =
        typeof parsed?.title === 'string' && parsed.title.trim().length > 0
          ? parsed.title.trim()
          : '';
      const nextBody = typeof parsed?.body === 'string' ? parsed.body.trim() : '';

      if (!nextTitle && !nextBody) {
        res.status(422).json({
          error: 'Gemini returned an unusable card revision. Try rephrasing your direction.',
        });
        return;
      }

      res.json({
        title: nextTitle || title || 'Branched card',
        body: nextBody || body,
      });
    } catch (err) {
      const mapped = mapGeminiError(err, 'steer');
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/gemini/image', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'A card prompt is required to generate an image.' });
      return;
    }

    if (prompt.length > 20000) {
      res.status(400).json({ error: 'Prompt is too long.' });
      return;
    }

    const parseImagePayload = (
      raw: unknown,
      errorMessage: string
    ): { mimeType: string; data: string } | null => {
      if (!raw || typeof raw !== 'object') return null;
      const obj = raw as { mimeType?: unknown; data?: unknown };
      const rawMime = typeof obj.mimeType === 'string' ? obj.mimeType.toLowerCase().trim() : '';
      const normalizedMime = SUPPORTED_RASTER_MIME_TYPES[rawMime];
      const base64Data = typeof obj.data === 'string' ? obj.data.replace(/\s+/g, '') : '';
      if (!normalizedMime || !base64Data) {
        throw new Error(errorMessage);
      }
      return { mimeType: normalizedMime, data: base64Data };
    };

    let validSourceImage: { mimeType: string; data: string } | null = null;
    let validAnnotationImage: { mimeType: string; data: string } | null = null;

    try {
      if (req.body?.sourceImage !== undefined && req.body?.sourceImage !== null) {
        validSourceImage = parseImagePayload(
          req.body.sourceImage,
          'Invalid source image format for editing.'
        );
      }
      if (req.body?.annotationImage !== undefined && req.body?.annotationImage !== null) {
        validAnnotationImage = parseImagePayload(
          req.body.annotationImage,
          'Invalid annotated markup image format for editing.'
        );
      }
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid image input format for editing.',
      });
      return;
    }

    if (validAnnotationImage && !validSourceImage) {
      res.status(400).json({
        error: 'A clean source image is required when sending an annotated markup guide.',
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const input = validSourceImage
        ? [
            {
              type: 'image' as const,
              mime_type: validSourceImage.mimeType,
              data: validSourceImage.data,
            },
            ...(validAnnotationImage
              ? [
                  {
                    type: 'image' as const,
                    mime_type: validAnnotationImage.mimeType,
                    data: validAnnotationImage.data,
                  },
                ]
              : []),
            {
              type: 'text' as const,
              text: prompt,
            },
          ]
        : prompt;

      const interaction = await ai.interactions.create({
        model: GEMINI_IMAGE_MODEL,
        input,
        response_format: {
          type: 'image',
        },
        store: false,
      });

      const images: Array<{ mimeType: string; data: string }> = [];

      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              const rawMime = (block.mime_type || 'image/png').toLowerCase().trim();
              const normalizedMime = SUPPORTED_RASTER_MIME_TYPES[rawMime];
              if (normalizedMime) {
                images.push({ mimeType: normalizedMime, data: block.data });
              }
            }
          }
        }
      }

      if (images.length === 0 && interaction.output_image?.data) {
        const rawMime = (interaction.output_image.mime_type || 'image/png').toLowerCase().trim();
        const normalizedMime = SUPPORTED_RASTER_MIME_TYPES[rawMime];
        if (normalizedMime) {
          images.push({ mimeType: normalizedMime, data: interaction.output_image.data });
        }
      }

      if (images.length === 0) {
        res.status(422).json({
          error:
            'Gemini returned no usable image output. Adjust the card text or pins and try again.',
        });
        return;
      }

      res.json({ images });
    } catch (err) {
      const mapped = mapGeminiError(err, 'image');
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const distDir = path.resolve(import.meta.dirname, 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distDir));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Storyboard server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Storyboard server:', err);
  process.exit(1);
});
