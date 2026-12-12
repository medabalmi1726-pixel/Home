import { ShieldAlert, LogOut } from 'lucide-react';

interface AccessDeniedScreenProps {
  email: string;
  onSignOut: () => void;
}

export function AccessDeniedScreen({ email, onSignOut }: AccessDeniedScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
        <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center mb-4">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900 mb-2">
          Private Family Hub — Access Restricted
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-4">
          This household hub is private and restricted to approved family members only.
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 mb-6">
          <p className="text-xs text-slate-500">Signed in as</p>
          <p className="text-sm font-mono text-slate-900 truncate mt-0.5">{email}</p>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          Ask the family admin to add your Google email in the Family Access panel, then sign in
          again.
        </p>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          Sign out and switch account
        </button>
      </div>
    </div>
  );
}
