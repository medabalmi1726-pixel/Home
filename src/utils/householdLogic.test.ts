import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMissingIngredientsForGroceries,
  computeMonthlyExpenseSummary,
  computeRotatedChores,
  countUnreadNotifications,
  emailToInviteKey,
  formatCurrency,
  getWeekStartIso,
  isNotificationRelevantToUser,
  isSafeRecipeImageUrl,
  parseDollarAmountToCents,
  parseRecipeIngredients,
  serializeRecipeIngredients,
  shiftMonthKey,
  validateChatMessageInput,
  validateExpenseInput,
  validateGroceryInput,
  validateInviteInput,
  validateMealPlanInput,
  validateRecipeInput,
  haversineDistanceMeters,
  shouldPublishLiveLocationUpdate,
  validateLiveLocationInput,
  formatAccuracyLabel,
} from './householdLogic';
import type {
  ChoreItem,
  ChoreNotification,
  FamilyMember,
  GroceryItem,
  HouseExpense,
} from '../types';

const sampleMembers: FamilyMember[] = [
  {
    id: 'm1',
    householdId: 'family-home',
    uid: 'm1',
    displayName: 'Maya',
    role: 'admin',
    avatarColor: 'spruce',
    orderIndex: 0,
    createdAtMs: 1,
    updatedAtMs: 1,
  },
  {
    id: 'm2',
    householdId: 'family-home',
    uid: 'm2',
    displayName: 'Arjun',
    role: 'member',
    avatarColor: 'indigo',
    orderIndex: 1,
    createdAtMs: 2,
    updatedAtMs: 2,
  },
  {
    id: 'm3',
    householdId: 'family-home',
    uid: 'm3',
    displayName: 'Priya',
    role: 'member',
    avatarColor: 'teal',
    orderIndex: 2,
    createdAtMs: 3,
    updatedAtMs: 3,
  },
];

test('emailToInviteKey matches Firestore rule regex replacement', () => {
  assert.equal(emailToInviteKey('MedaBalmi1726@Gmail.com'), 'medabalmi1726_gmail_com');
  assert.equal(emailToInviteKey('first.last+home@example.co'), 'first_last_home_example_co');
});

test('computeRotatedChores advances rotating chores and keeps fixed chores assigned', () => {
  const chores: ChoreItem[] = [
    {
      id: 'c1',
      householdId: 'family-home',
      title: 'Kitchen',
      room: 'Kitchen',
      dayOfWeek: 'Mon',
      rotatesWeekly: true,
      assignedMemberUid: 'm1',
      assignedMemberName: 'Maya',
      status: 'done',
      completedByName: 'Maya',
      weekStart: '2026-12-07',
      notes: '',
      createdByUid: 'm1',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'c2',
      householdId: 'family-home',
      title: 'Trash',
      room: 'Outdoors',
      dayOfWeek: 'Tue',
      rotatesWeekly: true,
      assignedMemberUid: 'm3',
      assignedMemberName: 'Priya',
      status: 'done',
      completedByName: 'Priya',
      weekStart: '2026-12-07',
      notes: '',
      createdByUid: 'm1',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    {
      id: 'c3',
      householdId: 'family-home',
      title: 'Bills',
      room: 'General',
      dayOfWeek: 'Fri',
      rotatesWeekly: false,
      assignedMemberUid: 'm2',
      assignedMemberName: 'Arjun',
      status: 'done',
      completedByName: 'Arjun',
      weekStart: '2026-12-07',
      notes: '',
      createdByUid: 'm1',
      createdAtMs: 3,
      updatedAtMs: 3,
    },
  ];

  const rotated = computeRotatedChores(chores, sampleMembers, '2026-12-14');
  assert.equal(rotated[0].assignedMemberUid, 'm2');
  assert.equal(rotated[0].status, 'pending');
  assert.equal(rotated[0].weekStart, '2026-12-14');
  // Wraps from last member (m3) back to first (m1)
  assert.equal(rotated[1].assignedMemberUid, 'm1');
  // Fixed chore keeps same member but resets status for new week
  assert.equal(rotated[2].assignedMemberUid, 'm2');
  assert.equal(rotated[2].status, 'pending');
});

test('parseDollarAmountToCents and formatCurrency handle exact Indian Rupees and paise cleanly', () => {
  assert.equal(parseDollarAmountToCents('450.50'), 45050);
  assert.equal(parseDollarAmountToCents('₹1,250'), 125000);
  assert.equal(parseDollarAmountToCents('Rs. 800.25'), 80025);
  assert.equal(parseDollarAmountToCents('0.00'), null);
  assert.equal(parseDollarAmountToCents('-10'), null);
  assert.equal(parseDollarAmountToCents('abc'), null);
  assert.equal(formatCurrency(12486000), '₹1,24,860.00');
  assert.equal(formatCurrency(148600), '₹1,486.00');
  assert.equal(formatCurrency(-25000), '-₹250.00');
});

test('computeMonthlyExpenseSummary totals spend per member and calculates equal fair share', () => {
  const expenses: HouseExpense[] = [
    {
      id: 'e1',
      householdId: 'family-home',
      description: 'Costco',
      amountCents: 15000,
      category: 'Groceries',
      monthKey: '2026-12',
      expenseDate: '2026-12-05',
      paidByUid: 'm1',
      paidByName: 'Maya',
      notes: '',
      loggedByUid: 'm1',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'e2',
      householdId: 'family-home',
      description: 'Internet',
      amountCents: 6000,
      category: 'Utilities',
      monthKey: '2026-12',
      expenseDate: '2026-12-03',
      paidByUid: 'm2',
      paidByName: 'Arjun',
      notes: '',
      loggedByUid: 'm2',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    {
      id: 'e3',
      householdId: 'family-home',
      description: 'Previous month water',
      amountCents: 9000,
      category: 'Utilities',
      monthKey: '2026-11',
      expenseDate: '2026-11-28',
      paidByUid: 'm3',
      paidByName: 'Priya',
      notes: '',
      loggedByUid: 'm3',
      createdAtMs: 3,
      updatedAtMs: 3,
    },
  ];

  const dec = computeMonthlyExpenseSummary(expenses, sampleMembers, '2026-12');
  assert.equal(dec.totalCents, 21000);
  assert.equal(dec.fairShareCents, 7000);
  assert.equal(dec.expenseCount, 2);

  const maya = dec.byMember.find((m) => m.uid === 'm1')!;
  const priya = dec.byMember.find((m) => m.uid === 'm3')!;
  assert.equal(maya.totalCents, 15000);
  assert.equal(maya.shareDeltaCents, 8000);
  assert.equal(priya.totalCents, 0);
  assert.equal(priya.shareDeltaCents, -7000);
});

test('chore notification relevance ignores self-actions and alerts assigned or broadcast users', () => {
  const notifs: ChoreNotification[] = [
    {
      id: 'n1',
      householdId: 'family-home',
      type: 'chore_assigned',
      choreId: 'c1',
      choreTitle: 'Kitchen',
      recipientUid: 'm1',
      actorUid: 'm2',
      actorName: 'Arjun',
      message: 'Arjun assigned Kitchen to Maya',
      readBy: [],
      createdAtMs: 10,
      updatedAtMs: 10,
    },
    {
      id: 'n2',
      householdId: 'family-home',
      type: 'chore_completed',
      choreId: 'c2',
      choreTitle: 'Trash',
      recipientUid: 'all',
      actorUid: 'm1',
      actorName: 'Maya',
      message: 'Maya completed Trash',
      readBy: ['m1'],
      createdAtMs: 11,
      updatedAtMs: 11,
    },
  ];

  assert.equal(isNotificationRelevantToUser(notifs[0], 'm1'), true);
  assert.equal(isNotificationRelevantToUser(notifs[0], 'm2'), false);
  assert.equal(isNotificationRelevantToUser(notifs[1], 'm1'), false);
  assert.equal(isNotificationRelevantToUser(notifs[1], 'm2'), true);
  assert.equal(countUnreadNotifications(notifs, 'm1'), 1);
  assert.equal(countUnreadNotifications(notifs, 'm2'), 1);
});

test('validators reject empty inputs and shiftMonthKey/getWeekStartIso handle calendar dates', () => {
  assert.equal(validateGroceryInput({ name: '   ', quantity: '1', category: 'Produce', notes: '' }).ok, false);
  assert.equal(
    validateExpenseInput({
      description: 'Groceries',
      amountRaw: '0',
      category: 'Groceries',
      expenseDate: '2026-12-07',
      paidByUid: 'm1',
      notes: '',
    }).ok,
    false
  );
  assert.equal(validateInviteInput({ email: 'bad-email', label: 'Mom' }).ok, false);
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(getWeekStartIso(new Date(2026, 11, 7)), '2026-12-07');
});

test('validateChatMessageInput validates plain text and shared household item references', () => {
  assert.equal(validateChatMessageInput({ text: '   ' }).ok, false);

  const autoCaption = validateChatMessageInput({
    text: '',
    sharedType: 'grocery',
    sharedRefId: 'groc_2',
    sharedTitle: 'Whole Milk',
    sharedMeta: 'Dairy & Eggs · 1 gallon',
  });
  assert.equal(autoCaption.ok, true);
  if (autoCaption.ok) {
    assert.equal(autoCaption.data.text, 'Shared grocery: Whole Milk');
    assert.equal(autoCaption.data.sharedRefId, 'groc_2');
  }

  const badRef = validateChatMessageInput({
    text: 'Check this out',
    sharedType: 'expense',
    sharedRefId: '../bad/id',
    sharedTitle: 'Milk',
  });
  assert.equal(badRef.ok, false);

  const validPlain = validateChatMessageInput({ text: 'Dinner at 8 PM!' });
  assert.equal(validPlain.ok, true);
  if (validPlain.ok) {
    assert.equal(validPlain.data.sharedType, 'none');
    assert.equal(validPlain.data.sharedRefId, '');
  }

  const validRecipeShare = validateChatMessageInput({
    text: '',
    sharedType: 'recipe',
    sharedRefId: 'rec_1',
    sharedTitle: 'Yellow Dal Tadka',
    sharedMeta: 'Dinner · 35 min',
  });
  assert.equal(validRecipeShare.ok, true);
  if (validRecipeShare.ok) {
    assert.equal(validRecipeShare.data.text, 'Shared recipe: Yellow Dal Tadka');
  }
});

test('recipe ingredient serialization, parsing, and missing grocery diffing', () => {
  const serialized = serializeRecipeIngredients([
    { name: 'Toor Dal', quantity: '1.5 cups', category: 'Pantry' },
    { name: 'Whole Milk', quantity: '500 ml', category: 'Dairy & Eggs' },
    { name: 'Fresh Cilantro', quantity: '1 bunch', category: 'Produce' },
  ]);
  const parsed = parseRecipeIngredients(serialized);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].name, 'Toor Dal');
  assert.equal(parsed[0].quantity, '1.5 cups');
  assert.equal(parsed[0].category, 'Pantry');

  const existingGroceries: GroceryItem[] = [
    {
      id: 'g1',
      householdId: 'family-home',
      name: 'Whole Milk',
      quantity: '1 gallon',
      category: 'Dairy & Eggs',
      notes: '',
      checked: false,
      addedByUid: 'm1',
      addedByName: 'Maya',
      checkedByName: '',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'g2',
      householdId: 'family-home',
      name: 'Toor Dal',
      quantity: '1 kg',
      category: 'Pantry',
      notes: '',
      checked: true,
      addedByUid: 'm1',
      addedByName: 'Maya',
      checkedByName: 'Maya',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ];

  const missing = computeMissingIngredientsForGroceries(parsed, existingGroceries);
  assert.deepEqual(
    missing.map((m) => m.name),
    ['Toor Dal', 'Fresh Cilantro']
  );
});

test('recipe image URL validator and recipe/meal-plan validators enforce safety bounds', () => {
  assert.equal(isSafeRecipeImageUrl(''), true);
  assert.equal(isSafeRecipeImageUrl('/src/assets/images/recipe_dal.jpg'), true);
  assert.equal(isSafeRecipeImageUrl('/assets/recipe_dal-123.jpg'), true);
  assert.equal(isSafeRecipeImageUrl('/api/recipe-images/img_123456'), true);
  assert.equal(isSafeRecipeImageUrl('data:image/png;base64,AAA'), false);
  assert.equal(isSafeRecipeImageUrl('https://evil.example.com/a.jpg'), false);
  assert.equal(isSafeRecipeImageUrl('javascript:alert(1)'), false);

  const validRecipe = validateRecipeInput({
    title: 'Dal Tadka',
    mealCategory: 'Dinner',
    prepMinutes: 35,
    servings: 4,
    ingredientsText: 'Toor Dal | 1.5 cups | Pantry',
    stepsText: 'Boil dal and temper with cumin and garlic.',
    imageUrl: '/api/recipe-images/img_abc12345',
  });
  assert.equal(validRecipe.ok, true);

  const badRecipeImg = validateRecipeInput({
    title: 'Dal Tadka',
    mealCategory: 'Dinner',
    prepMinutes: 35,
    servings: 4,
    ingredientsText: 'Toor Dal | 1.5 cups | Pantry',
    stepsText: 'Boil dal.',
    imageUrl: 'data:image/jpeg;base64,hack',
  });
  assert.equal(badRecipeImg.ok, false);

  const validPlan = validateMealPlanInput({
    weekStart: '2026-12-07',
    dayOfWeek: 'Sun',
    mealSlot: 'Dinner',
    recipeId: 'rec_1',
    recipeTitle: 'Dal Tadka',
    recipeImageUrl: '/src/assets/images/recipe_dal.jpg',
    servings: 4,
    notes: 'Serve with garlic naan',
    assignedCookUid: 'm3',
  });
  assert.equal(validPlan.ok, true);
});

test('live location distance, publish throttling, and validation enforce privacy and GPS bounds', () => {
  // ~0m for identical coords; > 1km between Bengaluru MG Road and Indiranagar
  assert.equal(Math.round(haversineDistanceMeters(12.9716, 77.5946, 12.9716, 77.5946)), 0);
  const distMeters = haversineDistanceMeters(12.9716, 77.5946, 12.9784, 77.6408);
  assert.ok(distMeters > 4500 && distMeters < 5500);

  // Throttling: blocks rapid updates < 10s, allows initial share or >25m movement after 10s
  assert.equal(
    shouldPublishLiveLocationUpdate(null, { lat: 12.9716, lng: 77.5946, nowMs: 1000 }),
    true
  );
  assert.equal(
    shouldPublishLiveLocationUpdate(
      { lat: 12.9716, lng: 77.5946, updatedAtMs: 10_000, isSharing: true },
      { lat: 12.9784, lng: 77.6408, nowMs: 15_000 }
    ),
    false
  );
  assert.equal(
    shouldPublishLiveLocationUpdate(
      { lat: 12.9716, lng: 77.5946, updatedAtMs: 10_000, isSharing: true },
      { lat: 12.97165, lng: 77.59465, nowMs: 25_000 }
    ),
    false
  );
  assert.equal(
    shouldPublishLiveLocationUpdate(
      { lat: 12.9716, lng: 77.5946, updatedAtMs: 10_000, isSharing: true },
      { lat: 12.975, lng: 77.6, nowMs: 25_000 }
    ),
    true
  );

  // Validation
  assert.equal(
    validateLiveLocationInput({
      uid: 'uid_owner',
      lat: 95,
      lng: 77.5,
      accuracyMeters: 15,
      statusNote: 'At market',
      isSharing: true,
    }).ok,
    false
  );
  assert.equal(
    validateLiveLocationInput({
      uid: 'uid_owner',
      lat: 12.9716,
      lng: 77.5946,
      accuracyMeters: 18.4,
      statusNote: '  Heading home  ',
      isSharing: true,
    }).ok,
    true
  );
  assert.equal(formatAccuracyLabel(24), '±24 m');
  assert.equal(formatAccuracyLabel(1460), '±1.5 km');
});
