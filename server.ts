import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createSavedPlace,
  deleteSavedPlace,
  getOrCreateUser,
  getRecipeImage,
  listRecentSearchHistory,
  listSavedPlaces,
  recordSearchHistory,
  saveRecipeImage,
} from './src/db/householdRecords.ts';
import {
  rankByCosineSimilarity,
  validateSmartSearchRequest,
} from './src/utils/semanticMath.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOUSEHOLD_ID = 'family-home';
const EMBEDDING_MODEL = 'gemini-embedding-2';
const MAX_CACHE_ENTRIES = 500;

// In-memory LRU cache for household item text embeddings so repeat searches stay fast on low networks
const itemEmbeddingCache = new Map<string, number[]>();

function cacheKeyForText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function setCachedEmbedding(key: string, vector: number[]): void {
  if (itemEmbeddingCache.has(key)) {
    itemEmbeddingCache.delete(key);
  } else if (itemEmbeddingCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = itemEmbeddingCache.keys().next().value;
    if (oldestKey) itemEmbeddingCache.delete(oldestKey);
  }
  itemEmbeddingCache.set(key, vector);
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function embedWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const retryable = status === 429 || status >= 500;
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
    }
  }
  throw lastErr;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // =========================================================================
  // Cloud SQL (PostgreSQL + Drizzle) Authenticated Family Places & History
  // =========================================================================

  app.get('/api/saved-places', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      await getOrCreateUser(uid, email, name);
      const places = await listSavedPlaces(HOUSEHOLD_ID);
      res.json({ places });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to load saved places.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/saved-places', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const category = typeof body?.category === 'string' ? body.category.trim() : 'Store';
      const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 200) : '';
      const googlePlaceId =
        typeof body?.googlePlaceId === 'string' ? body.googlePlaceId.trim().slice(0, 128) : '';

      if (!name || name.length > 120) {
        res.status(400).json({ error: 'Enter a valid place name (1–120 characters).' });
        return;
      }

      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, displayName);

      const saved = await createSavedPlace({
        userId: dbUser.id,
        householdId: HOUSEHOLD_ID,
        name,
        category: category.slice(0, 48) || 'Store',
        notes,
        googlePlaceId,
      });

      res.status(201).json({
        place: {
          ...saved,
          addedByName: dbUser.displayName,
          addedByUid: dbUser.uid,
        },
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to save place.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/saved-places/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const placeId = Number(req.params.id);
      if (!Number.isInteger(placeId) || placeId <= 0) {
        res.status(400).json({ error: 'Invalid place ID.' });
        return;
      }
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const dbUser = await getOrCreateUser(uid, email);
      const removed = await deleteSavedPlace(placeId, HOUSEHOLD_ID, dbUser.id);
      if (!removed) {
        res.status(404).json({ error: 'Saved place not found or not owned by your account.' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to delete saved place.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/search-history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email);
      const history = await listRecentSearchHistory(HOUSEHOLD_ID, 8);
      res.json({ history });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to load search history.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/recipe-images', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const dataBase64 = typeof body?.data === 'string' ? body.data.trim() : '';

      const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
      if (!allowedMimes.has(mimeType)) {
        res.status(400).json({ error: 'Only PNG, JPEG, or WebP dish photos are supported.' });
        return;
      }

      if (
        !dataBase64 ||
        dataBase64.length > 2_200_000 ||
        !/^[A-Za-z0-9+/=]+$/.test(dataBase64)
      ) {
        res.status(400).json({ error: 'Dish photo must be valid image data under 1.5 MB.' });
        return;
      }

      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, displayName);

      const imageId = `img_${crypto.randomUUID().replace(/-/g, '')}`;
      await saveRecipeImage({
        id: imageId,
        userId: dbUser.id,
        householdId: HOUSEHOLD_ID,
        mimeType,
        dataBase64,
      });

      res.status(201).json({ imageUrl: `/api/recipe-images/${imageId}` });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to save dish photo.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/recipe-images/:id', async (req, res) => {
    try {
      const imageId = String(req.params.id ?? '').trim();
      if (!/^[a-zA-Z0-9_\-]{8,64}$/.test(imageId)) {
        res.status(400).json({ error: 'Invalid image ID.' });
        return;
      }
      const record = await getRecipeImage(imageId, HOUSEHOLD_ID);
      if (!record) {
        res.status(404).json({ error: 'Image not found.' });
        return;
      }
      const buffer = Buffer.from(record.dataBase64, 'base64');
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Unable to load dish photo.' });
    }
  });

  // =========================================================================
  // Server-Side Semantic & Multimodal Search (gemini-embedding-2)
  // =========================================================================

  app.post('/api/smart-search', async (req, res) => {
    if (req.header('x-hearth-client') !== '1') {
      res.status(403).json({ error: 'Missing required client header.' });
      return;
    }

    const parsed = validateSmartSearchRequest(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Smart Search requires a configured GEMINI_API_KEY in Settings > Secrets to compute embeddings.',
      });
      return;
    }

    const { queryText, media, items, excludeId } = parsed.data;

    try {
      const queryParts: Array<
        { text: string } | { inlineData: { data: string; mimeType: string } }
      > = [];
      if (queryText) {
        queryParts.push({ text: queryText });
      }
      if (media) {
        queryParts.push({
          inlineData: {
            data: media.data,
            mimeType: media.mimeType,
          },
        });
      }

      const queryEmbedResponse = await embedWithRetry(() =>
        ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents:
            queryParts.length === 1 && 'text' in queryParts[0]
              ? queryParts[0].text
              : { parts: queryParts },
        })
      );

      const queryVector = queryEmbedResponse.embeddings?.[0]?.values;
      if (!Array.isArray(queryVector) || queryVector.length === 0) {
        res.status(502).json({ error: 'Embedding service returned an empty query vector.' });
        return;
      }

      const uncachedTexts: { key: string; text: string }[] = [];
      const seenMissing = new Set<string>();
      for (const item of items) {
        const key = cacheKeyForText(item.text);
        if (!itemEmbeddingCache.has(key) && !seenMissing.has(key)) {
          seenMissing.add(key);
          uncachedTexts.push({ key, text: item.text });
        }
      }

      const BATCH_SIZE = 32;
      for (let i = 0; i < uncachedTexts.length; i += BATCH_SIZE) {
        const batch = uncachedTexts.slice(i, i + BATCH_SIZE);
        const batchResp = await embedWithRetry(() =>
          ai.models.embedContent({
            model: EMBEDDING_MODEL,
            contents: batch.map((b) => ({ parts: [{ text: b.text }] })),
          })
        );
        const vectors = batchResp.embeddings ?? [];
        for (let j = 0; j < batch.length; j++) {
          const vec = vectors[j]?.values;
          if (Array.isArray(vec) && vec.length > 0) {
            setCachedEmbedding(batch[j].key, vec);
          }
        }
      }

      const candidates: { id: string; kind: (typeof items)[number]['kind']; vector: number[] }[] = [];
      for (const item of items) {
        const vec = itemEmbeddingCache.get(cacheKeyForText(item.text));
        if (vec) {
          candidates.push({ id: item.id, kind: item.kind, vector: vec });
        }
      }

      const matches = rankByCosineSimilarity(queryVector, candidates, {
        excludeId,
        minScore: 0.25,
        topK: 24,
      });

      const queryModality = media && queryText ? 'multimodal' : media ? 'media' : 'text';

      // If caller sent a verified Firebase ID token, record search history in Cloud SQL
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice('Bearer '.length).trim();
        if (token) {
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            const dbUser = await getOrCreateUser(
              decoded.uid,
              decoded.email ?? '',
              typeof decoded.name === 'string' ? decoded.name : undefined
            );
            await recordSearchHistory({
              userId: dbUser.id,
              householdId: HOUSEHOLD_ID,
              queryText: (queryText || '[Media match]').slice(0, 200),
              modality: queryModality,
              matchCount: matches.length,
            });
          } catch {
            // Non-fatal: do not block search results if optional history logging fails
          }
        }
      }

      res.json({
        model: EMBEDDING_MODEL,
        queryModality,
        totalSearched: candidates.length,
        matches,
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 500;
      const rawMessage = err instanceof Error ? err.message : String(err);

      if (
        status === 403 ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('PERMISSION_DENIED')
      ) {
        res.status(403).json({
          error: 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Embedding rate limit reached. Wait a moment and try searching again.',
        });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'Unable to compute semantic matches right now. Please try again.',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Hearth Family Hub server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
