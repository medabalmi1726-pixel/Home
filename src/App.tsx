import { useEffect, useState } from 'react';
import {
  Bell,
  CheckSquare,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageSquare,
  Receipt,
  Search,
  Shield,
  ShoppingBasket,
  UtensilsCrossed,
  WifiOff,
  X,
} from 'lucide-react';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { AnnouncementsView } from './components/AnnouncementsView';
import { AvatarBadge } from './components/AvatarBadge';
import { ChoresView } from './components/ChoresView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpensesView } from './components/ExpensesView';
import { FamilyAccessView } from './components/FamilyAccessView';
import { FamilyChatView } from './components/FamilyChatView';
import { FamilyMapView } from './components/FamilyMapView';
import { GroceriesView } from './components/GroceriesView';
import { NotificationCenter } from './components/NotificationCenter';
import { OverviewView } from './components/OverviewView';
import { RecipesView } from './components/RecipesView';
import { SignInScreen } from './components/SignInScreen';
import { SmartSearchView } from './components/SmartSearchView';
import { useHouseholdHub } from './hooks/useHouseholdHub';
import type { ActiveTab } from './types';
import { countUnreadNotifications } from './utils/householdLogic';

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
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  if (hub.accessState === 'loading' || hub.accessState === 'checking_access') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-bold text-slate-900">Hearth</p>
          <p className="text-sm text-slate-500">
            {hub.accessState === 'checking_access'
              ? 'Verifying private family access...'
              : 'Loading your household hub...'}
          </p>
        </div>
      </div>
    );
  }

  if (hub.accessState === 'signed_out') {
    return (
      <SignInScreen
        onSignIn={hub.signInWithGoogle}
        busy={hub.authBusy}
        error={hub.authError}
      />
    );
  }

  if (hub.accessState === 'denied') {
    return (
      <AccessDeniedScreen
        email={hub.firebaseUser?.email || 'Unknown account'}
        onSignOut={hub.signOutUser}
      />
    );
  }

  const currentUser = hub.activeUser!;
  const unreadAlerts = countUnreadNotifications(hub.notifications, currentUser.uid);
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Household navigation"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200"
      >
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Hearth
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-emerald-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarBadge name={currentUser.displayName} color="spruce" size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">
                  {currentUser.displayName}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {currentUser.isAdmin ? 'Family Admin' : 'Family Member'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={hub.signOutUser}
              aria-label="Sign out"
              className="p-2 text-slate-400 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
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
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">Hearth</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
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
                        ? 'bg-emerald-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-800 truncate">
                {currentUser.displayName}
              </span>
              <button
                type="button"
                onClick={hub.signOutUser}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar (Breadcrumb + Notification Bell) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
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
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label={
                unreadAlerts > 0
                  ? `Open chore alerts (${unreadAlerts} unread)`
                  : 'Open chore alerts'
              }
              aria-expanded={notifOpen}
              className="relative inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bell className="w-4 h-4 text-slate-600" aria-hidden="true" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadAlerts > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-emerald-900">
                  ({unreadAlerts})
                </span>
              )}
            </button>
          </div>
        </header>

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
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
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
                  currentUserName={currentUser.displayName}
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
                  groceries={hub.groceries}
                  onAddGrocery={hub.addGrocery}
                  onToggleGrocery={hub.toggleGrocery}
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
                  isAdmin={currentUser.isAdmin}
                  members={hub.members}
                  invites={hub.invites}
                  fcmStatus={hub.fcmStatus}
                  onInviteMember={hub.inviteFamilyMember}
                  onRemoveInvite={hub.removeFamilyInvite}
                  onUpdateHouseholdName={hub.updateHouseholdName}
                  onEnableNotifications={hub.enableChoreNotifications}
                />
              )}
            </>
          )}
        </main>
      </div>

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
          className="fixed bottom-4 right-4 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg flex items-start justify-between gap-3"
        >
          <div>
            <p className="text-xs font-semibold text-emerald-300">{hub.liveToast.title}</p>
            <p className="text-xs text-slate-100 mt-0.5 leading-snug">{hub.liveToast.message}</p>
          </div>
          <button
            type="button"
            onClick={hub.dismissToast}
            aria-label="Dismiss notification"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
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
