import { useMemo, useState, type FormEvent } from 'react';
import { Check, CheckCheck, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { GroceryCategory, GroceryItem } from '../types';
import {
  formatRelativeTime,
  GROCERY_CATEGORIES,
  LIMITS,
  QUICK_GROCERY_STAPLES,
  validateGroceryInput,
} from '../utils/householdLogic';

interface GroceriesViewProps {
  currentUid: string;
  isAdmin: boolean;
  groceries: GroceryItem[];
  onAddGrocery: (input: {
    name: string;
    quantity: string;
    category: GroceryCategory;
    notes: string;
  }) => Promise<void>;
  onToggleGrocery: (item: GroceryItem) => Promise<void>;
  onUpdateGrocery: (
    item: GroceryItem,
    input: {
      name: string;
      quantity: string;
      category: GroceryCategory;
      notes: string;
    }
  ) => Promise<void>;
  onCheckAllRemaining: () => Promise<void>;
  onDeleteGrocery: (itemId: string) => Promise<void>;
  onClearChecked: () => Promise<void>;
}

export function GroceriesView({
  currentUid,
  isAdmin,
  groceries,
  onAddGrocery,
  onToggleGrocery,
  onUpdateGrocery,
  onCheckAllRemaining,
  onDeleteGrocery,
  onClearChecked,
}: GroceriesViewProps) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [category, setCategory] = useState<GroceryCategory>('Produce');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<'All' | GroceryCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'aisle'>('newest');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editCategory, setEditCategory] = useState<GroceryCategory>('Produce');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const uncheckedNames = useMemo(
    () => new Set(groceries.filter((g) => !g.checked).map((g) => g.name.trim().toLowerCase())),
    [groceries]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = groceries.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.notes.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    if (sortBy === 'aisle') {
      return [...list].sort(
        (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)
      );
    }
    return list;
  }, [groceries, selectedCategory, searchQuery, sortBy]);

  const remaining = filtered.filter((g) => !g.checked);
  const checked = filtered.filter((g) => g.checked);
  const totalChecked = groceries.filter((g) => g.checked).length;
  const totalRemaining = groceries.filter((g) => !g.checked).length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const result = validateGroceryInput({ name, quantity, category, notes });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setSubmitting(true);
    try {
      await onAddGrocery(result.data);
      setName('');
      setQuantity('1');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickStaple(staple: (typeof QUICK_GROCERY_STAPLES)[number]) {
    if (uncheckedNames.has(staple.name.toLowerCase()) || submitting) return;
    setSubmitting(true);
    try {
      await onAddGrocery({
        name: staple.name,
        quantity: staple.quantity,
        category: staple.category,
        notes: '',
      });
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(item: GroceryItem) {
    setEditingId(item.id);
    setEditName(item.name);
    setEditQty(item.quantity);
    setEditCategory(item.category);
    setEditNotes(item.notes);
    setEditError(null);
  }

  async function handleSaveEdit(e: FormEvent, item: GroceryItem) {
    e.preventDefault();
    setEditError(null);
    const result = validateGroceryInput({
      name: editName,
      quantity: editQty,
      category: editCategory,
      notes: editNotes,
    });
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdateGrocery(item, result.data);
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Quick-add form + one-tap staples */}
      <section className="hearth-card p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Add to Shared List
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label htmlFor="grocery-name" className="block text-xs font-medium text-slate-600 mb-1">
                  Item name
                </label>
                <input
                  id="grocery-name"
                  type="text"
                  value={name}
                  maxLength={LIMITS.GROCERY_NAME_MAX}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sourdough Bread, Olive Oil"
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800 focus:ring-1 focus:ring-emerald-800"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="grocery-qty" className="block text-xs font-medium text-slate-600 mb-1">
                  Quantity
                </label>
                <input
                  id="grocery-qty"
                  type="text"
                  value={quantity}
                  maxLength={LIMITS.GROCERY_QTY_MAX}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="1 loaf"
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800 focus:ring-1 focus:ring-emerald-800"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="grocery-cat" className="block text-xs font-medium text-slate-600 mb-1">
                  Category
                </label>
                <select
                  id="grocery-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GroceryCategory)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800 focus:ring-1 focus:ring-emerald-800"
                >
                  {GROCERY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add Item
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="grocery-notes" className="block text-xs font-medium text-slate-600 mb-1">
                Note (optional)
              </label>
              <input
                id="grocery-notes"
                type="text"
                value={notes}
                maxLength={LIMITS.GROCERY_NOTES_MAX}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Brand preference or store hint"
                className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800 focus:ring-1 focus:ring-emerald-800"
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {formError}
              </p>
            )}
          </form>
        </div>

        {/* One-tap Quick Staples */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 mr-1">Quick staples:</span>
          {QUICK_GROCERY_STAPLES.map((staple) => {
            const onList = uncheckedNames.has(staple.name.toLowerCase());
            return (
              <button
                key={staple.name}
                type="button"
                disabled={onList || submitting}
                onClick={() => void handleQuickStaple(staple)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  onList
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 cursor-default'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-slate-300 cursor-pointer'
                }`}
              >
                {onList ? (
                  <Check className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Plus className="w-3 h-3 text-emerald-800" aria-hidden="true" />
                )}
                <span>{staple.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter bar + sort + search */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter groceries by category"
          className="hearth-segmented no-scrollbar flex items-center gap-1 overflow-x-auto"
        >
          {(['All', ...GROCERY_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Sort groceries"
            className="hearth-segmented inline-flex self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sortBy === 'newest'}
              onClick={() => setSortBy('newest')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                sortBy === 'newest'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Newest
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sortBy === 'aisle'}
              onClick={() => setSortBy('aisle')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                sortBy === 'aisle'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Aisle
            </button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search grocery items"
              placeholder="Search items..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
            />
          </div>
        </div>
      </div>

      {/* Remaining items list */}
      <section className="hearth-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            To Buy <span className="font-mono tabular-nums text-slate-500 ml-1">({remaining.length})</span>
          </h2>
          <div className="flex items-center gap-4">
            {totalRemaining > 1 && (
              <button
                type="button"
                onClick={() => void onCheckAllRemaining()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:text-emerald-950 transition-colors whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Check all ({totalRemaining})
              </button>
            )}
            {totalChecked > 0 && (
              <button
                type="button"
                onClick={onClearChecked}
                className="text-xs font-medium text-slate-600 hover:text-red-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Clear {totalChecked} checked
              </button>
            )}
          </div>
        </div>

        {remaining.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            {groceries.length === 0
              ? 'Your family grocery list is empty. Add your first item above.'
              : 'No unchecked items match this filter.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="groceries-remaining-list">
            {remaining.map((item) => {
              const canEdit = isAdmin || item.addedByUid === currentUid;
              const isEditing = editingId === item.id;

              if (isEditing) {
                return (
                  <li key={item.id} className="px-6 py-4 bg-slate-50/70">
                    <form onSubmit={(e) => handleSaveEdit(e, item)} className="space-y-3" noValidate>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <input
                          type="text"
                          value={editName}
                          maxLength={LIMITS.GROCERY_NAME_MAX}
                          onChange={(e) => setEditName(e.target.value)}
                          aria-label="Edit item name"
                          className="sm:col-span-5 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                        />
                        <input
                          type="text"
                          value={editQty}
                          maxLength={LIMITS.GROCERY_QTY_MAX}
                          onChange={(e) => setEditQty(e.target.value)}
                          aria-label="Edit quantity"
                          className="sm:col-span-2 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                        />
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as GroceryCategory)}
                          aria-label="Edit category"
                          className="sm:col-span-3 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                        >
                          {GROCERY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                          <button
                            type="submit"
                            disabled={savingEdit}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel edit"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={editNotes}
                        maxLength={LIMITS.GROCERY_NOTES_MAX}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Note (optional)"
                        aria-label="Edit note"
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                      />
                      {editError && (
                        <p role="alert" className="text-xs font-medium text-red-700">
                          {editError}
                        </p>
                      )}
                    </form>
                  </li>
                );
              }

              return (
                <li
                  key={item.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleGrocery(item)}
                      aria-label={`Check off "${item.name}"`}
                      className="mt-0.5 w-5 h-5 rounded border border-slate-300 hover:border-emerald-800 bg-white shrink-0 transition-colors cursor-pointer"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.category} · Added by {item.addedByName} · {formatRelativeTime(item.createdAtMs)}
                        {item.notes ? ` · ${item.notes}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <span className="text-xs font-mono tabular-nums text-slate-700 mr-1">
                      {item.quantity}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label={`Edit "${item.name}"`}
                        className="p-1.5 text-slate-400 hover:text-emerald-900 rounded-md transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteGrocery(item.id)}
                      aria-label={`Delete "${item.name}"`}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Checked off items */}
      {checked.length > 0 && (
        <section className="hearth-card overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-100">
            <h2 className="font-display text-sm font-semibold text-slate-700">
              In Cart / Picked Up{' '}
              <span className="font-mono tabular-nums text-slate-500 ml-1">({checked.length})</span>
            </h2>
          </div>
          <ul className="divide-y divide-slate-100" data-testid="groceries-checked-list">
            {checked.map((item) => (
              <li
                key={item.id}
                className="px-6 py-3 flex items-center justify-between gap-4 bg-slate-50/40"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleGrocery(item)}
                    aria-label={`Uncheck "${item.name}"`}
                    className="w-5 h-5 rounded bg-emerald-800 border border-emerald-800 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm text-slate-400 line-through truncate">{item.name}</p>
                    <p className="text-xs text-slate-400">
                      {item.category}
                      {item.checkedByName ? ` · Picked up by ${item.checkedByName}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteGrocery(item.id)}
                    aria-label={`Delete "${item.name}"`}
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
