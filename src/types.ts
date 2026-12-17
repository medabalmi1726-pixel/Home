export type AvatarColor = 'spruce' | 'slate' | 'indigo' | 'amber' | 'teal' | 'rose';
export type MemberRole = 'admin' | 'member';

export type GroceryCategory =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Pantry'
  | 'Bakery'
  | 'Frozen'
  | 'Household';

export type ChoreRoom =
  | 'Kitchen'
  | 'Living Area'
  | 'Bathrooms'
  | 'Laundry'
  | 'Outdoors'
  | 'General';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun' | 'Anytime';
export type ChoreStatus = 'pending' | 'done';
export type AnnouncementPriority = 'normal' | 'important' | 'urgent';

export type ExpenseCategory =
  | 'Groceries'
  | 'Utilities'
  | 'Supplies'
  | 'Dining'
  | 'Maintenance'
  | 'Other';

export type NotificationType = 'chore_assigned' | 'chore_completed' | 'week_rotated';

export interface UserAccountDoc {
  uid: string;
  email: string;
  displayName: string;
  householdId: string;
  avatarColor?: AvatarColor;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface HouseholdDoc {
  id: string;
  name: string;
  ownerUid: string;
  createdBy?: string;
  inviteCode?: string;
  members?: string[];
  currentWeekStart: string;
  rotationCount: number;
  starterSeeded: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FamilyInvite {
  id: string; // inviteKey
  email: string;
  label: string;
  role: MemberRole;
  addedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FamilyMember {
  id: string; // uid
  householdId: string;
  uid: string;
  displayName: string;
  role: MemberRole;
  avatarColor: AvatarColor;
  orderIndex: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GroceryItem {
  id: string;
  householdId: string;
  name: string;
  quantity: string;
  category: GroceryCategory;
  notes: string;
  checked: boolean;
  addedByUid: string;
  addedByName: string;
  checkedByName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChoreItem {
  id: string;
  householdId: string;
  title: string;
  room: ChoreRoom;
  dayOfWeek: DayOfWeek;
  rotatesWeekly: boolean;
  assignedMemberUid: string;
  assignedMemberName: string;
  status: ChoreStatus;
  completedByName: string;
  weekStart: string;
  notes: string;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface HouseAnnouncement {
  id: string;
  householdId: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  pinned: boolean;
  authorUid: string;
  authorName: string;
  acknowledgedBy: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface HouseExpense {
  id: string;
  householdId: string;
  description: string;
  amountCents: number;
  category: ExpenseCategory;
  monthKey: string; // YYYY-MM
  expenseDate: string; // YYYY-MM-DD
  paidByUid: string;
  paidByName: string;
  notes: string;
  loggedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChoreNotification {
  id: string;
  householdId: string;
  type: NotificationType;
  choreId: string;
  choreTitle: string;
  recipientUid: string; // member uid or 'all'
  actorUid: string;
  actorName: string;
  message: string;
  readBy: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type SharedAttachmentType =
  | 'none'
  | 'grocery'
  | 'chore'
  | 'expense'
  | 'announcement'
  | 'recipe'
  | 'location';

export type RecipeCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Dessert';
export type DietaryTag = 'vegetarian' | 'gluten-free' | 'dairy-free';
export type PrepTimeFilter = 'all' | 'under_20' | 'under_30' | 'under_45' | 'over_45';
export type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner';
export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface RecipeIngredient {
  name: string;
  quantity: string;
  category: GroceryCategory;
}

export interface FamilyRecipe {
  id: string;
  householdId: string;
  title: string;
  mealCategory: RecipeCategory;
  prepMinutes: number;
  servings: number;
  dietaryTags: DietaryTag[];
  ingredientsText: string;
  stepsText: string;
  imageUrl: string;
  authorUid: string;
  authorName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MealPlanEntry {
  id: string;
  householdId: string;
  weekStart: string;
  dayOfWeek: Weekday;
  mealSlot: MealSlot;
  recipeId: string;
  recipeTitle: string;
  recipeImageUrl: string;
  servings: number;
  notes: string;
  assignedCookUid: string;
  assignedCookName: string;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  id: string;
  householdId: string;
  text: string;
  senderUid: string;
  senderName: string;
  senderColor: AvatarColor;
  sharedType: SharedAttachmentType;
  sharedRefId: string;
  sharedTitle: string;
  sharedMeta: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LiveLocation {
  id: string; // memberUid
  householdId: string;
  uid: string;
  displayName: string;
  avatarColor: AvatarColor;
  lat: number;
  lng: number;
  accuracyMeters: number;
  statusNote: string;
  isSharing: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ActiveTab =
  | 'overview'
  | 'chat'
  | 'search'
  | 'map'
  | 'recipes'
  | 'groceries'
  | 'chores'
  | 'expenses'
  | 'announcements'
  | 'family';

export interface MemberSpendSummary {
  uid: string;
  displayName: string;
  avatarColor: AvatarColor;
  totalCents: number;
  expenseCount: number;
  shareDeltaCents: number; // positive = spent above fair equal share, negative = below
  percentOfTotal: number;
}

export interface ExpenseSettlement {
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  amountCents: number;
}

export interface MonthlyExpenseSummary {
  monthKey: string;
  totalCents: number;
  fairShareCents: number;
  expenseCount: number;
  byMember: MemberSpendSummary[];
  byCategory: { category: ExpenseCategory; totalCents: number; count: number }[];
}
