import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  Sparkles,
  Users,
} from 'lucide-react';
import type { AvatarColor } from '../types';
import {
  AVATAR_COLORS,
  DEMO_INVITE_CODE,
  LIMITS,
  normalizeInviteCode,
  validateHouseholdNameInput,
} from '../utils/householdLogic';
import { AvatarBadge } from './AvatarBadge';
import { NestLoopLogo } from './NestLoopLogo';

interface NestOnboardingScreenProps {
  userEmail: string;
  userName: string;
  initialTab?: 'create' | 'join';
  isPreviewFallback: boolean;
  onCreateNest: (input: {
    name: string;
    avatarColor: AvatarColor;
  }) => Promise<{ ok: boolean; inviteCode?: string; householdName?: string; error?: string }>;
  onJoinNest: (input: {
    code: string;
    avatarColor: AvatarColor;
  }) => Promise<{ ok: boolean; error?: string }>;
  onEnterCreatedNest: () => void;
  onSignOut: () => void;
}

const COLOR_OPTIONS: { id: AvatarColor; label: string; dotClass: string }[] = [
  { id: 'spruce', label: 'Forest', dotClass: 'bg-emerald-800' },
  { id: 'teal', label: 'Mint', dotClass: 'bg-[#2BB3A3]' },
  { id: 'rose', label: 'Coral', dotClass: 'bg-[#F26649]' },
  { id: 'indigo', label: 'Indigo', dotClass: 'bg-indigo-700' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-amber-600' },
  { id: 'slate', label: 'Slate', dotClass: 'bg-slate-700' },
];

export function NestOnboardingScreen({
  userEmail,
  userName,
  initialTab = 'create',
  isPreviewFallback,
  onCreateNest,
  onJoinNest,
  onEnterCreatedNest,
  onSignOut,
}: NestOnboardingScreenProps) {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(initialTab);
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(AVATAR_COLORS[0]);

  // Create Nest state
  const [householdName, setHouseholdName] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdNest, setCreatedNest] = useState<{ name: string; inviteCode: string } | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);

  // Join Nest 6-digit box state
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (activeTab === 'join' && !createdNest) {
      inputRefs.current[0]?.focus();
    }
  }, [activeTab, createdNest]);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);

    const parsed = validateHouseholdNameInput(householdName);
    if (!parsed.ok) {
      setCreateError(parsed.error);
      return;
    }

    setCreateBusy(true);
    try {
      const res = await onCreateNest({
        name: parsed.data.name,
        avatarColor,
      });
      if (!res.ok) {
        setCreateError(res.error || 'Could not create your family Nest.');
        return;
      }
      setCreatedNest({
        name: res.householdName || parsed.data.name,
        inviteCode: res.inviteCode || '',
      });
    } finally {
      setCreateBusy(false);
    }
  }

  async function handleCopyInviteCode() {
    if (!createdNest?.inviteCode || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(createdNest.inviteCode);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2400);
    } catch {
      setCodeCopied(false);
    }
  }

  function handleDigitChange(index: number, rawVal: string) {
    setJoinError(null);
    const cleaned = normalizeInviteCode(rawVal);

    // Handle multi-character input/paste inside a single box
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < LIMITS.INVITE_CODE_LEN; i += 1) {
        next[i] = cleaned[i] || '';
      }
      setDigits(next);
      const focusIdx = Math.min(cleaned.length, LIMITS.INVITE_CODE_LEN - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);

    if (cleaned && index < LIMITS.INVITE_CODE_LEN - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < LIMITS.INVITE_CODE_LEN - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pastedText = e.clipboardData.getData('text');
    const cleaned = normalizeInviteCode(pastedText);
    if (!cleaned) return;

    e.preventDefault();
    setJoinError(null);
    const next = Array.from({ length: LIMITS.INVITE_CODE_LEN }, (_, idx) => cleaned[idx] || '');
    setDigits(next);
    const targetIdx = Math.min(cleaned.length - 1, LIMITS.INVITE_CODE_LEN - 1);
    inputRefs.current[Math.max(0, targetIdx)]?.focus();
  }

  function fillDemoCode() {
    setJoinError(null);
    setDigits(DEMO_INVITE_CODE.split(''));
  }

  async function handleJoinSubmit(e: FormEvent) {
    e.preventDefault();
    setJoinError(null);
    const code = digits.join('');
    if (code.length < LIMITS.INVITE_CODE_LEN) {
      setJoinError('Enter all 6 characters of your family invite code.');
      return;
    }

    setJoinBusy(true);
    try {
      const res = await onJoinNest({ code, avatarColor });
      if (!res.ok) {
        setJoinError(res.error || 'No household matched that invite code.');
      }
    } finally {
      setJoinBusy(false);
    }
  }

  const joinedCode = digits.join('');

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1E293B] flex flex-col overflow-x-hidden">
      {isPreviewFallback && (
        <div
          role="status"
          className="bg-[#1E293B] text-white px-4 py-2 text-xs text-center flex flex-wrap items-center justify-center gap-2"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" aria-hidden="true" />
          <span>
            Interactive Preview Mode — create a new Nest or join using demo code{' '}
            <strong className="font-mono text-white">{DEMO_INVITE_CODE}</strong>. Connect Firebase
            in AI Studio for live cloud persistence.
          </span>
        </div>
      )}

      {/* Top Navigation */}
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-2 flex items-center justify-between gap-4">
        <NestLoopLogo size="sm" />
        <div className="flex items-center gap-3 min-w-0">
          <span className="hidden sm:inline text-xs font-mono text-[#64748B] truncate max-w-[220px]">
            {userEmail}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#1E293B] bg-white border border-[#E2D8CE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Centered Onboarding Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-[#ECE4DC] shadow-[0_24px_60px_-20px_rgba(30,41,59,0.12)] p-6 sm:p-8 space-y-6 animate-hearth-view">
          {createdNest ? (
            /* Step 2 after Create: Shareable 6-Digit Invite Code Badge */
            <div className="space-y-6 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E6F7F5] text-[#158074] flex items-center justify-center">
                <Check className="w-6 h-6" aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-extrabold text-[#1E293B]">
                  {createdNest.name} is ready!
                </h1>
                <p className="text-sm text-[#64748B]">
                  Share this 6-digit invite code so your family members can join your shared Nest.
                </p>
              </div>

              <div className="bg-[#E6F7F5] border border-[#BEEAE4] rounded-2xl p-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[#158074]">
                  Share your 6-digit Invite Code
                </p>
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  <span
                    data-testid="created-invite-code"
                    className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold tracking-[0.22em] text-[#1E293B] bg-white px-5 py-2.5 rounded-xl border border-[#BEEAE4] shadow-2xs"
                  >
                    {createdNest.inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteCode()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-[#158074] bg-white hover:bg-[#FAF6F0] border border-[#BEEAE4] rounded-xl transition-colors cursor-pointer"
                  >
                    {codeCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-[#0F655B]">
                  You can also view this code anytime inside Family Access.
                </p>
              </div>

              <button
                type="button"
                onClick={onEnterCreatedNest}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold text-white bg-[#F26649] hover:bg-[#E15336] rounded-xl shadow-[0_10px_24px_-10px_rgba(242,102,73,0.65)] transition-all cursor-pointer"
              >
                <span>Enter NestLoop Dashboard</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            /* Initial Setup Screen: Create a New Family Nest vs Join with a 6-Digit Invite Code */
            <>
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-extrabold text-[#1E293B]">
                  Set Up Your Nest
                </h1>
                <p className="text-sm text-[#64748B]">
                  Hi {userName}, start a new family household or enter a 6-digit invite code from
                  someone at home.
                </p>
              </div>

              {/* Onboarding Option Tabs */}
              <div
                role="tablist"
                aria-label="Nest setup options"
                className="grid grid-cols-2 p-1 bg-[#FAF6F0] border border-[#ECE4DC] rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'create'}
                  onClick={() => {
                    setActiveTab('create');
                    setJoinError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                    activeTab === 'create'
                      ? 'bg-white text-[#1E293B] shadow-xs'
                      : 'text-[#64748B] hover:text-[#1E293B]'
                  }`}
                >
                  <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Create a New Nest</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'join'}
                  onClick={() => {
                    setActiveTab('join');
                    setCreateError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                    activeTab === 'join'
                      ? 'bg-white text-[#1E293B] shadow-xs'
                      : 'text-[#64748B] hover:text-[#1E293B]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Join with Invite Code</span>
                </button>
              </div>

              {/* Shared Member Avatar Color Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#334155]">
                    Pick your member avatar color
                  </span>
                  <AvatarBadge name={userName} color={avatarColor} size="sm" />
                </div>
                <div
                  role="radiogroup"
                  aria-label="Pick member avatar color"
                  className="grid grid-cols-3 sm:grid-cols-6 gap-2"
                >
                  {COLOR_OPTIONS.map((opt) => {
                    const selected = avatarColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setAvatarColor(opt.id)}
                        className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-xl border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#E6F7F5] border-[#2BB3A3] text-[#0F655B] font-semibold'
                            : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${opt.dotClass}`} aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeTab === 'create' ? (
                <form onSubmit={handleCreateSubmit} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="household-name-setup"
                      className="block text-xs font-semibold text-[#334155] mb-1.5"
                    >
                      Household name
                    </label>
                    <input
                      id="household-name-setup"
                      type="text"
                      maxLength={LIMITS.HOUSEHOLD_NAME_MAX}
                      value={householdName}
                      onChange={(e) => {
                        setHouseholdName(e.target.value);
                        setCreateError(null);
                      }}
                      placeholder="e.g., The Sharma Home"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:border-[#2BB3A3] focus:ring-2 focus:ring-[#2BB3A3]/20"
                    />
                    <p className="text-xs text-[#64748B] mt-1.5">
                      We&apos;ll generate a unique 6-digit family invite code you can share right
                      away.
                    </p>
                  </div>

                  {createError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 px-3.5 py-2.5 text-xs text-red-900 bg-red-50 border border-red-200 rounded-xl"
                    >
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{createError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={createBusy}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold text-white bg-[#F26649] hover:bg-[#E15336] disabled:opacity-60 rounded-xl shadow-[0_10px_24px_-10px_rgba(242,102,73,0.65)] transition-all cursor-pointer"
                  >
                    {createBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>{createBusy ? 'Creating Family Nest...' : 'Create Family Nest'}</span>
                    {!createBusy && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinSubmit} className="space-y-4" noValidate>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#334155]">
                        Enter 6-digit Family Invite Code
                      </label>
                      {isPreviewFallback && (
                        <button
                          type="button"
                          onClick={fillDemoCode}
                          className="text-xs font-semibold text-[#158074] hover:underline cursor-pointer"
                        >
                          Fill demo ({DEMO_INVITE_CODE})
                        </button>
                      )}
                    </div>

                    {/* 6 Clean Auto-Advancing Character Input Boxes */}
                    <div
                      className="grid grid-cols-6 gap-2 sm:gap-2.5"
                      role="group"
                      aria-label="6-digit invite code characters"
                    >
                      {digits.map((char, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            inputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="text"
                          autoCapitalize="characters"
                          autoComplete="one-time-code"
                          maxLength={6}
                          aria-label={`Invite code character ${idx + 1}`}
                          data-testid={`invite-code-digit-${idx}`}
                          value={char}
                          onChange={(e) => handleDigitChange(idx, e.target.value)}
                          onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                          onPaste={handleDigitPaste}
                          className="w-full h-12 sm:h-14 text-center font-mono tabular-nums text-lg sm:text-xl font-bold uppercase text-[#1E293B] bg-[#FAF6F0]/60 border border-[#CBD5E1] rounded-xl focus:bg-white focus:outline-none focus:border-[#2BB3A3] focus:ring-2 focus:ring-[#2BB3A3]/25 transition-all"
                        />
                      ))}
                    </div>

                    <p className="text-xs text-[#64748B]">
                      Paste all 6 characters or type each letter/number. Ask a family member for their
                      Nest code.
                    </p>
                  </div>

                  {joinError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 px-3.5 py-2.5 text-xs text-red-900 bg-red-50 border border-red-200 rounded-xl"
                    >
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{joinError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={joinBusy || joinedCode.length < LIMITS.INVITE_CODE_LEN}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold text-white bg-[#2BB3A3] hover:bg-[#229688] disabled:opacity-55 rounded-xl shadow-[0_10px_24px_-10px_rgba(43,179,163,0.55)] transition-all cursor-pointer"
                  >
                    {joinBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <Users className="w-4 h-4" aria-hidden="true" />
                    <span>{joinBusy ? 'Joining Nest...' : 'Join Family Nest'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
