import { useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Sparkles,
  X,
} from 'lucide-react';
import { NestLoopLogo } from './NestLoopLogo';
import { validateEmailAuthInput, isValidEmail, LIMITS } from '../utils/householdLogic';

interface SignInScreenProps {
  firebaseConfigured: boolean;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (input: { email: string; password: string }) => Promise<boolean>;
  onEmailSignUp: (input: { email: string; password: string; displayName: string }) => Promise<boolean>;
  onResetPassword: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onEnterPreview: (options?: { startOnboardingJoin?: boolean }) => void;
  joinIntent: boolean;
  onSelectJoinIntent: (active: boolean) => void;
  busy: boolean;
  error: string | null;
}

export function SignInScreen({
  firebaseConfigured,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onResetPassword,
  onEnterPreview,
  joinIntent,
  onSelectJoinIntent,
  busy,
  error,
}: SignInScreenProps) {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Forgot password modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const combinedError = localError || error;

  function switchAuthMode(nextMode: 'signin' | 'signup') {
    setAuthMode(nextMode);
    setLocalError(null);
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const parsed = validateEmailAuthInput({
      email,
      password,
      displayName,
      mode: authMode,
    });
    if (!parsed.ok) {
      setLocalError(parsed.error);
      return;
    }

    if (authMode === 'signin') {
      await onEmailSignIn({ email: parsed.data.email, password: parsed.data.password });
    } else {
      await onEmailSignUp(parsed.data);
    }
  }

  function handleJoinBannerClick() {
    onSelectJoinIntent(true);
    setLocalError(null);
    emailInputRef.current?.focus();
    emailInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function openResetModal() {
    setResetEmail(email.trim());
    setResetError(null);
    setResetSuccess(null);
    setResetOpen(true);
  }

  async function handleResetSubmit(e: FormEvent) {
    e.preventDefault();
    setResetError(null);
    setResetSuccess(null);

    const trimmed = resetEmail.trim().toLowerCase();
    if (!isValidEmail(trimmed)) {
      setResetError('Enter a valid email address.');
      return;
    }

    setResetBusy(true);
    try {
      const result = await onResetPassword(trimmed);
      if (!result.ok) {
        setResetError(result.error || 'Unable to send reset email.');
      } else {
        setResetSuccess(
          firebaseConfigured
            ? `Password reset link sent to ${trimmed}. Check your inbox.`
            : `Preview mode: reset link simulated for ${trimmed}.`
        );
      }
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1E293B] flex flex-col overflow-x-hidden">
      {/* Unconfigured Firebase Preview Guidance Banner */}
      {!firebaseConfigured && (
        <div
          role="status"
          className="bg-[#1E293B] text-white px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#5EEAD4]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Interactive Local Preview Mode
          </span>
          <span className="text-slate-200">
            Firebase credentials are not connected yet. Sign in or use demo invite code{' '}
            <strong className="font-mono text-white">NEST26</strong> — connect Firebase in AI Studio
            for live cloud sync.
          </span>
        </div>
      )}

      {/* Split-Screen Container (Desktop 2-col 1440px, Mobile single-column) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Panel: Brand Hero & Kitchen Checklist Illustration (#FAF6F0) */}
        <section className="lg:col-span-6 xl:col-span-7 bg-[#FAF6F0] px-5 pt-7 pb-6 sm:px-10 sm:pt-10 lg:px-14 lg:py-12 xl:px-20 flex flex-col justify-between items-center lg:items-start text-center lg:text-left">
          {/* Top-left Logo on Desktop, Centered on Mobile */}
          <div className="w-full max-w-xl flex items-center justify-center lg:justify-between gap-4">
            <NestLoopLogo size="lg" />
            <button
              type="button"
              onClick={() => onEnterPreview({ startOnboardingJoin: joinIntent })}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#158074] hover:text-[#0F655B] hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Try Interactive Demo</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Headline + Tagline + Cozy Kitchen Checklist Vector */}
          <div className="w-full max-w-xl my-6 lg:my-8 space-y-5">
            <div className="space-y-3">
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[3.1rem] font-extrabold tracking-tight text-[#1E293B] leading-[1.08] [text-wrap:balance]">
                Keep your home in the loop.
              </h1>
              <p className="text-base sm:text-lg text-[#475569] font-medium leading-relaxed">
                Home Chores &amp; Lists — Keep your family in sync
              </p>
            </div>

            {/* Cozy SVG Family Kitchen Checklist Illustration */}
            <div className="pt-2 lg:pt-4 flex justify-center lg:justify-start">
              <FamilyKitchenIllustration className="w-full max-w-[330px] sm:max-w-[430px] lg:max-w-[510px] h-auto" />
            </div>
          </div>

          {/* Quiet desktop footer line */}
          <p className="hidden lg:block text-xs text-[#64748B]">
            Private shared groceries, rotating weekly chores, recipes, and family announcements.
          </p>
        </section>

        {/* Right Panel: Centered Login/Signup Card (#FFFFFF on Desktop, Bottom Rounded Card on Mobile) */}
        <section className="lg:col-span-6 xl:col-span-5 lg:bg-white px-4 pb-8 pt-2 sm:px-8 lg:p-10 xl:p-14 flex items-center justify-center">
          <div className="w-full max-w-[430px] bg-white rounded-t-3xl rounded-b-2xl lg:rounded-2xl border border-[#ECE4DC] shadow-[0_24px_60px_-20px_rgba(30,41,59,0.14)] p-6 sm:p-8 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1E293B]">
                {authMode === 'signin' ? 'Welcome back home' : 'Create your family account'}
              </h2>
              <p className="text-sm text-[#64748B]">
                {authMode === 'signin'
                  ? 'Sign in to access your household lists and weekly chores.'
                  : 'Get started in seconds, then create or join a family Nest.'}
              </p>
            </div>

            {/* Active Join Intent Indicator when triggered from bottom banner */}
            {joinIntent && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#E6F7F5] border border-[#BEEAE4] text-xs text-[#0F655B]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Sign in below to enter your 6-digit Nest invite code
                </span>
                <button
                  type="button"
                  onClick={() => onSelectJoinIntent(false)}
                  aria-label="Clear invite code prompt"
                  className="p-0.5 text-[#158074] hover:text-[#0F655B] rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Continue with Google Button */}
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-[#1E293B] bg-white hover:bg-[#FAF6F0]/70 active:scale-[0.99] disabled:opacity-60 border border-[#CBD5E1] rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <GoogleColoredIcon className="w-4 h-4 shrink-0" />
              <span>Continue with Google</span>
            </button>

            {/* Divider */}
            <div className="relative flex items-center justify-center py-0.5">
              <div className="absolute inset-x-0 border-t border-[#E2E8F0]" aria-hidden="true" />
              <span className="relative bg-white px-3 text-xs font-medium text-[#64748B]">
                — or sign in with email —
              </span>
            </div>

            {/* Sign In / Create Account Toggle */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 p-1 bg-[#FAF6F0] border border-[#ECE4DC] rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'signin'}
                onClick={() => switchAuthMode('signin')}
                className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-white text-[#1E293B] shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'signup'}
                onClick={() => switchAuthMode('signup')}
                className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-white text-[#1E293B] shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Create Account
              </button>
            </div>

            {/* Inline Error Alert */}
            {combinedError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 px-3.5 py-3 text-xs sm:text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl"
              >
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{combinedError}</span>
              </div>
            )}

            {/* Email & Password Form */}
            <form onSubmit={handleEmailSubmit} className="space-y-3.5" noValidate>
              {authMode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Your name
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    maxLength={LIMITS.LABEL_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Maya Sharma"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:border-[#2BB3A3] focus:ring-2 focus:ring-[#2BB3A3]/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#334155] mb-1.5"
                >
                  Email address
                </label>
                <input
                  ref={emailInputRef}
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  maxLength={LIMITS.EMAIL_MAX}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@family.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:border-[#2BB3A3] focus:ring-2 focus:ring-[#2BB3A3]/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#334155]"
                  >
                    Password
                  </label>
                  {authMode === 'signin' && (
                    <button
                      type="button"
                      onClick={openResetModal}
                      className="text-xs font-semibold text-[#158074] hover:text-[#0F655B] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                    maxLength={LIMITS.PASSWORD_MAX}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      authMode === 'signup' ? 'At least 6 characters' : 'Enter your password'
                    }
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:border-[#2BB3A3] focus:ring-2 focus:ring-[#2BB3A3]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-[#1E293B] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-white bg-[#F26649] hover:bg-[#E15336] active:scale-[0.99] disabled:opacity-60 rounded-xl shadow-[0_10px_24px_-10px_rgba(242,102,73,0.65)] transition-all cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>
                  {busy
                    ? authMode === 'signin'
                      ? 'Signing In...'
                      : 'Creating Account...'
                    : authMode === 'signin'
                      ? 'Sign In'
                      : 'Create Account'}
                </span>
              </button>
            </form>

            {/* Interactive Preview Trigger (accessible on mobile & desktop) */}
            <div className="flex items-center justify-center pt-0.5">
              <button
                type="button"
                onClick={() => onEnterPreview({ startOnboardingJoin: true })}
                className="text-xs font-medium text-[#64748B] hover:text-[#1E293B] underline underline-offset-4 cursor-pointer"
              >
                {firebaseConfigured
                  ? 'Explore Interactive Preview (Code: NEST26)'
                  : 'Launch Interactive Preview Now (Code: NEST26)'}
              </button>
            </div>

            {/* Bottom Mint-Teal Invite Banner */}
            <button
              type="button"
              onClick={handleJoinBannerClick}
              className={`w-full text-left px-4 py-3.5 rounded-xl bg-[#E6F7F5] hover:bg-[#D7F2EE] border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                joinIntent ? 'border-[#2BB3A3] ring-2 ring-[#2BB3A3]/25' : 'border-[#BEEAE4]'
              }`}
            >
              <div>
                <p className="text-xs sm:text-sm font-semibold text-[#1E293B]">
                  Have a 6-digit Family Invite Code?
                </p>
                <p className="text-xs font-bold text-[#158074] mt-0.5">Join a Nest →</p>
              </div>
              <span className="w-8 h-8 rounded-lg bg-white text-[#158074] border border-[#BEEAE4] flex items-center justify-center shrink-0">
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </span>
            </button>
          </div>
        </section>
      </div>

      {/* Password Reset Modal */}
      {resetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-password-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#ECE4DC] shadow-2xl p-6 space-y-4 animate-hearth-modal">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#E6F7F5] text-[#158074] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="reset-password-title"
                    className="font-display text-base font-bold text-[#1E293B]"
                  >
                    Reset your password
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    We&apos;ll send a reset link to your email address.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                aria-label="Close password reset dialog"
                className="p-1.5 text-slate-400 hover:text-[#1E293B] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleResetSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="reset-email-input"
                  className="block text-xs font-semibold text-[#334155] mb-1.5"
                >
                  Account email
                </label>
                <input
                  id="reset-email-input"
                  type="email"
                  value={resetEmail}
                  maxLength={LIMITS.EMAIL_MAX}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@family.com"
                  autoFocus
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#1E293B] focus:outline-none focus:border-[#2BB3A3]"
                />
              </div>

              {resetError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {resetError}
                </p>
              )}

              {resetSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-2 p-3 rounded-xl bg-[#E6F7F5] border border-[#BEEAE4] text-xs font-medium text-[#0F655B]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{resetSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#1E293B] bg-[#FAF6F0] rounded-xl cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#F26649] hover:bg-[#E15336] disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {resetBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>Send Reset Email</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function GoogleColoredIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function FamilyKitchenIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 520 300"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Cozy family kitchen whiteboard and checklist illustration"
    >
      {/* Warm organic backdrop glow */}
      <ellipse cx="260" cy="256" rx="220" ry="26" fill="#EFE6DA" />
      <rect x="34" y="24" width="452" height="224" rx="24" fill="#FFFDF9" stroke="#EAE0D5" strokeWidth="2" />

      {/* Kitchen magnetic chalkboard / corkboard header */}
      <path d="M34 48C34 34.745 44.745 24 58 24H462C475.255 24 486 34.745 486 48V64H34V48Z" fill="#F4EDE4" />
      <circle cx="62" cy="44" r="6" fill="#F26649" />
      <circle cx="82" cy="44" r="6" fill="#2BB3A3" />
      <circle cx="102" cy="44" r="6" fill="#F59E0B" />
      <rect x="130" y="39" width="144" height="10" rx="5" fill="#DFD4C8" />
      {/* Family avatar trio top-right of board */}
      <circle cx="406" cy="44" r="12" fill="#F26649" />
      <text x="406" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700">M</text>
      <circle cx="432" cy="44" r="12" fill="#2BB3A3" />
      <text x="432" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700">A</text>
      <circle cx="458" cy="44" r="12" fill="#3B82F6" />
      <text x="458" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700">P</text>

      {/* Left pinned note: Shared Groceries */}
      <g>
        <rect x="56" y="84" width="194" height="142" rx="14" fill="#FFFFFF" stroke="#E8DFD5" strokeWidth="1.5" />
        <rect x="56" y="84" width="194" height="8" rx="4" fill="#2BB3A3" />
        <text x="72" y="112" fill="#1E293B" fontSize="13" fontWeight="700">Shared Groceries</text>

        {/* Row 1 checked */}
        <rect x="72" y="128" width="16" height="16" rx="5" fill="#2BB3A3" />
        <path d="M76 136L79 139L84.5 133" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="96" y="131" width="96" height="9" rx="4.5" fill="#CBD5E1" />

        {/* Row 2 checked */}
        <rect x="72" y="156" width="16" height="16" rx="5" fill="#2BB3A3" />
        <path d="M76 164L79 167L84.5 161" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="96" y="159" width="76" height="9" rx="4.5" fill="#CBD5E1" />

        {/* Row 3 unchecked */}
        <rect x="72" y="184" width="16" height="16" rx="5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.8" />
        <rect x="96" y="187" width="112" height="9" rx="4.5" fill="#1E293B" opacity="0.78" />
      </g>

      {/* Right pinned card: Weekly Chores Rotation */}
      <g>
        <rect x="268" y="84" width="196" height="92" rx="14" fill="#FFFFFF" stroke="#E8DFD5" strokeWidth="1.5" />
        <rect x="268" y="84" width="196" height="8" rx="4" fill="#F26649" />
        <text x="284" y="112" fill="#1E293B" fontSize="13" fontWeight="700">Rotating Chores</text>

        <circle cx="294" cy="136" r="10" fill="#FDECE7" />
        <circle cx="294" cy="136" r="5" fill="#F26649" />
        <rect x="312" y="131" width="98" height="9" rx="4.5" fill="#1E293B" opacity="0.82" />

        <circle cx="294" cy="158" r="10" fill="#E6F7F5" />
        <path d="M290 158C290 155.8 291.8 154 294 154C295.6 154 297 154.9 297.6 156.3" stroke="#2BB3A3" strokeWidth="2" strokeLinecap="round" />
        <rect x="312" y="153" width="76" height="9" rx="4.5" fill="#64748B" opacity="0.55" />
      </g>

      {/* Cozy kitchen shelf mug + potted herb vignette bottom-right */}
      <g>
        <rect x="268" y="188" width="196" height="38" rx="12" fill="#E6F7F5" />
        <circle cx="290" cy="207" r="9" fill="#2BB3A3" />
        <path d="M286.5 207L289 209.5L294 204.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="306" y="211" fill="#0F655B" fontSize="11" fontWeight="600">Dinner at 7 PM · In sync</text>
      </g>

      {/* Decorative cozy potted kitchen plant resting on counter edge */}
      <g>
        <path d="M448 250H474L470 270H452L448 250Z" fill="#F26649" />
        <path d="M461 250C461 241 454 234 447 235C449 242 454 247 461 250Z" fill="#2BB3A3" />
        <path d="M461 250C461 240 468 232 475 234C473 242 468 247 461 250Z" fill="#2BB3A3" />
        <path d="M461 250C458 240 460 229 463 226C466 232 465 242 461 250Z" fill="#188B7A" />
      </g>
    </svg>
  );
}
