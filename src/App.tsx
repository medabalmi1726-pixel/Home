import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckSquare,
  Command,
  LayoutDashboard,
  LogOut,
  MailCheck,
  MapPin,
  Megaphone,
  Menu,
  MessageSquare,
  Receipt,
  RefreshCw,
  Search,
  Shield,
  ShoppingBasket,
  Sparkles,
  UtensilsCrossed,
  WifiOff,
  X,
} from 'lucide-react';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { AvatarBadge } from './components/AvatarBadge';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NestLoopLogo } from './components/NestLoopLogo';
import { NestOnboardingScreen } from './components/NestOnboardingScreen';
import { NotificationCenter } from './components/NotificationCenter';
import { QuickJumpModal } from './components/QuickJumpModal';
import { SignInScreen } from './components/SignInScreen';
import { useHouseholdHub } from './hooks/useHouseholdHub';
import type { ActiveTab } from './types';
import { countUnreadNotifications, DEMO_INVITE_CODE } from './utils/householdLogic';

const loadOverviewView = () => import('./components/OverviewView');
const loadFamilyChatView = () => import('./components/FamilyChatView');
const loadSmartSearchView = () => import('./components/SmartSearchView');
const loadFamilyMapView = () => import('./components/FamilyMapView');
const loadGroceriesView = () => import('./components/GroceriesView');
const loadRecipesView = () => import('./components/RecipesView');
const loadChoresView = () => import('./components/ChoresView');
const loadExpensesView = () => import('./components/ExpensesView');
const loadAnnouncementsView = () => import('./components/AnnouncementsView');
const loadFamilyAccessView = () => import('./components/FamilyAccessView');

const OverviewView = lazy(() => loadOverviewView().then((m) => ({ default: m.OverviewView })));
const FamilyChatView = lazy(() => loadFamilyChatView().then((m) => ({ default: m.FamilyChatView })));
const SmartSearchView = lazy(() => loadSmartSearchView().then((m) => ({ default: m.SmartSearchView })));
const FamilyMapView = lazy(() => loadFamilyMapView().then((m) => ({ default: m.FamilyMapView })));
const GroceriesView = lazy(() => loadGroceriesView().then((m) => ({ default: m.GroceriesView })));
const RecipesView = lazy(() => loadRecipesView().then((m) => ({ default: m.RecipesView })));
const ChoresView = lazy(() => loadChoresView().then((m) => ({ default: m.ChoresView })));
const ExpensesView = lazy(() => loadExpensesView().then((m) => ({ default: m.ExpensesView })));
const AnnouncementsView = lazy(() => loadAnnouncementsView().then((m) => ({ default: m.AnnouncementsView })));
const FamilyAccessView = lazy(() => loadFamilyAccessView().then((m) => ({ default: m.FamilyAccessView })));

const PRELOAD_BY_TAB: Record<ActiveTab, () => Promise<unknown>> = {
  overview: loadOverviewView,
  chat: loadFamilyChatView,
  search: loadSmartSearchView,
  map: loadFamilyMapView,
  groceries: loadGroceriesView,
  recipes: loadRecipesView,
  chores: loadChoresView,
  expenses: loadExpensesView,
  announcements: loadAnnouncementsView,
  family: loadFamilyAccessView,
};

function ViewSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading section">
      <div className="h-24 hearth-card animate-pulse" />
      <div className="h-64 hearth-card animate-pulse" />
    </div>
  );
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'chat', label: 'Family Chat', icon: MessageSquare },
  { id: 'search', label: 'Smart Search', icon: Search },
  { id: 'map', label: 'Neighborhood Map', icon: MapPin },
  { id: 'groceries', label: 'Groceries', icon: ShoppingBasket },
  { id: 'recipes', label: 'Recipes & Meals', icon: UtensilsCrossed },
  { id: 'chores', label: 'Weekly Chores', icon: CheckSquare },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'family', label: 'Family Access', icon: Shield },
];

function HearthAppContent() {
  const hub = useHouseholdHub();
  if (hub.fatalSyncError) {
    throw hub.fatalSyncError;
  }
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [joinIntent, setJoinIntent] = useState(false);

  useEffect(() => {
    const handleQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setNotifOpen(false);
        setQuickJumpOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const preloadTab = useCallback((tab: ActiveTab) => {
    void PRELOAD_BY_TAB[tab]?.();
  }, []);

  const handleSignOut = useCallback(() => {
    setJoinIntent(false);
    void hub.signOutUser();
  }, [hub]);

  if (hub.accessState === 'loading' || hub.accessState === 'checking_access') {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <NestLoopLogo size="md" className="justify-center" />
          <p className="text-sm text-[#475569]">
            {hub.accessState === 'checking_access'
              ? 'Checking your Nest membership...'
              : 'Loading NestLoop...'}
          </p>
        </div>
      </div>
    );
  }

  if (hub.accessState === 'signed_out') {
    return (
      <SignInScreen
        firebaseConfigured={hub.firebaseConfigured}
        onGoogleSignIn={hub.signInWithGoogle}
        onEmailSignIn={hub.signInWithEmail}
        onEmailSignUp={hub.signUpWithEmail}
        onResetPassword={hub.sendPasswordReset}
        onEnterPreview={hub.enterInteractivePreview}
        joinIntent={joinIntent}
        onSelectJoinIntent={setJoinIntent}
        busy={hub.authBusy}
        error={hub.authError}
      />
    );
  }

  if (hub.accessState === 'needs_email_verification') {
    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#1E293B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#ECE4DC] shadow-[0_24px_60px_-20px_rgba(30,41,59,0.12)] p-7 space-y-5 animate-hearth-view">
          <NestLoopLogo size="sm" />
          <div className="w-11 h-11 rounded-2xl bg-[#E6F7F5] text-[#158074] flex items-center justify-center">
            <MailCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold text-[#1E293B]">
              Verify your email to continue
            </h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              We sent a verification link to{' '}
              <strong className="font-mono text-[#1E293B]">
                {hub.firebaseUser?.email || 'your email'}
              </strong>
              . Open the link in your inbox, then click Continue below to set up or join your Nest.
            </p>
          </div>

          {hub.authError && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {hub.authError}
            </p>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void hub.refreshEmailVerification()}
              disabled={hub.authBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-white bg-[#F26649] hover:bg-[#E15336] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${hub.authBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>I&apos;ve verified — Continue</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void hub.resendVerificationEmail()}
                className="px-3 py-2.5 text-xs font-semibold text-[#158074] bg-[#E6F7F5] hover:bg-[#D7F2EE] border border-[#BEEAE4] rounded-xl cursor-pointer"
              >
                Resend link
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3 py-2.5 text-xs font-semibold text-[#475569] bg-[#FAF6F0] hover:bg-[#F3ECE4] border border-[#E2D8CE] rounded-xl cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hub.accessState === 'needs_onboarding' && hub.activeUser) {
    return (
      <NestOnboardingScreen
        userEmail={hub.activeUser.email}
        userName={hub.activeUser.displayName}
        initialTab={joinIntent ? 'join' : 'create'}
        isPreviewFallback={!hub.firebaseConfigured || hub.previewMode}
        onCreateNest={hub.createFamilyNest}
        onJoinNest={hub.joinFamilyNest}
        onEnterCreatedNest={() => {
          setJoinIntent(false);
          hub.enterCreatedNest();
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (hub.accessState === 'denied') {
    return (
      <AccessDeniedScreen
        email={hub.firebaseUser?.email || 'Unknown account'}
        onSignOut={handleSignOut}
      />
    );
  }

  const currentUser = hub.activeUser!;
  const currentMember = hub.members.find((m) => m.uid === currentUser.uid);
  const displayName = currentMember?.displayName || currentUser.displayName;
  const avatarColor = currentMember?.avatarColor || 'spruce';
  const unreadAlerts = countUnreadNotifications(hub.notifications, currentUser.uid);
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#f6f8fa] flex">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Household navigation"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200/90"
      >
        <div className="h-16 px-5 flex items-center border-b border-slate-200/80">
          <NestLoopLogo size="sm" />
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => preloadTab(item.id)}
                onFocus={() => preloadTab(item.id)}
                onClick={() => handleSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-150 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-100' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/80 bg-slate-50/50">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarBadge name={displayName} color={avatarColor} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">
                  {displayName}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {currentUser.isAdmin ? 'Family Admin' : 'Family Member'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="p-2 text-slate-400 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200 shadow-xl z-10 animate-hearth-view">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200/80">
              <NestLoopLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emerald-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-100' : 'text-slate-500'}`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200/80 bg-slate-50/50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarBadge name={displayName} color={avatarColor} size="sm" />
                <span className="text-sm font-medium text-slate-800 truncate">
                  {displayName}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white border border-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar (Breadcrumb + Quick Jump + Notification Bell) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline truncate max-w-[200px]">
                {hub.household?.name || 'Family Hub'}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 whitespace-nowrap truncate">
                {activeNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setQuickJumpOpen(true);
              }}
              aria-label="Open quick jump navigation"
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span className="hidden sm:inline">Quick jump</span>
              <kbd className="hidden md:inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                <Command className="w-2.5 h-2.5" aria-hidden="true" />K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label={
                unreadAlerts > 0
                  ? `Open chore alerts (${unreadAlerts} unread)`
                  : 'Open chore alerts'
              }
              aria-expanded={notifOpen}
              className={`relative inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                notifOpen
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'text-slate-700 bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Bell
                className={`w-4 h-4 ${unreadAlerts > 0 ? 'text-emerald-800' : 'text-slate-600'}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Alerts</span>
              {unreadAlerts > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-emerald-900">
                  ({unreadAlerts})
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Preview / Setup Banner when Firebase isn't configured or local preview mode is active */}
        {(!hub.firebaseConfigured || hub.previewMode) && (
          <div
            role="status"
            className="bg-[#1E293B] text-white border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" aria-hidden="true" />
              <span>
                {!hub.firebaseConfigured
                  ? `Interactive Preview Mode (Demo code: ${DEMO_INVITE_CODE}) — connect Firebase in AI Studio to enable cloud storage and multi-device sync.`
                  : `Interactive Preview Mode (Demo code: ${DEMO_INVITE_CODE}) — exploring local sample household data.`}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs font-semibold text-[#5EEAD4] hover:underline whitespace-nowrap cursor-pointer"
            >
              Exit Preview
            </button>
          </div>
        )}

        {/* Google Maps Platform quota notice (persisted at top level) */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Subtle low-network offline banner (only shown when actually offline) */}
        {hub.isOffline && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 text-xs text-amber-900"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Working offline from local cache — changes are saved immediately and will sync when
              connection returns.
            </span>
          </div>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {!hub.dataLoaded ? (
            <ViewSkeleton />
          ) : (
            <Suspense fallback={<ViewSkeleton />}>
              <div key={activeTab} className="animate-hearth-view">
                {activeTab === 'overview' && (
                  <OverviewView
                    household={hub.household}
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    groceries={hub.groceries}
                    chores={hub.chores}
                    announcements={hub.announcements}
                    expenses={hub.expenses}
                    recipes={hub.recipes}
                    mealPlans={hub.mealPlans}
                    liveLocations={hub.liveLocations}
                    onNavigate={handleSelectTab}
                    onToggleGrocery={hub.toggleGrocery}
                    onToggleChore={hub.toggleChoreStatus}
                    onLoadStarterItems={hub.loadStarterItems}
                  />
                )}

                {activeTab === 'chat' && (
                  <FamilyChatView
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    messages={hub.messages}
                    groceries={hub.groceries}
                    chores={hub.chores}
                    expenses={hub.expenses}
                    announcements={hub.announcements}
                    recipes={hub.recipes}
                    onSendMessage={hub.sendChatMessage}
                    onDeleteMessage={hub.deleteChatMessage}
                    onNavigate={handleSelectTab}
                  />
                )}

                {activeTab === 'search' && (
                  <SmartSearchView
                    previewMode={hub.previewMode}
                    groceries={hub.groceries}
                    chores={hub.chores}
                    expenses={hub.expenses}
                    announcements={hub.announcements}
                    messages={hub.messages}
                    recipes={hub.recipes}
                    onNavigate={handleSelectTab}
                  />
                )}

                {activeTab === 'map' && (
                  <FamilyMapView
                    previewMode={hub.previewMode}
                    currentUid={currentUser.uid}
                    currentUserName={displayName}
                    householdName={hub.household?.name || 'our home'}
                    pendingGroceryCount={hub.groceries.filter((g) => !g.checked).length}
                    liveLocations={hub.liveLocations}
                    locationBusy={hub.locationBusy}
                    locationError={hub.locationError}
                    onStartLiveSharing={hub.startLiveLocationSharing}
                    onStopLiveSharing={hub.stopLiveLocationSharing}
                    onUpdateStatusNote={hub.updateLiveLocationNote}
                    onRefreshLivePin={hub.refreshLiveLocationNow}
                    onShareLivePinToChat={async (loc) => {
                      const noteText = loc.statusNote ? ` — "${loc.statusNote}"` : '';
                      await hub.sendChatMessage({
                        text: `Shared live check-in for ${loc.displayName}${noteText}`,
                        sharedType: 'location',
                        sharedRefId: loc.uid,
                        sharedTitle: `${loc.displayName}'s Live Pin`,
                        sharedMeta: `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}${loc.statusNote ? ` · ${loc.statusNote}` : ''}`,
                      });
                      handleSelectTab('chat');
                    }}
                    onSharePlaceToChat={async ({ name, address }) => {
                      const summary = address ? `${name} — ${address}` : name;
                      await hub.sendChatMessage({
                        text: `Shared place from Neighborhood Map: ${summary}`,
                        sharedType: 'none',
                        sharedRefId: '',
                        sharedTitle: '',
                        sharedMeta: '',
                      });
                      handleSelectTab('chat');
                    }}
                  />
                )}

                {activeTab === 'groceries' && (
                  <GroceriesView
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    groceries={hub.groceries}
                    onAddGrocery={hub.addGrocery}
                    onToggleGrocery={hub.toggleGrocery}
                    onUpdateGrocery={hub.updateGrocery}
                    onCheckAllRemaining={hub.checkAllRemainingGroceries}
                    onDeleteGrocery={hub.deleteGrocery}
                    onClearChecked={hub.clearCheckedGroceries}
                  />
                )}

                {activeTab === 'recipes' && (
                  <RecipesView
                    previewMode={hub.previewMode}
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    recipes={hub.recipes}
                    mealPlans={hub.mealPlans}
                    groceries={hub.groceries}
                    onUploadRecipeImage={hub.uploadRecipeImage}
                    onAddRecipe={hub.addRecipe}
                    onUpdateRecipe={hub.updateRecipe}
                    onUpdateRecipePhoto={hub.updateRecipePhoto}
                    onDeleteRecipe={hub.deleteRecipe}
                    onAddIngredientsToGroceries={hub.addIngredientsToGroceries}
                    onSaveMealPlanEntry={hub.saveMealPlanEntry}
                    onDeleteMealPlanEntry={hub.deleteMealPlanEntry}
                    onShareRecipeToChat={async (recipe) => {
                      await hub.sendChatMessage({
                        text: `Shared family recipe: ${recipe.title}`,
                        sharedType: 'recipe',
                        sharedRefId: recipe.id,
                        sharedTitle: recipe.title,
                        sharedMeta: `${recipe.mealCategory} · ${recipe.prepMinutes} min · ${recipe.servings} servings`,
                      });
                      handleSelectTab('chat');
                    }}
                  />
                )}

                {activeTab === 'chores' && (
                  <ChoresView
                    household={hub.household}
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    chores={hub.chores}
                    onAddChore={hub.addChore}
                    onToggleChore={hub.toggleChoreStatus}
                    onUpdateChore={hub.updateChore}
                    onReassignChore={hub.reassignChore}
                    onRotateWeek={hub.rotateWeeklyChores}
                    onDeleteChore={hub.deleteChore}
                  />
                )}

                {activeTab === 'expenses' && (
                  <ExpensesView
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    expenses={hub.expenses}
                    onAddExpense={hub.addExpense}
                    onDeleteExpense={hub.deleteExpense}
                  />
                )}

                {activeTab === 'announcements' && (
                  <AnnouncementsView
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    announcements={hub.announcements}
                    onAddAnnouncement={hub.addAnnouncement}
                    onToggleAck={hub.toggleAcknowledgeAnnouncement}
                    onTogglePin={hub.togglePinAnnouncement}
                    onDeleteAnnouncement={hub.deleteAnnouncement}
                  />
                )}

                {activeTab === 'family' && (
                  <FamilyAccessView
                    household={hub.household}
                    currentUid={currentUser.uid}
                    isAdmin={currentUser.isAdmin}
                    members={hub.members}
                    invites={hub.invites}
                    fcmStatus={hub.fcmStatus}
                    onInviteMember={hub.inviteFamilyMember}
                    onRemoveInvite={hub.removeFamilyInvite}
                    onUpdateHouseholdName={hub.updateHouseholdName}
                    onUpdateProfile={hub.updateMemberProfile}
                    onEnableNotifications={hub.enableChoreNotifications}
                  />
                )}
              </div>
            </Suspense>
          )}
        </main>
      </div>

      {/* Quick Jump Command Modal (Cmd/Ctrl + K) */}
      <QuickJumpModal
        open={quickJumpOpen}
        onClose={() => setQuickJumpOpen(false)}
        onSelectTab={handleSelectTab}
        groceries={hub.groceries}
        chores={hub.chores}
        recipes={hub.recipes}
        announcements={hub.announcements}
      />

      {/* Real-time Chore Alerts Popover */}
      <NotificationCenter
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        currentUid={currentUser.uid}
        notifications={hub.notifications}
        permission={hub.fcmStatus.permission}
        onMarkRead={hub.markNotificationRead}
        onMarkAllRead={hub.markAllNotificationsRead}
        onEnableAlerts={hub.enableChoreNotifications}
      />

      {/* Lightweight real-time toast for incoming chore alerts */}
      {hub.liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl border border-slate-800 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.35)] flex items-start justify-between gap-3 animate-hearth-modal"
        >
          <div>
            <p className="text-xs font-semibold text-emerald-300">{hub.liveToast.title}</p>
            <p className="text-xs text-slate-100 mt-0.5 leading-snug">{hub.liveToast.message}</p>
          </div>
          <button
            type="button"
            onClick={hub.dismissToast}
            aria-label="Dismiss notification"
            className="p-1 text-slate-400 hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HearthAppContent />
    </ErrorBoundary>
  );
}
