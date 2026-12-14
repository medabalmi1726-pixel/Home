import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  LayoutDashboard,
  MapPin,
  Megaphone,
  MessageSquare,
  Receipt,
  Search,
  Shield,
  ShoppingBasket,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  ChoreItem,
  FamilyRecipe,
  GroceryItem,
  HouseAnnouncement,
} from '../types';

interface QuickJumpItem {
  id: string;
  label: string;
  subtitle: string;
  tab: ActiveTab;
  icon: typeof LayoutDashboard;
  badge?: string;
}

interface QuickJumpModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  groceries: GroceryItem[];
  chores: ChoreItem[];
  recipes: FamilyRecipe[];
  announcements: HouseAnnouncement[];
}

const SECTION_COMMANDS: QuickJumpItem[] = [
  { id: 'sec_overview', label: 'Overview', subtitle: 'Household snapshot & today at home', tab: 'overview', icon: LayoutDashboard },
  { id: 'sec_groceries', label: 'Groceries', subtitle: 'Shared grocery list & quick staples', tab: 'groceries', icon: ShoppingBasket },
  { id: 'sec_recipes', label: 'Recipes & Meals', subtitle: 'Family recipe book & weekly meal plan', tab: 'recipes', icon: UtensilsCrossed },
  { id: 'sec_chores', label: 'Weekly Chores', subtitle: 'Assignments, rotation & progress', tab: 'chores', icon: CheckSquare },
  { id: 'sec_expenses', label: 'Expenses', subtitle: 'Monthly spend, settlements & CSV export', tab: 'expenses', icon: Receipt },
  { id: 'sec_chat', label: 'Family Chat', subtitle: 'Household messages & shared cards', tab: 'chat', icon: MessageSquare },
  { id: 'sec_search', label: 'Smart Search', subtitle: 'Semantic search across household records', tab: 'search', icon: Search },
  { id: 'sec_map', label: 'Neighborhood Map', subtitle: 'Live family pins & nearby essentials', tab: 'map', icon: MapPin },
  { id: 'sec_announcements', label: 'Announcements', subtitle: 'Pinned notices & acknowledgements', tab: 'announcements', icon: Megaphone },
  { id: 'sec_family', label: 'Family Access', subtitle: 'Profile, allowlist & chore alerts', tab: 'family', icon: Shield },
];

export function QuickJumpModal({
  open,
  onClose,
  onSelectTab,
  groceries,
  chores,
  recipes,
  announcements,
}: QuickJumpModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const results = useMemo<QuickJumpItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SECTION_COMMANDS;

    const sectionHits = SECTION_COMMANDS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
    );

    const groceryHits: QuickJumpItem[] = groceries
      .filter((g) => !g.checked && g.name.toLowerCase().includes(q))
      .slice(0, 4)
      .map((g) => ({
        id: `groc_${g.id}`,
        label: g.name,
        subtitle: `Grocery · ${g.category} · ${g.quantity}`,
        tab: 'groceries',
        icon: ShoppingBasket,
        badge: 'To buy',
      }));

    const choreHits: QuickJumpItem[] = chores
      .filter((c) => c.title.toLowerCase().includes(q) || c.room.toLowerCase().includes(q))
      .slice(0, 4)
      .map((c) => ({
        id: `chore_${c.id}`,
        label: c.title,
        subtitle: `Chore · ${c.room} · ${c.assignedMemberName}`,
        tab: 'chores',
        icon: CheckSquare,
        badge: c.status === 'done' ? 'Done' : c.dayOfWeek,
      }));

    const recipeHits: QuickJumpItem[] = recipes
      .filter((r) => r.title.toLowerCase().includes(q) || r.ingredientsText.toLowerCase().includes(q))
      .slice(0, 4)
      .map((r) => ({
        id: `rec_${r.id}`,
        label: r.title,
        subtitle: `Recipe · ${r.mealCategory} · ${r.prepMinutes} min`,
        tab: 'recipes',
        icon: UtensilsCrossed,
      }));

    const noticeHits: QuickJumpItem[] = announcements
      .filter((a) => a.title.toLowerCase().includes(q))
      .slice(0, 3)
      .map((a) => ({
        id: `ann_${a.id}`,
        label: a.title,
        subtitle: `Notice · ${a.authorName}`,
        tab: 'announcements',
        icon: Megaphone,
      }));

    return [...sectionHits, ...groceryHits, ...choreHits, ...recipeHits, ...noticeHits].slice(0, 12);
  }, [query, groceries, chores, recipes, announcements]);

  useEffect(() => {
    setActiveIndex(0);
  }, [results.length, query]);

  if (!open) return null;

  const choose = (item: QuickJumpItem) => {
    onSelectTab(item.tab);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump navigation"
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-start justify-center pt-16 sm:pt-24 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] overflow-hidden animate-hearth-modal">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3">
          <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  results.length ? (prev - 1 + results.length) % results.length : 0
                );
              } else if (e.key === 'Enter' && results[activeIndex]) {
                e.preventDefault();
                choose(results[activeIndex]);
              }
            }}
            placeholder="Jump to a section, grocery, chore, or recipe..."
            aria-label="Quick jump search"
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="p-1 text-slate-400 hover:text-slate-800 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {results.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-500">
              No matching sections or items for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => choose(item)}
                  className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    selected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-emerald-900 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.label}</p>
                      <p className="text-xs text-slate-500 truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.badge && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {item.badge}
                      </span>
                    )}
                    <ArrowRight
                      className={`w-3.5 h-3.5 ${
                        selected ? 'text-emerald-900' : 'text-slate-300'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
          <span>Use ↑↓ and Enter to jump</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
