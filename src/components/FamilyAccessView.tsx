import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check, Copy, KeyRound, Lock, Plus, Trash2, User } from 'lucide-react';
import type { AvatarColor, FamilyInvite, FamilyMember, HouseholdDoc, MemberRole } from '../types';
import {
  AVATAR_COLORS,
  BOOTSTRAPPED_OWNER_EMAIL,
  LIMITS,
  validateInviteInput,
  validateProfileUpdateInput,
} from '../utils/householdLogic';
import { AvatarBadge } from './AvatarBadge';

interface FamilyAccessViewProps {
  household: HouseholdDoc | null;
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  invites: FamilyInvite[];
  fcmStatus: {
    permission: NotificationPermission | 'unsupported';
    fcmTokenRegistered: boolean;
    serviceWorkerReady: boolean;
  };
  onInviteMember: (input: {
    email: string;
    inviteKey: string;
    label: string;
    role: MemberRole;
  }) => Promise<void>;
  onRemoveInvite: (inviteKey: string) => Promise<void>;
  onUpdateHouseholdName: (name: string) => Promise<void>;
  onUpdateProfile: (input: { displayName: string; avatarColor: AvatarColor }) => Promise<void>;
  onEnableNotifications: () => Promise<void>;
}

const COLOR_LABELS: Record<AvatarColor, string> = {
  spruce: 'Forest',
  slate: 'Slate',
  indigo: 'Indigo',
  amber: 'Amber',
  teal: 'Teal',
  rose: 'Rose',
};

export function FamilyAccessView({
  household,
  currentUid,
  isAdmin,
  members,
  invites,
  fcmStatus,
  onInviteMember,
  onRemoveInvite,
  onUpdateHouseholdName,
  onUpdateProfile,
  onEnableNotifications,
}: FamilyAccessViewProps) {
  const currentMember = members.find((m) => m.uid === currentUid);

  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<MemberRole>('member');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [submittingInvite, setSubmittingInvite] = useState(false);

  const [homeName, setHomeName] = useState(household?.name || 'Our Family Hub');
  const [savingName, setSavingName] = useState(false);
  const [inviteCodeCopied, setInviteCodeCopied] = useState(false);

  const [profileName, setProfileName] = useState(currentMember?.displayName || '');
  const [profileColor, setProfileColor] = useState<AvatarColor>(
    currentMember?.avatarColor || 'spruce'
  );
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (household?.name) {
      setHomeName(household.name);
    }
  }, [household?.name]);

  useEffect(() => {
    if (currentMember) {
      setProfileName(currentMember.displayName);
      setProfileColor(currentMember.avatarColor);
    }
  }, [currentMember]);

  async function handleCopyInviteCode() {
    if (!household?.inviteCode || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(household.inviteCode);
      setInviteCodeCopied(true);
      window.setTimeout(() => setInviteCodeCopied(false), 2200);
    } catch {
      setInviteCodeCopied(false);
    }
  }

  async function handleInviteSubmit(e: FormEvent) {
    e.preventDefault();
    setInviteError(null);
    const result = validateInviteInput({ email, label });
    if (!result.ok) {
      setInviteError(result.error);
      return;
    }

    setSubmittingInvite(true);
    try {
      await onInviteMember({ ...result.data, role });
      setEmail('');
      setLabel('');
      setRole('member');
    } finally {
      setSubmittingInvite(false);
    }
  }

  async function handleSaveHomeName(e: FormEvent) {
    e.preventDefault();
    if (!homeName.trim()) return;
    setSavingName(true);
    try {
      await onUpdateHouseholdName(homeName);
    } finally {
      setSavingName(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileError(null);
    const parsed = validateProfileUpdateInput({
      displayName: profileName,
      avatarColor: profileColor,
    });
    if (!parsed.ok) {
      setProfileError(parsed.error);
      return;
    }
    setSavingProfile(true);
    try {
      await onUpdateProfile(parsed.data);
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 6-Digit Family Invite Code Card */}
      {household?.inviteCode && (
        <section className="hearth-card p-6 bg-[#E6F7F5]/65 border-[#BEEAE4] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#158074]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Share your 6-digit Invite Code
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-2xl">
              Anyone with a verified NestLoop account can join{' '}
              <strong className="text-slate-900">{household.name}</strong> by entering this code
              during setup.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              data-testid="household-invite-code"
              className="font-mono tabular-nums text-xl sm:text-2xl font-bold tracking-[0.2em] text-slate-900 bg-white px-4 py-2 rounded-xl border border-[#BEEAE4] shadow-2xs"
            >
              {household.inviteCode}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyInviteCode()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#158074] bg-white hover:bg-slate-50 border border-[#BEEAE4] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              {inviteCodeCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Real-time Chore Alerts & Firebase Cloud Messaging */}
      <section className="hearth-card p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-emerald-900" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Real-Time Chore Alerts (Firebase Cloud Messaging)
            </h2>
          </div>
          <p className="text-sm text-slate-600 max-w-2xl">
            Receive instant alerts when a weekly chore is assigned to you or completed by another
            family member. Compact payloads and local offline caching keep updates fast even on
            weak cellular connections.
          </p>
          <p className="text-xs text-slate-500 pt-1">
            Browser permission:{' '}
            <span className="font-mono text-slate-800">{fcmStatus.permission}</span>
            {' · '}
            FCM push registration:{' '}
            <span className="font-mono text-slate-800">
              {fcmStatus.fcmTokenRegistered
                ? 'Active'
                : fcmStatus.serviceWorkerReady
                  ? 'In-app & browser active'
                  : 'Not yet enabled'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onEnableNotifications}
          className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {fcmStatus.permission === 'granted' ? 'Refresh Chore Alerts' : 'Enable Chore Alerts'}
        </button>
      </section>

      {/* Personal Profile & Avatar Color Customization */}
      {currentMember && (
        <section className="hearth-card p-6">
          <div className="flex items-center gap-2 mb-4">
            <User className="w-4 h-4 text-emerald-900" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              My Profile &amp; Badge Color
            </h2>
          </div>
          <form onSubmit={handleSaveProfile} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5">
                <label
                  htmlFor="profile-display-name"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Display name shown to family
                </label>
                <div className="flex items-center gap-3">
                  <AvatarBadge name={profileName || currentMember.displayName} color={profileColor} size="md" />
                  <input
                    id="profile-display-name"
                    type="text"
                    value={profileName}
                    maxLength={LIMITS.LABEL_MAX}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                  />
                </div>
              </div>

              <div className="md:col-span-5">
                <p className="block text-xs font-medium text-slate-600 mb-1.5">Avatar badge color</p>
                <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Choose avatar badge color">
                  {AVATAR_COLORS.map((color) => {
                    const selected = profileColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setProfileColor(color)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-emerald-50 border-emerald-800 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <AvatarBadge name={profileName || currentMember.displayName} color={color} size="sm" />
                        <span>{COLOR_LABELS[color]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full md:w-auto px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </div>

            {profileError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {profileError}
              </p>
            )}
          </form>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active Family Roster & Rotation Order */}
        <section className="lg:col-span-5 hearth-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Active Family Roster ({members.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Weekly chores rotate in this order
            </p>
          </div>
          <ul className="divide-y divide-slate-100">
            {members.map((member, index) => (
              <li
                key={member.uid}
                className="px-6 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-mono tabular-nums text-slate-400 w-4">
                    {index + 1}.
                  </span>
                  <AvatarBadge
                    name={member.displayName}
                    color={member.avatarColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {member.displayName}
                      {member.uid === currentUid && (
                        <span className="ml-1.5 text-[11px] font-normal text-slate-400">(You)</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {member.role === 'admin' ? 'Family admin' : 'Family member'}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Private Family Email Allowlist (Admin Only) */}
        <section className="lg:col-span-7 hearth-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Private Family Allowlist
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only approved Google emails can open this hub. All other accounts are blocked by
                Firestore rules.
              </p>
            </div>
            <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          </div>

          <div className="p-6 space-y-6">
            {isAdmin ? (
              <>
                <form onSubmit={handleInviteSubmit} className="space-y-3" noValidate>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="invite-email"
                        className="block text-xs font-medium text-slate-600 mb-1"
                      >
                        Family member Google email
                      </label>
                      <input
                        id="invite-email"
                        type="email"
                        value={email}
                        maxLength={LIMITS.EMAIL_MAX}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="familymember@gmail.com"
                        className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label
                        htmlFor="invite-label"
                        className="block text-xs font-medium text-slate-600 mb-1"
                      >
                        Name
                      </label>
                      <input
                        id="invite-label"
                        type="text"
                        value={label}
                        maxLength={LIMITS.LABEL_MAX}
                        onChange={(e) => setLabel(e.target.value)}
                        placeholder="e.g. Mom, Sam"
                        className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor="invite-role"
                        className="block text-xs font-medium text-slate-600 mb-1"
                      >
                        Role
                      </label>
                      <select
                        id="invite-role"
                        value={role}
                        onChange={(e) => setRole(e.target.value as MemberRole)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                      >
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    {inviteError ? (
                      <p role="alert" className="text-xs font-medium text-red-700">
                        {inviteError}
                      </p>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Owner ({BOOTSTRAPPED_OWNER_EMAIL}) always has admin access.
                      </span>
                    )}

                    <button
                      type="submit"
                      disabled={submittingInvite}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      Approve Email
                    </button>
                  </div>
                </form>

                <div className="border-t border-slate-100 pt-4">
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Approved Family Invites ({invites.length})
                  </p>
                  {invites.length === 0 ? (
                    <p className="text-sm text-slate-500 py-3">
                      No additional family emails approved yet. Add your family members above so
                      they can sign in with Google.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100" data-testid="family-invites-list">
                      {invites.map((inv) => (
                        <li
                          key={inv.id}
                          className="py-3 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {inv.label}
                            </p>
                            <p className="text-xs font-mono text-slate-500 truncate">
                              {inv.email} · {inv.role}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveInvite(inv.id)}
                            aria-label={`Revoke access for ${inv.label}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Household Name Setting */}
                <form
                  onSubmit={handleSaveHomeName}
                  className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row sm:items-end gap-3"
                >
                  <div className="flex-1">
                    <label
                      htmlFor="household-name-input"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Household display name
                    </label>
                    <input
                      id="household-name-input"
                      type="text"
                      value={homeName}
                      maxLength={LIMITS.HOUSEHOLD_NAME_MAX}
                      onChange={(e) => setHomeName(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingName}
                    className="px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Save Name
                  </button>
                </form>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                Only the family admin can approve or revoke Google emails for this private hub.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
