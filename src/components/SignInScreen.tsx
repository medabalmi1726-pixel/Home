import { useState } from 'react';
import { Lock, Home } from 'lucide-react';

interface SignInScreenProps {
  onSignIn: () => void;
  busy: boolean;
  error: string | null;
}

const HERO_IMAGE_PATH = '/src/assets/images/family_home_hub_hero_1796652628504.jpg';

export function SignInScreen({ onSignIn, busy, error }: SignInScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#f6f8fa] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-emerald-900 text-white font-display font-bold text-sm flex items-center justify-center shadow-2xs shrink-0"
          >
            H
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Hearth
          </span>
        </div>
        <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
          Private Family Workspace
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className="w-full max-w-5xl bg-white border border-slate-200/95 rounded-2xl shadow-[0_14px_38px_-14px_rgba(15,23,42,0.08)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch animate-hearth-view">
          <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-900 mb-3">
                Invite-only family hub
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] mb-4 [text-wrap:balance]">
                One shared home for groceries, chores, expenses, and house notes.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-7">
                Built strictly for our family. Sign in with an approved Google account to
                collaborate in real time—even on slow connections.
              </p>

              <div className="divide-y divide-slate-100 border-t border-b border-slate-100 text-sm text-slate-700">
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-medium text-slate-900">Shared Grocery List</span>
                  <span className="text-xs text-slate-500 text-right">Live aisle checklist</span>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-medium text-slate-900">Rotating Weekly Chores</span>
                  <span className="text-xs text-slate-500 text-right">One-tap rotation &amp; alerts</span>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-medium text-slate-900">Monthly House Expenses</span>
                  <span className="text-xs text-slate-500 text-right">Per-member spend summary</span>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-medium text-slate-900">House Announcements</span>
                  <span className="text-xs text-slate-500 text-right">Pinned family notices</span>
                </div>
              </div>
            </div>

            <div>
              {error && (
                <div
                  role="alert"
                  className="mb-4 px-3.5 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 active:scale-[0.99] disabled:opacity-60 rounded-lg shadow-xs transition-all duration-150 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.98 2.35-2.09 3.07v2.55h3.38c1.98-1.82 3.12-4.51 3.12-7.68 0-.64-.06-1.26-.17-1.87z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 22c2.83 0 5.21-.94 6.95-2.55l-3.38-2.55c-.94.63-2.14 1-3.57 1-2.74 0-5.06-1.85-5.89-4.34H2.79v2.63C4.52 19.63 8.07 22 12.17 22z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.28 13.56a6.03 6.03 0 0 1 0-3.82V7.11H2.79a9.98 9.98 0 0 0 0 9.08l3.49-2.63z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 5.4c1.54 0 2.92.53 4.01 1.57l3-3C17.37 2.28 15 1.3 12.17 1.3 8.07 1.3 4.52 3.67 2.79 7.11l3.49 2.63c.83-2.49 3.15-4.34 5.89-4.34z"
                  />
                </svg>
                {busy ? 'Signing in...' : 'Sign in with Google'}
              </button>

              <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span>Restricted to the family owner and invited family emails only.</span>
              </p>
            </div>
          </div>

          <div className="lg:col-span-6 bg-slate-100 relative min-h-[240px] sm:min-h-[300px] lg:min-h-full lg:border-l lg:border-slate-200/80">
            {!imgFailed ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="Sunlit modern family kitchen and wooden dining table with a notebook and ceramic pitcher"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-100 via-slate-200 to-emerald-50 flex flex-col items-center justify-center p-10 text-center">
                <Home className="w-10 h-10 text-emerald-900 mb-3" aria-hidden="true" />
                <p className="font-display font-semibold text-slate-800">Hearth Family Hub</p>
                <p className="text-xs text-slate-500 mt-1">Private household workspace</p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
