import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckSquare,
  MapPin,
  Megaphone,
  Paperclip,
  Receipt,
  Send,
  ShoppingBasket,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { resolveRecipeImageUrl } from '../data/recipeAssets';
import { AvatarBadge } from './AvatarBadge';
import type {
  ActiveTab,
  ChatMessage,
  ChoreItem,
  FamilyMember,
  FamilyRecipe,
  GroceryItem,
  HouseAnnouncement,
  HouseExpense,
  SharedAttachmentType,
} from '../types';
import {
  formatCurrency,
  formatRelativeTime,
  validateChatMessageInput,
} from '../utils/householdLogic';

interface SharedDraft {
  sharedType: Exclude<SharedAttachmentType, 'none'>;
  sharedRefId: string;
  sharedTitle: string;
  sharedMeta: string;
}

interface FamilyChatViewProps {
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  messages: ChatMessage[];
  groceries: GroceryItem[];
  chores: ChoreItem[];
  expenses: HouseExpense[];
  announcements: HouseAnnouncement[];
  recipes: FamilyRecipe[];
  onSendMessage: (input: {
    text: string;
    sharedType: SharedAttachmentType;
    sharedRefId: string;
    sharedTitle: string;
    sharedMeta: string;
  }) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

type PickerCategory = 'grocery' | 'chore' | 'expense' | 'announcement' | 'recipe';

const SHARED_TYPE_META: Record<
  Exclude<SharedAttachmentType, 'none'>,
  { label: string; tab: ActiveTab; icon: typeof ShoppingBasket }
> = {
  grocery: { label: 'Shared Grocery', tab: 'groceries', icon: ShoppingBasket },
  chore: { label: 'Shared Chore', tab: 'chores', icon: CheckSquare },
  expense: { label: 'Shared Expense', tab: 'expenses', icon: Receipt },
  announcement: { label: 'Shared Notice', tab: 'announcements', icon: Megaphone },
  recipe: { label: 'Shared Recipe', tab: 'recipes', icon: UtensilsCrossed },
  location: { label: 'Live Check-In', tab: 'map', icon: MapPin },
};

const PICKER_TABS: { id: PickerCategory; label: string }[] = [
  { id: 'grocery', label: 'Groceries' },
  { id: 'chore', label: 'Chores' },
  { id: 'expense', label: 'Expenses' },
  { id: 'announcement', label: 'Announcements' },
  { id: 'recipe', label: 'Recipes' },
];

export function FamilyChatView({
  currentUid,
  isAdmin,
  members,
  messages,
  groceries,
  chores,
  expenses,
  announcements,
  recipes,
  onSendMessage,
  onDeleteMessage,
  onNavigate,
}: FamilyChatViewProps) {
  const [text, setText] = useState('');
  const [draftAttachment, setDraftAttachment] = useState<SharedDraft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<PickerCategory>('grocery');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const pickerItems = useMemo<SharedDraft[]>(() => {
    if (pickerCategory === 'grocery') {
      return groceries.slice(0, 12).map((item) => ({
        sharedType: 'grocery',
        sharedRefId: item.id,
        sharedTitle: item.name,
        sharedMeta: `${item.category} · ${item.quantity}${item.checked ? ' · In cart' : ''}`,
      }));
    }
    if (pickerCategory === 'chore') {
      return chores.slice(0, 12).map((chore) => ({
        sharedType: 'chore',
        sharedRefId: chore.id,
        sharedTitle: chore.title,
        sharedMeta: `${chore.room} · ${chore.assignedMemberName} · ${chore.dayOfWeek}`,
      }));
    }
    if (pickerCategory === 'expense') {
      return expenses.slice(0, 12).map((exp) => ({
        sharedType: 'expense',
        sharedRefId: exp.id,
        sharedTitle: exp.description,
        sharedMeta: `${formatCurrency(exp.amountCents)} · Paid by ${exp.paidByName}`,
      }));
    }
    if (pickerCategory === 'recipe') {
      return recipes.slice(0, 12).map((rec) => ({
        sharedType: 'recipe',
        sharedRefId: rec.id,
        sharedTitle: rec.title,
        sharedMeta: `${rec.mealCategory} · ${rec.prepMinutes} min · ${rec.servings} servings`,
      }));
    }
    return announcements.slice(0, 12).map((ann) => ({
      sharedType: 'announcement',
      sharedRefId: ann.id,
      sharedTitle: ann.title,
      sharedMeta: `Posted by ${ann.authorName}`,
    }));
  }, [pickerCategory, groceries, chores, expenses, announcements, recipes]);

  const submitMessage = async () => {
    setError(null);
    const parsed = validateChatMessageInput({
      text,
      sharedType: draftAttachment?.sharedType ?? 'none',
      sharedRefId: draftAttachment?.sharedRefId ?? '',
      sharedTitle: draftAttachment?.sharedTitle ?? '',
      sharedMeta: draftAttachment?.sharedMeta ?? '',
    });

    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    setSending(true);
    try {
      await onSendMessage(parsed.data);
      setText('');
      setDraftAttachment(null);
      setPickerOpen(false);
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending) {
        void submitMessage();
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Family Chat
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Private household messages with one-tap sharing for groceries, chores, expenses, and
            notices.
          </p>
        </div>
        <div className="flex items-center gap-2.5 text-xs text-slate-500">
          <div className="flex items-center gap-1" aria-hidden="true">
            {members.slice(0, 5).map((member) => (
              <AvatarBadge
                key={member.uid}
                name={member.displayName}
                color={member.avatarColor}
                size="sm"
              />
            ))}
          </div>
          <span className="font-mono tabular-nums text-slate-600">
            {members.length} {members.length === 1 ? 'member' : 'members'}
          </span>
        </div>
      </div>

      {/* Main Chat Container */}
      <section
        aria-label="Family chat thread"
        className="hearth-card flex flex-col min-h-[480px] sm:min-h-[540px] max-h-[calc(100vh-210px)] overflow-hidden"
      >
        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {messages.length === 0 ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-slate-800">No family messages yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Start a conversation below or attach a grocery item, weekly chore, or expense to
                share with everyone at home.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderUid === currentUid;
              const canDelete = isAdmin || isMine;
              const sharedMetaInfo =
                msg.sharedType !== 'none' ? SHARED_TYPE_META[msg.sharedType] : null;
              const SharedIcon = sharedMetaInfo?.icon ?? ShoppingBasket;

              return (
                <article
                  key={msg.id}
                  className={`flex items-start gap-3 group ${
                    isMine ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <AvatarBadge name={msg.senderName} color={msg.senderColor} size="sm" />

                  <div
                    className={`flex-1 max-w-xl flex flex-col ${
                      isMine ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 text-xs text-slate-500 mb-1 ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <span className="font-medium text-slate-800">
                        {isMine ? `${msg.senderName} (You)` : msg.senderName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <time className="font-mono tabular-nums text-[11px] text-slate-400">
                        {formatRelativeTime(msg.createdAtMs)}
                      </time>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void onDeleteMessage(msg.id)}
                          aria-label={`Delete message from ${msg.senderName}`}
                          className="p-1 text-slate-300 hover:text-rose-600 focus:text-rose-600 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div
                      className={`rounded-xl px-4 py-2.5 text-sm leading-relaxed border shadow-2xs ${
                        isMine
                          ? 'bg-emerald-900 text-white border-emerald-900'
                          : 'bg-slate-50/90 text-slate-800 border-slate-200/90'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                      {sharedMetaInfo && msg.sharedTitle && (() => {
                        const sharedRecipe =
                          msg.sharedType === 'recipe'
                            ? recipes.find((r) => r.id === msg.sharedRefId)
                            : undefined;
                        const recipeThumb = sharedRecipe
                          ? resolveRecipeImageUrl(sharedRecipe.imageUrl)
                          : '';

                        return (
                          <button
                            type="button"
                            onClick={() => onNavigate(sharedMetaInfo.tab)}
                            className={`mt-2.5 w-full text-left rounded-lg px-3 py-2 border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                              isMine
                                ? 'bg-emerald-950/50 border-emerald-700/60 hover:bg-emerald-950/80 text-white'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {recipeThumb ? (
                                <img
                                  src={recipeThumb}
                                  alt={msg.sharedTitle}
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded-md object-cover border border-white/20 shrink-0"
                                />
                              ) : (
                                <SharedIcon
                                  className={`w-4 h-4 shrink-0 ${
                                    isMine ? 'text-emerald-200' : 'text-emerald-800'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p
                                  className={`text-[11px] font-medium uppercase tracking-wider ${
                                    isMine ? 'text-emerald-200' : 'text-slate-500'
                                  }`}
                                >
                                  {sharedMetaInfo.label}
                                </p>
                                <p className="text-sm font-semibold truncate">{msg.sharedTitle}</p>
                                {msg.sharedMeta && (
                                  <p
                                    className={`text-xs truncate mt-0.5 font-mono tabular-nums ${
                                      isMine ? 'text-emerald-100/90' : 'text-slate-500'
                                    }`}
                                  >
                                    {msg.sharedMeta}
                                  </p>
                                )}
                              </div>
                            </div>
                            <ArrowUpRight
                              className={`w-4 h-4 shrink-0 ${
                                isMine ? 'text-emerald-200' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                </article>
              );
            })
          )}
          <div ref={feedEndRef} />
        </div>

        {/* Share Household Item Picker Drawer */}
        {pickerOpen && (
          <div className="border-t border-slate-200 bg-slate-50/90 px-4 sm:px-6 py-4 space-y-3 animate-hearth-view">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar" role="tablist" aria-label="Share item category">
                {PICKER_TABS.map((tab) => {
                  const active = pickerCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPickerCategory(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-emerald-900 text-white'
                          : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close item picker"
                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {pickerItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No items in this section yet to share.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                {pickerItems.map((item) => {
                  const isSelected =
                    draftAttachment?.sharedType === item.sharedType &&
                    draftAttachment?.sharedRefId === item.sharedRefId;
                  return (
                    <button
                      key={`${item.sharedType}_${item.sharedRefId}`}
                      type="button"
                      onClick={() => {
                        setDraftAttachment(item);
                        setPickerOpen(false);
                        setError(null);
                      }}
                      className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50 border-emerald-800 text-slate-900'
                          : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
                      }`}
                    >
                      <p className="text-xs font-semibold truncate">{item.sharedTitle}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5 font-mono tabular-nums">
                        {item.sharedMeta}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Composer Form */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-slate-200 bg-white px-4 sm:px-6 py-4 space-y-3"
        >
          {draftAttachment && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-800">
                  {SHARED_TYPE_META[draftAttachment.sharedType].label}
                </p>
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {draftAttachment.sharedTitle}
                </p>
                <p className="text-[11px] text-slate-500 truncate font-mono tabular-nums">
                  {draftAttachment.sharedMeta}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftAttachment(null)}
                aria-label="Remove attached item"
                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex-1">
              <label htmlFor="family-chat-input" className="sr-only">
                Message family
              </label>
              <textarea
                id="family-chat-input"
                rows={1}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  draftAttachment
                    ? 'Add a note about this shared item (optional)...'
                    : 'Write a message to your family...'
                }
                className="w-full min-h-[42px] max-h-32 resize-y px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800 placeholder:text-slate-400"
              />
            </div>

            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPickerOpen((prev) => !prev)}
                aria-expanded={pickerOpen}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  pickerOpen || draftAttachment
                    ? 'bg-emerald-50 border-emerald-800 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
                <span>Share item</span>
              </button>

              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{sending ? 'Sending...' : 'Send'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
