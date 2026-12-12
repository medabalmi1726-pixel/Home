import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckSquare,
  Clock,
  FileAudio,
  Image as ImageIcon,
  Layers,
  Loader2,
  Megaphone,
  MessageSquare,
  Receipt,
  Search,
  ShoppingBasket,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { auth, authFetch } from '../firebase';
import type {
  ActiveTab,
  ChatMessage,
  ChoreItem,
  FamilyRecipe,
  GroceryItem,
  HouseAnnouncement,
  HouseExpense,
} from '../types';
import { formatCurrency, formatRelativeTime } from '../utils/householdLogic';
import {
  ALLOWED_MEDIA_MIME_TYPES,
  type RankedSearchMatch,
  type SearchableItemPayload,
  type SearchItemKind,
  type SmartSearchMediaPayload,
} from '../utils/semanticMath';

interface SmartSearchViewProps {
  previewMode: boolean;
  groceries: GroceryItem[];
  chores: ChoreItem[];
  expenses: HouseExpense[];
  announcements: HouseAnnouncement[];
  messages: ChatMessage[];
  recipes: FamilyRecipe[];
  onNavigate: (tab: ActiveTab) => void;
}

interface SearchHistoryRow {
  id: number;
  queryText: string;
  modality: string;
  matchCount: number;
  memberName: string;
}

interface HydratedSearchItem extends SearchableItemPayload {
  subtitle: string;
  targetTab: ActiveTab;
}

interface AttachedFilePreview {
  name: string;
  mimeType: string;
  isImage: boolean;
  previewUrl: string;
  media: SmartSearchMediaPayload;
}

const KIND_META: Record<
  SearchItemKind,
  { label: string; tab: ActiveTab; icon: typeof ShoppingBasket }
> = {
  grocery: { label: 'Grocery', tab: 'groceries', icon: ShoppingBasket },
  chore: { label: 'Chore', tab: 'chores', icon: CheckSquare },
  expense: { label: 'Expense', tab: 'expenses', icon: Receipt },
  announcement: { label: 'Announcement', tab: 'announcements', icon: Megaphone },
  chat: { label: 'Family Chat', tab: 'chat', icon: MessageSquare },
  recipe: { label: 'Recipe', tab: 'recipes', icon: UtensilsCrossed },
};

const SCOPE_OPTIONS: { id: 'all' | SearchItemKind; label: string }[] = [
  { id: 'all', label: 'All household' },
  { id: 'grocery', label: 'Groceries' },
  { id: 'chore', label: 'Chores' },
  { id: 'expense', label: 'Expenses' },
  { id: 'announcement', label: 'Announcements' },
  { id: 'recipe', label: 'Recipes' },
  { id: 'chat', label: 'Family Chat' },
];

const EXAMPLE_QUERIES = [
  'Monthly utility & electricity bills',
  'Dairy, milk & breakfast groceries',
  'Kitchen & bathroom cleaning chores',
  'Upcoming visits & Sunday dinner plans',
];

function readFileAsBase64(file: File): Promise<{ dataUrl: string; base64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not read file contents.'));
        return;
      }
      resolve({ dataUrl, base64: dataUrl.slice(commaIdx + 1) });
    };
    reader.onerror = () => reject(new Error('Unable to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function SmartSearchView({
  previewMode,
  groceries,
  chores,
  expenses,
  announcements,
  messages,
  recipes,
  onNavigate,
}: SmartSearchViewProps) {
  const [queryText, setQueryText] = useState('');
  const [scope, setScope] = useState<'all' | SearchItemKind>('all');
  const [attachment, setAttachment] = useState<AttachedFilePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<RankedSearchMatch[] | null>(null);
  const [activePromptLabel, setActivePromptLabel] = useState<string | null>(null);
  const [searchedCount, setSearchedCount] = useState<number>(0);
  const [recentHistory, setRecentHistory] = useState<SearchHistoryRow[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (previewMode) return;
    let active = true;
    void authFetch('/api/search-history')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { history?: SearchHistoryRow[] } | null) => {
        if (active && data?.history) {
          setRecentHistory(data.history);
        }
      })
      .catch(() => {
        // Non-fatal if history is unavailable
      });
    return () => {
      active = false;
    };
  }, [previewMode]);

  const catalog = useMemo<HydratedSearchItem[]>(() => {
    const all: HydratedSearchItem[] = [];

    for (const g of groceries) {
      all.push({
        id: `grocery:${g.id}`,
        kind: 'grocery',
        title: g.name,
        subtitle: `${g.category} · ${g.quantity} · ${g.checked ? 'In cart' : 'Needed'} · Added by ${g.addedByName}`,
        text: `Grocery item: ${g.name}. Category: ${g.category}. Quantity: ${g.quantity}. ${g.notes ? `Notes: ${g.notes}.` : ''} Added by ${g.addedByName}.`,
        targetTab: 'groceries',
      });
    }

    for (const c of chores) {
      all.push({
        id: `chore:${c.id}`,
        kind: 'chore',
        title: c.title,
        subtitle: `${c.room} · ${c.dayOfWeek} · Assigned to ${c.assignedMemberName} · ${c.status === 'done' ? 'Done' : 'Open'}`,
        text: `Weekly chore: ${c.title}. Room: ${c.room}. Day: ${c.dayOfWeek}. Assigned to ${c.assignedMemberName}. ${c.notes ? `Notes: ${c.notes}.` : ''}`,
        targetTab: 'chores',
      });
    }

    for (const e of expenses) {
      const formatted = formatCurrency(e.amountCents);
      all.push({
        id: `expense:${e.id}`,
        kind: 'expense',
        title: e.description,
        subtitle: `${formatted} · ${e.category} · Paid by ${e.paidByName} · ${e.expenseDate}`,
        text: `Household expense: ${e.description}. Amount: ${formatted}. Category: ${e.category}. Paid by ${e.paidByName} on ${e.expenseDate}. ${e.notes ? `Notes: ${e.notes}.` : ''}`,
        targetTab: 'expenses',
      });
    }

    for (const a of announcements) {
      all.push({
        id: `announcement:${a.id}`,
        kind: 'announcement',
        title: a.title,
        subtitle: `${a.priority.charAt(0).toUpperCase() + a.priority.slice(1)} · Posted by ${a.authorName} · ${formatRelativeTime(a.createdAtMs)}`,
        text: `House announcement: ${a.title}. ${a.body} Priority: ${a.priority}. Author: ${a.authorName}.`,
        targetTab: 'announcements',
      });
    }

    for (const m of messages) {
      const sharedSnippet = m.sharedTitle ? ` (Shared ${m.sharedType}: ${m.sharedTitle})` : '';
      all.push({
        id: `chat:${m.id}`,
        kind: 'chat',
        title: m.text.length > 90 ? `${m.text.slice(0, 87)}...` : m.text,
        subtitle: `${m.senderName} · ${formatRelativeTime(m.createdAtMs)}${sharedSnippet}`,
        text: `Family chat message from ${m.senderName}: ${m.text}${sharedSnippet}`,
        targetTab: 'chat',
      });
    }

    for (const r of recipes) {
      all.push({
        id: `recipe:${r.id}`,
        kind: 'recipe',
        title: r.title,
        subtitle: `${r.mealCategory} · ${r.prepMinutes} min · ${r.servings} servings · By ${r.authorName}`,
        text: `Family recipe: ${r.title}. Category: ${r.mealCategory}. Ingredients: ${r.ingredientsText.replace(/\n/g, ', ')}. Steps: ${r.stepsText}`,
        targetTab: 'recipes',
      });
    }

    return all;
  }, [groceries, chores, expenses, announcements, messages, recipes]);

  const catalogById = useMemo(() => {
    const map: Record<string, HydratedSearchItem> = {};
    for (const item of catalog) {
      map[item.id] = item;
    }
    return map;
  }, [catalog]);

  const scopedItems = useMemo(
    () => (scope === 'all' ? catalog : catalog.filter((item) => item.kind === scope)),
    [catalog, scope]
  );

  const runSemanticSearch = async (opts: {
    text: string;
    media: SmartSearchMediaPayload | null;
    excludeId?: string;
    label: string;
    itemsOverride?: HydratedSearchItem[];
  }) => {
    const pool = opts.itemsOverride ?? scopedItems;
    if (pool.length === 0) {
      setError('There are no household items in this filter scope yet.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Hearth-Client': '1',
      };
      if (!previewMode && auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          headers.Authorization = `Bearer ${token}`;
        } catch {
          // Proceed without optional auth header
        }
      }

      const response = await fetch('/api/smart-search', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          queryText: opts.text,
          media: opts.media,
          excludeId: opts.excludeId,
          items: pool.slice(0, 120).map((item) => ({
            id: item.id,
            kind: item.kind,
            title: item.title,
            text: item.text,
          })),
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        matches?: RankedSearchMatch[];
        totalSearched?: number;
      };

      if (!response.ok) {
        setError(payload.error || 'Unable to run semantic search right now.');
        setMatches(null);
        return;
      }

      const ranked = payload.matches ?? [];
      setMatches(ranked);
      setSearchedCount(payload.totalSearched ?? pool.length);
      setActivePromptLabel(opts.label);
      if (opts.text) {
        setRecentHistory((prev) => [
          {
            id: Date.now(),
            queryText: opts.text.slice(0, 120),
            modality: opts.media ? 'multimodal' : 'text',
            matchCount: ranked.length,
            memberName: 'You',
          },
          ...prev.filter((h) => h.queryText !== opts.text).slice(0, 5),
        ]);
      }
    } catch {
      setError('Network error while connecting to the semantic search endpoint.');
      setMatches(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryText.trim();
    if (!trimmed && !attachment) {
      setError('Type a search phrase or attach a photo or audio clip to match.');
      return;
    }
    const label =
      trimmed && attachment
        ? `"${trimmed}" + ${attachment.name}`
        : attachment
          ? `Matched to ${attachment.name}`
          : `"${trimmed}"`;

    await runSemanticSearch({
      text: trimmed,
      media: attachment?.media ?? null,
      label,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    const mime = file.type.toLowerCase();
    if (!ALLOWED_MEDIA_MIME_TYPES.includes(mime)) {
      setError('Please select a PNG, JPEG, WebP image or an MP3, WAV, WebM, OGG audio clip.');
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Please choose a file under 4 MB.');
      e.target.value = '';
      return;
    }

    try {
      const { dataUrl, base64 } = await readFileAsBase64(file);
      setAttachment({
        name: file.name,
        mimeType: mime,
        isImage: mime.startsWith('image/'),
        previewUrl: dataUrl,
        media: {
          mimeType: mime,
          data: base64,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleFindSimilar = async (item: HydratedSearchItem) => {
    setScope('all');
    setQueryText(item.title);
    setAttachment(null);
    await runSemanticSearch({
      text: item.text,
      media: null,
      excludeId: item.id,
      label: `Similar to "${item.title}"`,
      itemsOverride: catalog,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Smart Search & Match
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Find related groceries, chores, rupee expenses, notices, and family messages by meaning,
            photo, or audio clip.
          </p>
        </div>
        <p className="text-xs font-mono tabular-nums text-slate-500">
          {catalog.length} household records indexed
        </p>
      </div>

      {/* Search & Multimodal Input Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <label htmlFor="smart-search-query" className="sr-only">
                Search household by meaning
              </label>
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="smart-search-query"
                type="text"
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Search by meaning, e.g. 'bills paid this month' or 'breakfast items'..."
                className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800 placeholder:text-slate-400"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,audio/webm,audio/ogg"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload photo or audio clip to match"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  attachment
                    ? 'bg-emerald-50 border-emerald-800 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Photo / Audio</span>
              </button>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{loading ? 'Matching...' : 'Search'}</span>
              </button>
            </div>
          </div>

          {/* Attached Multimodal Preview */}
          {attachment && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="flex items-center gap-3 min-w-0">
                {attachment.isImage ? (
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.name}
                    className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-md bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <FileAudio className="w-5 h-5 text-emerald-800" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{attachment.name}</p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    {attachment.isImage ? (
                      <ImageIcon className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <FileAudio className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>Multimodal match ready · {attachment.mimeType}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove uploaded file"
                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Scope Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Search scope">
              {SCOPE_OPTIONS.map((opt) => {
                const active = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(opt.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-emerald-900 text-white'
                        : 'bg-slate-50 text-slate-600 border border-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-700">
              {error}
            </p>
          )}
        </form>

        {/* Quick Example Prompts & Saved Recent Searches */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 mr-1">Try:</span>
            {EXAMPLE_QUERIES.map((example) => (
              <button
                key={example}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQueryText(example);
                  void runSemanticSearch({
                    text: example,
                    media: attachment?.media ?? null,
                    label: `"${example}"`,
                  });
                }}
                className="text-xs text-slate-600 hover:text-emerald-900 bg-slate-50 hover:bg-emerald-50 border border-slate-200 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>

          {recentHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-400 inline-flex items-center gap-1 mr-1">
                <Clock className="w-3 h-3" aria-hidden="true" />
                Recent:
              </span>
              {recentHistory.slice(0, 4).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setQueryText(h.queryText);
                    void runSemanticSearch({
                      text: h.queryText,
                      media: null,
                      label: `"${h.queryText}"`,
                    });
                  }}
                  className="text-xs text-slate-600 hover:text-emerald-900 underline underline-offset-2 cursor-pointer"
                >
                  {h.queryText}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Ranked Results or Browse-to-Match */}
      {matches !== null ? (
        <section
          aria-label="Semantic match results"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Top Matches for {activePromptLabel}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {matches.length} relevant {matches.length === 1 ? 'match' : 'matches'} across{' '}
                {searchedCount} items
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMatches(null);
                setActivePromptLabel(null);
                setQueryText('');
                setAttachment(null);
                setError(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Clear results
            </button>
          </div>

          {matches.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-800">No strong semantic matches found</p>
              <p className="text-xs text-slate-500 mt-1">
                Try broadening the search scope to &ldquo;All household&rdquo; or rephrasing your
                query.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {matches.map((match) => {
                const item = catalogById[match.id];
                if (!item) return null;
                const meta = KIND_META[item.kind];
                const Icon = meta.icon;

                return (
                  <li
                    key={match.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-emerald-900 flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">{meta.label}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-900">
                            {match.percentMatch}% match
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 mt-0.5 break-words">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 sm:pl-4">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleFindSimilar(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Find similar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetTab)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Quick Similarity Match from Recent Items
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pick any household item below to find semantically connected expenses, groceries,
              chores, or chat messages.
            </p>
          </div>

          <ul className="divide-y divide-slate-100">
            {scopedItems.slice(0, 6).map((item) => {
              const meta = KIND_META[item.kind];
              const Icon = meta.icon;
              return (
                <li
                  key={item.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {meta.label} · {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleFindSimilar(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-emerald-900 bg-white border border-slate-200 hover:border-emerald-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Find similar</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
