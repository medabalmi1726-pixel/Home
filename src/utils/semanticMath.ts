export type SearchItemKind = 'grocery' | 'chore' | 'expense' | 'announcement' | 'chat' | 'recipe';

export interface SearchableItemPayload {
  id: string;
  kind: SearchItemKind;
  title: string;
  text: string;
}

export interface SmartSearchMediaPayload {
  mimeType: string;
  data: string; // raw base64 without data: prefix
}

export interface RankedSearchMatch {
  id: string;
  kind: SearchItemKind;
  score: number;
  percentMatch: number;
}

export const ALLOWED_SEARCH_KINDS: readonly SearchItemKind[] = [
  'grocery',
  'chore',
  'expense',
  'announcement',
  'chat',
  'recipe',
];

export const ALLOWED_MEDIA_MIME_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
];

export const SMART_SEARCH_LIMITS = {
  MAX_QUERY_CHARS: 500,
  MAX_ITEMS: 120,
  MAX_ITEM_TITLE_CHARS: 140,
  MAX_ITEM_TEXT_CHARS: 420,
  MAX_MEDIA_BASE64_CHARS: 5_600_000, // ~4.2 MB binary cap
} as const;

/**
 * Pure cosine similarity between two equal-length embedding vectors.
 * Returns a value in [-1, 1], or 0 for empty/zero-norm vectors.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Maps cosine similarity into an intuitive 0-100 match percentage for UI display.
 */
export function similarityToPercent(score: number): number {
  if (!Number.isFinite(score)) return 0;
  const clamped = Math.max(0, Math.min(1, score));
  return Math.round(clamped * 100);
}

/**
 * Ranks candidate items against a query vector by descending cosine similarity.
 */
export function rankByCosineSimilarity(
  queryVector: readonly number[],
  candidates: readonly { id: string; kind: SearchItemKind; vector: readonly number[] }[],
  options: { excludeId?: string; minScore?: number; topK?: number } = {}
): RankedSearchMatch[] {
  const minScore = options.minScore ?? -1;
  const topK = options.topK ?? 20;

  return candidates
    .filter((c) => !options.excludeId || c.id !== options.excludeId)
    .map((c) => {
      const score = cosineSimilarity(queryVector, c.vector);
      return {
        id: c.id,
        kind: c.kind,
        score: Number(score.toFixed(4)),
        percentMatch: similarityToPercent(score),
      };
    })
    .filter((m) => m.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Validates an external URL (e.g. Google Maps place URI) to ensure only safe http/https schemes.
 */
export function isSafeExternalUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Strict validator for POST /api/smart-search request payloads.
 */
export function validateSmartSearchRequest(body: unknown):
  | {
      ok: true;
      data: {
        queryText: string;
        media: SmartSearchMediaPayload | null;
        items: SearchableItemPayload[];
        excludeId?: string;
      };
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const rawQuery = typeof record.queryText === 'string' ? record.queryText.trim() : '';
  if (rawQuery.length > SMART_SEARCH_LIMITS.MAX_QUERY_CHARS) {
    return {
      ok: false,
      error: `Search query must be ${SMART_SEARCH_LIMITS.MAX_QUERY_CHARS} characters or less.`,
    };
  }

  let media: SmartSearchMediaPayload | null = null;
  if (record.media !== undefined && record.media !== null) {
    if (typeof record.media !== 'object') {
      return { ok: false, error: 'Invalid media attachment payload.' };
    }
    const m = record.media as Record<string, unknown>;
    const mimeType = typeof m.mimeType === 'string' ? m.mimeType.trim().toLowerCase() : '';
    const data = typeof m.data === 'string' ? m.data.trim() : '';

    if (!ALLOWED_MEDIA_MIME_TYPES.includes(mimeType)) {
      return {
        ok: false,
        error: 'Unsupported file type. Upload a PNG, JPEG, WebP image or MP3, WAV, WebM, OGG audio clip.',
      };
    }
    if (!data || data.length > SMART_SEARCH_LIMITS.MAX_MEDIA_BASE64_CHARS) {
      return { ok: false, error: 'Attachment is empty or exceeds the 4 MB size limit.' };
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) {
      return { ok: false, error: 'Attachment data must be valid base64.' };
    }
    media = { mimeType, data };
  }

  if (!rawQuery && !media) {
    return { ok: false, error: 'Enter a search query or attach an image or audio clip.' };
  }

  if (!Array.isArray(record.items) || record.items.length === 0) {
    return { ok: false, error: 'No household items available to search.' };
  }
  if (record.items.length > SMART_SEARCH_LIMITS.MAX_ITEMS) {
    return { ok: false, error: `Too many items to rank (max ${SMART_SEARCH_LIMITS.MAX_ITEMS}).` };
  }

  const items: SearchableItemPayload[] = [];
  for (const raw of record.items) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Invalid household item entry.' };
    }
    const entry = raw as Record<string, unknown>;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const kind = typeof entry.kind === 'string' ? (entry.kind as SearchItemKind) : ('' as SearchItemKind);
    const title = typeof entry.title === 'string' ? entry.title.trim().slice(0, SMART_SEARCH_LIMITS.MAX_ITEM_TITLE_CHARS) : '';
    const text = typeof entry.text === 'string' ? entry.text.trim().slice(0, SMART_SEARCH_LIMITS.MAX_ITEM_TEXT_CHARS) : '';

    if (!id || id.length > 128 || !ALLOWED_SEARCH_KINDS.includes(kind) || !text) {
      return { ok: false, error: 'Each searchable item requires a valid id, kind, and text.' };
    }
    items.push({ id, kind, title, text });
  }

  const excludeId =
    typeof record.excludeId === 'string' && record.excludeId.trim().length > 0
      ? record.excludeId.trim().slice(0, 128)
      : undefined;

  return {
    ok: true,
    data: {
      queryText: rawQuery,
      media,
      items,
      excludeId,
    },
  };
}
