import { useState, type FormEvent } from 'react';
import { Check, Pin, Plus, Trash2 } from 'lucide-react';
import type { AnnouncementPriority, FamilyMember, HouseAnnouncement } from '../types';
import {
  formatRelativeTime,
  LIMITS,
  validateAnnouncementInput,
} from '../utils/householdLogic';

interface AnnouncementsViewProps {
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  announcements: HouseAnnouncement[];
  onAddAnnouncement: (input: {
    title: string;
    body: string;
    priority: AnnouncementPriority;
    pinned: boolean;
  }) => Promise<void>;
  onToggleAck: (ann: HouseAnnouncement) => Promise<void>;
  onTogglePin: (ann: HouseAnnouncement) => Promise<void>;
  onDeleteAnnouncement: (annId: string) => Promise<void>;
}

export function AnnouncementsView({
  currentUid,
  isAdmin,
  members,
  announcements,
  onAddAnnouncement,
  onToggleAck,
  onTogglePin,
  onDeleteAnnouncement,
}: AnnouncementsViewProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [pinned, setPinned] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const memberNameMap = new Map(members.map((m) => [m.uid, m.displayName]));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const result = validateAnnouncementInput({ title, body, priority });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setSubmitting(true);
    try {
      await onAddAnnouncement({ ...result.data, pinned });
      setTitle('');
      setBody('');
      setPriority('normal');
      setPinned(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Compose Announcement */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
          Post a House Announcement
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-8">
              <label
                htmlFor="ann-title"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Headline
              </label>
              <input
                id="ann-title"
                type="text"
                value={title}
                maxLength={LIMITS.ANNOUNCEMENT_TITLE_MAX}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Package arriving before 5 PM, Dinner plan for Friday"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
              />
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="ann-priority"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Priority
              </label>
              <select
                id="ann-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
              >
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ann-body" className="block text-xs font-medium text-slate-600 mb-1">
              Details
            </label>
            <textarea
              id="ann-body"
              rows={3}
              value={body}
              maxLength={LIMITS.ANNOUNCEMENT_BODY_MAX}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write the house update for everyone..."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800 resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="w-4 h-4 accent-emerald-900 rounded"
              />
              Pin to top of house board
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Post Announcement
            </button>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {formError}
            </p>
          )}
        </form>
      </section>

      {/* Announcements Feed */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Family Board{' '}
            <span className="font-mono tabular-nums text-slate-500 ml-1">
              ({announcements.length})
            </span>
          </h2>
        </div>

        {announcements.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No house announcements yet. Post the first update above.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="announcements-list">
            {announcements.map((ann) => {
              const acknowledged = ann.acknowledgedBy.includes(currentUid);
              const canManage = isAdmin || ann.authorUid === currentUid;
              const ackNames = ann.acknowledgedBy
                .map((uid) => memberNameMap.get(uid))
                .filter(Boolean)
                .join(', ');

              return (
                <li key={ann.id} className="px-6 py-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs mb-1">
                        {ann.pinned && (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-900">
                            <Pin className="w-3 h-3" aria-hidden="true" />
                            Pinned
                          </span>
                        )}
                        {ann.pinned && <span className="text-slate-300" aria-hidden="true">·</span>}
                        <span
                          className={
                            ann.priority === 'urgent'
                              ? 'font-semibold text-red-700'
                              : ann.priority === 'important'
                                ? 'font-semibold text-amber-800'
                                : 'text-slate-500'
                          }
                        >
                          {ann.priority === 'urgent'
                            ? 'Urgent notice'
                            : ann.priority === 'important'
                              ? 'Important'
                              : 'House note'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500">{ann.authorName}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500 font-mono tabular-nums">
                          {formatRelativeTime(ann.createdAtMs)}
                        </span>
                      </div>

                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {ann.title}
                      </h3>
                      <p className="text-sm text-slate-700 leading-relaxed mt-1.5 whitespace-pre-line">
                        {ann.body}
                      </p>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onTogglePin(ann)}
                          aria-label={
                            ann.pinned
                              ? `Unpin "${ann.title}"`
                              : `Pin "${ann.title}"`
                          }
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            ann.pinned
                              ? 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100'
                              : 'text-slate-400 hover:text-slate-700'
                          }`}
                        >
                          <Pin className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAnnouncement(ann.id)}
                          aria-label={`Delete announcement "${ann.title}"`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <p className="text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        {ann.acknowledgedBy.length}
                      </span>{' '}
                      acknowledged{ackNames ? ` (${ackNames})` : ''}
                    </p>

                    <button
                      type="button"
                      onClick={() => onToggleAck(ann)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        acknowledged
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      {acknowledged ? 'Acknowledged' : 'Got it'}
                    </button>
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
