import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  emailToInviteKey,
  formatFirebaseAuthError,
  generateSafeId,
  getMonthKey,
  getWeekStartIso,
  HOUSEHOLD_ID,
  isNotificationRelevantToUser,
  LIMITS,
  normalizeDietaryTags,
  normalizeEmail,
  pickAvatarColor,
  shouldPublishLiveLocationUpdate,
  toIsoDate,
  validateLiveLocationInput,
} from '../utils/householdLogic';

export type AuthAccessState = 'loading' | 'signed_out' | 'checking_access' | 'denied' | 'authorized';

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

function isPreviewModeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

export function useHouseholdHub() {
  const previewMode = useMemo(() => isPreviewModeEnabled(), []);
  const previewSeed = useMemo(() => (previewMode ? buildPreviewSeedData() : null), [previewMode]);

  const [accessState, setAccessState] = useState<AuthAccessState>(
    previewMode ? 'authorized' : 'loading'
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [activeUser, setActiveUser] = useState<ActiveUserInfo | null>(
    previewSeed
      ? {
          uid: previewSeed.currentUser.uid,
          email: previewSeed.currentUser.email,
          displayName: previewSeed.currentUser.displayName,
          isAdmin: true,
        }
      : null
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [household, setHousehold] = useState<HouseholdDoc | null>(
    previewSeed ? previewSeed.household : null
  );
  const [members, setMembers] = useState<FamilyMember[]>(previewSeed ? previewSeed.members : []);
  const [invites, setInvites] = useState<FamilyInvite[]>(previewSeed ? previewSeed.invites : []);
  const [groceries, setGroceries] = useState<GroceryItem[]>(
    previewSeed ? previewSeed.groceries : []
  );
  const [chores, setChores] = useState<ChoreItem[]>(previewSeed ? previewSeed.chores : []);
  const [announcements, setAnnouncements] = useState<HouseAnnouncement[]>(
    previewSeed ? previewSeed.announcements : []
  );
  const [expenses, setExpenses] = useState<HouseExpense[]>(
    previewSeed ? previewSeed.expenses : []
  );
  const [notifications, setNotifications] = useState<ChoreNotification[]>(
    previewSeed ? previewSeed.notifications : []
  );
  const [messages, setMessages] = useState<ChatMessage[]>(
    previewSeed ? previewSeed.messages : []
  );
  const [recipes, setRecipes] = useState<FamilyRecipe[]>(
    previewSeed ? previewSeed.recipes : []
  );
  const [mealPlans, setMealPlans] = useState<MealPlanEntry[]>(
    previewSeed ? previewSeed.mealPlans : []
  );
  const [liveLocations, setLiveLocations] = useState<LiveLocation[]>(
    previewSeed ? previewSeed.liveLocations : []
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
  const [dataLoaded, setDataLoaded] = useState<boolean>(previewMode);
  const [fatalSyncError, setFatalSyncError] = useState<Error | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(
    new Set(previewSeed ? previewSeed.notifications.map((n) => n.id) : [])
  );
  const notifsHydratedRef = useRef<boolean>(previewMode);
  const toastTimerRef = useRef<number | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const lastPublishedLocRef = useRef<{
    lat: number;
    lng: number;
    updatedAtMs: number;
    isSharing: boolean;
  } | null>(null);
  const activeStatusNoteRef = useRef<string>('');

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

  // Track browser connectivity for low-network offline resilience notice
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

  // Foreground FCM push listener
  useEffect(() => {
    if (previewMode || accessState !== 'authorized') return;
    let active = true;
    let unsub: (() => void) | null = null;

    void subscribeFcmForeground((title, body) => {
      if (!active) return;
      pushToast(title, body);
      void showInstantBrowserNotification(title, body, 'hearth-fcm-foreground');
    }).then((fn) => {
      if (active) unsub = fn;
      else fn();
    });

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [previewMode, accessState, pushToast]);

  // Firebase Auth & Private Family Access Verification
  useEffect(() => {
    if (previewMode) return;

    void getRedirectResult(auth).catch((err: unknown) => {
      console.error('Google redirect sign-in error:', err);
      const parsed = formatFirebaseAuthError(err, window.location.hostname);
      if (parsed.message) {
        setAuthError(parsed.message);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setActiveUser(null);
        setAccessState('signed_out');
        setDataLoaded(false);
        setFatalSyncError(null);
        return;
      }

      const rawEmail = user.email ? normalizeEmail(user.email) : '';
      if (!rawEmail || !user.emailVerified) {
        setActiveUser(null);
        setAccessState('denied');
        return;
      }

      setAccessState('checking_access');

      try {
        let authorized = false;
        let isAdmin = false;
        let labelName = user.displayName?.trim() || rawEmail.split('@')[0];

        if (rawEmail === BOOTSTRAPPED_OWNER_EMAIL) {
          authorized = true;
          isAdmin = true;
        } else {
          const inviteKey = emailToInviteKey(rawEmail);
          const invitePath = `familyInvites/${inviteKey}`;
          try {
            const inviteSnap = await getDoc(doc(db, 'familyInvites', inviteKey));
            if (inviteSnap.exists()) {
              const inviteData = inviteSnap.data();
              if (inviteData.email === rawEmail) {
                authorized = true;
                isAdmin = inviteData.role === 'admin';
                if (typeof inviteData.label === 'string' && inviteData.label.trim()) {
                  labelName = inviteData.label.trim();
                }
              }
            }
          } catch (err) {
            // Permission denied means user is not on the family allowlist
            const msg = err instanceof Error ? err.message : String(err);
            if (!msg.includes('permission') && !msg.includes('PERMISSION_DENIED')) {
              handleFirestoreError(err, OperationType.GET, invitePath);
            }
            authorized = false;
          }
        }

        if (!authorized) {
          setActiveUser(null);
          setAccessState('denied');
          return;
        }

        const safeDisplayName = labelName.slice(0, LIMITS.LABEL_MAX);
        setActiveUser({
          uid: user.uid,
          email: rawEmail,
          displayName: safeDisplayName,
          isAdmin,
        });

        // Bootstrap household root document if admin and not yet created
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

        // Ensure current family member exists in roster subcollection
        const memberRef = doc(db, 'households', HOUSEHOLD_ID, 'members', user.uid);
        try {
          const memberSnap = await getDoc(memberRef);
          if (!memberSnap.exists()) {
            await setDoc(memberRef, {
              householdId: HOUSEHOLD_ID,
              uid: user.uid,
              displayName: safeDisplayName,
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

        setAccessState('authorized');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify family access.');
        setAccessState('signed_out');
      }
    });

    return () => unsubscribe();
  }, [previewMode]);

  // Attach bounded real-time Firestore listeners once authorized
  const activeUid = activeUser?.uid ?? null;
  const activeIsAdmin = activeUser?.isAdmin ?? false;

  useEffect(() => {
    if (previewMode || accessState !== 'authorized' || !activeUid) return;

    notifsHydratedRef.current = false;
    seenNotifIdsRef.current = new Set();

    const unsubscribers: (() => void)[] = [];

    // 1. Household doc
    const householdPath = `households/${HOUSEHOLD_ID}`;
    unsubscribers.push(
      onSnapshot(
        doc(db, 'households', HOUSEHOLD_ID),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setHousehold({
              id: snap.id,
              name: d.name,
              ownerUid: d.ownerUid,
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
    const membersPath = `households/${HOUSEHOLD_ID}/members`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'members'),
          where('householdId', '==', HOUSEHOLD_ID),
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
    const groceriesPath = `households/${HOUSEHOLD_ID}/groceries`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'groceries'),
          where('householdId', '==', HOUSEHOLD_ID),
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
    const choresPath = `households/${HOUSEHOLD_ID}/chores`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'chores'),
          where('householdId', '==', HOUSEHOLD_ID),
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
    const announcementsPath = `households/${HOUSEHOLD_ID}/announcements`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'announcements'),
          where('householdId', '==', HOUSEHOLD_ID),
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
    const expensesPath = `households/${HOUSEHOLD_ID}/expenses`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'expenses'),
          where('householdId', '==', HOUSEHOLD_ID),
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

    // 7. Compact Real-Time Chore Notifications (low-bandwidth <300B docs)
    const notificationsPath = `households/${HOUSEHOLD_ID}/notifications`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'notifications'),
          where('householdId', '==', HOUSEHOLD_ID),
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

    // 8. Admin-only Family Invites list (PII isolated)
    if (activeIsAdmin) {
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
    }

    // 9. Family Chat Messages (bounded to 80 recent messages for low-network speed)
    const messagesPath = `households/${HOUSEHOLD_ID}/messages`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'messages'),
          where('householdId', '==', HOUSEHOLD_ID),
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

    // 10. Shared Family Recipes (bounded to 60)
    const recipesPath = `households/${HOUSEHOLD_ID}/recipes`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'recipes'),
          where('householdId', '==', HOUSEHOLD_ID),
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

    // 11. Weekly Meal Plans (bounded to 60)
    const mealPlansPath = `households/${HOUSEHOLD_ID}/mealPlans`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'mealPlans'),
          where('householdId', '==', HOUSEHOLD_ID),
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

    // 12. Family Live Locations (bounded to 25)
    const liveLocationsPath = `households/${HOUSEHOLD_ID}/liveLocations`;
    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'households', HOUSEHOLD_ID, 'liveLocations'),
          where('householdId', '==', HOUSEHOLD_ID),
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
  }, [previewMode, accessState, activeUid, activeIsAdmin, pushToast]);

  // Ensure geolocation watcher is always cleared on unmount or sign-out
  useEffect(() => {
    return () => {
      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
    };
  }, []);

  // ===========================================================================
  // Auth Actions
  // ===========================================================================

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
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
  }, []);

  const signOutUser = useCallback(async () => {
    if (previewMode) {
      setAccessState('signed_out');
      return;
    }
    await signOut(auth);
  }, [previewMode]);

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

      if (previewMode) {
        const next: ChoreNotification = {
          id: notifId,
          householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/notifications/${notifId}`;
      try {
        await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'notifications', notifId), {
          householdId: HOUSEHOLD_ID,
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
    [activeUser, previewMode]
  );

  // ===========================================================================
  // FCM & Browser Notification Registration
  // ===========================================================================

  const enableChoreNotifications = useCallback(async () => {
    if (!activeUser) return;
    if (previewMode) {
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
      const tokenPath = `households/${HOUSEHOLD_ID}/members/${activeUser.uid}/fcmTokens/${tokenDocId}`;
      try {
        await setDoc(
          doc(db, 'households', HOUSEHOLD_ID, 'members', activeUser.uid, 'fcmTokens', tokenDocId),
          {
            householdId: HOUSEHOLD_ID,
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
  }, [activeUser, previewMode, pushToast]);

  const markNotificationRead = useCallback(
    async (notif: ChoreNotification) => {
      if (!activeUser || notif.readBy.includes(activeUser.uid)) return;
      const nextReadBy = [...notif.readBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS);

      if (previewMode) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, readBy: nextReadBy } : n))
        );
        return;
      }

      const path = `households/${HOUSEHOLD_ID}/notifications/${notif.id}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'notifications', notif.id), {
          readBy: nextReadBy,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!activeUser) return;
    const unread = notifications.filter(
      (n) => isNotificationRelevantToUser(n, activeUser.uid) && !n.readBy.includes(activeUser.uid)
    );
    if (unread.length === 0) return;

    if (previewMode) {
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
      batch.update(doc(db, 'households', HOUSEHOLD_ID, 'notifications', n.id), {
        readBy: [...n.readBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `households/${HOUSEHOLD_ID}/notifications`);
    }
  }, [activeUser, notifications, previewMode]);

  // ===========================================================================
  // Grocery Mutations
  // ===========================================================================

  const addGrocery = useCallback(
    async (input: { name: string; quantity: string; category: GroceryCategory; notes: string }) => {
      if (!activeUser) return;
      const itemId = generateSafeId('groc');
      const now = Date.now();

      if (previewMode) {
        setGroceries((prev) => [
          {
            id: itemId,
            householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/groceries/${itemId}`;
      try {
        await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'groceries', itemId), {
          householdId: HOUSEHOLD_ID,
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
    [activeUser, previewMode]
  );

  const toggleGrocery = useCallback(
    async (item: GroceryItem) => {
      if (!activeUser) return;
      const nextChecked = !item.checked;
      const checkedByName = nextChecked ? activeUser.displayName : '';

      if (previewMode) {
        setGroceries((prev) =>
          prev.map((g) =>
            g.id === item.id
              ? { ...g, checked: nextChecked, checkedByName, updatedAtMs: Date.now() }
              : g
          )
        );
        return;
      }

      const path = `households/${HOUSEHOLD_ID}/groceries/${item.id}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'groceries', item.id), {
          checked: nextChecked,
          checkedByName,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode]
  );

  const deleteGrocery = useCallback(
    async (itemId: string) => {
      if (previewMode) {
        setGroceries((prev) => prev.filter((g) => g.id !== itemId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/groceries/${itemId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'groceries', itemId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
  );

  const clearCheckedGroceries = useCallback(async () => {
    const checkedItems = groceries.filter((g) => g.checked);
    if (checkedItems.length === 0) return;

    if (previewMode) {
      setGroceries((prev) => prev.filter((g) => !g.checked));
      return;
    }

    const batch = writeBatch(db);
    for (const item of checkedItems) {
      batch.delete(doc(db, 'households', HOUSEHOLD_ID, 'groceries', item.id));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `households/${HOUSEHOLD_ID}/groceries`);
    }
  }, [groceries, previewMode]);

  const updateGrocery = useCallback(
    async (
      item: GroceryItem,
      input: { name: string; quantity: string; category: GroceryCategory; notes: string }
    ) => {
      if (!activeUser) return;
      if (previewMode) {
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

      const path = `households/${HOUSEHOLD_ID}/groceries/${item.id}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'groceries', item.id), {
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
    [activeUser, previewMode, pushToast]
  );

  const checkAllRemainingGroceries = useCallback(async () => {
    if (!activeUser) return;
    const remainingItems = groceries.filter((g) => !g.checked);
    if (remainingItems.length === 0) return;

    if (previewMode) {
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
      batch.update(doc(db, 'households', HOUSEHOLD_ID, 'groceries', item.id), {
        checked: true,
        checkedByName: activeUser.displayName,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      pushToast('List Checked Off', `Marked ${remainingItems.length} items as picked up.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `households/${HOUSEHOLD_ID}/groceries`);
    }
  }, [activeUser, groceries, previewMode, pushToast]);

  // ===========================================================================
  // Chore Mutations (with Real-Time Chore Notifications!)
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

      if (previewMode) {
        setChores((prev) => [
          ...prev,
          {
            id: choreId,
            householdId: HOUSEHOLD_ID,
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
        const path = `households/${HOUSEHOLD_ID}/chores/${choreId}`;
        try {
          await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'chores', choreId), {
            householdId: HOUSEHOLD_ID,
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
    [activeUser, household, members, previewMode, emitChoreNotification, pushToast]
  );

  const toggleChoreStatus = useCallback(
    async (chore: ChoreItem) => {
      if (!activeUser) return;
      const nextStatus = chore.status === 'done' ? 'pending' : 'done';
      const completedByName = nextStatus === 'done' ? activeUser.displayName : '';

      if (previewMode) {
        setChores((prev) =>
          prev.map((c) =>
            c.id === chore.id
              ? { ...c, status: nextStatus, completedByName, updatedAtMs: Date.now() }
              : c
          )
        );
      } else {
        const path = `households/${HOUSEHOLD_ID}/chores/${chore.id}`;
        try {
          await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'chores', chore.id), {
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
    [activeUser, previewMode, emitChoreNotification, pushToast]
  );

  const reassignChore = useCallback(
    async (chore: ChoreItem, newMemberUid: string) => {
      if (!activeUser || chore.assignedMemberUid === newMemberUid) return;
      const target = members.find((m) => m.uid === newMemberUid);
      if (!target) return;

      if (previewMode) {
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
        const path = `households/${HOUSEHOLD_ID}/chores/${chore.id}`;
        try {
          await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'chores', chore.id), {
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
    [activeUser, members, previewMode, emitChoreNotification, pushToast]
  );

  const rotateWeeklyChores = useCallback(async () => {
    if (!activeUser || !household || chores.length === 0 || members.length === 0) return;

    const nextWeekStart = addDaysIso(household.currentWeekStart, 7);
    const updates = computeRotatedChores(chores, members, nextWeekStart);
    const nextRotationCount = household.rotationCount + 1;

    if (previewMode) {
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
      batch.update(doc(db, 'households', HOUSEHOLD_ID), {
        currentWeekStart: nextWeekStart,
        rotationCount: nextRotationCount,
        updatedAt: serverTimestamp(),
      });
      for (const u of updates) {
        batch.update(doc(db, 'households', HOUSEHOLD_ID, 'chores', u.choreId), {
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
        handleFirestoreError(err, OperationType.UPDATE, `households/${HOUSEHOLD_ID}/chores`);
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
  }, [activeUser, household, chores, members, previewMode, emitChoreNotification, pushToast]);

  const deleteChore = useCallback(
    async (choreId: string) => {
      if (previewMode) {
        setChores((prev) => prev.filter((c) => c.id !== choreId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/chores/${choreId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'chores', choreId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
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

      if (previewMode) {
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

      const path = `households/${HOUSEHOLD_ID}/chores/${chore.id}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'chores', chore.id), {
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
    [activeUser, members, previewMode, pushToast]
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

      if (previewMode) {
        setAnnouncements((prev) =>
          [
            {
              id: annId,
              householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/announcements/${annId}`;
      try {
        await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'announcements', annId), {
          householdId: HOUSEHOLD_ID,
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
    [activeUser, previewMode]
  );

  const toggleAcknowledgeAnnouncement = useCallback(
    async (ann: HouseAnnouncement) => {
      if (!activeUser) return;
      const alreadyAck = ann.acknowledgedBy.includes(activeUser.uid);
      const nextAck = alreadyAck
        ? ann.acknowledgedBy.filter((uid) => uid !== activeUser.uid)
        : [...ann.acknowledgedBy, activeUser.uid].slice(0, LIMITS.MAX_ARRAY_UIDS);

      if (previewMode) {
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === ann.id ? { ...a, acknowledgedBy: nextAck, updatedAtMs: Date.now() } : a
          )
        );
        return;
      }

      const path = `households/${HOUSEHOLD_ID}/announcements/${ann.id}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'announcements', ann.id), {
          acknowledgedBy: nextAck,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode]
  );

  const togglePinAnnouncement = useCallback(
    async (ann: HouseAnnouncement) => {
      const nextPinned = !ann.pinned;
      if (previewMode) {
        setAnnouncements((prev) =>
          prev
            .map((a) =>
              a.id === ann.id ? { ...a, pinned: nextPinned, updatedAtMs: Date.now() } : a
            )
            .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs)
        );
        return;
      }

      const path = `households/${HOUSEHOLD_ID}/announcements/${ann.id}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'announcements', ann.id), {
          pinned: nextPinned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [previewMode]
  );

  const deleteAnnouncement = useCallback(
    async (annId: string) => {
      if (previewMode) {
        setAnnouncements((prev) => prev.filter((a) => a.id !== annId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/announcements/${annId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'announcements', annId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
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

      if (previewMode) {
        setExpenses((prev) =>
          [
            {
              id: expenseId,
              householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/expenses/${expenseId}`;
      try {
        await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'expenses', expenseId), {
          householdId: HOUSEHOLD_ID,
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
    [activeUser, members, previewMode]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      if (previewMode) {
        setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/expenses/${expenseId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'expenses', expenseId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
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

      if (previewMode) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/messages/${msgId}`;
      try {
        await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'messages', msgId), {
          householdId: HOUSEHOLD_ID,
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
    [activeUser, members, previewMode]
  );

  const deleteChatMessage = useCallback(
    async (messageId: string) => {
      if (previewMode) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/messages/${messageId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'messages', messageId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
  );

  // ===========================================================================
  // Private Family Access & Household Settings Mutations (Admin)
  // ===========================================================================

  const inviteFamilyMember = useCallback(
    async (input: { email: string; inviteKey: string; label: string; role: MemberRole }) => {
      if (!activeUser || !activeUser.isAdmin) return;
      const now = Date.now();

      if (previewMode) {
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
      if (previewMode) {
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
      if (previewMode) {
        setHousehold((prev) => (prev ? { ...prev, name: trimmed } : prev));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID), {
          name: trimmed,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode]
  );

  const updateMemberProfile = useCallback(
    async (input: { displayName: string; avatarColor: AvatarColor }) => {
      if (!activeUser) return;
      const trimmedName = input.displayName.trim().slice(0, LIMITS.LABEL_MAX);
      if (!trimmedName) return;

      if (previewMode) {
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

      const path = `households/${HOUSEHOLD_ID}/members/${activeUser.uid}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'members', activeUser.uid), {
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
    [activeUser, previewMode, pushToast]
  );

  // Explicit one-click starter pack seeding (<= 9 docs, guarded by `starterSeeded` sentinel)
  const loadStarterItems = useCallback(async () => {
    if (!activeUser || !activeUser.isAdmin || !household || household.starterSeeded) return;
    if (previewMode) return;

    const weekStart = household.currentWeekStart || getWeekStartIso();
    const todayIso = toIsoDate();
    const monthKey = getMonthKey(todayIso);

    const batch = writeBatch(db);
    batch.update(doc(db, 'households', HOUSEHOLD_ID), {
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
      batch.set(doc(db, 'households', HOUSEHOLD_ID, 'groceries', id), {
        householdId: HOUSEHOLD_ID,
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
      batch.set(doc(db, 'households', HOUSEHOLD_ID, 'chores', id), {
        householdId: HOUSEHOLD_ID,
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
    batch.set(doc(db, 'households', HOUSEHOLD_ID, 'announcements', annId), {
      householdId: HOUSEHOLD_ID,
      title: 'Welcome to our private family hub',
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
    batch.set(doc(db, 'households', HOUSEHOLD_ID, 'expenses', expId), {
      householdId: HOUSEHOLD_ID,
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
      handleFirestoreError(err, OperationType.WRITE, `households/${HOUSEHOLD_ID}`);
    }
  }, [activeUser, household, previewMode, pushToast]);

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

      if (previewMode) {
        setRecipes((prev) => [
          {
            id: recipeId,
            householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/recipes/${recipeId}`;
      try {
        await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'recipes', recipeId), {
          householdId: HOUSEHOLD_ID,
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
    [activeUser, previewMode, pushToast]
  );

  const updateRecipePhoto = useCallback(
    async (recipeId: string, imageUrl: string) => {
      if (!activeUser) return;
      if (previewMode) {
        setRecipes((prev) =>
          prev.map((r) =>
            r.id === recipeId ? { ...r, imageUrl, updatedAtMs: Date.now() } : r
          )
        );
        pushToast('Dish Photo Updated', 'Updated the recipe photo for everyone at home.');
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/recipes/${recipeId}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'recipes', recipeId), {
          imageUrl,
          updatedAt: serverTimestamp(),
        });
        pushToast('Dish Photo Updated', 'Updated the recipe photo for everyone at home.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeUser, previewMode, pushToast]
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

      if (previewMode) {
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

      const path = `households/${HOUSEHOLD_ID}/recipes/${recipeId}`;
      try {
        await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'recipes', recipeId), {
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
    [activeUser, previewMode, pushToast]
  );

  const deleteRecipe = useCallback(
    async (recipeId: string) => {
      if (previewMode) {
        setRecipes((prev) => prev.filter((r) => r.id !== recipeId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/recipes/${recipeId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'recipes', recipeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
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

      if (previewMode) {
        const added: GroceryItem[] = missing.map((ing, idx) => ({
          id: generateSafeId(`groc_${idx}`),
          householdId: HOUSEHOLD_ID,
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
        batch.set(doc(db, 'households', HOUSEHOLD_ID, 'groceries', itemId), {
          householdId: HOUSEHOLD_ID,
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
        handleFirestoreError(err, OperationType.WRITE, `households/${HOUSEHOLD_ID}/groceries`);
      }
    },
    [activeUser, groceries, previewMode, pushToast]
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

      if (previewMode) {
        setMealPlans((prev) => {
          const filtered = prev.filter((m) => m.id !== planId);
          return [
            ...filtered,
            {
              id: planId,
              householdId: HOUSEHOLD_ID,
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

      const path = `households/${HOUSEHOLD_ID}/mealPlans/${planId}`;
      try {
        if (existsLocally) {
          await updateDoc(doc(db, 'households', HOUSEHOLD_ID, 'mealPlans', planId), {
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
          await setDoc(doc(db, 'households', HOUSEHOLD_ID, 'mealPlans', planId), {
            householdId: HOUSEHOLD_ID,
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
    [activeUser, members, mealPlans, previewMode, pushToast]
  );

  const deleteMealPlanEntry = useCallback(
    async (planId: string) => {
      if (previewMode) {
        setMealPlans((prev) => prev.filter((m) => m.id !== planId));
        return;
      }
      const path = `households/${HOUSEHOLD_ID}/mealPlans/${planId}`;
      try {
        await deleteDoc(doc(db, 'households', HOUSEHOLD_ID, 'mealPlans', planId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [previewMode]
  );

  // ===========================================================================
  // Opt-In Real-Time Family Live Location Sharing (Owner-Only Write, Throttled)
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

      if (previewMode) {
        setLiveLocations((prev) => {
          const existing = prev.find((l) => l.uid === activeUser.uid);
          const nextRec: LiveLocation = {
            id: activeUser.uid,
            householdId: HOUSEHOLD_ID,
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

      const docRef = doc(db, 'households', HOUSEHOLD_ID, 'liveLocations', activeUser.uid);
      const path = `households/${HOUSEHOLD_ID}/liveLocations/${activeUser.uid}`;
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
            householdId: HOUSEHOLD_ID,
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
    [activeUser, members, liveLocations, previewMode]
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
              // Keep last good pin if background watch encounters temporary signal loss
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
    previewMode,
    accessState,
    firebaseUser,
    activeUser,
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
    signInWithGoogle,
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
