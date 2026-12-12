import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Check, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ChoreItem, ChoreRoom, DayOfWeek, FamilyMember, HouseholdDoc } from '../types';
import {
  CHORE_ROOMS,
  DAYS_OF_WEEK,
  formatWeekRange,
  LIMITS,
  validateChoreInput,
} from '../utils/householdLogic';
import { AvatarBadge } from './AvatarBadge';

interface ChoresViewProps {
  household: HouseholdDoc | null;
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  chores: ChoreItem[];
  onAddChore: (input: {
    title: string;
    room: ChoreRoom;
    dayOfWeek: DayOfWeek;
    rotatesWeekly: boolean;
    assignedMemberUid: string;
    notes: string;
  }) => Promise<void>;
  onToggleChore: (chore: ChoreItem) => Promise<void>;
  onReassignChore: (chore: ChoreItem, newMemberUid: string) => Promise<void>;
  onRotateWeek: () => Promise<void>;
  onDeleteChore: (choreId: string) => Promise<void>;
}

export function ChoresView({
  household,
  currentUid,
  isAdmin,
  members,
  chores,
  onAddChore,
  onToggleChore,
  onReassignChore,
  onRotateWeek,
  onDeleteChore,
}: ChoresViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [room, setRoom] = useState<ChoreRoom>('Kitchen');
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>('Mon');
  const [rotatesWeekly, setRotatesWeekly] = useState(true);
  const [assignedMemberUid, setAssignedMemberUid] = useState(
    members[0]?.uid || currentUid
  );
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [rotating, setRotating] = useState(false);

  const [memberFilter, setMemberFilter] = useState<string>('all');

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.uid, m])),
    [members]
  );

  const filteredChores = useMemo(() => {
    if (memberFilter === 'all') return chores;
    if (memberFilter === 'mine') {
      return chores.filter((c) => c.assignedMemberUid === currentUid);
    }
    return chores.filter((c) => c.assignedMemberUid === memberFilter);
  }, [chores, memberFilter, currentUid]);

  const doneCount = chores.filter((c) => c.status === 'done').length;
  const pct = chores.length > 0 ? Math.round((doneCount / chores.length) * 100) : 0;

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const targetUid = assignedMemberUid || members[0]?.uid || currentUid;
    const result = validateChoreInput({
      title,
      room,
      dayOfWeek,
      assignedMemberUid: targetUid,
      notes,
    });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setSubmitting(true);
    try {
      await onAddChore({
        ...result.data,
        rotatesWeekly,
      });
      setTitle('');
      setNotes('');
      setShowAddForm(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRotate() {
    setRotating(true);
    try {
      await onRotateWeek();
    } finally {
      setRotating(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Weekly rotation header bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Active Chore Week · Rotation #{household?.rotationCount ?? 0}
          </p>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {household ? formatWeekRange(household.currentWeekStart) : 'Current Week'}
          </h2>
          <div className="flex items-center gap-3 pt-1">
            <div className="w-40 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-800 rounded-full transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {doneCount}/{chores.length} completed ({pct}%)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {showAddForm ? 'Close Form' : 'Add Chore'}
          </button>

          <button
            type="button"
            onClick={handleRotate}
            disabled={rotating || chores.length === 0 || members.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${rotating ? 'animate-spin' : ''}`} aria-hidden="true" />
            Rotate Week
          </button>
        </div>
      </section>

      {/* Add Chore Form */}
      {showAddForm && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-4">
            New Weekly Chore
          </h3>
          <form onSubmit={handleAddSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label htmlFor="chore-title" className="block text-xs font-medium text-slate-600 mb-1">
                  Chore title
                </label>
                <input
                  id="chore-title"
                  type="text"
                  value={title}
                  maxLength={LIMITS.CHORE_TITLE_MAX}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Empty dishwasher & wipe counters"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="chore-room" className="block text-xs font-medium text-slate-600 mb-1">
                  Area
                </label>
                <select
                  id="chore-room"
                  value={room}
                  onChange={(e) => setRoom(e.target.value as ChoreRoom)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                >
                  {CHORE_ROOMS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="chore-day" className="block text-xs font-medium text-slate-600 mb-1">
                  Target Day
                </label>
                <select
                  id="chore-day"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                >
                  {DAYS_OF_WEEK.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label htmlFor="chore-member" className="block text-xs font-medium text-slate-600 mb-1">
                  Assign to
                </label>
                <select
                  id="chore-member"
                  value={assignedMemberUid}
                  onChange={(e) => setAssignedMemberUid(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-8">
                <label htmlFor="chore-notes" className="block text-xs font-medium text-slate-600 mb-1">
                  Instructions (optional)
                </label>
                <input
                  id="chore-notes"
                  type="text"
                  value={notes}
                  maxLength={LIMITS.CHORE_NOTES_MAX}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Supplies location or checklist tip"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="md:col-span-4 pt-4 md:pt-5 flex items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rotatesWeekly}
                    onChange={(e) => setRotatesWeekly(e.target.checked)}
                    className="w-4 h-4 accent-emerald-900 rounded"
                  />
                  Rotate weekly
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Save Chore
                </button>
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {formError}
              </p>
            )}
          </form>
        </section>
      )}

      {/* Member filter tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter chores by family member"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={memberFilter === 'all'}
            onClick={() => setMemberFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              memberFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Chores ({chores.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={memberFilter === 'mine'}
            onClick={() => setMemberFilter('mine')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              memberFilter === 'mine'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            My Chores
          </button>
          {members.map((m) => (
            <button
              key={m.uid}
              type="button"
              role="tab"
              aria-selected={memberFilter === m.uid}
              onClick={() => setMemberFilter(m.uid)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                memberFilter === m.uid
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m.displayName}
            </button>
          ))}
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Bell className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
          Reassigning or completing a chore alerts family members instantly.
        </p>
      </div>

      {/* Chore list */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredChores.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            {chores.length === 0
              ? 'No chores configured yet. Click "Add Chore" above to create your rotating schedule.'
              : 'No chores assigned under this filter.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="chores-list">
            {filteredChores.map((chore) => {
              const isDone = chore.status === 'done';
              const assignee = memberMap.get(chore.assignedMemberUid);
              const canDelete = isAdmin || chore.createdByUid === currentUid;

              return (
                <li
                  key={chore.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleChore(chore)}
                      aria-label={
                        isDone
                          ? `Mark "${chore.title}" pending`
                          : `Mark "${chore.title}" done`
                      }
                      className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isDone
                          ? 'bg-emerald-800 border-emerald-800 text-white'
                          : 'border-slate-300 hover:border-emerald-800 bg-white'
                      }`}
                    >
                      {isDone && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                    </button>

                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          isDone ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {chore.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {chore.room} · {chore.dayOfWeek} ·{' '}
                        {chore.rotatesWeekly ? 'Rotates weekly' : 'Fixed assignment'}
                        {isDone && chore.completedByName
                          ? ` · Done by ${chore.completedByName}`
                          : ''}
                      </p>
                      {chore.notes && (
                        <p className="text-xs text-slate-500 mt-1">{chore.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pl-8 sm:pl-0 shrink-0">
                    <div className="flex items-center gap-2">
                      <AvatarBadge
                        name={chore.assignedMemberName}
                        color={assignee?.avatarColor || 'slate'}
                        size="sm"
                      />
                      <select
                        aria-label={`Reassign "${chore.title}"`}
                        value={chore.assignedMemberUid}
                        onChange={(e) => onReassignChore(chore, e.target.value)}
                        className="text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-slate-300 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-emerald-800 cursor-pointer"
                      >
                        {members.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteChore(chore.id)}
                        aria-label={`Delete chore "${chore.title}"`}
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
