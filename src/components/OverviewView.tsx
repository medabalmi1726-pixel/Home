import { useState } from 'react';
import { ArrowRight, Check, MapPin, Pin, Plus, RefreshCw, UtensilsCrossed } from 'lucide-react';
import type {
  ActiveTab,
  ChoreItem,
  FamilyMember,
  FamilyRecipe,
  GroceryItem,
  HouseAnnouncement,
  HouseExpense,
  HouseholdDoc,
  LiveLocation,
  MealPlanEntry,
} from '../types';
import {
  computeMonthlyExpenseSummary,
  formatCurrency,
  formatMonthLabel,
  formatRelativeTime,
  formatWeekRange,
  getMonthKey,
  getTodayWeekdayShort,
  toIsoDate,
} from '../utils/householdLogic';
import { AvatarBadge } from './AvatarBadge';

interface OverviewViewProps {
  household: HouseholdDoc | null;
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  groceries: GroceryItem[];
  chores: ChoreItem[];
  announcements: HouseAnnouncement[];
  expenses: HouseExpense[];
  recipes: FamilyRecipe[];
  mealPlans: MealPlanEntry[];
  liveLocations: LiveLocation[];
  onNavigate: (tab: ActiveTab) => void;
  onToggleGrocery: (item: GroceryItem) => void;
  onToggleChore: (chore: ChoreItem) => void;
  onLoadStarterItems: () => void;
}

export function OverviewView({
  household,
  currentUid,
  isAdmin,
  members,
  groceries,
  chores,
  announcements,
  expenses,
  recipes,
  mealPlans,
  liveLocations,
  onNavigate,
  onToggleGrocery,
  onToggleChore,
  onLoadStarterItems,
}: OverviewViewProps) {
  const [chorePreviewMode, setChorePreviewMode] = useState<'all' | 'mine'>('all');

  const remainingGroceries = groceries.filter((g) => !g.checked);
  const completedChores = chores.filter((c) => c.status === 'done');
  const myPendingChores = chores.filter(
    (c) => c.assignedMemberUid === currentUid && c.status === 'pending'
  );
  const visibleChores = (chorePreviewMode === 'mine' ? myPendingChores : chores).slice(0, 5);
  const pinnedAnnouncements = announcements.filter((a) => a.pinned);
  const topAnnouncements =
    pinnedAnnouncements.length > 0 ? pinnedAnnouncements.slice(0, 3) : announcements.slice(0, 3);
  const activeLocations = liveLocations.filter((l) => l.isSharing);

  const todayWeekday = getTodayWeekdayShort();
  const currentWeekStart = household?.currentWeekStart;
  const todaysMeals = mealPlans.filter(
    (m) =>
      (!currentWeekStart || m.weekStart === currentWeekStart) &&
      m.dayOfWeek === todayWeekday
  );

  const currentMonthKey = getMonthKey(toIsoDate());
  const monthlySummary = computeMonthlyExpenseSummary(expenses, members, currentMonthKey);

  const isEmptyHousehold =
    groceries.length === 0 &&
    chores.length === 0 &&
    announcements.length === 0 &&
    expenses.length === 0;

  return (
    <div className="space-y-7">
      {/* Page Intro + Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {household?.name || 'Household Overview'}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {household ? `Week of ${formatWeekRange(household.currentWeekStart)}` : 'Live family snapshot'} ·{' '}
            <span className="font-mono tabular-nums text-slate-600">{members.length}</span>{' '}
            {members.length === 1 ? 'member' : 'members'} at home
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('groceries')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
            Add Grocery
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chores')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
            Add Chore
          </button>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Log Expense
          </button>
        </div>
      </div>

      {/* Empty new household welcome banner (explicit one-click starter seed) */}
      {isEmptyHousehold && isAdmin && household && !household.starterSeeded && (
        <div className="hearth-card p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Your private family hub is ready
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Start adding items in any section, or load a small starter set of sample groceries,
              chores, and an expense to try everything out.
            </p>
          </div>
          <button
            type="button"
            onClick={onLoadStarterItems}
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load Starter Items
          </button>
        </div>
      )}

      {/* Flat 4-column metric bar separated by hairline dividers */}
      <section
        aria-label="Household summary metrics"
        className="bg-slate-200/85 border border-slate-200/95 rounded-xl shadow-[0_1px_2px_0_rgba(15,23,42,0.03)] overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px"
      >
        <button
          type="button"
          onClick={() => onNavigate('groceries')}
          className="p-5 sm:p-6 text-left bg-white hover:bg-emerald-50/35 transition-colors cursor-pointer group"
        >
          <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700 transition-colors">
            Groceries to Pick Up
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-semibold text-slate-900">
            {remainingGroceries.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {groceries.length - remainingGroceries.length} checked off
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('chores')}
          className="p-5 sm:p-6 text-left bg-white hover:bg-emerald-50/35 transition-colors cursor-pointer group"
        >
          <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700 transition-colors">
            Weekly Chores Done
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-semibold text-slate-900">
            {completedChores.length}/{chores.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {household ? formatWeekRange(household.currentWeekStart) : 'This week'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="p-5 sm:p-6 text-left bg-white hover:bg-emerald-50/35 transition-colors cursor-pointer group"
        >
          <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700 transition-colors">
            Spent in {formatMonthLabel(currentMonthKey).split(' ')[0]}
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-semibold text-slate-900">
            {formatCurrency(monthlySummary.totalCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {monthlySummary.expenseCount} logged purchases
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('announcements')}
          className="p-5 sm:p-6 text-left bg-white hover:bg-emerald-50/35 transition-colors cursor-pointer group"
        >
          <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700 transition-colors">
            House Notices
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-semibold text-slate-900">
            {announcements.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {pinnedAnnouncements.length} pinned
          </p>
        </button>
      </section>

      {/* Main 2-column balanced grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Chores + Groceries */}
        <div className="lg:col-span-7 space-y-6">
          {/* Active Chores Snapshot */}
          <section className="hearth-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  This Week&apos;s Chores
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {myPendingChores.length > 0
                    ? `${myPendingChores.length} assigned to you still open`
                    : 'All your assigned chores are done'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="hearth-segmented inline-flex" role="tablist" aria-label="Filter preview chores">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chorePreviewMode === 'all'}
                    onClick={() => setChorePreviewMode('all')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      chorePreviewMode === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chorePreviewMode === 'mine'}
                    onClick={() => setChorePreviewMode('mine')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      chorePreviewMode === 'mine'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    My Open ({myPendingChores.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('chores')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Manage
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {visibleChores.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <p className="text-sm text-slate-500">
                  {chorePreviewMode === 'mine'
                    ? 'You have no open chores right now.'
                    : 'No weekly chores scheduled yet.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('chores')}
                  className="mt-3 text-xs font-medium text-emerald-900 hover:underline cursor-pointer"
                >
                  {chorePreviewMode === 'mine' ? 'View all chores' : 'Add your first chore'}
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {visibleChores.map((chore) => {
                  const isDone = chore.status === 'done';
                  return (
                    <li
                      key={chore.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => onToggleChore(chore)}
                          aria-label={
                            isDone
                              ? `Mark "${chore.title}" as pending`
                              : `Mark "${chore.title}" as done`
                          }
                          className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            isDone
                              ? 'bg-emerald-800 border-emerald-800 text-white'
                              : 'border-slate-300 hover:border-emerald-800 bg-white'
                          }`}
                        >
                          {isDone && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              isDone ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {chore.title}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                            <span>{chore.room}</span>
                            <span aria-hidden="true">·</span>
                            <span>{chore.dayOfWeek}</span>
                            {chore.rotatesWeekly && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                  Rotates
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-700 whitespace-nowrap shrink-0">
                        {chore.assignedMemberName}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Grocery List Preview */}
          <section className="hearth-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Shared Grocery List
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Next items needed for the house
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('groceries')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open full list
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {remainingGroceries.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <p className="text-sm text-slate-500">All grocery items are picked up.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('groceries')}
                  className="mt-3 text-xs font-medium text-emerald-900 hover:underline cursor-pointer"
                >
                  Add grocery item
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {remainingGroceries.slice(0, 5).map((item) => (
                  <li
                    key={item.id}
                    className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onToggleGrocery(item)}
                        aria-label={`Check off "${item.name}"`}
                        className="w-5 h-5 rounded border border-slate-300 hover:border-emerald-800 bg-white shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.category} · Added by {item.addedByName}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
                      {item.quantity}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right column: Monthly Spend Summary + House Announcements */}
        <div className="lg:col-span-5 space-y-6">
          {/* Monthly Spending Summary */}
          <section className="hearth-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {formatMonthLabel(currentMonthKey)} Spending
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  Fair share: {formatCurrency(monthlySummary.fairShareCents)} / member
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Log expense
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-4">
              {monthlySummary.byMember.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  No expenses logged for this month yet.
                </p>
              ) : (
                monthlySummary.byMember.map((m) => (
                  <div key={m.uid} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge name={m.displayName} color={m.avatarColor} size="sm" />
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {m.displayName}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(m.totalCents)}
                        </span>
                        <span className="ml-2 text-xs font-mono tabular-nums text-slate-500">
                          {m.percentOfTotal}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-800 rounded-full transition-[width] duration-300 ease-out"
                        style={{ width: `${Math.min(100, m.percentOfTotal)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* House Announcements Preview */}
          <section className="hearth-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  House Board
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pinned and recent family announcements
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                All notices
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {topAnnouncements.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <p className="text-sm text-slate-500">No announcements posted yet.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {topAnnouncements.map((ann) => (
                  <li key={ann.id} className="px-6 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {ann.title}
                      </h3>
                      {ann.pinned && (
                        <Pin
                          className="w-3.5 h-3.5 text-emerald-800 shrink-0 mt-0.5"
                          aria-label="Pinned announcement"
                        />
                      )}
                    </div>
                    <p className="text-sm text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                      {ann.body}
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      {ann.priority === 'urgent'
                        ? 'Urgent · '
                        : ann.priority === 'important'
                          ? 'Important · '
                          : ''}
                      {ann.authorName} · {formatRelativeTime(ann.createdAtMs)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Family Live Check-Ins & Recipe Book Shortcuts */}
          <section className="hearth-card divide-y divide-slate-100 overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Live Family Check-Ins
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {activeLocations.length > 0
                      ? activeLocations
                          .map((l) =>
                            l.statusNote ? `${l.displayName}: ${l.statusNote}` : l.displayName
                          )
                          .join(' · ')
                      : 'No active location shares right now'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Live map
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <UtensilsCrossed
                  className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    {todaysMeals.length > 0
                      ? `Today's Meals (${todayWeekday})`
                      : 'Family Recipe Book & Meals'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {todaysMeals.length > 0
                      ? todaysMeals
                          .map((m) => `${m.mealSlot}: ${m.recipeTitle} (${m.assignedCookName})`)
                          .join(' · ')
                      : `${recipes.length} saved recipes · ${mealPlans.length} planned meals`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('recipes')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open recipes
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
