import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  authFetch,
  buildFirestoreError,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  registerFcmForBrowser,
  showInstantBrowserNotification,
  subscribeFcmForeground,
} from '../firebase';
import { buildPreviewSeedData } from '../data/previewSeed';
import type {
  AnnouncementPriority,
  AvatarColor,
  ChatMessage,
  ChoreItem,
  ChoreNotification,
  ChoreRoom,
  DayOfWeek,
  DietaryTag,
  ExpenseCategory,
  FamilyInvite,
  FamilyMember,
  FamilyRecipe,
  GroceryCategory,
  GroceryItem,
  HouseAnnouncement,
  HouseExpense,
  HouseholdDoc,
  LiveLocation,
  MealPlanEntry,
  MealSlot,
  MemberRole,
  RecipeCategory,
  RecipeIngredient,
  SharedAttachmentType,
  Weekday,
} from '../types';
import {
  addDaysIso,
  BOOTSTRAPPED_OWNER_EMAIL,
  computeMissingIngredientsForGroceries,
  computeRotatedChores,
  DEMO_INVITE_CODE,
  emailToInviteKey,
  formatFirebaseAuthError,
  generateNestInviteCode,
  generateSafeId,
  getMonthKey,
  getWeekStartIso,
  HOUSEHOLD_ID,
  isNotificationRelevantToUser,
  isValidInviteCode,
  LIMITS,
  normalizeDietaryTags,
  normalizeEmail,
  normalizeInviteCode,
  pickAvatarColor,
  shouldPublishLiveLocationUpdate,
  toIsoDate,
  validateHouseholdNameInput,
  validateLiveLocationInput,
} from '../utils/householdLogic';

export type AuthAccessState =
  | 'loading'
  | 'signed_out'
  | 'checking_access'
  | 'needs_email_verification'
  | 'needs_onboarding'
  | 'denied'
  | 'authorized';

export interface ActiveUserInfo {
  uid: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
}

export interface LiveToast {
  id: string;
  title: string;
  message: string;
}

function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

function isAutostartPreviewEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

export function useHouseholdHub() {
  const initialAutostart = useMemo(() => isAutostartPreviewEnabled(), []);
  const initialSeed = useMemo(() => (initialAutostart ? buildPreviewSeedData() : null), [initialAutostart]);

  const [isPreviewSession, setIsPreviewSession] = useState<boolean>(initialAutostart);
  const [accessState, setAccessState] = useState<AuthAccessState>(
    initialAutostart ? 'authorized' : isFirebaseConfigured ? 'loading' : 'signed_out'
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [activeUser, setActiveUser] = useState<ActiveUserInfo | null>(
    initialSeed
      ? {
          uid: initialSeed.currentUser.uid,
          email: initialSeed.currentUser.email,
          displayName: initialSeed.currentUser.displayName,
          isAdmin: true,
        }
      : null
  );
  const [activeHouseholdId, setActiveHouseholdId] = useState<string>(
    initialSeed ? initialSeed.household.id : HOUSEHOLD_ID
  );
  const [pendingCreatedNestId, setPendingCreatedNestId] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [household, setHousehold] = useState<HouseholdDoc | null>(
    initialSeed ? initialSeed.household : null
  );
  const [members, setMembers] = useState<FamilyMember[]>(initialSeed ? initialSeed.members : []);
  const [invites, setInvites] = useState<FamilyInvite[]>(initialSeed ? initialSeed.invites : []);
  const [groceries, setGroceries] = useState<GroceryItem[]>(
    initialSeed ? initialSeed.groceries : []
  );
  const [chores, setChores] = useState<ChoreItem[]>(initialSeed ? initialSeed.chores : []);
  const [announcements, setAnnouncements] = useState<HouseAnnouncement[]>(
    initialSeed ? initialSeed.announcements : []
  );
  const [expenses, setExpenses] = useState<HouseExpense[]>(
    initialSeed ? initialSeed.expenses : []
  );
  const [notifications, setNotifications] = useState<ChoreNotification[]>(
    initialSeed ? initialSeed.notifications : []
  );
  const [messages, setMessages] = useState<ChatMessage[]>(
    initialSeed ? initialSeed.messages : []
  );
  const [recipes, setRecipes] = useState<FamilyRecipe[]>(initialSeed ? initialSeed.recipes : []);
  const [mealPlans, setMealPlans] = useState<MealPlanEntry[]>(
    initialSeed ? initialSeed.mealPlans : []
  );
  const [liveLocations, setLiveLocations] = useState<LiveLocation[]>(
    initialSeed ? initialSeed.liveLocations : []
  );
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [fcmStatus, setFcmStatus] = useState<{
    permission: NotificationPermission | 'unsupported';
    fcmTokenRegistered: boolean;
    serviceWorkerReady: boolean;
  }>({
    permission:
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'unsupported',
    fcmTokenRegistered: false,
    serviceWorkerReady: false,
  });
  const [liveToast, setLiveToast] = useState<LiveToast | null>(null);
  const [dataLoaded, setDataLoaded] = useState<boolean>(initialAutostart);
  const [fatalSyncError, setFatalSyncError] = useState<Error | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(
    new Set(initialSeed ? initialSeed.notifications.map((n) => n.id) : [])
  );
  const notifsHydratedRef = useRef<boolean>(initialAutostart);
  const toastTimerRef = useRef<number | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const lastPublishedLocRef = useRef<{
    lat: number;
    lng: number;
    updatedAtMs: number;
    isSharing: boolean;
  } | null>(null);
  const activeStatusNoteRef = useRef<string>('');
  const pendingSignupNameRef = useRef<string>('');

  const previewMode = isPreviewSession || !isFirebaseConfigured;
  const targetHouseholdId = activeHouseholdId || HOUSEHOLD_ID;

  const pushToast = useCallback((title: string, message: string) => {
    const id = generateSafeId('toast');
    setLiveToast({ id, title, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setLiveToast((curr) => (curr?.id === id ? null : curr));
    }, 5200);
  }, []);

  const dismissToast = useCallback(() => {
    setLiveToast(null);
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (previewMode || accessState !== 'authorized') return;
    let active = true;
    let unsub: (() => void) | null = null;

    void subscribeFcmForeground((title, body) => {
      if (!active) return;
      pushToast(title, body);
      void showInstantBrowserNotification(title, body, 'nestloop-fcm-foreground');
    }).then((fn) => {
      if (active) unsub = fn;
      else fn();
    });

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [previewMode, accessState, pushToast]);

  // Resolve authenticated Firebase user's `users/{uid}` document & household onboarding status
  const resolveAuthenticatedUser = useCallback(async (user: User) => {
    if (!isFirebaseConfigured || !db) return;

    const rawEmail = user.email ? normalizeEmail(user.email) : '';
    if (!rawEmail) {
      setActiveUser(null);
      setAccessState('denied');
      return;
    }

    if (!user.emailVerified) {
      setActiveUser(null);
      setAccessState('needs_email_verification');
      return;
    }

    setAccessState('checking_access');

    const fallbackName = (
      pendingSignupNameRef.current ||
      user.displayName?.trim() ||
      rawEmail.split('@')[0] ||
      'Family Member'
    ).slice(0, LIMITS.LABEL_MAX);

    try {
      const userDocRef = doc(db, 'users', user.uid);
      let userSnap;
      try {
        userSnap = await getDoc(userDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      }

      const existingUserData = userSnap.exists() ? userSnap.data() : null;
      let resolvedHouseholdId =
        typeof existingUserData?.householdId === 'string'
          ? existingUserData.householdId.trim()
          : '';
      let resolvedDisplayName =
        typeof existingUserData?.displayName === 'string' && existingUserData.displayName.trim()
          ? existingUserData.displayName.trim().slice(0, LIMITS.LABEL_MAX)
          : fallbackName;
      let isAdmin = false;

      if (resolvedHouseholdId) {
        // User already belongs to a Nest -> route directly to Dashboard
        if (resolvedHouseholdId === HOUSEHOLD_ID && rawEmail === BOOTSTRAPPED_OWNER_EMAIL) {
          isAdmin = true;
        } else {
          try {
            const hhSnap = await getDoc(doc(db, 'households', resolvedHouseholdId));
            if (hhSnap.exists()) {
              const hhData = hhSnap.data();
              isAdmin = hhData.ownerUid === user.uid || hhData.createdBy === user.uid;
            }
          } catch {
            // Non-admin check still falls back cleanly to member roster
          }
          if (!isAdmin) {
            try {
              const memberSnap = await getDoc(
                doc(db, 'households', resolvedHouseholdId, 'members', user.uid)
              );
              if (memberSnap.exists() && memberSnap.data().role === 'admin') {
                isAdmin = true;
              }
            } catch {
              isAdmin = false;
            }
          }
        }

        setActiveHouseholdId(resolvedHouseholdId);
        setActiveUser({
          uid: user.uid,
          email: rawEmail,
          displayName: resolvedDisplayName,
          isAdmin,
        });
        setAccessState('authorized');
        return;
      }

      // Check legacy family allowlist migration ('family-home') so existing invited accounts keep seamless entry
      let legacyAuthorized = false;
      let legacyAdmin = false;
      if (rawEmail === BOOTSTRAPPED_OWNER_EMAIL) {
        legacyAuthorized = true;
        legacyAdmin = true;
      } else {
        const inviteKey = emailToInviteKey(rawEmail);
        try {
          const inviteSnap = await getDoc(doc(db, 'familyInvites', inviteKey));
          if (inviteSnap.exists() && inviteSnap.data().email === rawEmail) {
            legacyAuthorized = true;
            legacyAdmin = inviteSnap.data().role === 'admin';
            if (typeof inviteSnap.data().label === 'string' && inviteSnap.data().label.trim()) {
              resolvedDisplayName = inviteSnap.data().label.trim().slice(0, LIMITS.LABEL_MAX);
            }
          }
        } catch {
          legacyAuthorized = false;
        }
      }

      if (legacyAuthorized) {
        resolvedHouseholdId = HOUSEHOLD_ID;
        isAdmin = legacyAdmin;

        const householdRef = doc(db, 'households', HOUSEHOLD_ID);
        let householdSnap;
        try {
          householdSnap = await getDoc(householdRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `households/${HOUSEHOLD_ID}`);
        }

        if (!householdSnap.exists() && isAdmin) {
          try {
            await setDoc(householdRef, {
              name: 'Our Family Hub',
              ownerUid: user.uid,
              createdBy: user.uid,
              inviteCode: generateNestInviteCode(),
              members: [user.uid],
              currentWeekStart: getWeekStartIso(),
              rotationCount: 0,
              starterSeeded: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `households/${HOUSEHOLD_ID}`);
          }
        }

        const memberRef = doc(db, 'households', HOUSEHOLD_ID, 'members', user.uid);
        try {
          const memberSnap = await getDoc(memberRef);
          if (!memberSnap.exists()) {
            await setDoc(memberRef, {
              householdId: HOUSEHOLD_ID,
              uid: user.uid,
              displayName: resolvedDisplayName,
              role: isAdmin ? 'admin' : 'member',
              avatarColor: pickAvatarColor(user.uid.charCodeAt(0)),
              orderIndex: isAdmin ? 0 : Math.floor(Date.now() % 400) + 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `households/${HOUSEHOLD_ID}/members/${user.uid}`
          );
        }

        // Persist users/{uid} so future sign-ins route directly without re-checking allowlists
        try {
          if (userSnap.exists()) {
            await updateDoc(userDocRef, {
              displayName: resolvedDisplayName,
              householdId: resolvedHouseholdId,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(userDocRef, {
              uid: user.uid,
              email: rawEmail,
              displayName: resolvedDisplayName,
              householdId: resolvedHouseholdId,
              avatarColor: pickAvatarColor(user.uid.charCodeAt(0)),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
        }

        setActiveHouseholdId(resolvedHouseholdId);
        setActiveUser({
          uid: user.uid,
          email: rawEmail,
          displayName: resolvedDisplayName,
          isAdmin,
        });
        setAccessState('authorized');
        return;
      }

      // New user without a household -> ensure users/{uid} profile exists with empty householdId, then show Onboarding
      if (!userSnap.exists()) {
        try {
          await setDoc(userDocRef, {
            uid: user.uid,
            email: rawEmail,
            displayName: resolvedDisplayName,
            householdId: '',
            avatarColor: pickAvatarColor(user.uid.charCodeAt(0)),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
        }
      }

      setActiveUser({
        uid: user.uid,
        email: rawEmail,
        displayName: resolvedDisplayName,
        isAdmin: false,
      });
      setAccessState('needs_onboarding');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to verify account status.');
      setAccessState('signed_out');
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    if (isPreviewSession || !isFirebaseConfigured || !auth) return;

    void getRedirectResult(auth).catch((err: unknown) => {
      console.error('Google redirect sign-in error:', err);
      const parsed = formatFirebaseAuthError(err, window.location.hostname);
      if (parsed.message) {
        setAuthError(parsed.message);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setActiveUser(null);
        setAccessState('signed_out');
        setDataLoaded(false);
        setFatalSyncError(null);
        return;
      }

      void resolveAuthenticatedUser(user);
    });

    return () => unsubscribe();
  }, [isPreviewSession, resolveAuthenticatedUser]);

  // Attach bounded real-time Firestore listeners once authorized
  const activeUid = activeUser?.uid ?? null;
  const activeIsAdmin = activeUser?.isAdmin ?? false;

  useEffect(() => {
    if (previewMode || accessState !== 'authorized' || !activeUid || !db) return;

    notifsHydratedRef.current = false;
    seenNotifIdsRef.current = new Set();

    const unsubscribers: (() => void)[] = [];

    // 1. Household doc
    const householdPath = `households/${targetHouseholdId}`;
    unsubscribers.push(
      onSnapshot(
        doc(db, 'households', targetHouseholdId),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setHousehold({
              id: snap.id,
              name: d.name,
              ownerUid: d.ownerUid,
              createdBy: d.createdBy || d.ownerUid,
              inviteCode: typeof d.inviteCode === 'string' ? d.inviteCode : undefined,
              members: Array.isArray(d.members) ? d.members : undefined,
              currentWeekStart: d.currentWeekStart,
              rotationCount: d.rotationCount,
              starterSeeded: Boolean(d.starterSeeded),
              createdAtMs: tsToMs(d.createdAt),
              updatedAtMs: tsToMs(d.updatedAt),
            });
          }
          setDataLoaded(true);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.GET, householdPath))
      )
    );

    // 2. Members roster
    const membersPath = `households/${targetHouseholdId}/members`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'members'),
          where('householdId', '==', targetHouseholdId),
          limit(25)
        ),
        (snap) => {
          const list: FamilyMember[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                uid: d.uid,
                displayName: d.displayName,
                role: d.role,
                avatarColor: d.avatarColor,
                orderIndex: d.orderIndex,
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => a.orderIndex - b.orderIndex || a.displayName.localeCompare(b.displayName));
          setMembers(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, membersPath))
      )
    );

    // 3. Groceries
    const groceriesPath = `households/${targetHouseholdId}/groceries`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'groceries'),
          where('householdId', '==', targetHouseholdId),
          limit(150)
        ),
        (snap) => {
          const list: GroceryItem[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                name: d.name,
                quantity: d.quantity,
                category: d.category,
                notes: d.notes || '',
                checked: Boolean(d.checked),
                addedByUid: d.addedByUid,
                addedByName: d.addedByName,
                checkedByName: d.checkedByName || '',
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setGroceries(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, groceriesPath))
      )
    );

    // 4. Chores
    const choresPath = `households/${targetHouseholdId}/chores`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'chores'),
          where('householdId', '==', targetHouseholdId),
          limit(100)
        ),
        (snap) => {
          const list: ChoreItem[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                title: d.title,
                room: d.room,
                dayOfWeek: d.dayOfWeek,
                rotatesWeekly: Boolean(d.rotatesWeekly),
                assignedMemberUid: d.assignedMemberUid,
                assignedMemberName: d.assignedMemberName,
                status: d.status,
                completedByName: d.completedByName || '',
                weekStart: d.weekStart,
                notes: d.notes || '',
                createdByUid: d.createdByUid,
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => a.createdAtMs - b.createdAtMs);
          setChores(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, choresPath))
      )
    );

    // 5. Announcements
    const announcementsPath = `households/${targetHouseholdId}/announcements`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'announcements'),
          where('householdId', '==', targetHouseholdId),
          limit(50)
        ),
        (snap) => {
          const list: HouseAnnouncement[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                title: d.title,
                body: d.body,
                priority: d.priority,
                pinned: Boolean(d.pinned),
                authorUid: d.authorUid,
                authorName: d.authorName,
                acknowledgedBy: Array.isArray(d.acknowledgedBy) ? d.acknowledgedBy : [],
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs);
          setAnnouncements(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, announcementsPath))
      )
    );

    // 6. Monthly Expenses
    const expensesPath = `households/${targetHouseholdId}/expenses`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'expenses'),
          where('householdId', '==', targetHouseholdId),
          limit(200)
        ),
        (snap) => {
          const list: HouseExpense[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                description: d.description,
                amountCents: d.amountCents,
                category: d.category,
                monthKey: d.monthKey,
                expenseDate: d.expenseDate,
                paidByUid: d.paidByUid,
                paidByName: d.paidByName,
                notes: d.notes || '',
                loggedByUid: d.loggedByUid,
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort(
              (a, b) =>
                b.expenseDate.localeCompare(a.expenseDate) || b.createdAtMs - a.createdAtMs
            );
          setExpenses(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, expensesPath))
      )
    );

    // 7. Notifications
    const notificationsPath = `households/${targetHouseholdId}/notifications`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'notifications'),
          where('householdId', '==', targetHouseholdId),
          limit(25)
        ),
        (snap) => {
          const list: ChoreNotification[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                type: d.type,
                choreId: d.choreId,
                choreTitle: d.choreTitle,
                recipientUid: d.recipientUid,
                actorUid: d.actorUid,
                actorName: d.actorName,
                message: d.message,
                readBy: Array.isArray(d.readBy) ? d.readBy : [],
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => b.createdAtMs - a.createdAtMs);

          if (notifsHydratedRef.current) {
            for (const item of list) {
              if (!seenNotifIdsRef.current.has(item.id)) {
                seenNotifIdsRef.current.add(item.id);
                if (isNotificationRelevantToUser(item, activeUid)) {
                  const alertTitle =
                    item.type === 'chore_completed'
                      ? 'Chore Completed'
                      : item.type === 'week_rotated'
                        ? 'Weekly Chores Rotated'
                        : 'Chore Assigned';
                  pushToast(alertTitle, item.message);
                  void showInstantBrowserNotification(alertTitle, item.message, item.choreId);
                }
              }
            }
          } else {
            for (const item of list) {
              seenNotifIdsRef.current.add(item.id);
            }
            notifsHydratedRef.current = true;
          }

          setNotifications(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, notificationsPath))
      )
    );

    // 8. Admin-only Family Invites list for bootstrapped family-home allowlist
    if (activeIsAdmin && targetHouseholdId === HOUSEHOLD_ID) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'familyInvites'), limit(25)),
          (snap) => {
            const list: FamilyInvite[] = snap.docs
              .map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: docSnap.id,
                  email: d.email,
                  label: d.label,
                  role: d.role,
                  addedByUid: d.addedByUid,
                  createdAtMs: tsToMs(d.createdAt),
                  updatedAtMs: tsToMs(d.updatedAt),
                };
              })
              .sort((a, b) => a.label.localeCompare(b.label));
            setInvites(list);
          },
          (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, 'familyInvites'))
        )
      );
    } else {
      setInvites([]);
    }

    // 9. Family Chat Messages
    const messagesPath = `households/${targetHouseholdId}/messages`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'messages'),
          where('householdId', '==', targetHouseholdId),
          limit(80)
        ),
        (snap) => {
          const list: ChatMessage[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                text: d.text,
                senderUid: d.senderUid,
                senderName: d.senderName,
                senderColor: (d.senderColor || 'spruce') as AvatarColor,
                sharedType: (d.sharedType || 'none') as SharedAttachmentType,
                sharedRefId: d.sharedRefId || '',
                sharedTitle: d.sharedTitle || '',
                sharedMeta: d.sharedMeta || '',
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => a.createdAtMs - b.createdAtMs);
          setMessages(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, messagesPath))
      )
    );

    // 10. Shared Family Recipes
    const recipesPath = `households/${targetHouseholdId}/recipes`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'recipes'),
          where('householdId', '==', targetHouseholdId),
          limit(60)
        ),
        (snap) => {
          const list: FamilyRecipe[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                title: d.title,
                mealCategory: d.mealCategory as RecipeCategory,
                prepMinutes: Number(d.prepMinutes) || 20,
                servings: Number(d.servings) || 4,
                ingredientsText: d.ingredientsText || '',
                stepsText: d.stepsText || '',
                imageUrl: d.imageUrl || '',
                dietaryTags: normalizeDietaryTags(d.dietaryTags),
                authorUid: d.authorUid,
                authorName: d.authorName,
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setRecipes(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, recipesPath))
      )
    );

    // 11. Weekly Meal Plans
    const mealPlansPath = `households/${targetHouseholdId}/mealPlans`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'mealPlans'),
          where('householdId', '==', targetHouseholdId),
          limit(60)
        ),
        (snap) => {
          const list: MealPlanEntry[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              householdId: d.householdId,
              weekStart: d.weekStart,
              dayOfWeek: d.dayOfWeek as Weekday,
              mealSlot: d.mealSlot as MealSlot,
              recipeId: d.recipeId || '',
              recipeTitle: d.recipeTitle,
              recipeImageUrl: d.recipeImageUrl || '',
              servings: Number(d.servings) || 4,
              notes: d.notes || '',
              assignedCookUid: d.assignedCookUid,
              assignedCookName: d.assignedCookName,
              createdByUid: d.createdByUid,
              createdAtMs: tsToMs(d.createdAt),
              updatedAtMs: tsToMs(d.updatedAt),
            };
          });
          setMealPlans(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, mealPlansPath))
      )
    );

    // 12. Family Live Locations
    const liveLocationsPath = `households/${targetHouseholdId}/liveLocations`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', targetHouseholdId, 'liveLocations'),
          where('householdId', '==', targetHouseholdId),
          limit(25)
        ),
        (snap) => {
          const list: LiveLocation[] = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                householdId: d.householdId,
                uid: d.uid,
                displayName: d.displayName,
                avatarColor: (d.avatarColor || 'spruce') as AvatarColor,
                lat: Number(d.lat),
                lng: Number(d.lng),
                accuracyMeters: Number(d.accuracyMeters) || 0,
                statusNote: d.statusNote || '',
                isSharing: Boolean(d.isSharing),
                createdAtMs: tsToMs(d.createdAt),
                updatedAtMs: tsToMs(d.updatedAt),
              };
            })
            .sort((a, b) => Number(b.isSharing) - Number(a.isSharing) || b.updatedAtMs - a.updatedAtMs);
          setLiveLocations(list);
        },
        (err) => setFatalSyncError((prev) => prev ?? buildFirestoreError(err, OperationType.LIST, liveLocationsPath))
      )
    );

    return () => {
      for (const unsub of unsubscribers) unsub();
    };
  }, [previewMode, accessState, activeUid, activeIsAdmin, targetHouseholdId, pushToast]);

  // Ensure geolocation watcher is cleared on unmount
  useEffect(() => {
    return () => {
      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
    };
  }, []);

  // ===========================================================================
  // Interactive Local Preview Entry & Onboarding Helpers
  // ===========================================================================

  const hydratePreviewSeedState = useCallback(() => {
    const seed = buildPreviewSeedData();
    seenNotifIdsRef.current = new Set(seed.notifications.map((n) => n.id));
    notifsHydratedRef.current = true;
    setHousehold(seed.household);
    setMembers(seed.members);
    setInvites(seed.invites);
    setGroceries(seed.groceries);
    setChores(seed.chores);
    setAnnouncements(seed.announcements);
    setExpenses(seed.expenses);
    setNotifications(seed.notifications);
    setMessages(seed.messages);
    setRecipes(seed.recipes);
    setMealPlans(seed.mealPlans);
    setLiveLocations(seed.liveLocations);
    return seed;
  }, []);

  const enterInteractivePreview = useCallback(
    (options?: {
      startOnboardingJoin?: boolean;
      email?: string;
      displayName?: string;
    }) => {
      const seed = hydratePreviewSeedState();
      setIsPreviewSession(true);
      setAuthError(null);
      setFatalSyncError(null);
      setPendingCreatedNestId(null);

      const userEmail = options?.email ? normalizeEmail(options.email) : seed.currentUser.email;
      const userName = options?.displayName?.trim() || seed.currentUser.displayName;

      if (options?.startOnboardingJoin) {
        setActiveUser({
          uid: 'uid_preview_new',
          email: userEmail,
          displayName: userName,
          isAdmin: false,
        });
        setActiveHouseholdId(seed.household.id);
        setDataLoaded(true);
        setAccessState('needs_onboarding');
      } else {
        setActiveUser({
          uid: seed.currentUser.uid,
          email: userEmail,
          displayName: userName,
          isAdmin: true,
        });
        setActiveHouseholdId(seed.household.id);
        setDataLoaded(true);
        setAccessState('authorized');
      }
    },
    [hydratePreviewSeedState]
  );

  // ===========================================================================
  // Auth Actions (Google, Email/Password, Password Reset, Verification)
  // ===========================================================================

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (!isFirebaseConfigured || !auth) {
      enterInteractivePreview({ startOnboardingJoin: true });
      return;
    }

    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      console.error('Google sign-in error:', err);
      const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
      const parsed = formatFirebaseAuthError(err, hostname);
      const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;

      if (parsed.shouldFallbackToRedirect && isTopLevelWindow) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr: unknown) {
          console.error('Google redirect fallback error:', redirectErr);
          const redirectParsed = formatFirebaseAuthError(redirectErr, hostname);
          if (redirectParsed.message) {
            setAuthError(redirectParsed.message);
          }
          return;
        }
      }

      if (parsed.message) {
        setAuthError(parsed.message);
      }
    } finally {
      setAuthBusy(false);
    }
  }, [enterInteractivePreview]);

  const signInWithEmail = useCallback(
    async (input: { email: string; password: string }): Promise<boolean> => {
      setAuthError(null);
      if (!isFirebaseConfigured || !auth) {
        enterInteractivePreview({
          startOnboardingJoin: true,
          email: input.email,
          displayName: input.email.split('@')[0],
        });
        return true;
      }

      setAuthBusy(true);
      try {
        await signInWithEmailAndPassword(auth, input.email, input.password);
        return true;
      } catch (err: unknown) {
        const parsed = formatFirebaseAuthError(
          err,
          typeof window !== 'undefined' ? window.location.hostname : ''
        );
        if (parsed.message) setAuthError(parsed.message);
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [enterInteractivePreview]
  );

  const signUpWithEmail = useCallback(
    async (input: { email: string; password: string; displayName: string }): Promise<boolean> => {
      setAuthError(null);
      if (!isFirebaseConfigured || !auth) {
        enterInteractivePreview({
          startOnboardingJoin: true,
          email: input.email,
          displayName: input.displayName,
        });
        return true;
      }

      setAuthBusy(true);
      pendingSignupNameRef.current = input.displayName;
      try {
        const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
        if (input.displayName.trim()) {
          await updateProfile(cred.user, { displayName: input.displayName.trim() });
        }
        await sendEmailVerification(cred.user);
        return true;
      } catch (err: unknown) {
        const parsed = formatFirebaseAuthError(
          err,
          typeof window !== 'undefined' ? window.location.hostname : ''
        );
        if (parsed.message) setAuthError(parsed.message);
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [enterInteractivePreview]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isFirebaseConfigured || !auth) {
        return { ok: true };
      }
      try {
        await sendPasswordResetEmail(auth, email);
        return { ok: true };
      } catch (err: unknown) {
        const parsed = formatFirebaseAuthError(
          err,
          typeof window !== 'undefined' ? window.location.hostname : ''
        );
        return { ok: false, error: parsed.message || 'Unable to send password reset email.' };
      }
    },
    []
  );

  const refreshEmailVerification = useCallback(async () => {
    if (!auth?.currentUser) return;
    setAuthBusy(true);
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        await resolveAuthenticatedUser(auth.currentUser);
      } else {
        setAuthError('Your email is still pending verification. Click the link in your inbox first.');
      }
    } finally {
      setAuthBusy(false);
    }
  }, [resolveAuthenticatedUser]);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth?.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      pushToast('Verification Sent', `Sent a fresh link to ${auth.currentUser.email}.`);
    } catch (err) {
      const parsed = formatFirebaseAuthError(err);
      if (parsed.message) setAuthError(parsed.message);
    }
  }, [pushToast]);

  const signOutUser = useCallback(async () => {
    if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    setIsPreviewSession(false);
    setPendingCreatedNestId(null);
    setAuthError(null);
    if (!isFirebaseConfigured || !auth) {
      setActiveUser(null);
      setAccessState('signed_out');
      return;
    }
    if (previewMode) {
      setActiveUser(null);
      setAccessState('signed_out');
      return;
    }
    await signOut(auth);
  }, [previewMode]);

  // ===========================================================================
  // Nest Onboarding Actions (Create New Family Nest / Join by 6-Digit Code)
  // ===========================================================================

  const createFamilyNest = useCallback(
    async (input: {
      name: string;
      avatarColor: AvatarColor;
    }): Promise<{ ok: boolean; inviteCode?: string; householdName?: string; error?: string }> => {
      if (!activeUser) {
        return { ok: false, error: 'Sign in first to create a family Nest.' };
      }

      const parsed = validateHouseholdNameInput(input.name);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }

      const cleanName = parsed.data.name;
      const newHouseholdId = generateSafeId('nest');

      if (previewMode || !db) {
        const previewCode = generateNestInviteCode();
        const now = Date.now();
        const weekStart = getWeekStartIso();
        const creatorMember: FamilyMember = {
          id: activeUser.uid,
          householdId: newHouseholdId,
          uid: activeUser.uid,
          displayName: activeUser.displayName,
          role: 'admin',
          avatarColor: input.avatarColor,
          orderIndex: 0,
          createdAtMs: now,
          updatedAtMs: now,
        };

        setHousehold({
          id: newHouseholdId,
          name: cleanName,
          ownerUid: activeUser.uid,
          createdBy: activeUser.uid,
          inviteCode: previewCode,
          members: [activeUser.uid],
          currentWeekStart: weekStart,
          rotationCount: 0,
          starterSeeded: false,
          createdAtMs: now,
          updatedAtMs: now,
        });
        setMembers([creatorMember]);
        setInvites([]);
        setGroceries([]);
        setChores([]);
        setAnnouncements([]);
        setExpenses([]);
        setNotifications([]);
        setMessages([]);
        setRecipes([]);
        setMealPlans([]);
        setLiveLocations([]);
        setActiveUser((prev) => (prev ? { ...prev, isAdmin: true } : prev));
        setPendingCreatedNestId(newHouseholdId);
        return { ok: true, inviteCode: previewCode, householdName: cleanName };
      }

      // Generate unique 6-digit alphanumeric code and verify uniqueness against Firestore
      let uniqueCode = generateNestInviteCode();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const collisionSnap = await getDocs(
          query(collection(db, 'households'), where('inviteCode', '==', uniqueCode), limit(1))
        );
        if (collisionSnap.empty) break;
        uniqueCode = generateNestInviteCode();
      }

      const weekStart = getWeekStartIso();
      const userDocRef = doc(db, 'users', activeUser.uid);
      const userSnap = await getDoc(userDocRef);

      const batch = writeBatch(db);
      batch.set(doc(db, 'households', newHouseholdId), {
        name: cleanName,
        ownerUid: activeUser.uid,
        createdBy: activeUser.uid,
        inviteCode: uniqueCode,
        members: [activeUser.uid],
        currentWeekStart: weekStart,
        rotationCount: 0,
        starterSeeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'households', newHouseholdId, 'members', activeUser.uid), {
        householdId: newHouseholdId,
        uid: activeUser.uid,
        displayName: activeUser.displayName,
        role: 'admin',
        avatarColor: input.avatarColor,
        orderIndex: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (userSnap.exists()) {
        batch.update(userDocRef, {
          displayName: activeUser.displayName,
          householdId: newHouseholdId,
          avatarColor: input.avatarColor,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userDocRef, {
          uid: activeUser.uid,
          email: activeUser.email,
          displayName: activeUser.displayName,
          householdId: newHouseholdId,
          avatarColor: input.avatarColor,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        setActiveUser((prev) => (prev ? { ...prev, isAdmin: true } : prev));
        setPendingCreatedNestId(newHouseholdId);
        return { ok: true, inviteCode: uniqueCode, householdName: cleanName };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Could not save your new Nest to Firestore. Please try again.',
        };
      }
    },
    [activeUser, previewMode]
  );

  const enterCreatedNest = useCallback(() => {
    if (!pendingCreatedNestId) return;
    setActiveHouseholdId(pendingCreatedNestId);
    setPendingCreatedNestId(null);
    setDataLoaded(previewMode);
    setAccessState('authorized');
  }, [pendingCreatedNestId, previewMode]);

  const joinFamilyNest = useCallback(
    async (input: {
      code: string;
      avatarColor: AvatarColor;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!activeUser) {
        return { ok: false, error: 'Sign in first to join a family Nest.' };
      }

      const normalizedCode = normalizeInviteCode(input.code);
      if (!isValidInviteCode(normalizedCode)) {
        return {
          ok: false,
          error: 'Enter a valid 6-character code (letters A–Z excluding I/O and digits 2–9).',
        };
      }

      if (previewMode || !db) {
        const seed = buildPreviewSeedData();
        const currentSeedMatches =
          household?.inviteCode === normalizedCode || normalizedCode === DEMO_INVITE_CODE;

        if (!currentSeedMatches) {
          return {
            ok: false,
            error: `No Nest matched "${normalizedCode}". In Preview Mode, enter demo code ${DEMO_INVITE_CODE}.`,
          };
        }

        const joinedHousehold =
          household?.inviteCode === normalizedCode ? household : seed.household;
        const now = Date.now();

        if (joinedHousehold.id === seed.household.id) {
          hydratePreviewSeedState();
        }

        setMembers((prev) => {
          const base = joinedHousehold.id === seed.household.id ? seed.members : prev;
          const withoutSelf = base.filter((m) => m.uid !== activeUser.uid);
          return [
            ...withoutSelf,
            {
              id: activeUser.uid,
              householdId: joinedHousehold.id,
              uid: activeUser.uid,
              displayName: activeUser.displayName,
              role: 'member',
              avatarColor: input.avatarColor,
              orderIndex: withoutSelf.length,
              createdAtMs: now,
              updatedAtMs: now,
            },
          ];
        });
        setHousehold((prev) => {
          const base = joinedHousehold.id === seed.household.id ? seed.household : prev;
          if (!base) return seed.household;
          const existingList = base.members || [];
          return existingList.includes(activeUser.uid)
            ? base
            : { ...base, members: [...existingList, activeUser.uid], updatedAtMs: now };
        });
        setActiveHouseholdId(joinedHousehold.id);
        setActiveUser((prev) => (prev ? { ...prev, isAdmin: false } : prev));
        setDataLoaded(true);
        setAccessState('authorized');
        pushToast('Joined Nest', `Welcome to ${joinedHousehold.name}!`);
        return { ok: true };
      }

      try {
        const lookupSnap = await getDocs(
          query(collection(db, 'households'), where('inviteCode', '==', normalizedCode), limit(1))
        );
        if (lookupSnap.empty) {
          return {
            ok: false,
            error: `No family Nest found for code "${normalizedCode}". Double-check the code and try again.`,
          };
        }

        const targetDoc = lookupSnap.docs[0];
        const targetId = targetDoc.id;
        const data = targetDoc.data();
        const existingMembers: string[] = Array.isArray(data.members) ? data.members : [];
        const isAlreadyAdmin = data.ownerUid === activeUser.uid || data.createdBy === activeUser.uid;

        const userDocRef = doc(db, 'users', activeUser.uid);
        const userSnap = await getDoc(userDocRef);
        const batch = writeBatch(db);

        if (!existingMembers.includes(activeUser.uid)) {
          batch.update(doc(db, 'households', targetId), {
            members: [...existingMembers, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'households', targetId, 'members', activeUser.uid), {
            householdId: targetId,
            uid: activeUser.uid,
            displayName: activeUser.displayName,
            role: 'member',
            avatarColor: input.avatarColor,
            orderIndex: existingMembers.length,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (userSnap.exists()) {
          batch.update(userDocRef, {
            displayName: activeUser.displayName,
            householdId: targetId,
            avatarColor: input.avatarColor,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(userDocRef, {
            uid: activeUser.uid,
            email: activeUser.email,
            displayName: activeUser.displayName,
            householdId: targetId,
            avatarColor: input.avatarColor,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        setActiveHouseholdId(targetId);
        setActiveUser((prev) => (prev ? { ...prev, isAdmin: isAlreadyAdmin } : prev));
        setDataLoaded(false);
        setAccessState('authorized');
        pushToast('Joined Nest', `Welcome to ${String(data.name || 'your family Nest')}!`);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Could not join household right now. Please try again.',
        };
      }
    },
    [activeUser, household, hydratePreviewSeedState, previewMode, pushToast]
  );

  // ===========================================================================
  // Helper: Emit Compact Chore Notification
  // ===========================================================================

  const emitChoreNotification = useCallback(
    async (payload: {
      type: 'chore_assigned' | 'chore_completed' | 'week_rotated';
      choreId: string;
      choreTitle: string;
      recipientUid: string;
      message: string;
    }) => {
      if (!activeUser) return;
      const notifId = generateSafeId('ntf');
      const now = Date.now();
      const safeMessage = payload.message.slice(0, LIMITS.NOTIFICATION_MESSAGE_MAX);
      const safeTitle = payload.choreTitle.slice(0, LIMITS.CHORE_TITLE_MAX);

      if (previewMode || !db) {
        const next: ChoreNotification = {
          id: notifId,
          householdId: targetHouseholdId,
          type: payload.type,
          choreId: payload.choreId,
          choreTitle: safeTitle,
          recipientUid: payload.recipientUid,
          actorUid: activeUser.uid,
          actorName: activeUser.displayName,
          message: safeMessage,
          readBy: [activeUser.uid],
          createdAtMs: now,
          updatedAtMs: now,
        };
        seenNotifIdsRef.current.add(notifId);
        setNotifications((prev) => [next, ...prev].slice(0, 25));
        return;
      }

      const path = `households/${targetHouseholdId}/notifications/${notifId}`;
      try {
        await setDoc(doc(db, 'households', targetHouseholdId, 'notifications', notifId), {
          householdId: targetHouseholdId,
          type: payload.type,
          choreId: payload.choreId,
          choreTitle: safeTitle,
          recipientUid: payload.recipientUid,
          actorUid: activeUser.uid,
          actorName: activeUser.displayName,
          message: safeMessage,
          readBy: [activeUser.uid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  // ===========================================================================
  // FCM & Browser Notification Registration
  // ===========================================================================

  const enableChoreNotifications = useCallback(async () => {
    if (!activeUser) return;
    if (previewMode || !db) {
      setFcmStatus({
        permission: 'granted',
        fcmTokenRegistered: true,
        serviceWorkerReady: true,
      });
      pushToast('Chore Alerts Active', 'Real-time chore assignment and completion alerts are on.');
      return;
    }

    const result = await registerFcmForBrowser();
    setFcmStatus({
      permission: result.permission,
      fcmTokenRegistered: Boolean(result.fcmToken),
      serviceWorkerReady: result.serviceWorkerReady,
    });

    if (result.fcmToken) {
      const tokenDocId = generateSafeId('fcm');
      const tokenPath = `households/${targetHouseholdId}/members/${activeUser.uid}/fcmTokens/${tokenDocId}`;
      try {
        await setDoc(
          doc(
            db,
            'households',
            targetHouseholdId,
            'members',
            activeUser.uid,
            'fcmTokens',
            tokenDocId
          ),
          {
            householdId: targetHouseholdId,
            uid: activeUser.uid,
            token: result.fcmToken.slice(0, 512),
            platform: 'web-browser',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, tokenPath);
      }
    }

    if (result.permission === 'granted') {
      pushToast('Chore Alerts Enabled', 'You will be alerted instantly when chores change.');
    }
  }, [activeUser, previewMode, targetHouseholdId, pushToast]);

  const markNotificationRead = useCallback(
    async (notif: ChoreNotification) => {
      if (!activeUser || notif.readBy.includes(activeUser.uid)) return;
      const nextReadBy = [...notif.readBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS);

      if (previewMode || !db) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, readBy: nextReadBy } : n))
        );
        return;
      }

      const path = `households/${targetHouseholdId}/notifications/${notif.id}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'notifications', notif.id), {
          readBy: nextReadBy,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!activeUser) return;
    const unread = notifications.filter(
      (n) => isNotificationRelevantToUser(n, activeUser.uid) && !n.readBy.includes(activeUser.uid)
    );
    if (unread.length === 0) return;

    if (previewMode || !db) {
      setNotifications((prev) =>
        prev.map((n) =>
          isNotificationRelevantToUser(n, activeUser.uid) && !n.readBy.includes(activeUser.uid)
            ? { ...n, readBy: [...n.readBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS) }
            : n
        )
      );
      return;
    }

    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'households', targetHouseholdId, 'notifications', n.id), {
        readBy: [...n.readBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `households/${targetHouseholdId}/notifications`
      );
    }
  }, [activeUser, notifications, previewMode, targetHouseholdId]);

  // ===========================================================================
  // Grocery Mutations
  // ===========================================================================

  const addGrocery = useCallback(
    async (input: { name: string; quantity: string; category: GroceryCategory; notes: string }) => {
      if (!activeUser) return;
      const itemId = generateSafeId('groc');
      const now = Date.now();

      if (previewMode || !db) {
        setGroceries((prev) => [
          {
            id: itemId,
            householdId: targetHouseholdId,
            name: input.name,
            quantity: input.quantity,
            category: input.category,
            notes: input.notes,
            checked: false,
            addedByUid: activeUser.uid,
            addedByName: activeUser.displayName,
            checkedByName: '',
            createdAtMs: now,
            updatedAtMs: now,
          },
          ...prev,
        ]);
        return;
      }

      const path = `households/${targetHouseholdId}/groceries/${itemId}`;
      try {
        await setDoc(doc(db, 'households', targetHouseholdId, 'groceries', itemId), {
          householdId: targetHouseholdId,
          name: input.name,
          quantity: input.quantity,
          category: input.category,
          notes: input.notes,
          checked: false,
          addedByUid: activeUser.uid,
          addedByName: activeUser.displayName,
          checkedByName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  const toggleGrocery = useCallback(
    async (item: GroceryItem) => {
      if (!activeUser) return;
      const nextChecked = !item.checked;
      const checkedByName = nextChecked ? activeUser.displayName : '';

      if (previewMode || !db) {
        setGroceries((prev) =>
          prev.map((g) =>
            g.id === item.id
              ? { ...g, checked: nextChecked, checkedByName, updatedAtMs: Date.now() }
              : g
          )
        );
        return;
      }

      const path = `households/${targetHouseholdId}/groceries/${item.id}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'groceries', item.id), {
          checked: nextChecked,
          checkedByName,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  const deleteGrocery = useCallback(
    async (itemId: string) => {
      if (previewMode || !db) {
        setGroceries((prev) => prev.filter((g) => g.id !== itemId));
        return;
      }
      const path = `households/${targetHouseholdId}/groceries/${itemId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'groceries', itemId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  const clearCheckedGroceries = useCallback(async () => {
    const checkedItems = groceries.filter((g) => g.checked);
    if (checkedItems.length === 0) return;

    if (previewMode || !db) {
      setGroceries((prev) => prev.filter((g) => !g.checked));
      return;
    }

    const batch = writeBatch(db);
    for (const item of checkedItems) {
      batch.delete(doc(db, 'households', targetHouseholdId, 'groceries', item.id));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `households/${targetHouseholdId}/groceries`);
    }
  }, [groceries, previewMode, targetHouseholdId]);

  const updateGrocery = useCallback(
    async (
      item: GroceryItem,
      input: { name: string; quantity: string; category: GroceryCategory; notes: string }
    ) => {
      if (!activeUser) return;
      if (previewMode || !db) {
        setGroceries((prev) =>
          prev.map((g) =>
            g.id === item.id
              ? {
                  ...g,
                  name: input.name,
                  quantity: input.quantity,
                  category: input.category,
                  notes: input.notes,
                  updatedAtMs: Date.now(),
                }
              : g
          )
        );
        pushToast('Grocery Updated', `Saved changes to "${input.name}".`);
        return;
      }

      const path = `households/${targetHouseholdId}/groceries/${item.id}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'groceries', item.id), {
          name: input.name,
          quantity: input.quantity,
          category: input.category,
          notes: input.notes,
          updatedAt: serverTimestamp(),
        });
        pushToast('Grocery Updated', `Saved changes to "${input.name}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId, pushToast]
  );

  const checkAllRemainingGroceries = useCallback(async () => {
    if (!activeUser) return;
    const remainingItems = groceries.filter((g) => !g.checked);
    if (remainingItems.length === 0) return;

    if (previewMode || !db) {
      const now = Date.now();
      setGroceries((prev) =>
        prev.map((g) =>
          !g.checked
            ? { ...g, checked: true, checkedByName: activeUser.displayName, updatedAtMs: now }
            : g
        )
      );
      pushToast('List Checked Off', `Marked ${remainingItems.length} items as picked up.`);
      return;
    }

    const batch = writeBatch(db);
    for (const item of remainingItems.slice(0, 450)) {
      batch.update(doc(db, 'households', targetHouseholdId, 'groceries', item.id), {
        checked: true,
        checkedByName: activeUser.displayName,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      pushToast('List Checked Off', `Marked ${remainingItems.length} items as picked up.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `households/${targetHouseholdId}/groceries`);
    }
  }, [activeUser, groceries, previewMode, targetHouseholdId, pushToast]);

  // ===========================================================================
  // Chore Mutations
  // ===========================================================================

  const addChore = useCallback(
    async (input: {
      title: string;
      room: ChoreRoom;
      dayOfWeek: DayOfWeek;
      rotatesWeekly: boolean;
      assignedMemberUid: string;
      notes: string;
    }) => {
      if (!activeUser) return;
      const assignedMember = members.find((m) => m.uid === input.assignedMemberUid);
      const assignedName = assignedMember?.displayName || activeUser.displayName;
      const choreId = generateSafeId('chore');
      const weekStart = household?.currentWeekStart || getWeekStartIso();
      const now = Date.now();

      if (previewMode || !db) {
        setChores((prev) => [
          ...prev,
          {
            id: choreId,
            householdId: targetHouseholdId,
            title: input.title,
            room: input.room,
            dayOfWeek: input.dayOfWeek,
            rotatesWeekly: input.rotatesWeekly,
            assignedMemberUid: input.assignedMemberUid,
            assignedMemberName: assignedName,
            status: 'pending',
            completedByName: '',
            weekStart,
            notes: input.notes,
            createdByUid: activeUser.uid,
            createdAtMs: now,
            updatedAtMs: now,
          },
        ]);
      } else {
        const path = `households/${targetHouseholdId}/chores/${choreId}`;
        try {
          await setDoc(doc(db, 'households', targetHouseholdId, 'chores', choreId), {
            householdId: targetHouseholdId,
            title: input.title,
            room: input.room,
            dayOfWeek: input.dayOfWeek,
            rotatesWeekly: input.rotatesWeekly,
            assignedMemberUid: input.assignedMemberUid,
            assignedMemberName: assignedName,
            status: 'pending',
            completedByName: '',
            weekStart,
            notes: input.notes,
            createdByUid: activeUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }

      if (input.assignedMemberUid !== activeUser.uid) {
        await emitChoreNotification({
          type: 'chore_assigned',
          choreId,
          choreTitle: input.title,
          recipientUid: input.assignedMemberUid,
          message: `${activeUser.displayName} assigned "${input.title}" to ${assignedName}.`,
        });
        pushToast('Alert Sent', `Notified ${assignedName} about "${input.title}".`);
      }
    },
    [activeUser, household, members, previewMode, targetHouseholdId, emitChoreNotification, pushToast]
  );

  const toggleChoreStatus = useCallback(
    async (chore: ChoreItem) => {
      if (!activeUser) return;
      const nextStatus = chore.status === 'done' ? 'pending' : 'done';
      const completedByName = nextStatus === 'done' ? activeUser.displayName : '';

      if (previewMode || !db) {
        setChores((prev) =>
          prev.map((c) =>
            c.id === chore.id
              ? { ...c, status: nextStatus, completedByName, updatedAtMs: Date.now() }
              : c
          )
        );
      } else {
        const path = `households/${targetHouseholdId}/chores/${chore.id}`;
        try {
          await updateDoc(doc(db, 'households', targetHouseholdId, 'chores', chore.id), {
            status: nextStatus,
            completedByName,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }

      if (nextStatus === 'done') {
        await emitChoreNotification({
          type: 'chore_completed',
          choreId: chore.id,
          choreTitle: chore.title,
          recipientUid: 'all',
          message: `${activeUser.displayName} completed "${chore.title}".`,
        });
        pushToast('Chore Completed', `Family notified that "${chore.title}" is done.`);
      }
    },
    [activeUser, previewMode, targetHouseholdId, emitChoreNotification, pushToast]
  );

  const reassignChore = useCallback(
    async (chore: ChoreItem, newMemberUid: string) => {
      if (!activeUser || chore.assignedMemberUid === newMemberUid) return;
      const target = members.find((m) => m.uid === newMemberUid);
      if (!target) return;

      if (previewMode || !db) {
        setChores((prev) =>
          prev.map((c) =>
            c.id === chore.id
              ? {
                  ...c,
                  assignedMemberUid: target.uid,
                  assignedMemberName: target.displayName,
                  updatedAtMs: Date.now(),
                }
              : c
          )
        );
      } else {
        const path = `households/${targetHouseholdId}/chores/${chore.id}`;
        try {
          await updateDoc(doc(db, 'households', targetHouseholdId, 'chores', chore.id), {
            assignedMemberUid: target.uid,
            assignedMemberName: target.displayName,
            status: chore.status,
            completedByName: chore.completedByName,
            weekStart: chore.weekStart,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }

      await emitChoreNotification({
        type: 'chore_assigned',
        choreId: chore.id,
        choreTitle: chore.title,
        recipientUid: target.uid,
        message: `${activeUser.displayName} assigned "${chore.title}" to ${target.displayName}.`,
      });
      pushToast('Chore Reassigned', `Notified ${target.displayName} about "${chore.title}".`);
    },
    [activeUser, members, previewMode, targetHouseholdId, emitChoreNotification, pushToast]
  );

  const rotateWeeklyChores = useCallback(async () => {
    if (!activeUser || !household || chores.length === 0 || members.length === 0) return;

    const nextWeekStart = addDaysIso(household.currentWeekStart, 7);
    const updates = computeRotatedChores(chores, members, nextWeekStart);
    const nextRotationCount = household.rotationCount + 1;

    if (previewMode || !db) {
      setHousehold((prev) =>
        prev
          ? {
              ...prev,
              currentWeekStart: nextWeekStart,
              rotationCount: nextRotationCount,
              updatedAtMs: Date.now(),
            }
          : prev
      );
      const updateMap = new Map(updates.map((u) => [u.choreId, u]));
      setChores((prev) =>
        prev.map((c) => {
          const u = updateMap.get(c.id);
          if (!u) return c;
          return {
            ...c,
            assignedMemberUid: u.assignedMemberUid,
            assignedMemberName: u.assignedMemberName,
            status: u.status,
            completedByName: u.completedByName,
            weekStart: u.weekStart,
            updatedAtMs: Date.now(),
          };
        })
      );
    } else {
      const batch = writeBatch(db);
      batch.update(doc(db, 'households', targetHouseholdId), {
        currentWeekStart: nextWeekStart,
        rotationCount: nextRotationCount,
        updatedAt: serverTimestamp(),
      });
      for (const u of updates) {
        batch.update(doc(db, 'households', targetHouseholdId, 'chores', u.choreId), {
          assignedMemberUid: u.assignedMemberUid,
          assignedMemberName: u.assignedMemberName,
          status: u.status,
          completedByName: u.completedByName,
          weekStart: u.weekStart,
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `households/${targetHouseholdId}/chores`);
      }
    }

    await emitChoreNotification({
      type: 'week_rotated',
      choreId: `week_${nextRotationCount}`,
      choreTitle: 'Weekly Chore Rotation',
      recipientUid: 'all',
      message: `${activeUser.displayName} rotated weekly chores for the week of ${nextWeekStart}.`,
    });
    pushToast('Chores Rotated', `Assignments advanced for the week of ${nextWeekStart}.`);
  }, [activeUser, household, chores, members, previewMode, targetHouseholdId, emitChoreNotification, pushToast]);

  const deleteChore = useCallback(
    async (choreId: string) => {
      if (previewMode || !db) {
        setChores((prev) => prev.filter((c) => c.id !== choreId));
        return;
      }
      const path = `households/${targetHouseholdId}/chores/${choreId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'chores', choreId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  const updateChore = useCallback(
    async (
      chore: ChoreItem,
      input: {
        title: string;
        room: ChoreRoom;
        dayOfWeek: DayOfWeek;
        rotatesWeekly: boolean;
        assignedMemberUid: string;
        notes: string;
      }
    ) => {
      if (!activeUser) return;
      const assignedMember = members.find((m) => m.uid === input.assignedMemberUid);
      const assignedMemberName = assignedMember?.displayName || chore.assignedMemberName;

      if (previewMode || !db) {
        setChores((prev) =>
          prev.map((c) =>
            c.id === chore.id
              ? {
                  ...c,
                  title: input.title,
                  room: input.room,
                  dayOfWeek: input.dayOfWeek,
                  rotatesWeekly: input.rotatesWeekly,
                  assignedMemberUid: input.assignedMemberUid,
                  assignedMemberName,
                  notes: input.notes,
                  updatedAtMs: Date.now(),
                }
              : c
          )
        );
        pushToast('Chore Updated', `Saved changes to "${input.title}".`);
        return;
      }

      const path = `households/${targetHouseholdId}/chores/${chore.id}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'chores', chore.id), {
          title: input.title,
          room: input.room,
          dayOfWeek: input.dayOfWeek,
          rotatesWeekly: input.rotatesWeekly,
          assignedMemberUid: input.assignedMemberUid,
          assignedMemberName,
          notes: input.notes,
          updatedAt: serverTimestamp(),
        });
        pushToast('Chore Updated', `Saved changes to "${input.title}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, members, previewMode, targetHouseholdId, pushToast]
  );

  // ===========================================================================
  // Announcement Mutations
  // ===========================================================================

  const addAnnouncement = useCallback(
    async (input: {
      title: string;
      body: string;
      priority: AnnouncementPriority;
      pinned: boolean;
    }) => {
      if (!activeUser) return;
      const annId = generateSafeId('ann');
      const now = Date.now();

      if (previewMode || !db) {
        setAnnouncements((prev) =>
          [
            {
              id: annId,
              householdId: targetHouseholdId,
              title: input.title,
              body: input.body,
              priority: input.priority,
              pinned: input.pinned,
              authorUid: activeUser.uid,
              authorName: activeUser.displayName,
              acknowledgedBy: [activeUser.uid],
              createdAtMs: now,
              updatedAtMs: now,
            },
            ...prev,
          ].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs)
        );
        return;
      }

      const path = `households/${targetHouseholdId}/announcements/${annId}`;
      try {
        await setDoc(doc(db, 'households', targetHouseholdId, 'announcements', annId), {
          householdId: targetHouseholdId,
          title: input.title,
          body: input.body,
          priority: input.priority,
          pinned: input.pinned,
          authorUid: activeUser.uid,
          authorName: activeUser.displayName,
          acknowledgedBy: [activeUser.uid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  const toggleAcknowledgeAnnouncement = useCallback(
    async (ann: HouseAnnouncement) => {
      if (!activeUser) return;
      const alreadyAck = ann.acknowledgedBy.includes(activeUser.uid);
      const nextAck = alreadyAck
        ? ann.acknowledgedBy.filter((uid) => uid !== activeUser.uid)
        : [...ann.acknowledgedBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS);

      if (previewMode || !db) {
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === ann.id ? { ...a, acknowledgedBy: nextAck, updatedAtMs: Date.now() } : a
          )
        );
        return;
      }

      const path = `households/${targetHouseholdId}/announcements/${ann.id}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'announcements', ann.id), {
          acknowledgedBy: nextAck,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  const togglePinAnnouncement = useCallback(
    async (ann: HouseAnnouncement) => {
      const nextPinned = !ann.pinned;
      if (previewMode || !db) {
        setAnnouncements((prev) =>
          prev
            .map((a) =>
              a.id === ann.id ? { ...a, pinned: nextPinned, updatedAtMs: Date.now() } : a
            )
            .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs)
        );
        return;
      }

      const path = `households/${targetHouseholdId}/announcements/${ann.id}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'announcements', ann.id), {
          pinned: nextPinned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  const deleteAnnouncement = useCallback(
    async (annId: string) => {
      if (previewMode || !db) {
        setAnnouncements((prev) => prev.filter((a) => a.id !== annId));
        return;
      }
      const path = `households/${targetHouseholdId}/announcements/${annId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'announcements', annId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  // ===========================================================================
  // Expense Tracking Mutations
  // ===========================================================================

  const addExpense = useCallback(
    async (input: {
      description: string;
      amountCents: number;
      category: ExpenseCategory;
      expenseDate: string;
      monthKey: string;
      paidByUid: string;
      notes: string;
    }) => {
      if (!activeUser) return;
      const paidByMember = members.find((m) => m.uid === input.paidByUid);
      const paidByName = paidByMember?.displayName || activeUser.displayName;
      const expenseId = generateSafeId('exp');
      const now = Date.now();

      if (previewMode || !db) {
        setExpenses((prev) =>
          [
            {
              id: expenseId,
              householdId: targetHouseholdId,
              description: input.description,
              amountCents: input.amountCents,
              category: input.category,
              monthKey: input.monthKey,
              expenseDate: input.expenseDate,
              paidByUid: input.paidByUid,
              paidByName,
              notes: input.notes,
              loggedByUid: activeUser.uid,
              createdAtMs: now,
              updatedAtMs: now,
            },
            ...prev,
          ].sort(
            (a, b) =>
              b.expenseDate.localeCompare(a.expenseDate) || b.createdAtMs - a.createdAtMs
          )
        );
        return;
      }

      const path = `households/${targetHouseholdId}/expenses/${expenseId}`;
      try {
        await setDoc(doc(db, 'households', targetHouseholdId, 'expenses', expenseId), {
          householdId: targetHouseholdId,
          description: input.description,
          amountCents: input.amountCents,
          category: input.category,
          monthKey: input.monthKey,
          expenseDate: input.expenseDate,
          paidByUid: input.paidByUid,
          paidByName,
          notes: input.notes,
          loggedByUid: activeUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, members, previewMode, targetHouseholdId]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      if (previewMode || !db) {
        setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
        return;
      }
      const path = `households/${targetHouseholdId}/expenses/${expenseId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'expenses', expenseId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  // ===========================================================================
  // Family Chat Mutations
  // ===========================================================================

  const sendChatMessage = useCallback(
    async (input: {
      text: string;
      sharedType: SharedAttachmentType;
      sharedRefId: string;
      sharedTitle: string;
      sharedMeta: string;
    }) => {
      if (!activeUser) return;
      const msgId = generateSafeId('msg');
      const now = Date.now();
      const senderMember = members.find((m) => m.uid === activeUser.uid);
      const senderColor: AvatarColor = senderMember?.avatarColor ?? 'spruce';

      if (previewMode || !db) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            householdId: targetHouseholdId,
            text: input.text,
            senderUid: activeUser.uid,
            senderName: activeUser.displayName,
            senderColor,
            sharedType: input.sharedType,
            sharedRefId: input.sharedRefId,
            sharedTitle: input.sharedTitle,
            sharedMeta: input.sharedMeta,
            createdAtMs: now,
            updatedAtMs: now,
          },
        ]);
        return;
      }

      const path = `households/${targetHouseholdId}/messages/${msgId}`;
      try {
        await setDoc(doc(db, 'households', targetHouseholdId, 'messages', msgId), {
          householdId: targetHouseholdId,
          text: input.text,
          senderUid: activeUser.uid,
          senderName: activeUser.displayName,
          senderColor,
          sharedType: input.sharedType,
          sharedRefId: input.sharedRefId,
          sharedTitle: input.sharedTitle,
          sharedMeta: input.sharedMeta,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, members, previewMode, targetHouseholdId]
  );

  const deleteChatMessage = useCallback(
    async (messageId: string) => {
      if (previewMode || !db) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        return;
      }
      const path = `households/${targetHouseholdId}/messages/${messageId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'messages', messageId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  // ===========================================================================
  // Family Access & Household Settings Mutations (Admin)
  // ===========================================================================

  const inviteFamilyMember = useCallback(
    async (input: { email: string; inviteKey: string; label: string; role: MemberRole }) => {
      if (!activeUser || !activeUser.isAdmin) return;
      const now = Date.now();

      if (previewMode || !db) {
        setInvites((prev) => {
          const filtered = prev.filter((inv) => inv.id !== input.inviteKey);
          return [
            ...filtered,
            {
              id: input.inviteKey,
              email: input.email,
              label: input.label,
              role: input.role,
              addedByUid: activeUser.uid,
              createdAtMs: now,
              updatedAtMs: now,
            },
          ].sort((a, b) => a.label.localeCompare(b.label));
        });
        return;
      }

      const path = `familyInvites/${input.inviteKey}`;
      try {
        await setDoc(doc(db, 'familyInvites', input.inviteKey), {
          email: input.email,
          label: input.label,
          role: input.role,
          addedByUid: activeUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, previewMode]
  );

  const removeFamilyInvite = useCallback(
    async (inviteKey: string) => {
      if (!activeUser || !activeUser.isAdmin) return;
      if (previewMode || !db) {
        setInvites((prev) => prev.filter((i) => i.id !== inviteKey));
        return;
      }
      const path = `familyInvites/${inviteKey}`;
      try {
        await deleteDoc(doc(db, 'familyInvites', inviteKey));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [activeUser, previewMode]
  );

  const updateHouseholdName = useCallback(
    async (nextName: string) => {
      const trimmed = nextName.trim();
      if (!activeUser?.isAdmin || !trimmed || trimmed.length > LIMITS.HOUSEHOLD_NAME_MAX) return;
      if (previewMode || !db) {
        setHousehold((prev) => (prev ? { ...prev, name: trimmed } : prev));
        return;
      }
      const path = `households/${targetHouseholdId}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId), {
          name: trimmed,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId]
  );

  const updateMemberProfile = useCallback(
    async (input: { displayName: string; avatarColor: AvatarColor }) => {
      if (!activeUser) return;
      const trimmedName = input.displayName.trim().slice(0, LIMITS.LABEL_MAX);
      if (!trimmedName) return;

      if (previewMode || !db) {
        setMembers((prev) =>
          prev.map((m) =>
            m.uid === activeUser.uid
              ? { ...m, displayName: trimmedName, avatarColor: input.avatarColor, updatedAtMs: Date.now() }
              : m
          )
        );
        setActiveUser((prev) => (prev ? { ...prev, displayName: trimmedName } : prev));
        pushToast('Profile Updated', `Updated your display profile to ${trimmedName}.`);
        return;
      }

      const path = `households/${targetHouseholdId}/members/${activeUser.uid}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'members', activeUser.uid), {
          displayName: trimmedName,
          avatarColor: input.avatarColor,
          updatedAt: serverTimestamp(),
        });
        setActiveUser((prev) => (prev ? { ...prev, displayName: trimmedName } : prev));
        pushToast('Profile Updated', `Updated your display profile to ${trimmedName}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId, pushToast]
  );

  // Explicit one-click starter pack seeding
  const loadStarterItems = useCallback(async () => {
    if (!activeUser || !activeUser.isAdmin || !household || household.starterSeeded) return;
    if (previewMode || !db) {
      const seed = buildPreviewSeedData();
      setHousehold((prev) => (prev ? { ...prev, starterSeeded: true } : prev));
      setGroceries(seed.groceries.map((g) => ({ ...g, householdId: targetHouseholdId })));
      setChores(
        seed.chores.map((c) => ({
          ...c,
          householdId: targetHouseholdId,
          assignedMemberUid: activeUser.uid,
          assignedMemberName: activeUser.displayName,
        }))
      );
      setAnnouncements(seed.announcements.map((a) => ({ ...a, householdId: targetHouseholdId })));
      pushToast('Starter Items Added', 'Added sample groceries, chores, and welcome announcements.');
      return;
    }

    const weekStart = household.currentWeekStart || getWeekStartIso();
    const todayIso = toIsoDate();
    const monthKey = getMonthKey(todayIso);

    const batch = writeBatch(db);
    batch.update(doc(db, 'households', targetHouseholdId), {
      starterSeeded: true,
      updatedAt: serverTimestamp(),
    });

    const starterGroceries: { name: string; quantity: string; category: GroceryCategory }[] = [
      { name: 'Fresh Milk', quantity: '1 gallon', category: 'Dairy & Eggs' },
      { name: 'Brown Eggs', quantity: '1 dozen', category: 'Dairy & Eggs' },
      { name: 'Seasonal Apples', quantity: '6 pcs', category: 'Produce' },
    ];
    for (const item of starterGroceries) {
      const id = generateSafeId('groc');
      batch.set(doc(db, 'households', targetHouseholdId, 'groceries', id), {
        householdId: targetHouseholdId,
        name: item.name,
        quantity: item.quantity,
        category: item.category,
        notes: '',
        checked: false,
        addedByUid: activeUser.uid,
        addedByName: activeUser.displayName,
        checkedByName: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const starterChores: { title: string; room: ChoreRoom; dayOfWeek: DayOfWeek }[] = [
      { title: 'Wipe kitchen counters & sink', room: 'Kitchen', dayOfWeek: 'Mon' },
      { title: 'Take out trash & recycling', room: 'Outdoors', dayOfWeek: 'Tue' },
      { title: 'Vacuum living room & hallway', room: 'Living Area', dayOfWeek: 'Sat' },
    ];
    for (const c of starterChores) {
      const id = generateSafeId('chore');
      batch.set(doc(db, 'households', targetHouseholdId, 'chores', id), {
        householdId: targetHouseholdId,
        title: c.title,
        room: c.room,
        dayOfWeek: c.dayOfWeek,
        rotatesWeekly: true,
        assignedMemberUid: activeUser.uid,
        assignedMemberName: activeUser.displayName,
        status: 'pending',
        completedByName: '',
        weekStart,
        notes: '',
        createdByUid: activeUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const annId = generateSafeId('ann');
    batch.set(doc(db, 'households', targetHouseholdId, 'announcements', annId), {
      householdId: targetHouseholdId,
      title: 'Welcome to our NestLoop home',
      body: 'Add groceries as items run low, check off weekly chores, and log shared household purchases here.',
      priority: 'normal',
      pinned: true,
      authorUid: activeUser.uid,
      authorName: activeUser.displayName,
      acknowledgedBy: [activeUser.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const expId = generateSafeId('exp');
    batch.set(doc(db, 'households', targetHouseholdId, 'expenses', expId), {
      householdId: targetHouseholdId,
      description: 'Weekly grocery run',
      amountCents: 125000,
      category: 'Groceries',
      monthKey,
      expenseDate: todayIso,
      paidByUid: activeUser.uid,
      paidByName: activeUser.displayName,
      notes: 'Starter sample entry',
      loggedByUid: activeUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      pushToast('Starter Items Added', 'Added sample groceries, chores, an announcement, and an expense.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `households/${targetHouseholdId}`);
    }
  }, [activeUser, household, previewMode, targetHouseholdId, pushToast]);

  // ===========================================================================
  // Family Recipe Book, Dish Photos & Meal Planning Mutations
  // ===========================================================================

  const uploadRecipeImage = useCallback(
    async (file: File): Promise<string> => {
      const allowed = ['image/png', 'image/jpeg', 'image/webp'];
      if (!allowed.includes(file.type.toLowerCase())) {
        throw new Error('Choose a PNG, JPEG, or WebP dish photo.');
      }

      const compressed = await new Promise<{ mimeType: string; dataUrl: string; base64: string; blob: Blob }>(
        (resolve, reject) => {
          const objectUrl = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            try {
              const maxDim = 900;
              const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
              const w = Math.max(1, Math.round(img.width * scale));
              const h = Math.max(1, Math.round(img.height * scale));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) {
                URL.revokeObjectURL(objectUrl);
                reject(new Error('Could not process image.'));
                return;
              }
              ctx.drawImage(img, 0, 0, w, h);
              const targetMime = file.type.toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
              const dataUrl = canvas.toDataURL(targetMime, 0.82);
              const comma = dataUrl.indexOf(',');
              const base64 = comma !== -1 ? dataUrl.slice(comma + 1) : '';
              canvas.toBlob(
                (blob) => {
                  URL.revokeObjectURL(objectUrl);
                  if (!blob || !base64) {
                    reject(new Error('Failed to encode compressed image.'));
                    return;
                  }
                  resolve({ mimeType: targetMime, dataUrl, base64, blob });
                },
                targetMime,
                0.82
              );
            } catch (err) {
              URL.revokeObjectURL(objectUrl);
              reject(err instanceof Error ? err : new Error('Image processing failed.'));
            }
          };
          img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('Unable to decode the selected image file.'));
          };
          img.src = objectUrl;
        }
      );

      if (previewMode) {
        return URL.createObjectURL(compressed.blob);
      }

      const res = await authFetch('/api/recipe-images', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: compressed.mimeType,
          data: compressed.base64,
        }),
      });
      const payload = (await res.json()) as { imageUrl?: string; error?: string };
      if (!res.ok || !payload.imageUrl) {
        throw new Error(payload.error || 'Unable to upload dish photo.');
      }
      return payload.imageUrl;
    },
    [previewMode]
  );

  const addRecipe = useCallback(
    async (input: {
      title: string;
      mealCategory: RecipeCategory;
      prepMinutes: number;
      servings: number;
      ingredientsText: string;
      stepsText: string;
      imageUrl: string;
      dietaryTags?: DietaryTag[];
    }) => {
      if (!activeUser) return;
      const recipeId = generateSafeId('rec');
      const now = Date.now();
      const dietaryTags = normalizeDietaryTags(input.dietaryTags ?? []);

      if (previewMode || !db) {
        setRecipes((prev) => [
          {
            id: recipeId,
            householdId: targetHouseholdId,
            title: input.title,
            mealCategory: input.mealCategory,
            prepMinutes: input.prepMinutes,
            servings: input.servings,
            ingredientsText: input.ingredientsText,
            stepsText: input.stepsText,
            imageUrl: input.imageUrl,
            dietaryTags,
            authorUid: activeUser.uid,
            authorName: activeUser.displayName,
            createdAtMs: now,
            updatedAtMs: now,
          },
          ...prev,
        ]);
        pushToast('Recipe Saved', `"${input.title}" added to your Family Recipe Book.`);
        return;
      }

      const path = `households/${targetHouseholdId}/recipes/${recipeId}`;
      try {
        await setDoc(doc(db, 'households', targetHouseholdId, 'recipes', recipeId), {
          householdId: targetHouseholdId,
          title: input.title,
          mealCategory: input.mealCategory,
          prepMinutes: input.prepMinutes,
          servings: input.servings,
          ingredientsText: input.ingredientsText,
          stepsText: input.stepsText,
          imageUrl: input.imageUrl,
          dietaryTags,
          authorUid: activeUser.uid,
          authorName: activeUser.displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('Recipe Saved', `"${input.title}" added to your Family Recipe Book.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId, pushToast]
  );

  const updateRecipePhoto = useCallback(
    async (recipeId: string, imageUrl: string) => {
      if (!activeUser) return;
      if (previewMode || !db) {
        setRecipes((prev) =>
          prev.map((r) =>
            r.id === recipeId ? { ...r, imageUrl, updatedAtMs: Date.now() } : r
          )
        );
        pushToast('Dish Photo Updated', 'Updated the recipe photo for everyone at home.');
        return;
      }
      const path = `households/${targetHouseholdId}/recipes/${recipeId}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'recipes', recipeId), {
          imageUrl,
          updatedAt: serverTimestamp(),
        });
        pushToast('Dish Photo Updated', 'Updated the recipe photo for everyone at home.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId, pushToast]
  );

  const updateRecipe = useCallback(
    async (
      recipeId: string,
      input: {
        title: string;
        mealCategory: RecipeCategory;
        prepMinutes: number;
        servings: number;
        ingredientsText: string;
        stepsText: string;
        imageUrl: string;
        dietaryTags?: DietaryTag[];
      }
    ) => {
      if (!activeUser) return;
      const dietaryTags = normalizeDietaryTags(input.dietaryTags ?? []);

      if (previewMode || !db) {
        setRecipes((prev) =>
          prev.map((r) =>
            r.id === recipeId
              ? {
                  ...r,
                  title: input.title,
                  mealCategory: input.mealCategory,
                  prepMinutes: input.prepMinutes,
                  servings: input.servings,
                  ingredientsText: input.ingredientsText,
                  stepsText: input.stepsText,
                  imageUrl: input.imageUrl,
                  dietaryTags,
                  updatedAtMs: Date.now(),
                }
              : r
          )
        );
        pushToast('Recipe Updated', `Saved changes to "${input.title}".`);
        return;
      }

      const path = `households/${targetHouseholdId}/recipes/${recipeId}`;
      try {
        await updateDoc(doc(db, 'households', targetHouseholdId, 'recipes', recipeId), {
          title: input.title,
          mealCategory: input.mealCategory,
          prepMinutes: input.prepMinutes,
          servings: input.servings,
          dietaryTags,
          ingredientsText: input.ingredientsText,
          stepsText: input.stepsText,
          imageUrl: input.imageUrl,
          updatedAt: serverTimestamp(),
        });
        pushToast('Recipe Updated', `Saved changes to "${input.title}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, targetHouseholdId, pushToast]
  );

  const deleteRecipe = useCallback(
    async (recipeId: string) => {
      if (previewMode || !db) {
        setRecipes((prev) => prev.filter((r) => r.id !== recipeId));
        return;
      }
      const path = `households/${targetHouseholdId}/recipes/${recipeId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'recipes', recipeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  const addIngredientsToGroceries = useCallback(
    async (ingredients: RecipeIngredient[], sourceLabel?: string) => {
      if (!activeUser) return 0;
      const missing = computeMissingIngredientsForGroceries(ingredients, groceries);
      if (missing.length === 0) {
        pushToast('Already on Grocery List', 'All needed ingredients are already unchecked in Groceries.');
        return 0;
      }

      const now = Date.now();
      const noteText = sourceLabel ? `For ${sourceLabel}`.slice(0, LIMITS.GROCERY_NOTES_MAX) : '';

      if (previewMode || !db) {
        const added: GroceryItem[] = missing.map((ing, idx) => ({
          id: generateSafeId(`groc_${idx}`),
          householdId: targetHouseholdId,
          name: ing.name,
          quantity: ing.quantity,
          category: ing.category,
          notes: noteText,
          checked: false,
          addedByUid: activeUser.uid,
          addedByName: activeUser.displayName,
          checkedByName: '',
          createdAtMs: now + idx,
          updatedAtMs: now + idx,
        }));
        setGroceries((prev) => [...added, ...prev]);
        pushToast(
          'Groceries Updated',
          `Added ${missing.length} missing ${missing.length === 1 ? 'ingredient' : 'ingredients'}.`
        );
        return missing.length;
      }

      const batch = writeBatch(db);
      for (const ing of missing.slice(0, 30)) {
        const itemId = generateSafeId('groc');
        batch.set(doc(db, 'households', targetHouseholdId, 'groceries', itemId), {
          householdId: targetHouseholdId,
          name: ing.name,
          quantity: ing.quantity,
          category: ing.category,
          notes: noteText,
          checked: false,
          addedByUid: activeUser.uid,
          addedByName: activeUser.displayName,
          checkedByName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        pushToast(
          'Groceries Updated',
          `Added ${missing.length} missing ${missing.length === 1 ? 'ingredient' : 'ingredients'}.`
        );
        return missing.length;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `households/${targetHouseholdId}/groceries`);
      }
    },
    [activeUser, groceries, previewMode, targetHouseholdId, pushToast]
  );

  const saveMealPlanEntry = useCallback(
    async (input: {
      weekStart: string;
      dayOfWeek: Weekday;
      mealSlot: MealSlot;
      recipeId: string;
      recipeTitle: string;
      recipeImageUrl: string;
      servings: number;
      notes: string;
      assignedCookUid: string;
    }) => {
      if (!activeUser) return;
      const cook = members.find((m) => m.uid === input.assignedCookUid);
      const assignedCookName = cook?.displayName || activeUser.displayName;
      const planId = `meal_${input.weekStart}_${input.dayOfWeek}_${input.mealSlot}`;
      const now = Date.now();
      const existsLocally = mealPlans.some((m) => m.id === planId);

      if (previewMode || !db) {
        setMealPlans((prev) => {
          const filtered = prev.filter((m) => m.id !== planId);
          return [
            ...filtered,
            {
              id: planId,
              householdId: targetHouseholdId,
              weekStart: input.weekStart,
              dayOfWeek: input.dayOfWeek,
              mealSlot: input.mealSlot,
              recipeId: input.recipeId,
              recipeTitle: input.recipeTitle,
              recipeImageUrl: input.recipeImageUrl,
              servings: input.servings,
              notes: input.notes,
              assignedCookUid: input.assignedCookUid,
              assignedCookName,
              createdByUid: activeUser.uid,
              createdAtMs: now,
              updatedAtMs: now,
            },
          ];
        });
        pushToast('Meal Planned', `${input.dayOfWeek} ${input.mealSlot}: ${input.recipeTitle}`);
        return;
      }

      const path = `households/${targetHouseholdId}/mealPlans/${planId}`;
      try {
        if (existsLocally) {
          await updateDoc(doc(db, 'households', targetHouseholdId, 'mealPlans', planId), {
            recipeId: input.recipeId,
            recipeTitle: input.recipeTitle,
            recipeImageUrl: input.recipeImageUrl,
            servings: input.servings,
            notes: input.notes,
            assignedCookUid: input.assignedCookUid,
            assignedCookName,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'households', targetHouseholdId, 'mealPlans', planId), {
            householdId: targetHouseholdId,
            weekStart: input.weekStart,
            dayOfWeek: input.dayOfWeek,
            mealSlot: input.mealSlot,
            recipeId: input.recipeId,
            recipeTitle: input.recipeTitle,
            recipeImageUrl: input.recipeImageUrl,
            servings: input.servings,
            notes: input.notes,
            assignedCookUid: input.assignedCookUid,
            assignedCookName,
            createdByUid: activeUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        pushToast('Meal Planned', `${input.dayOfWeek} ${input.mealSlot}: ${input.recipeTitle}`);
      } catch (err) {
        handleFirestoreError(err, existsLocally ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [activeUser, members, mealPlans, previewMode, targetHouseholdId, pushToast]
  );

  const deleteMealPlanEntry = useCallback(
    async (planId: string) => {
      if (previewMode || !db) {
        setMealPlans((prev) => prev.filter((m) => m.id !== planId));
        return;
      }
      const path = `households/${targetHouseholdId}/mealPlans/${planId}`;
      try {
        await deleteDoc(doc(db, 'households', targetHouseholdId, 'mealPlans', planId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode, targetHouseholdId]
  );

  // ===========================================================================
  // Opt-In Real-Time Family Live Location Sharing
  // ===========================================================================

  const publishLiveLocation = useCallback(
    async (payload: {
      lat: number;
      lng: number;
      accuracyMeters: number;
      statusNote: string;
      isSharing: boolean;
    }) => {
      if (!activeUser) return;
      const validated = validateLiveLocationInput({
        uid: activeUser.uid,
        lat: payload.lat,
        lng: payload.lng,
        accuracyMeters: payload.accuracyMeters,
        statusNote: payload.statusNote,
        isSharing: payload.isSharing,
      });
      if (!validated.ok) {
        setLocationError(validated.error);
        return;
      }

      const memberProfile = members.find((m) => m.uid === activeUser.uid);
      const avatarColor: AvatarColor = memberProfile?.avatarColor ?? 'spruce';
      const now = Date.now();

      lastPublishedLocRef.current = {
        lat: validated.data.lat,
        lng: validated.data.lng,
        updatedAtMs: now,
        isSharing: validated.data.isSharing,
      };

      if (previewMode || !db) {
        setLiveLocations((prev) => {
          const existing = prev.find((l) => l.uid === activeUser.uid);
          const nextRec: LiveLocation = {
            id: activeUser.uid,
            householdId: targetHouseholdId,
            uid: activeUser.uid,
            displayName: activeUser.displayName,
            avatarColor,
            lat: validated.data.lat,
            lng: validated.data.lng,
            accuracyMeters: validated.data.accuracyMeters,
            statusNote: validated.data.statusNote,
            isSharing: validated.data.isSharing,
            createdAtMs: existing?.createdAtMs ?? now,
            updatedAtMs: now,
          };
          return [nextRec, ...prev.filter((l) => l.uid !== activeUser.uid)].sort(
            (a, b) => Number(b.isSharing) - Number(a.isSharing) || b.updatedAtMs - a.updatedAtMs
          );
        });
        return;
      }

      const docRef = doc(db, 'households', targetHouseholdId, 'liveLocations', activeUser.uid);
      const path = `households/${targetHouseholdId}/liveLocations/${activeUser.uid}`;
      const existsInState = liveLocations.some((l) => l.uid === activeUser.uid);

      try {
        let docExists = existsInState;
        if (!docExists) {
          const snap = await getDoc(docRef);
          docExists = snap.exists();
        }
        if (docExists) {
          await updateDoc(docRef, {
            displayName: activeUser.displayName,
            avatarColor,
            lat: validated.data.lat,
            lng: validated.data.lng,
            accuracyMeters: validated.data.accuracyMeters,
            statusNote: validated.data.statusNote,
            isSharing: validated.data.isSharing,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(docRef, {
            householdId: targetHouseholdId,
            uid: activeUser.uid,
            displayName: activeUser.displayName,
            avatarColor,
            lat: validated.data.lat,
            lng: validated.data.lng,
            accuracyMeters: validated.data.accuracyMeters,
            statusNote: validated.data.statusNote,
            isSharing: validated.data.isSharing,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, existsInState ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [activeUser, members, liveLocations, previewMode, targetHouseholdId]
  );

  const stopLiveLocationSharing = useCallback(async () => {
    if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    setLocationBusy(false);
    setLocationError(null);
    const existing = liveLocations.find((l) => l.uid === activeUser?.uid);
    if (!existing) return;
    await publishLiveLocation({
      lat: existing.lat,
      lng: existing.lng,
      accuracyMeters: existing.accuracyMeters,
      statusNote: existing.statusNote,
      isSharing: false,
    });
    pushToast('Live Location Paused', 'Your live location is no longer shared with the family map.');
  }, [activeUser, liveLocations, publishLiveLocation, pushToast]);

  const startLiveLocationSharing = useCallback(
    async (statusNote = '') => {
      if (!activeUser) return;
      const trimmedNote = statusNote.trim().slice(0, LIMITS.LOCATION_NOTE_MAX);
      activeStatusNoteRef.current = trimmedNote;
      setLocationError(null);
      setLocationBusy(true);

      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (previewMode) {
          await publishLiveLocation({
            lat: 12.9716,
            lng: 77.5946,
            accuracyMeters: 20,
            statusNote: trimmedNote || 'At home (Preview pin)',
            isSharing: true,
          });
          setLocationBusy(false);
          pushToast('Live Location Active', 'Your pin is now visible on the Neighborhood Map.');
          return;
        }
        setLocationBusy(false);
        setLocationError('Live GPS location is not supported in this browser.');
        return;
      }

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          await publishLiveLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            statusNote: activeStatusNoteRef.current,
            isSharing: true,
          });
          setLocationBusy(false);
          pushToast('Live Location Active', 'Family members can now see your live pin.');

          geoWatchIdRef.current = navigator.geolocation.watchPosition(
            (watchPos) => {
              const nextLat = watchPos.coords.latitude;
              const nextLng = watchPos.coords.longitude;
              const nowMs = Date.now();
              if (
                shouldPublishLiveLocationUpdate(lastPublishedLocRef.current, {
                  lat: nextLat,
                  lng: nextLng,
                  nowMs,
                })
              ) {
                void publishLiveLocation({
                  lat: nextLat,
                  lng: nextLng,
                  accuracyMeters: Math.round(watchPos.coords.accuracy || 0),
                  statusNote: activeStatusNoteRef.current,
                  isSharing: true,
                });
              }
            },
            () => {
              // Keep last good pin on brief signal loss
            },
            { enableHighAccuracy: true, maximumAge: 15_000, timeout: 12_000 }
          );
        },
        async () => {
          if (previewMode) {
            await publishLiveLocation({
              lat: 12.9716,
              lng: 77.5946,
              accuracyMeters: 20,
              statusNote: trimmedNote || 'At home (Preview pin)',
              isSharing: true,
            });
            setLocationBusy(false);
            pushToast('Live Location Active', 'Preview pin shared near Bengaluru.');
            return;
          }
          setLocationBusy(false);
          setLocationError(
            'Location permission was denied. Allow browser location access to share your live pin.'
          );
        },
        { enableHighAccuracy: true, timeout: 10_000 }
      );
    },
    [activeUser, previewMode, publishLiveLocation, pushToast]
  );

  const updateLiveLocationNote = useCallback(
    async (statusNote: string) => {
      if (!activeUser) return;
      const trimmed = statusNote.trim().slice(0, LIMITS.LOCATION_NOTE_MAX);
      activeStatusNoteRef.current = trimmed;
      const existing = liveLocations.find((l) => l.uid === activeUser.uid);
      if (!existing) return;
      await publishLiveLocation({
        lat: existing.lat,
        lng: existing.lng,
        accuracyMeters: existing.accuracyMeters,
        statusNote: trimmed,
        isSharing: existing.isSharing,
      });
      pushToast('Status Updated', trimmed ? `Check-in note: "${trimmed}"` : 'Check-in note cleared.');
    },
    [activeUser, liveLocations, publishLiveLocation, pushToast]
  );

  const refreshLiveLocationNow = useCallback(async () => {
    if (!activeUser) return;
    const existing = liveLocations.find((l) => l.uid === activeUser.uid);
    if (!existing?.isSharing) return;
    setLocationError(null);
    setLocationBusy(true);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (previewMode) {
        await publishLiveLocation({
          lat: existing.lat,
          lng: existing.lng,
          accuracyMeters: existing.accuracyMeters,
          statusNote: activeStatusNoteRef.current || existing.statusNote,
          isSharing: true,
        });
      }
      setLocationBusy(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await publishLiveLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          statusNote: activeStatusNoteRef.current || existing.statusNote,
          isSharing: true,
        });
        setLocationBusy(false);
        pushToast('Pin Refreshed', 'Updated your live location timestamp.');
      },
      async () => {
        if (previewMode) {
          await publishLiveLocation({
            lat: existing.lat,
            lng: existing.lng,
            accuracyMeters: existing.accuracyMeters,
            statusNote: activeStatusNoteRef.current || existing.statusNote,
            isSharing: true,
          });
          setLocationBusy(false);
          pushToast('Pin Refreshed', 'Updated your preview pin timestamp.');
          return;
        }
        setLocationBusy(false);
        setLocationError('Unable to refresh GPS coordinates right now.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, [activeUser, liveLocations, previewMode, publishLiveLocation, pushToast]);

  return {
    firebaseConfigured: isFirebaseConfigured,
    previewMode,
    accessState,
    firebaseUser,
    activeUser,
    activeHouseholdId: targetHouseholdId,
    authError,
    authBusy,
    dataLoaded,
    fatalSyncError,
    isOffline,
    household,
    members,
    invites,
    groceries,
    chores,
    announcements,
    expenses,
    notifications,
    messages,
    recipes,
    mealPlans,
    liveLocations,
    locationBusy,
    locationError,
    fcmStatus,
    liveToast,
    dismissToast,
    enterInteractivePreview,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    refreshEmailVerification,
    resendVerificationEmail,
    createFamilyNest,
    enterCreatedNest,
    joinFamilyNest,
    signOutUser,
    enableChoreNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    addGrocery,
    toggleGrocery,
    updateGrocery,
    checkAllRemainingGroceries,
    deleteGrocery,
    clearCheckedGroceries,
    addChore,
    toggleChoreStatus,
    updateChore,
    reassignChore,
    rotateWeeklyChores,
    deleteChore,
    addAnnouncement,
    toggleAcknowledgeAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    addExpense,
    deleteExpense,
    sendChatMessage,
    deleteChatMessage,
    inviteFamilyMember,
    removeFamilyInvite,
    updateHouseholdName,
    updateMemberProfile,
    loadStarterItems,
    uploadRecipeImage,
    addRecipe,
    updateRecipe,
    updateRecipePhoto,
    deleteRecipe,
    addIngredientsToGroceries,
    saveMealPlanEntry,
    deleteMealPlanEntry,
    startLiveLocationSharing,
    stopLiveLocationSharing,
    updateLiveLocationNote,
    refreshLiveLocationNow,
  };
}
