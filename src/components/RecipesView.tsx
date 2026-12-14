import { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Leaf,
  Loader2,
  MilkOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShoppingBasket,
  Trash2,
  Users,
  UtensilsCrossed,
  WheatOff,
  X,
} from 'lucide-react';
import { resolveRecipeImageUrl, STARTER_DISH_GALLERY } from '../data/recipeAssets';
import type {
  DietaryTag,
  FamilyMember,
  FamilyRecipe,
  GroceryCategory,
  GroceryItem,
  MealPlanEntry,
  MealSlot,
  PrepTimeFilter,
  RecipeCategory,
  RecipeIngredient,
  Weekday,
} from '../types';
import {
  addDaysIso,
  computeMissingIngredientsForGroceries,
  DIETARY_TAG_LABELS,
  DIETARY_TAGS,
  filterFamilyRecipes,
  formatPrepTimeEstimate,
  formatWeekRange,
  getWeekStartIso,
  GROCERY_CATEGORIES,
  MEAL_SLOTS,
  normalizeDietaryTags,
  parseRecipeIngredients,
  PREP_TIME_FILTERS,
  RECIPE_CATEGORIES,
  scaleIngredientQuantity,
  serializeRecipeIngredients,
  validateMealPlanInput,
  validateRecipeInput,
  WEEKDAYS,
} from '../utils/householdLogic';

interface RecipesViewProps {
  previewMode: boolean;
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  recipes: FamilyRecipe[];
  mealPlans: MealPlanEntry[];
  groceries: GroceryItem[];
  onUploadRecipeImage: (file: File) => Promise<string>;
  onAddRecipe: (input: {
    title: string;
    mealCategory: RecipeCategory;
    prepMinutes: number;
    servings: number;
    ingredientsText: string;
    stepsText: string;
    imageUrl: string;
    dietaryTags: DietaryTag[];
  }) => Promise<void>;
  onUpdateRecipe: (
    recipeId: string,
    input: {
      title: string;
      mealCategory: RecipeCategory;
      prepMinutes: number;
      servings: number;
      ingredientsText: string;
      stepsText: string;
      imageUrl: string;
      dietaryTags: DietaryTag[];
    }
  ) => Promise<void>;
  onUpdateRecipePhoto: (recipeId: string, imageUrl: string) => Promise<void>;
  onDeleteRecipe: (recipeId: string) => Promise<void>;
  onAddIngredientsToGroceries: (
    ingredients: RecipeIngredient[],
    sourceLabel?: string
  ) => Promise<number>;
  onSaveMealPlanEntry: (input: {
    weekStart: string;
    dayOfWeek: Weekday;
    mealSlot: MealSlot;
    recipeId: string;
    recipeTitle: string;
    recipeImageUrl: string;
    servings: number;
    notes: string;
    assignedCookUid: string;
  }) => Promise<void>;
  onDeleteMealPlanEntry: (planId: string) => Promise<void>;
  onShareRecipeToChat: (recipe: FamilyRecipe) => Promise<void>;
}

interface DraftIngredientRow {
  name: string;
  quantity: string;
  category: GroceryCategory;
}

const DIETARY_BADGE_META: Record<
  DietaryTag,
  {
    icon: typeof Leaf;
    activeFilterClass: string;
    inactiveFilterClass: string;
    cardBadgeClass: string;
    activeCardBadgeClass: string;
    iconInactiveClass: string;
  }
> = {
  vegetarian: {
    icon: Leaf,
    activeFilterClass: 'bg-emerald-900 text-white border-emerald-900',
    inactiveFilterClass:
      'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:text-emerald-900',
    cardBadgeClass:
      'bg-emerald-50 text-emerald-900 border-emerald-200/80 hover:bg-emerald-100',
    activeCardBadgeClass: 'bg-emerald-900 text-white border-emerald-900',
    iconInactiveClass: 'text-emerald-700',
  },
  'gluten-free': {
    icon: WheatOff,
    activeFilterClass: 'bg-amber-800 text-white border-amber-800',
    inactiveFilterClass:
      'bg-white text-slate-700 border-slate-200 hover:border-amber-300 hover:text-amber-900',
    cardBadgeClass: 'bg-amber-50 text-amber-900 border-amber-200/80 hover:bg-amber-100',
    activeCardBadgeClass: 'bg-amber-800 text-white border-amber-800',
    iconInactiveClass: 'text-amber-700',
  },
  'dairy-free': {
    icon: MilkOff,
    activeFilterClass: 'bg-sky-900 text-white border-sky-900',
    inactiveFilterClass:
      'bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:text-sky-900',
    cardBadgeClass: 'bg-sky-50 text-sky-900 border-sky-200/80 hover:bg-sky-100',
    activeCardBadgeClass: 'bg-sky-900 text-white border-sky-900',
    iconInactiveClass: 'text-sky-700',
  },
};

export function RecipesView({
  previewMode,
  currentUid,
  isAdmin,
  members,
  recipes,
  mealPlans,
  groceries,
  onUploadRecipeImage,
  onAddRecipe,
  onUpdateRecipe,
  onUpdateRecipePhoto,
  onDeleteRecipe,
  onAddIngredientsToGroceries,
  onSaveMealPlanEntry,
  onDeleteMealPlanEntry,
  onShareRecipeToChat,
}: RecipesViewProps) {
  const [viewMode, setViewMode] = useState<'book' | 'planner'>('book');
  const [categoryFilter, setCategoryFilter] = useState<'All' | RecipeCategory>('All');
  const [selectedDietaryTags, setSelectedDietaryTags] = useState<DietaryTag[]>([]);
  const [prepTimeFilter, setPrepTimeFilter] = useState<PrepTimeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedStepsId, setExpandedStepsId] = useState<string | null>(null);
  const [servingsMultipliers, setServingsMultipliers] = useState<Record<string, number>>({});
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [uploadingRecipeId, setUploadingRecipeId] = useState<string | null>(null);
  const [sharingRecipeId, setSharingRecipeId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Add / Edit Recipe modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<RecipeCategory>('Dinner');
  const [newPrepMinutes, setNewPrepMinutes] = useState('30');
  const [newServings, setNewServings] = useState('4');
  const [newDietaryTags, setNewDietaryTags] = useState<DietaryTag[]>([]);
  const [newStepsText, setNewStepsText] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newPhotoUploading, setNewPhotoUploading] = useState(false);
  const [draftIngredients, setDraftIngredients] = useState<DraftIngredientRow[]>([
    { name: '', quantity: '1', category: 'Produce' },
  ]);
  const [addError, setAddError] = useState<string | null>(null);
  const [savingRecipe, setSavingRecipe] = useState(false);

  // Weekly Meal Planner state
  const [activeWeekStart, setActiveWeekStart] = useState(() => getWeekStartIso());
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planDay, setPlanDay] = useState<Weekday>('Mon');
  const [planSlot, setPlanSlot] = useState<MealSlot>('Dinner');
  const [planRecipeId, setPlanRecipeId] = useState<string>('');
  const [planCustomTitle, setPlanCustomTitle] = useState('');
  const [planServings, setPlanServings] = useState('4');
  const [planCookUid, setPlanCookUid] = useState(currentUid);
  const [planNotes, setPlanNotes] = useState('');
  const [planError, setPlanError] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);

  const cardPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const pendingPhotoRecipeIdRef = useRef<string | null>(null);
  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const toggleDietaryFilter = (tag: DietaryTag) => {
    setSelectedDietaryTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const toggleNewRecipeDietaryTag = (tag: DietaryTag) => {
    setNewDietaryTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const clearAllFilters = () => {
    setCategoryFilter('All');
    setSelectedDietaryTags([]);
    setPrepTimeFilter('all');
    setSearchQuery('');
  };

  const hasActiveFilters =
    categoryFilter !== 'All' ||
    selectedDietaryTags.length > 0 ||
    prepTimeFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const filteredRecipes = useMemo(
    () =>
      filterFamilyRecipes(recipes, {
        category: categoryFilter,
        dietaryTags: selectedDietaryTags,
        prepTime: prepTimeFilter,
        searchQuery,
      }),
    [recipes, categoryFilter, selectedDietaryTags, prepTimeFilter, searchQuery]
  );

  const dietaryTagCounts = useMemo(() => {
    const baseMatches = filterFamilyRecipes(recipes, {
      category: categoryFilter,
      dietaryTags: [],
      prepTime: prepTimeFilter,
      searchQuery,
    });
    const counts: Record<DietaryTag, number> = {
      vegetarian: 0,
      'gluten-free': 0,
      'dairy-free': 0,
    };
    for (const rec of baseMatches) {
      for (const tag of normalizeDietaryTags(rec.dietaryTags)) {
        counts[tag] += 1;
      }
    }
    return counts;
  }, [recipes, categoryFilter, prepTimeFilter, searchQuery]);

  const weekMeals = useMemo(
    () => mealPlans.filter((m) => m.weekStart === activeWeekStart),
    [mealPlans, activeWeekStart]
  );

  const mealBySlotKey = useMemo(() => {
    const map: Record<string, MealPlanEntry> = {};
    for (const entry of weekMeals) {
      map[`${entry.dayOfWeek}_${entry.mealSlot}`] = entry;
    }
    return map;
  }, [weekMeals]);

  const weeklyLinkedIngredients = useMemo(() => {
    const all: RecipeIngredient[] = [];
    for (const entry of weekMeals) {
      if (!entry.recipeId) continue;
      const rec = recipes.find((r) => r.id === entry.recipeId);
      if (rec) {
        all.push(...parseRecipeIngredients(rec.ingredientsText));
      }
    }
    return computeMissingIngredientsForGroceries(all, groceries);
  }, [weekMeals, recipes, groceries]);

  const openPlanModal = (opts: { day?: Weekday; slot?: MealSlot; recipe?: FamilyRecipe }) => {
    const day = opts.day ?? 'Mon';
    const slot = opts.slot ?? (opts.recipe?.mealCategory === 'Breakfast' ? 'Breakfast' : opts.recipe?.mealCategory === 'Lunch' ? 'Lunch' : 'Dinner');
    const existing = mealBySlotKey[`${day}_${slot}`];
    const targetRecipe =
      opts.recipe ??
      (existing?.recipeId ? recipes.find((r) => r.id === existing.recipeId) : undefined);

    setPlanDay(day);
    setPlanSlot(slot);
    setPlanRecipeId(targetRecipe ? targetRecipe.id : existing ? '' : recipes[0]?.id ?? '');
    setPlanCustomTitle(
      targetRecipe ? targetRecipe.title : existing ? existing.recipeTitle : recipes[0]?.title ?? ''
    );
    setPlanServings(String(targetRecipe?.servings ?? existing?.servings ?? 4));
    setPlanCookUid(existing?.assignedCookUid || members[0]?.uid || currentUid);
    setPlanNotes(existing?.notes ?? '');
    setPlanError(null);
    setPlanModalOpen(true);
  };

  const handleCardPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const recipeId = pendingPhotoRecipeIdRef.current;
    e.target.value = '';
    if (!file || !recipeId) return;

    setUploadingRecipeId(recipeId);
    setActionMessage(null);
    try {
      const imageUrl = await onUploadRecipeImage(file);
      await onUpdateRecipePhoto(recipeId, imageUrl);
      setBrokenImages((prev) => ({ ...prev, [recipeId]: false }));
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to upload dish photo.');
    } finally {
      setUploadingRecipeId(null);
      pendingPhotoRecipeIdRef.current = null;
    }
  };

  const handleModalPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNewPhotoUploading(true);
    setAddError(null);
    try {
      const uploadedUrl = await onUploadRecipeImage(file);
      setNewImageUrl(uploadedUrl);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to upload dish photo.');
    } finally {
      setNewPhotoUploading(false);
    }
  };

  const openNewRecipeModal = () => {
    setEditingRecipeId(null);
    setNewTitle('');
    setNewCategory('Dinner');
    setNewPrepMinutes('30');
    setNewServings('4');
    setNewDietaryTags([]);
    setNewStepsText('');
    setNewImageUrl('');
    setDraftIngredients([{ name: '', quantity: '1', category: 'Produce' }]);
    setAddError(null);
    setAddModalOpen(true);
  };

  const openEditRecipeModal = (recipe: FamilyRecipe) => {
    setEditingRecipeId(recipe.id);
    setNewTitle(recipe.title);
    setNewCategory(recipe.mealCategory);
    setNewPrepMinutes(String(recipe.prepMinutes));
    setNewServings(String(recipe.servings));
    setNewDietaryTags(normalizeDietaryTags(recipe.dietaryTags));
    setNewStepsText(recipe.stepsText);
    setNewImageUrl(recipe.imageUrl);
    const parsedIngs = parseRecipeIngredients(recipe.ingredientsText);
    setDraftIngredients(
      parsedIngs.length > 0
        ? parsedIngs.map((i) => ({ name: i.name, quantity: i.quantity, category: i.category }))
        : [{ name: '', quantity: '1', category: 'Produce' }]
    );
    setAddError(null);
    setAddModalOpen(true);
  };

  const handleAddRecipeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    const cleanedRows = draftIngredients
      .map((row) => ({
        name: row.name.trim(),
        quantity: row.quantity.trim() || '1',
        category: row.category,
      }))
      .filter((row) => row.name.length > 0);

    const ingredientsText = serializeRecipeIngredients(cleanedRows);
    const parsed = validateRecipeInput(
      {
        title: newTitle,
        mealCategory: newCategory,
        prepMinutes: Number(newPrepMinutes),
        servings: Number(newServings),
        ingredientsText,
        stepsText: newStepsText,
        imageUrl: newImageUrl,
        dietaryTags: newDietaryTags,
      },
      previewMode
    );

    if (!parsed.ok) {
      setAddError(parsed.error);
      return;
    }

    setSavingRecipe(true);
    try {
      if (editingRecipeId) {
        await onUpdateRecipe(editingRecipeId, parsed.data);
      } else {
        await onAddRecipe(parsed.data);
      }
      setAddModalOpen(false);
      setEditingRecipeId(null);
      setNewTitle('');
      setNewCategory('Dinner');
      setNewPrepMinutes('30');
      setNewServings('4');
      setNewDietaryTags([]);
      setNewStepsText('');
      setNewImageUrl('');
      setDraftIngredients([{ name: '', quantity: '1', category: 'Produce' }]);
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleSaveMealPlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanError(null);

    const selectedRecipe = recipes.find((r) => r.id === planRecipeId);
    const title = selectedRecipe ? selectedRecipe.title : planCustomTitle;
    const imageUrl = selectedRecipe ? selectedRecipe.imageUrl : '';

    const parsed = validateMealPlanInput(
      {
        weekStart: activeWeekStart,
        dayOfWeek: planDay,
        mealSlot: planSlot,
        recipeId: selectedRecipe?.id ?? '',
        recipeTitle: title,
        recipeImageUrl: imageUrl,
        servings: Number(planServings),
        notes: planNotes,
        assignedCookUid: planCookUid,
      },
      previewMode
    );

    if (!parsed.ok) {
      setPlanError(parsed.error);
      return;
    }

    setSavingPlan(true);
    try {
      await onSaveMealPlanEntry(parsed.data);
      setPlanModalOpen(false);
    } finally {
      setSavingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={cardPhotoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleCardPhotoSelected}
        className="hidden"
        aria-label="Upload dish photo for recipe"
      />

      {/* Page Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Family Recipes &amp; Meal Plan
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Shared household recipes with dish photos, one-tap grocery ingredients, and weekly cook
            assignments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div
            role="tablist"
            aria-label="Recipe book views"
            className="hearth-segmented inline-flex"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'book'}
              onClick={() => setViewMode('book')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'book'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Recipe Book ({recipes.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'planner'}
              onClick={() => setViewMode('planner')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'planner'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Weekly Meal Plan ({weekMeals.length})
            </button>
          </div>

          <button
            type="button"
            onClick={openNewRecipeModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Recipe</span>
          </button>
        </div>
      </div>

      {actionMessage && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-2.5 rounded-xl text-xs flex items-center justify-between gap-3"
        >
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-rose-700 hover:text-rose-950 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {viewMode === 'book' ? (
        <>
          {/* Filter & Search Toolbar */}
          <section className="hearth-card p-4 sm:p-5 space-y-3.5">
            {/* Row 1: Meal Category Tabs + Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Filter recipes by meal"
              >
                {(['All', ...RECIPE_CATEGORIES] as const).map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-emerald-900 text-white border-emerald-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full md:w-72">
                <label htmlFor="recipe-book-search" className="sr-only">
                  Search recipes, ingredients, or dietary tags
                </label>
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="recipe-book-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dish, ingredient, or diet..."
                  className="w-full pl-9 pr-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800 placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Row 2: Dietary Filter Badges + Prep-Time Estimation Filters */}
            <div className="pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              {/* Dietary Filter Badges */}
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Filter recipes by dietary preference"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-0.5">
                  Dietary
                </span>
                {DIETARY_TAGS.map((tag) => {
                  const active = selectedDietaryTags.includes(tag);
                  const meta = DIETARY_BADGE_META[tag];
                  const Icon = meta.icon;
                  const count = dietaryTagCounts[tag];
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleDietaryFilter(tag)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active ? meta.activeFilterClass : meta.inactiveFilterClass
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 ${active ? 'text-white' : meta.iconInactiveClass}`}
                        aria-hidden="true"
                      />
                      <span>{DIETARY_TAG_LABELS[tag]}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          active ? 'text-white/85' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Prep-Time Estimation Filter */}
              <div
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0"
                role="group"
                aria-label="Filter recipes by prep time estimate"
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
                  <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Prep time</span>
                </span>
                <div className="hearth-segmented no-scrollbar inline-flex items-center gap-0.5 overflow-x-auto max-w-full">
                  {PREP_TIME_FILTERS.map((option) => {
                    const active = prepTimeFilter === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        title={option.label}
                        onClick={() => setPrepTimeFilter(option.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                          active
                            ? 'bg-emerald-900 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                        }`}
                      >
                        {option.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Active Filter Summary */}
            {hasActiveFilters && (
              <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-600">
                  Showing{' '}
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {filteredRecipes.length}
                  </span>{' '}
                  of{' '}
                  <span className="font-mono tabular-nums text-slate-700">{recipes.length}</span>{' '}
                  recipes
                </p>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:text-emerald-950 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear filters</span>
                </button>
              </div>
            )}
          </section>

          {/* Recipe Cards Grid */}
          {filteredRecipes.length === 0 ? (
            <div className="hearth-card p-10 text-center space-y-3">
              <UtensilsCrossed className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800">No recipes match this filter</p>
                <p className="text-xs text-slate-500">
                  Try widening your prep-time estimate, adjusting dietary badges, or adding a new
                  family recipe.
                </p>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredRecipes.map((recipe) => {
                const multiplier = servingsMultipliers[recipe.id] ?? 1;
                const baseIngredients = parseRecipeIngredients(recipe.ingredientsText);
                const ingredients = baseIngredients.map((ing) => ({
                  ...ing,
                  quantity: scaleIngredientQuantity(ing.quantity, multiplier),
                }));
                const scaledServings = Math.max(
                  1,
                  Math.round(recipe.servings * multiplier * 10) / 10
                );
                const missingIngredients = computeMissingIngredientsForGroceries(
                  ingredients,
                  groceries
                );
                const recipeDietaryTags = normalizeDietaryTags(recipe.dietaryTags);
                const resolvedImg = resolveRecipeImageUrl(recipe.imageUrl);
                const showPhoto = Boolean(resolvedImg) && !brokenImages[recipe.id];
                const canEditOrDelete = isAdmin || recipe.authorUid === currentUid;
                const stepsOpen = expandedStepsId === recipe.id;

                return (
                  <article
                    key={recipe.id}
                    className="hearth-card hearth-card-interactive overflow-hidden flex flex-col group"
                  >
                    {/* 4:3 Dish Photo Header */}
                    <div className="relative aspect-[4/3] bg-slate-100 border-b border-slate-200/80 overflow-hidden">
                      {showPhoto ? (
                        <img
                          src={resolvedImg}
                          alt={recipe.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [recipe.id]: true }))
                          }
                          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-6">
                          <UtensilsCrossed className="w-8 h-8 mb-2" aria-hidden="true" />
                          <span className="text-xs font-medium text-slate-500">
                            No dish photo added yet
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={uploadingRecipeId === recipe.id}
                        onClick={() => {
                          pendingPhotoRecipeIdRef.current = recipe.id;
                          cardPhotoInputRef.current?.click();
                        }}
                        className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white/95 hover:bg-white text-slate-800 border border-slate-200 rounded-lg shadow-xs cursor-pointer"
                      >
                        {uploadingRecipeId === recipe.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
                        )}
                        <span>{showPhoto ? 'Change photo' : 'Upload photo'}</span>
                      </button>
                    </div>

                    {/* Recipe Body */}
                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-500 font-medium">
                              {recipe.mealCategory} ·{' '}
                              <span className="font-mono tabular-nums text-slate-700">
                                {formatPrepTimeEstimate(recipe.prepMinutes)}
                              </span>{' '}
                              ·{' '}
                              <span className="font-mono tabular-nums">
                                {scaledServings} servings
                              </span>{' '}
                              · By {recipe.authorName}
                            </p>
                            <h3 className="font-display text-lg font-bold text-slate-900 mt-1 leading-snug">
                              {recipe.title}
                            </h3>
                            {recipeDietaryTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                {recipeDietaryTags.map((tag) => {
                                  const meta = DIETARY_BADGE_META[tag];
                                  const Icon = meta.icon;
                                  const isSelected = selectedDietaryTags.includes(tag);
                                  return (
                                    <button
                                      key={tag}
                                      type="button"
                                      aria-pressed={isSelected}
                                      onClick={() => toggleDietaryFilter(tag)}
                                      title={`Filter by ${DIETARY_TAG_LABELS[tag]}`}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                                        isSelected ? meta.activeCardBadgeClass : meta.cardBadgeClass
                                      }`}
                                    >
                                      <Icon className="w-3 h-3" aria-hidden="true" />
                                      <span>{DIETARY_TAG_LABELS[tag]}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {canEditOrDelete && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditRecipeModal(recipe)}
                                aria-label={`Edit recipe ${recipe.title}`}
                                className="p-1.5 text-slate-400 hover:text-emerald-900 rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteRecipe(recipe.id)}
                                aria-label={`Delete recipe ${recipe.title}`}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Ingredient List + Servings Scaler */}
                        <div className="pt-2 border-t border-slate-100">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-semibold text-slate-700">
                                Ingredients ({ingredients.length})
                              </p>
                              <div
                                role="group"
                                aria-label={`Scale ${recipe.title} servings`}
                                className="inline-flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-md"
                              >
                                {[0.5, 1, 2, 3].map((mult) => (
                                  <button
                                    key={mult}
                                    type="button"
                                    aria-pressed={multiplier === mult}
                                    onClick={() =>
                                      setServingsMultipliers((prev) => ({
                                        ...prev,
                                        [recipe.id]: mult,
                                      }))
                                    }
                                    className={`px-1.5 py-0.5 text-[10px] font-mono font-medium rounded transition-colors cursor-pointer ${
                                      multiplier === mult
                                        ? 'bg-white text-emerald-900 shadow-2xs'
                                        : 'text-slate-500 hover:text-slate-900'
                                    }`}
                                  >
                                    {mult}×
                                  </button>
                                ))}
                              </div>
                            </div>
                            {missingIngredients.length === 0 ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                All on Grocery List
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                {missingIngredients.length} needed
                              </span>
                            )}
                          </div>

                          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                            {ingredients.map((ing, idx) => {
                              const alreadyOnList = !missingIngredients.some(
                                (m) => m.name.toLowerCase() === ing.name.toLowerCase()
                              );
                              return (
                                <li
                                  key={`${recipe.id}_ing_${idx}`}
                                  className="flex items-baseline justify-between gap-2 text-slate-700"
                                >
                                  <span
                                    className={`truncate ${
                                      alreadyOnList ? 'text-slate-400' : 'text-slate-800'
                                    }`}
                                  >
                                    {ing.name}
                                  </span>
                                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                                    {ing.quantity}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>

                        {/* Collapsible Cooking Steps */}
                        <div className="pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStepsId((curr) => (curr === recipe.id ? null : recipe.id))
                            }
                            className="text-xs font-medium text-emerald-900 hover:underline cursor-pointer"
                          >
                            {stepsOpen ? 'Hide cooking steps' : 'Show cooking steps'}
                          </button>
                          {stepsOpen && (
                            <p className="mt-2.5 text-xs text-slate-600 whitespace-pre-wrap leading-relaxed bg-slate-50/90 rounded-lg p-3.5">
                              {recipe.stepsText}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Card Actions */}
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void onAddIngredientsToGroceries(
                              ingredients,
                              multiplier === 1 ? recipe.title : `${recipe.title} (${multiplier}×)`
                            )
                          }
                          disabled={missingIngredients.length === 0}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:bg-slate-200 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                        >
                          <ShoppingBasket className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {missingIngredients.length > 0
                              ? `Add ${missingIngredients.length} to Groceries`
                              : 'In Groceries'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openPlanModal({ recipe })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
                          <span>Plan Meal</span>
                        </button>

                        <button
                          type="button"
                          disabled={sharingRecipeId === recipe.id}
                          onClick={async () => {
                            setSharingRecipeId(recipe.id);
                            try {
                              await onShareRecipeToChat(recipe);
                            } finally {
                              setSharingRecipeId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {sharingRecipeId === recipe.id ? 'Sharing...' : 'Share in Chat'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* View 2: Weekly Meal Planner */
        <section
          aria-label="Weekly family meal plan"
          className="hearth-card overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveWeekStart((prev) => addDaysIso(prev, -7))}
                aria-label="Previous week"
                className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Week of {formatWeekRange(activeWeekStart)}
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {weekMeals.length} planned meals · {activeWeekStart}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveWeekStart((prev) => addDaysIso(prev, 7))}
                aria-label="Next week"
                className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveWeekStart(getWeekStartIso())}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                This Week
              </button>
              <button
                type="button"
                disabled={weeklyLinkedIngredients.length === 0}
                onClick={() => {
                  const allIngredients: RecipeIngredient[] = [];
                  for (const entry of weekMeals) {
                    const rec = recipes.find((r) => r.id === entry.recipeId);
                    if (rec) allIngredients.push(...parseRecipeIngredients(rec.ingredientsText));
                  }
                  void onAddIngredientsToGroceries(allIngredients, 'Weekly Meal Plan');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:bg-slate-200 disabled:text-slate-500 rounded-lg cursor-pointer"
              >
                <ShoppingBasket className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {weeklyLinkedIngredients.length > 0
                    ? `Generate Week Groceries (${weeklyLinkedIngredients.length})`
                    : 'Week Groceries Covered'}
                </span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {WEEKDAYS.map((day) => (
              <div key={day} className="p-4 sm:px-5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                <div className="lg:col-span-2 flex items-center justify-between lg:block">
                  <span className="font-display text-sm font-bold text-slate-900">{day}</span>
                </div>

                <div className="lg:col-span-10 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {MEAL_SLOTS.map((slot) => {
                    const entry = mealBySlotKey[`${day}_${slot}`];
                    const linkedRecipe = entry?.recipeId
                      ? recipes.find((r) => r.id === entry.recipeId)
                      : undefined;
                    const linkedDietaryTags = linkedRecipe
                      ? normalizeDietaryTags(linkedRecipe.dietaryTags)
                      : [];
                    const resolved = entry ? resolveRecipeImageUrl(entry.recipeImageUrl) : '';
                    return (
                      <div
                        key={`${day}_${slot}`}
                        className={`rounded-lg border p-3 flex flex-col justify-between gap-2 ${
                          entry
                            ? 'bg-white border-slate-200'
                            : 'bg-slate-50/70 border-dashed border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                            {slot}
                          </span>
                          {entry && (
                            <button
                              type="button"
                              onClick={() => void onDeleteMealPlanEntry(entry.id)}
                              aria-label={`Remove ${day} ${slot} meal`}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        {entry ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2.5">
                              {resolved && (
                                <img
                                  src={resolved}
                                  alt={entry.recipeTitle}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 line-clamp-2">
                                  {entry.recipeTitle}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Cook: {entry.assignedCookName}
                                  {linkedRecipe && (
                                    <>
                                      {' · '}
                                      <span className="font-mono tabular-nums text-slate-700">
                                        {formatPrepTimeEstimate(linkedRecipe.prepMinutes)}
                                      </span>
                                    </>
                                  )}{' '}
                                  ·{' '}
                                  <span className="font-mono tabular-nums">
                                    {entry.servings} serv
                                  </span>
                                </p>
                              </div>
                            </div>
                            {linkedDietaryTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                {linkedDietaryTags.map((tag) => {
                                  const meta = DIETARY_BADGE_META[tag];
                                  return (
                                    <span
                                      key={tag}
                                      className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border ${meta.cardBadgeClass}`}
                                    >
                                      {DIETARY_TAG_LABELS[tag]}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                            {entry.notes && (
                              <p className="text-[11px] text-slate-500 truncate">{entry.notes}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => openPlanModal({ day, slot })}
                              className="text-[11px] font-medium text-emerald-900 hover:underline cursor-pointer"
                            >
                              Change meal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openPlanModal({ day, slot })}
                            className="py-2 text-xs font-medium text-slate-600 hover:text-emerald-900 flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Plan {slot}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add Recipe Modal */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-recipe-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] animate-hearth-modal">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-xs z-10">
              <h3 id="add-recipe-modal-title" className="font-display text-base font-bold text-slate-900">
                {editingRecipeId ? 'Edit Family Recipe' : 'Add Family Recipe'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingRecipeId(null);
                  setAddModalOpen(false);
                }}
                aria-label="Close recipe modal"
                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAddRecipeSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="new-recipe-title" className="block text-xs font-medium text-slate-700 mb-1">
                    Recipe Title
                  </label>
                  <input
                    id="new-recipe-title"
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Sunday Rajma Chawal"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  />
                </div>

                <div>
                  <label htmlFor="new-recipe-category" className="block text-xs font-medium text-slate-700 mb-1">
                    Meal Category
                  </label>
                  <select
                    id="new-recipe-category"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as RecipeCategory)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  >
                    {RECIPE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="new-recipe-prep" className="block text-xs font-medium text-slate-700 mb-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" /> Prep (min)
                      </span>
                    </label>
                    <input
                      id="new-recipe-prep"
                      type="number"
                      min={1}
                      max={600}
                      value={newPrepMinutes}
                      onChange={(e) => setNewPrepMinutes(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-recipe-servings" className="block text-xs font-medium text-slate-700 mb-1">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" aria-hidden="true" /> Servings
                      </span>
                    </label>
                    <input
                      id="new-recipe-servings"
                      type="number"
                      min={1}
                      max={30}
                      value={newServings}
                      onChange={(e) => setNewServings(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                    />
                  </div>
                </div>
              </div>

              {/* Dietary Badges Selector */}
              <div className="space-y-2 pt-1">
                <p className="text-xs font-medium text-slate-700">Dietary Badges (Optional)</p>
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Select dietary badges for this recipe"
                >
                  {DIETARY_TAGS.map((tag) => {
                    const active = newDietaryTags.includes(tag);
                    const meta = DIETARY_BADGE_META[tag];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleNewRecipeDietaryTag(tag)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                          active ? meta.activeFilterClass : meta.inactiveFilterClass
                        }`}
                      >
                        <Icon
                          className={`w-3.5 h-3.5 ${active ? 'text-white' : meta.iconInactiveClass}`}
                          aria-hidden="true"
                        />
                        <span>{DIETARY_TAG_LABELS[tag]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dish Photo Upload + Quick Cover Presets */}
              <div className="space-y-2 pt-1">
                <p className="text-xs font-medium text-slate-700">Dish Photo (Optional)</p>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={modalPhotoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleModalPhotoSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={newPhotoUploading}
                    onClick={() => modalPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {newPhotoUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
                    )}
                    <span>{newPhotoUploading ? 'Uploading...' : 'Upload Dish Photo'}</span>
                  </button>

                  {STARTER_DISH_GALLERY.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setNewImageUrl(preset.url)}
                      className={`w-10 h-10 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        newImageUrl === preset.url
                          ? 'border-emerald-800 ring-2 ring-emerald-200'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                      title={`Use ${preset.label} cover`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}

                  {newImageUrl && (
                    <button
                      type="button"
                      onClick={() => setNewImageUrl('')}
                      className="text-xs text-slate-500 hover:text-rose-700 cursor-pointer"
                    >
                      Clear photo
                    </button>
                  )}
                </div>
              </div>

              {/* Structured Ingredient Builder */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-700">Ingredients</p>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftIngredients((prev) => [
                        ...prev,
                        { name: '', quantity: '1', category: 'Produce' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add ingredient row
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draftIngredients.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          setDraftIngredients((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                          )
                        }
                        placeholder="Ingredient (e.g. Red Kidney Beans)"
                        aria-label={`Ingredient ${idx + 1} name`}
                        className="sm:col-span-5 px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                      />
                      <div className="grid grid-cols-12 sm:contents gap-2">
                        <input
                          type="text"
                          value={row.quantity}
                          onChange={(e) =>
                            setDraftIngredients((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, quantity: e.target.value } : r
                              )
                            )
                          }
                          placeholder="Qty (e.g. 2 cups)"
                          aria-label={`Ingredient ${idx + 1} quantity`}
                          className="col-span-5 sm:col-span-3 px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                        />
                        <select
                          value={row.category}
                          onChange={(e) =>
                            setDraftIngredients((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, category: e.target.value as GroceryCategory }
                                  : r
                              )
                            )
                          }
                          aria-label={`Ingredient ${idx + 1} aisle`}
                          className="col-span-5 sm:col-span-3 px-2 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                        >
                          {GROCERY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={draftIngredients.length <= 1}
                          onClick={() =>
                            setDraftIngredients((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove ingredient ${idx + 1}`}
                          className="col-span-2 sm:col-span-1 p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer flex justify-center"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cooking Steps */}
              <div>
                <label htmlFor="new-recipe-steps" className="block text-xs font-medium text-slate-700 mb-1">
                  Cooking Instructions
                </label>
                <textarea
                  id="new-recipe-steps"
                  rows={3}
                  required
                  value={newStepsText}
                  onChange={(e) => setNewStepsText(e.target.value)}
                  placeholder="Write step-by-step preparation notes..."
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                />
              </div>

              {addError && (
                <p role="alert" className="text-xs text-rose-700">
                  {addError}
                </p>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRecipeId(null);
                    setAddModalOpen(false);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecipe || newPhotoUploading}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingRecipe
                    ? 'Saving...'
                    : editingRecipeId
                      ? 'Save Changes'
                      : 'Save Recipe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plan Meal Slot Modal */}
      {planModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-meal-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] animate-hearth-modal">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="plan-meal-modal-title" className="font-display text-base font-bold text-slate-900">
                Schedule Family Meal
              </h3>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                aria-label="Close meal plan modal"
                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveMealPlanSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-day" className="block text-xs font-medium text-slate-700 mb-1">
                    Day
                  </label>
                  <select
                    id="plan-day"
                    value={planDay}
                    onChange={(e) => setPlanDay(e.target.value as Weekday)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="plan-slot" className="block text-xs font-medium text-slate-700 mb-1">
                    Meal Slot
                  </label>
                  <select
                    id="plan-slot"
                    value={planSlot}
                    onChange={(e) => setPlanSlot(e.target.value as MealSlot)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  >
                    {MEAL_SLOTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="plan-recipe" className="block text-xs font-medium text-slate-700 mb-1">
                  Recipe from Family Book
                </label>
                <select
                  id="plan-recipe"
                  value={planRecipeId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPlanRecipeId(id);
                    const rec = recipes.find((r) => r.id === id);
                    if (rec) {
                      setPlanCustomTitle(rec.title);
                      setPlanServings(String(rec.servings));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                >
                  <option value="">Custom meal (type below)</option>
                  {recipes.map((rec) => (
                    <option key={rec.id} value={rec.id}>
                      {rec.title} ({rec.mealCategory} · {formatPrepTimeEstimate(rec.prepMinutes)})
                    </option>
                  ))}
                </select>
              </div>

              {!planRecipeId && (
                <div>
                  <label htmlFor="plan-custom-title" className="block text-xs font-medium text-slate-700 mb-1">
                    Custom Meal Name
                  </label>
                  <input
                    id="plan-custom-title"
                    type="text"
                    required
                    value={planCustomTitle}
                    onChange={(e) => setPlanCustomTitle(e.target.value)}
                    placeholder="e.g., Leftovers or Takeout Night"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-cook" className="block text-xs font-medium text-slate-700 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <ChefHat className="w-3 h-3" aria-hidden="true" /> Assigned Cook
                    </span>
                  </label>
                  <select
                    id="plan-cook"
                    value={planCookUid}
                    onChange={(e) => setPlanCookUid(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  >
                    {members.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="plan-servings" className="block text-xs font-medium text-slate-700 mb-1">
                    Servings
                  </label>
                  <input
                    id="plan-servings"
                    type="number"
                    min={1}
                    max={30}
                    value={planServings}
                    onChange={(e) => setPlanServings(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="plan-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Prep Note (Optional)
                </label>
                <input
                  id="plan-notes"
                  type="text"
                  value={planNotes}
                  onChange={(e) => setPlanNotes(e.target.value)}
                  placeholder="e.g., Soak dal in the morning"
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                />
              </div>

              {planError && (
                <p role="alert" className="text-xs text-rose-700">
                  {planError}
                </p>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingPlan ? 'Saving...' : 'Save to Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
