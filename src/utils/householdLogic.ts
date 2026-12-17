import type {
  AnnouncementPriority,
  AvatarColor,
  ChoreItem,
  ChoreNotification,
  ChoreRoom,
  DayOfWeek,
  DietaryTag,
  ExpenseCategory,
  ExpenseSettlement,
  FamilyMember,
  FamilyRecipe,
  GroceryCategory,
  GroceryItem,
  HouseExpense,
  MealSlot,
  MemberSpendSummary,
  MonthlyExpenseSummary,
  PrepTimeFilter,
  RecipeCategory,
  RecipeIngredient,
  SharedAttachmentType,
  Weekday,
} from '../types';

export const HOUSEHOLD_ID = 'family-home';
export const BOOTSTRAPPED_OWNER_EMAIL = 'medabalmi1726@gmail.com';
export const DEMO_INVITE_CODE = 'NEST26';
export const NEST_INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const GROCERY_CATEGORIES: GroceryCategory[] = [
  'Produce',
  'Dairy & Eggs',
  'Pantry',
  'Bakery',
  'Frozen',
  'Household',
];

export const CHORE_ROOMS: ChoreRoom[] = [
  'Kitchen',
  'Living Area',
  'Bathrooms',
  'Laundry',
  'Outdoors',
  'General',
];

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
  'Anytime',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Groceries',
  'Utilities',
  'Supplies',
  'Dining',
  'Maintenance',
  'Other',
];

export const RECIPE_CATEGORIES: RecipeCategory[] = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
  'Dessert',
];

export const DIETARY_TAGS: DietaryTag[] = ['vegetarian', 'gluten-free', 'dairy-free'];

export const DIETARY_TAG_LABELS: Record<DietaryTag, string> = {
  vegetarian: 'Vegetarian',
  'gluten-free': 'Gluten-Free',
  'dairy-free': 'Dairy-Free',
};

export const PREP_TIME_FILTERS: {
  id: PrepTimeFilter;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'all', label: 'Any prep time', shortLabel: 'Any time' },
  { id: 'under_20', label: 'Quick (≤ 20 min)', shortLabel: '≤ 20 min' },
  { id: 'under_30', label: 'Weeknight (≤ 30 min)', shortLabel: '≤ 30 min' },
  { id: 'under_45', label: 'Standard (≤ 45 min)', shortLabel: '≤ 45 min' },
  { id: 'over_45', label: 'Slow cook (45+ min)', shortLabel: '45+ min' },
];

export const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner'];
export const WEEKDAYS: Weekday[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const AVATAR_COLORS: AvatarColor[] = [
  'spruce',
  'slate',
  'indigo',
  'amber',
  'teal',
  'rose',
];

export const QUICK_GROCERY_STAPLES: {
  name: string;
  quantity: string;
  category: GroceryCategory;
}[] = [
  { name: 'Whole Milk', quantity: '1 L', category: 'Dairy & Eggs' },
  { name: 'Brown Eggs', quantity: '1 dozen', category: 'Dairy & Eggs' },
  { name: 'Sourdough Bread', quantity: '1 loaf', category: 'Bakery' },
  { name: 'Fresh Tomatoes', quantity: '1 kg', category: 'Produce' },
  { name: 'Yellow Onions', quantity: '1 kg', category: 'Produce' },
  { name: 'Basmati Rice', quantity: '5 kg', category: 'Pantry' },
];

// Validation constants synced verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  HOUSEHOLD_NAME_MAX: 80,
  EMAIL_MAX: 120,
  LABEL_MAX: 60,
  GROCERY_NAME_MAX: 100,
  GROCERY_QTY_MAX: 40,
  GROCERY_NOTES_MAX: 160,
  CHORE_TITLE_MAX: 100,
  CHORE_NOTES_MAX: 200,
  ANNOUNCEMENT_TITLE_MAX: 120,
  ANNOUNCEMENT_BODY_MAX: 1000,
  EXPENSE_DESC_MAX: 120,
  EXPENSE_NOTES_MAX: 200,
  EXPENSE_MAX_CENTS: 100_000_000,
  NOTIFICATION_MESSAGE_MAX: 240,
  CHAT_TEXT_MAX: 1000,
  SHARED_TITLE_MAX: 120,
  SHARED_META_MAX: 120,
  MAX_ARRAY_UIDS: 20,
  RECIPE_TITLE_MAX: 100,
  RECIPE_INGREDIENTS_MAX: 2000,
  RECIPE_STEPS_MAX: 3000,
  RECIPE_IMAGE_URL_MAX: 300,
  MEAL_PLAN_NOTES_MAX: 160,
  LOCATION_NOTE_MAX: 80,
  LOCATION_MAX_ACCURACY_METERS: 50_000,
  INVITE_CODE_LEN: 6,
  PASSWORD_MIN: 6,
  PASSWORD_MAX: 128,
} as const;

export const LIVE_LOCATION_MIN_INTERVAL_MS = 10_000;
export const LIVE_LOCATION_MIN_DISTANCE_METERS = 25;

export const EMAIL_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
export const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const INVITE_CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
export const ISO_DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const MONTH_KEY_REGEX = /^[0-9]{4}-[0-9]{2}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Deterministic Firestore document ID matching firestore.rules `userEmailKey()`:
 * `email.lower().replace('[^a-z0-9]', '_')`
 */
export function emailToInviteKey(email: string): string {
  return normalizeEmail(email).replace(/[^a-z0-9]/g, '_');
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= LIMITS.EMAIL_MAX &&
    EMAIL_REGEX.test(normalized)
  );
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 16) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function pickAvatarColor(index: number): AvatarColor {
  return AVATAR_COLORS[Math.abs(index) % AVATAR_COLORS.length];
}

/**
 * Returns the Monday ISO date (YYYY-MM-DD) for the given date in local time.
 */
export function getWeekStartIso(date: Date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toIsoDate(d);
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const next = new Date(y, m - 1, d + days);
  return toIsoDate(next);
}

export function toIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(isoDate: string): string {
  if (ISO_DATE_REGEX.test(isoDate)) {
    return isoDate.slice(0, 7);
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!MONTH_KEY_REGEX.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const next = new Date(y, m - 1 + deltaMonths, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

export function formatWeekRange(weekStartIso: string): string {
  if (!ISO_DATE_REGEX.test(weekStartIso)) return weekStartIso;
  const [y, m, d] = weekStartIso.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(y, m - 1, d + 6);
  const startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endStr = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${startStr} – ${endStr}`;
}

export function formatRelativeTime(timestampMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestampMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Parse a rupee string like "450.50", "₹1,250", or "Rs. 800" into integer paise.
 * Returns null if invalid or out of allowed bounds.
 */
export function parseDollarAmountToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/^(?:₹|rs\.?|inr|\$)\s*/i, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [rupeesPart, paisePart = ''] = cleaned.split('.');
  const rupees = Number(rupeesPart);
  const paise = Number(paisePart.padEnd(2, '0'));
  const totalPaise = rupees * 100 + paise;
  if (!Number.isInteger(totalPaise) || totalPaise < 1 || totalPaise > LIMITS.EXPENSE_MAX_CENTS) {
    return null;
  }
  return totalPaise;
}

export function formatCurrency(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const absRupees = Math.abs(paise) / 100;
  return `${sign}₹${absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Pure deterministic weekly chore rotation engine.
 * Advances every chore with `rotatesWeekly: true` to the next family member in
 * stable `orderIndex` order, resets every chore's status to 'pending', and updates `weekStart`.
 */
export function computeRotatedChores(
  chores: ChoreItem[],
  members: FamilyMember[],
  nextWeekStart: string
): {
  choreId: string;
  assignedMemberUid: string;
  assignedMemberName: string;
  status: 'pending';
  completedByName: string;
  weekStart: string;
  changedAssignee: boolean;
}[] {
  const sortedMembers = [...members].sort(
    (a, b) => a.orderIndex - b.orderIndex || a.uid.localeCompare(b.uid)
  );
  if (sortedMembers.length === 0) return [];

  return chores.map((chore, index) => {
    const currentIdx = sortedMembers.findIndex((m) => m.uid === chore.assignedMemberUid);
    let nextMember: FamilyMember;

    if (!chore.rotatesWeekly && currentIdx !== -1) {
      nextMember = sortedMembers[currentIdx];
    } else if (currentIdx === -1) {
      nextMember = sortedMembers[index % sortedMembers.length];
    } else {
      nextMember = sortedMembers[(currentIdx + 1) % sortedMembers.length];
    }

    return {
      choreId: chore.id,
      assignedMemberUid: nextMember.uid,
      assignedMemberName: nextMember.displayName,
      status: 'pending' as const,
      completedByName: '',
      weekStart: nextWeekStart,
      changedAssignee: nextMember.uid !== chore.assignedMemberUid,
    };
  });
}

/**
 * Pure monthly expense aggregation engine.
 * Computes total household spend, equal fair share across active family members,
 * per-member totals & fair-share variance, and per-category breakdown.
 */
export function computeMonthlyExpenseSummary(
  expenses: HouseExpense[],
  members: FamilyMember[],
  monthKey: string
): MonthlyExpenseSummary {
  const monthExpenses = expenses.filter((e) => e.monthKey === monthKey);
  const totalCents = monthExpenses.reduce((sum, e) => sum + e.amountCents, 0);

  const memberMap = new Map<
    string,
    { uid: string; displayName: string; avatarColor: AvatarColor; totalCents: number; expenseCount: number }
  >();

  for (const member of members) {
    memberMap.set(member.uid, {
      uid: member.uid,
      displayName: member.displayName,
      avatarColor: member.avatarColor,
      totalCents: 0,
      expenseCount: 0,
    });
  }

  const categoryMap = new Map<ExpenseCategory, { totalCents: number; count: number }>();

  for (const exp of monthExpenses) {
    const existingMember = memberMap.get(exp.paidByUid);
    if (existingMember) {
      existingMember.totalCents += exp.amountCents;
      existingMember.expenseCount += 1;
    } else {
      memberMap.set(exp.paidByUid, {
        uid: exp.paidByUid,
        displayName: exp.paidByName,
        avatarColor: 'slate',
        totalCents: exp.amountCents,
        expenseCount: 1,
      });
    }

    const cat = categoryMap.get(exp.category) ?? { totalCents: 0, count: 0 };
    cat.totalCents += exp.amountCents;
    cat.count += 1;
    categoryMap.set(exp.category, cat);
  }

  const activeParticipantCount = Math.max(1, memberMap.size);
  const fairShareCents = Math.round(totalCents / activeParticipantCount);

  const byMember = Array.from(memberMap.values())
    .map((m) => ({
      ...m,
      shareDeltaCents: m.totalCents - fairShareCents,
      percentOfTotal: totalCents > 0 ? Math.round((m.totalCents / totalCents) * 100) : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.displayName.localeCompare(b.displayName));

  const byCategory = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({ category, ...stats }))
    .sort((a, b) => b.totalCents - a.totalCents);

  return {
    monthKey,
    totalCents,
    fairShareCents,
    expenseCount: monthExpenses.length,
    byMember,
    byCategory,
  };
}

/**
 * Greedy minimal-transfer monthly settlement calculator.
 * Matches members below their fair share against members above their fair share.
 */
export function computeExpenseSettlements(
  byMember: MemberSpendSummary[]
): ExpenseSettlement[] {
  const debtors = byMember
    .filter((m) => m.shareDeltaCents < -1)
    .map((m) => ({ uid: m.uid, name: m.displayName, remaining: Math.abs(m.shareDeltaCents) }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const creditors = byMember
    .filter((m) => m.shareDeltaCents > 1)
    .map((m) => ({ uid: m.uid, name: m.displayName, remaining: m.shareDeltaCents }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const settlements: ExpenseSettlement[] = [];
  let di = 0;
  let ci = 0;

  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    const transfer = Math.min(debtor.remaining, creditor.remaining);

    if (transfer >= 100) {
      settlements.push({
        fromUid: debtor.uid,
        fromName: debtor.name,
        toUid: creditor.uid,
        toName: creditor.name,
        amountCents: transfer,
      });
    } else if (transfer >= 1 && (debtor.remaining >= 100 || creditor.remaining >= 100)) {
      settlements.push({
        fromUid: debtor.uid,
        fromName: debtor.name,
        toUid: creditor.uid,
        toName: creditor.name,
        amountCents: transfer,
      });
    }

    debtor.remaining -= transfer;
    creditor.remaining -= transfer;
    if (debtor.remaining <= 1) di += 1;
    if (creditor.remaining <= 1) ci += 1;
  }

  return settlements;
}

function escapeCsvCell(value: string): string {
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

export function buildExpensesCsv(expenses: HouseExpense[]): string {
  const header = ['Date', 'Description', 'Category', 'Paid By', 'Amount (INR)', 'Notes'];
  const rows = expenses.map((exp) => [
    exp.expenseDate,
    exp.description,
    exp.category,
    exp.paidByName,
    (exp.amountCents / 100).toFixed(2),
    exp.notes,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function getTodayWeekdayShort(date: Date = new Date()): Weekday {
  const map: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[date.getDay()] ?? 'Mon';
}

export function scaleIngredientQuantity(quantityText: string, multiplier: number): string {
  const trimmed = quantityText.trim();
  if (!trimmed || !Number.isFinite(multiplier) || multiplier <= 0 || multiplier === 1) {
    return trimmed;
  }

  // Matches: "1 1/2 cups", "1/4 cup", "1.5 cups", "400 g", "2"
  const match = trimmed.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(.*)$/);
  if (!match) {
    return trimmed;
  }

  const numToken = match[1].trim();
  const rest = match[2] ?? '';

  let baseVal = 0;
  if (numToken.includes(' ')) {
    const [wholeStr, fracStr] = numToken.split(/\s+/);
    const [numStr, denStr] = fracStr.split('/');
    const den = Number(denStr);
    baseVal = Number(wholeStr) + (den ? Number(numStr) / den : 0);
  } else if (numToken.includes('/')) {
    const [numStr, denStr] = numToken.split('/');
    const den = Number(denStr);
    baseVal = den ? Number(numStr) / den : 0;
  } else {
    baseVal = Number(numToken);
  }

  if (!Number.isFinite(baseVal) || baseVal <= 0) {
    return trimmed;
  }

  const scaled = Math.round(baseVal * multiplier * 100) / 100;
  const formattedNum = Number.isInteger(scaled)
    ? String(scaled)
    : String(Number(scaled.toFixed(2)));
  return `${formattedNum}${rest}`;
}

/**
 * Determines if a ChoreNotification should alert the current user in real time.
 */
export function isNotificationRelevantToUser(
  notification: ChoreNotification,
  currentUid: string
): boolean {
  if (!currentUid) return false;
  if (notification.actorUid === currentUid) return false;
  return notification.recipientUid === currentUid || notification.recipientUid === 'all';
}

export function countUnreadNotifications(
  notifications: ChoreNotification[],
  currentUid: string
): number {
  return notifications.filter(
    (n) => isNotificationRelevantToUser(n, currentUid) && !n.readBy.includes(currentUid)
  ).length;
}

// =============================================================================
// Input Validators (Synced verbatim with firebase-blueprint.json limits)
// =============================================================================

export function validateGroceryInput(input: {
  name: string;
  quantity: string;
  category: GroceryCategory;
  notes: string;
}): { ok: true; data: { name: string; quantity: string; category: GroceryCategory; notes: string } } | { ok: false; error: string } {
  const name = input.name.trim();
  const quantity = input.quantity.trim() || '1';
  const notes = input.notes.trim();

  if (!name) return { ok: false, error: 'Enter an item name.' };
  if (name.length > LIMITS.GROCERY_NAME_MAX) {
    return { ok: false, error: `Item name must be ${LIMITS.GROCERY_NAME_MAX} characters or less.` };
  }
  if (quantity.length > LIMITS.GROCERY_QTY_MAX) {
    return { ok: false, error: `Quantity must be ${LIMITS.GROCERY_QTY_MAX} characters or less.` };
  }
  if (!GROCERY_CATEGORIES.includes(input.category)) {
    return { ok: false, error: 'Choose a valid category.' };
  }
  if (notes.length > LIMITS.GROCERY_NOTES_MAX) {
    return { ok: false, error: `Notes must be ${LIMITS.GROCERY_NOTES_MAX} characters or less.` };
  }
  return { ok: true, data: { name, quantity, category: input.category, notes } };
}

export function validateChoreInput(input: {
  title: string;
  room: ChoreRoom;
  dayOfWeek: DayOfWeek;
  assignedMemberUid: string;
  notes: string;
}): { ok: true; data: { title: string; room: ChoreRoom; dayOfWeek: DayOfWeek; assignedMemberUid: string; notes: string } } | { ok: false; error: string } {
  const title = input.title.trim();
  const notes = input.notes.trim();

  if (!title) return { ok: false, error: 'Enter a chore title.' };
  if (title.length > LIMITS.CHORE_TITLE_MAX) {
    return { ok: false, error: `Chore title must be ${LIMITS.CHORE_TITLE_MAX} characters or less.` };
  }
  if (!CHORE_ROOMS.includes(input.room)) return { ok: false, error: 'Choose a valid room.' };
  if (!DAYS_OF_WEEK.includes(input.dayOfWeek)) return { ok: false, error: 'Choose a valid day.' };
  if (!input.assignedMemberUid || !VALID_ID_REGEX.test(input.assignedMemberUid)) {
    return { ok: false, error: 'Select a family member.' };
  }
  if (notes.length > LIMITS.CHORE_NOTES_MAX) {
    return { ok: false, error: `Notes must be ${LIMITS.CHORE_NOTES_MAX} characters or less.` };
  }
  return {
    ok: true,
    data: {
      title,
      room: input.room,
      dayOfWeek: input.dayOfWeek,
      assignedMemberUid: input.assignedMemberUid,
      notes,
    },
  };
}

export function validateAnnouncementInput(input: {
  title: string;
  body: string;
  priority: AnnouncementPriority;
}): { ok: true; data: { title: string; body: string; priority: AnnouncementPriority } } | { ok: false; error: string } {
  const title = input.title.trim();
  const body = input.body.trim();

  if (!title) return { ok: false, error: 'Enter an announcement title.' };
  if (title.length > LIMITS.ANNOUNCEMENT_TITLE_MAX) {
    return { ok: false, error: `Title must be ${LIMITS.ANNOUNCEMENT_TITLE_MAX} characters or less.` };
  }
  if (!body) return { ok: false, error: 'Enter announcement details.' };
  if (body.length > LIMITS.ANNOUNCEMENT_BODY_MAX) {
    return { ok: false, error: `Message must be ${LIMITS.ANNOUNCEMENT_BODY_MAX} characters or less.` };
  }
  if (!(['normal', 'important', 'urgent'] as AnnouncementPriority[]).includes(input.priority)) {
    return { ok: false, error: 'Choose a valid priority.' };
  }
  return { ok: true, data: { title, body, priority: input.priority } };
}

export function validateExpenseInput(input: {
  description: string;
  amountRaw: string;
  category: ExpenseCategory;
  expenseDate: string;
  paidByUid: string;
  notes: string;
}):
  | {
      ok: true;
      data: {
        description: string;
        amountCents: number;
        category: ExpenseCategory;
        expenseDate: string;
        monthKey: string;
        paidByUid: string;
        notes: string;
      };
    }
  | { ok: false; error: string } {
  const description = input.description.trim();
  const notes = input.notes.trim();

  if (!description) return { ok: false, error: 'Enter what was purchased.' };
  if (description.length > LIMITS.EXPENSE_DESC_MAX) {
    return { ok: false, error: `Description must be ${LIMITS.EXPENSE_DESC_MAX} characters or less.` };
  }
  const amountCents = parseDollarAmountToCents(input.amountRaw);
  if (amountCents === null) {
    return { ok: false, error: 'Enter a valid amount greater than ₹0.00 (e.g. 450.00).' };
  }
  if (!EXPENSE_CATEGORIES.includes(input.category)) {
    return { ok: false, error: 'Choose a valid expense category.' };
  }
  if (!ISO_DATE_REGEX.test(input.expenseDate)) {
    return { ok: false, error: 'Select a valid purchase date.' };
  }
  if (!input.paidByUid || !VALID_ID_REGEX.test(input.paidByUid)) {
    return { ok: false, error: 'Select which family member paid.' };
  }
  if (notes.length > LIMITS.EXPENSE_NOTES_MAX) {
    return { ok: false, error: `Notes must be ${LIMITS.EXPENSE_NOTES_MAX} characters or less.` };
  }
  return {
    ok: true,
    data: {
      description,
      amountCents,
      category: input.category,
      expenseDate: input.expenseDate,
      monthKey: getMonthKey(input.expenseDate),
      paidByUid: input.paidByUid,
      notes,
    },
  };
}

export function validateInviteInput(input: {
  email: string;
  label: string;
}): { ok: true; data: { email: string; inviteKey: string; label: string } } | { ok: false; error: string } {
  const email = normalizeEmail(input.email);
  const label = input.label.trim();

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Enter a valid Google email address.' };
  }
  if (!label) {
    return { ok: false, error: 'Enter a family member name (e.g. Mom, Sam).' };
  }
  if (label.length > LIMITS.LABEL_MAX) {
    return { ok: false, error: `Name must be ${LIMITS.LABEL_MAX} characters or less.` };
  }
  return {
    ok: true,
    data: {
      email,
      inviteKey: emailToInviteKey(email),
      label,
    },
  };
}

export function validateProfileUpdateInput(input: {
  displayName: string;
  avatarColor: AvatarColor;
}): { ok: true; data: { displayName: string; avatarColor: AvatarColor } } | { ok: false; error: string } {
  const displayName = input.displayName.trim();
  if (!displayName) {
    return { ok: false, error: 'Enter your display name.' };
  }
  if (displayName.length > LIMITS.LABEL_MAX) {
    return { ok: false, error: `Name must be ${LIMITS.LABEL_MAX} characters or less.` };
  }
  if (!AVATAR_COLORS.includes(input.avatarColor)) {
    return { ok: false, error: 'Choose a valid avatar color.' };
  }
  return { ok: true, data: { displayName, avatarColor: input.avatarColor } };
}

export function validateChatMessageInput(input: {
  text: string;
  sharedType?: SharedAttachmentType;
  sharedRefId?: string;
  sharedTitle?: string;
  sharedMeta?: string;
}):
  | {
      ok: true;
      data: {
        text: string;
        sharedType: SharedAttachmentType;
        sharedRefId: string;
        sharedTitle: string;
        sharedMeta: string;
      };
    }
  | { ok: false; error: string } {
  const sharedType = input.sharedType ?? 'none';
  const sharedRefId = (input.sharedRefId ?? '').trim();
  const sharedTitle = (input.sharedTitle ?? '').trim().slice(0, LIMITS.SHARED_TITLE_MAX);
  const sharedMeta = (input.sharedMeta ?? '').trim().slice(0, LIMITS.SHARED_META_MAX);

  let text = input.text.trim();
  if (!text && sharedType !== 'none' && sharedTitle) {
    text = `Shared ${sharedType}: ${sharedTitle}`;
  }
  if (!text) {
    return { ok: false, error: 'Type a message or pick an item to share.' };
  }
  if (text.length > LIMITS.CHAT_TEXT_MAX) {
    return { ok: false, error: `Message must be ${LIMITS.CHAT_TEXT_MAX} characters or less.` };
  }
  if (sharedType !== 'none' && (!sharedRefId || !VALID_ID_REGEX.test(sharedRefId))) {
    return { ok: false, error: 'Selected shared item reference is invalid.' };
  }

  return {
    ok: true,
    data: {
      text,
      sharedType,
      sharedRefId: sharedType === 'none' ? '' : sharedRefId,
      sharedTitle: sharedType === 'none' ? '' : sharedTitle,
      sharedMeta: sharedType === 'none' ? '' : sharedMeta,
    },
  };
}

// =============================================================================
// Family Recipe Book & Meal Planning Helpers
// =============================================================================

export function isSafeRecipeImageUrl(url: string, allowBlobForPreview = false): boolean {
  const trimmed = url.trim();
  if (trimmed === '') return true;
  if (trimmed.length > LIMITS.RECIPE_IMAGE_URL_MAX) return false;
  if (allowBlobForPreview && /^blob:https?:\/\/[^\s]+$/i.test(trimmed)) return true;
  return (
    /^\/(src\/)?assets\/[a-zA-Z0-9_./\-]+$/.test(trimmed) ||
    /^\/api\/recipe-images\/[a-zA-Z0-9_\-]+$/.test(trimmed)
  );
}

export function parseRecipeIngredients(ingredientsText: string): RecipeIngredient[] {
  return ingredientsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length >= 2) {
        const name = parts[0].slice(0, LIMITS.GROCERY_NAME_MAX);
        const quantity = (parts[1] || '1').slice(0, LIMITS.GROCERY_QTY_MAX);
        const rawCat = parts[2] as GroceryCategory | undefined;
        const category = rawCat && GROCERY_CATEGORIES.includes(rawCat) ? rawCat : 'Pantry';
        return { name, quantity, category };
      }
      const dashMatch = line.match(/^(.+?)\s*[-–·:]\s*(.+)$/);
      if (dashMatch) {
        return {
          name: dashMatch[1].trim().slice(0, LIMITS.GROCERY_NAME_MAX),
          quantity: dashMatch[2].trim().slice(0, LIMITS.GROCERY_QTY_MAX) || '1',
          category: 'Pantry' as GroceryCategory,
        };
      }
      return {
        name: line.slice(0, LIMITS.GROCERY_NAME_MAX),
        quantity: '1',
        category: 'Pantry' as GroceryCategory,
      };
    })
    .filter((ing) => ing.name.length > 0);
}

export function serializeRecipeIngredients(ingredients: RecipeIngredient[]): string {
  return ingredients
    .map((ing) => {
      const name = ing.name.replace(/\|/g, ' ').trim().slice(0, LIMITS.GROCERY_NAME_MAX);
      const quantity = (ing.quantity.replace(/\|/g, ' ').trim() || '1').slice(
        0,
        LIMITS.GROCERY_QTY_MAX
      );
      const category = GROCERY_CATEGORIES.includes(ing.category) ? ing.category : 'Pantry';
      return `${name} | ${quantity} | ${category}`;
    })
    .filter((line) => !line.startsWith(' |'))
    .join('\n')
    .slice(0, LIMITS.RECIPE_INGREDIENTS_MAX);
}

export function computeMissingIngredientsForGroceries(
  ingredients: RecipeIngredient[],
  existingGroceries: GroceryItem[]
): RecipeIngredient[] {
  const activeNames = new Set(
    existingGroceries.filter((g) => !g.checked).map((g) => g.name.trim().toLowerCase())
  );
  const seen = new Set<string>();
  const missing: RecipeIngredient[] = [];
  for (const ing of ingredients) {
    const key = ing.name.trim().toLowerCase();
    if (!key || activeNames.has(key) || seen.has(key)) continue;
    seen.add(key);
    missing.push(ing);
  }
  return missing;
}

export function normalizeDietaryTags(tags?: unknown): DietaryTag[] {
  if (!Array.isArray(tags)) return [];
  const validSet = new Set<DietaryTag>();
  for (const raw of tags) {
    if (typeof raw === 'string' && (DIETARY_TAGS as string[]).includes(raw)) {
      validSet.add(raw as DietaryTag);
    }
  }
  return DIETARY_TAGS.filter((tag) => validSet.has(tag));
}

export function formatPrepTimeEstimate(minutes: number): string {
  const safeMin = Math.max(1, Math.round(Number(minutes) || 0));
  if (safeMin < 60) return `${safeMin} min`;
  const hrs = Math.floor(safeMin / 60);
  const rem = safeMin % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function matchesPrepTimeFilter(prepMinutes: number, filter: PrepTimeFilter): boolean {
  const safeMin = Math.max(0, Number(prepMinutes) || 0);
  switch (filter) {
    case 'all':
      return true;
    case 'under_20':
      return safeMin <= 20;
    case 'under_30':
      return safeMin <= 30;
    case 'under_45':
      return safeMin <= 45;
    case 'over_45':
      return safeMin > 45;
    default:
      return true;
  }
}

export function filterFamilyRecipes(
  recipes: FamilyRecipe[],
  filters: {
    category: 'All' | RecipeCategory;
    dietaryTags: DietaryTag[];
    prepTime: PrepTimeFilter;
    searchQuery: string;
  }
): FamilyRecipe[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const requiredTags = normalizeDietaryTags(filters.dietaryTags);

  return recipes.filter((recipe) => {
    if (filters.category !== 'All' && recipe.mealCategory !== filters.category) {
      return false;
    }

    const recipeTags = normalizeDietaryTags(recipe.dietaryTags);
    if (requiredTags.length > 0 && !requiredTags.every((tag) => recipeTags.includes(tag))) {
      return false;
    }

    if (!matchesPrepTimeFilter(recipe.prepMinutes, filters.prepTime)) {
      return false;
    }

    if (!q) return true;

    const dietaryText = recipeTags
      .map((tag) => `${tag} ${DIETARY_TAG_LABELS[tag]}`)
      .join(' ')
      .toLowerCase();

    return (
      recipe.title.toLowerCase().includes(q) ||
      recipe.ingredientsText.toLowerCase().includes(q) ||
      recipe.authorName.toLowerCase().includes(q) ||
      dietaryText.includes(q)
    );
  });
}

export function validateRecipeInput(
  input: {
    title: string;
    mealCategory: RecipeCategory;
    prepMinutes: number;
    servings: number;
    ingredientsText: string;
    stepsText: string;
    imageUrl: string;
    dietaryTags?: DietaryTag[];
  },
  allowBlobForPreview = false
):
  | {
      ok: true;
      data: {
        title: string;
        mealCategory: RecipeCategory;
        prepMinutes: number;
        servings: number;
        ingredientsText: string;
        stepsText: string;
        imageUrl: string;
        dietaryTags: DietaryTag[];
      };
    }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const ingredientsText = input.ingredientsText.trim();
  const stepsText = input.stepsText.trim();
  const imageUrl = input.imageUrl.trim();
  const prepMinutes = Math.round(Number(input.prepMinutes));
  const servings = Math.round(Number(input.servings));
  const dietaryTags = normalizeDietaryTags(input.dietaryTags ?? []);

  if (!title) return { ok: false, error: 'Enter a recipe title.' };
  if (title.length > LIMITS.RECIPE_TITLE_MAX) {
    return {
      ok: false,
      error: `Recipe title must be ${LIMITS.RECIPE_TITLE_MAX} characters or less.`,
    };
  }
  if (!RECIPE_CATEGORIES.includes(input.mealCategory)) {
    return { ok: false, error: 'Choose a valid meal category.' };
  }
  if (!Number.isInteger(prepMinutes) || prepMinutes < 1 || prepMinutes > 600) {
    return { ok: false, error: 'Prep & cook time must be between 1 and 600 minutes.' };
  }
  if (!Number.isInteger(servings) || servings < 1 || servings > 30) {
    return { ok: false, error: 'Servings must be between 1 and 30.' };
  }
  if (!ingredientsText || parseRecipeIngredients(ingredientsText).length === 0) {
    return { ok: false, error: 'Add at least one ingredient.' };
  }
  if (ingredientsText.length > LIMITS.RECIPE_INGREDIENTS_MAX) {
    return {
      ok: false,
      error: `Ingredients list must be ${LIMITS.RECIPE_INGREDIENTS_MAX} characters or less.`,
    };
  }
  if (!stepsText) return { ok: false, error: 'Enter cooking instructions.' };
  if (stepsText.length > LIMITS.RECIPE_STEPS_MAX) {
    return {
      ok: false,
      error: `Cooking instructions must be ${LIMITS.RECIPE_STEPS_MAX} characters or less.`,
    };
  }
  if (!isSafeRecipeImageUrl(imageUrl, allowBlobForPreview)) {
    return { ok: false, error: 'Uploaded dish photo URL is invalid.' };
  }

  return {
    ok: true,
    data: {
      title,
      mealCategory: input.mealCategory,
      prepMinutes,
      servings,
      ingredientsText,
      stepsText,
      imageUrl,
      dietaryTags,
    },
  };
}

export function validateMealPlanInput(
  input: {
    weekStart: string;
    dayOfWeek: Weekday;
    mealSlot: MealSlot;
    recipeId: string;
    recipeTitle: string;
    recipeImageUrl: string;
    servings: number;
    notes: string;
    assignedCookUid: string;
  },
  allowBlobForPreview = false
):
  | {
      ok: true;
      data: {
        weekStart: string;
        dayOfWeek: Weekday;
        mealSlot: MealSlot;
        recipeId: string;
        recipeTitle: string;
        recipeImageUrl: string;
        servings: number;
        notes: string;
        assignedCookUid: string;
      };
    }
  | { ok: false; error: string } {
  const recipeId = input.recipeId.trim();
  const recipeTitle = input.recipeTitle.trim();
  const recipeImageUrl = input.recipeImageUrl.trim();
  const notes = input.notes.trim();
  const servings = Math.round(Number(input.servings));

  if (!ISO_DATE_REGEX.test(input.weekStart)) {
    return { ok: false, error: 'Invalid week start date.' };
  }
  if (!WEEKDAYS.includes(input.dayOfWeek)) {
    return { ok: false, error: 'Choose a valid day of the week.' };
  }
  if (!MEAL_SLOTS.includes(input.mealSlot)) {
    return { ok: false, error: 'Choose Breakfast, Lunch, or Dinner.' };
  }
  if (recipeId && !VALID_ID_REGEX.test(recipeId)) {
    return { ok: false, error: 'Selected recipe reference is invalid.' };
  }
  if (!recipeTitle || recipeTitle.length > LIMITS.RECIPE_TITLE_MAX) {
    return { ok: false, error: 'Enter a meal title (1–100 characters).' };
  }
  if (!isSafeRecipeImageUrl(recipeImageUrl, allowBlobForPreview)) {
    return { ok: false, error: 'Invalid dish image path.' };
  }
  if (!Number.isInteger(servings) || servings < 1 || servings > 30) {
    return { ok: false, error: 'Servings must be between 1 and 30.' };
  }
  if (notes.length > LIMITS.MEAL_PLAN_NOTES_MAX) {
    return {
      ok: false,
      error: `Meal note must be ${LIMITS.MEAL_PLAN_NOTES_MAX} characters or less.`,
    };
  }
  if (!input.assignedCookUid || !VALID_ID_REGEX.test(input.assignedCookUid)) {
    return { ok: false, error: 'Select who is cooking this meal.' };
  }

  return {
    ok: true,
    data: {
      weekStart: input.weekStart,
      dayOfWeek: input.dayOfWeek,
      mealSlot: input.mealSlot,
      recipeId,
      recipeTitle,
      recipeImageUrl,
      servings,
      notes,
      assignedCookUid: input.assignedCookUid,
    },
  };
}

// =============================================================================
// Live Location Helpers & Validation
// =============================================================================

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000; // Earth radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function shouldPublishLiveLocationUpdate(
  prev: { lat: number; lng: number; updatedAtMs: number; isSharing: boolean } | null,
  next: { lat: number; lng: number; nowMs: number }
): boolean {
  if (!prev || !prev.isSharing) return true;
  const elapsed = next.nowMs - prev.updatedAtMs;
  if (elapsed < LIVE_LOCATION_MIN_INTERVAL_MS) return false;
  const movedMeters = haversineDistanceMeters(prev.lat, prev.lng, next.lat, next.lng);
  return movedMeters >= LIVE_LOCATION_MIN_DISTANCE_METERS;
}

export function formatAccuracyLabel(accuracyMeters: number): string {
  if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0) return 'GPS pin';
  if (accuracyMeters >= 1000) {
    return `±${(accuracyMeters / 1000).toFixed(1)} km`;
  }
  return `±${Math.round(accuracyMeters)} m`;
}

export function validateLiveLocationInput(input: {
  uid: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  statusNote: string;
  isSharing: boolean;
}):
  | {
      ok: true;
      data: {
        uid: string;
        lat: number;
        lng: number;
        accuracyMeters: number;
        statusNote: string;
        isSharing: boolean;
      };
    }
  | { ok: false; error: string } {
  const uid = input.uid.trim();
  const statusNote = input.statusNote.trim();
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  const rawAcc = Math.round(Number(input.accuracyMeters));
  const accuracyMeters = Number.isFinite(rawAcc)
    ? Math.max(0, Math.min(LIMITS.LOCATION_MAX_ACCURACY_METERS, rawAcc))
    : 0;

  if (!uid || !VALID_ID_REGEX.test(uid)) {
    return { ok: false, error: 'Member account ID is invalid.' };
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: 'Latitude must be between -90 and 90 degrees.' };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { ok: false, error: 'Longitude must be between -180 and 180 degrees.' };
  }
  if (statusNote.length > LIMITS.LOCATION_NOTE_MAX) {
    return {
      ok: false,
      error: `Check-in note must be ${LIMITS.LOCATION_NOTE_MAX} characters or less.`,
    };
  }
  return {
    ok: true,
    data: {
      uid,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracyMeters,
      statusNote,
      isSharing: Boolean(input.isSharing),
    },
  };
}

// =============================================================================
// Firebase Auth Error Classification (Popup vs Domain Authorization)
// =============================================================================

export interface FormattedAuthError {
  code: string;
  message: string | null;
  shouldFallbackToRedirect: boolean;
}

export function formatFirebaseAuthError(
  error: unknown,
  hostname?: string
): FormattedAuthError {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const extractedCode =
    rawCode || rawMessage.match(/\((auth\/[a-z0-9-]+)\)/i)?.[1] || '';
  const code = extractedCode.toLowerCase();
  const host = (hostname ?? '').trim();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return { code, message: null, shouldFallbackToRedirect: false };
  }

  if (code === 'auth/unauthorized-domain') {
    const domainLabel = host ? `"${host}"` : 'This domain';
    return {
      code,
      message: `${domainLabel} is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains, then try again.`,
      shouldFallbackToRedirect: false,
    };
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return {
      code,
      message: 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.',
      shouldFallbackToRedirect: true,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      message: 'Network error while connecting to Google sign-in. Check your connection and try again.',
      shouldFallbackToRedirect: false,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      message: 'This sign-in method is not enabled yet in Firebase Authentication settings.',
      shouldFallbackToRedirect: false,
    };
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      code,
      message: 'Incorrect email or password. Please check your credentials and try again.',
      shouldFallbackToRedirect: false,
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      code,
      message: 'An account with this email already exists. Switch to Sign In instead.',
      shouldFallbackToRedirect: false,
    };
  }

  if (code === 'auth/weak-password') {
    return {
      code,
      message: 'Password must be at least 6 characters long.',
      shouldFallbackToRedirect: false,
    };
  }

  if (code === 'auth/invalid-email') {
    return {
      code,
      message: 'Enter a valid email address.',
      shouldFallbackToRedirect: false,
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      code,
      message: 'Too many attempts. Wait a moment before trying again.',
      shouldFallbackToRedirect: false,
    };
  }

  return {
    code: code || 'auth/unknown',
    message: code
      ? `Sign-in failed (${code}). Please try again.`
      : 'Sign-in did not complete. Please try again.',
    shouldFallbackToRedirect: false,
  };
}

// =============================================================================
// NestLoop Invite Codes & Email Onboarding Helpers
// =============================================================================

export function normalizeInviteCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, LIMITS.INVITE_CODE_LEN);
}

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE_REGEX.test(code.trim().toUpperCase());
}

export function generateNestInviteCode(): string {
  const chars: string[] = [];
  const alphabetLen = NEST_INVITE_ALPHABET.length;
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(LIMITS.INVITE_CODE_LEN);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < LIMITS.INVITE_CODE_LEN; i += 1) {
      chars.push(NEST_INVITE_ALPHABET[bytes[i] % alphabetLen]);
    }
    return chars.join('');
  }
  for (let i = 0; i < LIMITS.INVITE_CODE_LEN; i += 1) {
    chars.push(NEST_INVITE_ALPHABET[Math.floor(Math.random() * alphabetLen)]);
  }
  return chars.join('');
}

export function validateHouseholdNameInput(
  rawName: string
): { ok: true; data: { name: string } } | { ok: false; error: string } {
  const name = rawName.trim();
  if (!name) {
    return { ok: false, error: 'Enter a name for your family Nest (e.g. The Sharma Home).' };
  }
  if (name.length > LIMITS.HOUSEHOLD_NAME_MAX) {
    return {
      ok: false,
      error: `Household name must be ${LIMITS.HOUSEHOLD_NAME_MAX} characters or less.`,
    };
  }
  return { ok: true, data: { name } };
}

export function validateEmailAuthInput(input: {
  email: string;
  password: string;
  displayName?: string;
  mode: 'signin' | 'signup';
}):
  | { ok: true; data: { email: string; password: string; displayName: string } }
  | { ok: false; error: string } {
  const email = normalizeEmail(input.email);
  const password = input.password;
  const displayName = (input.displayName ?? '').trim().slice(0, LIMITS.LABEL_MAX);

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (input.mode === 'signup' && !displayName) {
    return { ok: false, error: 'Enter your name so family members recognize you.' };
  }
  if (!password || password.length < LIMITS.PASSWORD_MIN) {
    return {
      ok: false,
      error: `Password must be at least ${LIMITS.PASSWORD_MIN} characters.`,
    };
  }
  if (password.length > LIMITS.PASSWORD_MAX) {
    return {
      ok: false,
      error: `Password must be ${LIMITS.PASSWORD_MAX} characters or less.`,
    };
  }

  return {
    ok: true,
    data: {
      email,
      password,
      displayName: displayName || email.split('@')[0] || 'Family Member',
    },
  };
}


