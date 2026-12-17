import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpensesCsv,
  computeExpenseSettlements,
  computeMissingIngredientsForGroceries,
  computeMonthlyExpenseSummary,
  computeRotatedChores,
  countUnreadNotifications,
  emailToInviteKey,
  filterFamilyRecipes,
  formatCurrency,
  formatFirebaseAuthError,
  formatPrepTimeEstimate,
  getTodayWeekdayShort,
  getWeekStartIso,
  isNotificationRelevantToUser,
  isSafeRecipeImageUrl,
  matchesPrepTimeFilter,
  normalizeDietaryTags,
  parseDollarAmountToCents,
  parseRecipeIngredients,
  scaleIngredientQuantity,
  serializeRecipeIngredients,
  shiftMonthKey,
  validateChatMessageInput,
  validateExpenseInput,
  validateGroceryInput,
  validateInviteInput,
  validateMealPlanInput,
  validateProfileUpdateInput,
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
  FamilyRecipe,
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

test('dietary tag normalization, prep-time estimation filters, and multi-criteria recipe filtering', () => {
  // Normalization drops unknown tags, deduplicates, and preserves canonical order
  assert.deepEqual(
    normalizeDietaryTags(['dairy-free', 'vegetarian', 'dairy-free', 'keto', 42]),
    ['vegetarian', 'dairy-free']
  );
  assert.deepEqual(normalizeDietaryTags(undefined), []);

  // Prep time formatting
  assert.equal(formatPrepTimeEstimate(15), '15 min');
  assert.equal(formatPrepTimeEstimate(60), '1h');
  assert.equal(formatPrepTimeEstimate(75), '1h 15m');

  // Prep time filter boundary checks
  assert.equal(matchesPrepTimeFilter(20, 'under_20'), true);
  assert.equal(matchesPrepTimeFilter(21, 'under_20'), false);
  assert.equal(matchesPrepTimeFilter(30, 'under_30'), true);
  assert.equal(matchesPrepTimeFilter(31, 'under_30'), false);
  assert.equal(matchesPrepTimeFilter(45, 'under_45'), true);
  assert.equal(matchesPrepTimeFilter(46, 'under_45'), false);
  assert.equal(matchesPrepTimeFilter(45, 'over_45'), false);
  assert.equal(matchesPrepTimeFilter(46, 'over_45'), true);
  assert.equal(matchesPrepTimeFilter(120, 'all'), true);

  const sampleRecipes: FamilyRecipe[] = [
    {
      id: 'r1',
      householdId: 'family-home',
      title: 'Dal Tadka',
      mealCategory: 'Dinner',
      prepMinutes: 35,
      servings: 4,
      ingredientsText: 'Toor Dal | 1.5 cups | Pantry',
      stepsText: 'Simmer and temper.',
      imageUrl: '',
      dietaryTags: ['vegetarian'],
      authorUid: 'm1',
      authorName: 'Maya',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'r2',
      householdId: 'family-home',
      title: 'Crispy Masala Dosa',
      mealCategory: 'Breakfast',
      prepMinutes: 25,
      servings: 4,
      ingredientsText: 'Dosa Batter | 1 tub | Dairy & Eggs',
      stepsText: 'Crisp on tawa.',
      imageUrl: '',
      dietaryTags: ['vegetarian', 'gluten-free', 'dairy-free'],
      authorUid: 'm3',
      authorName: 'Priya',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    {
      id: 'r3',
      householdId: 'family-home',
      title: 'Mango Lassi Parfait',
      mealCategory: 'Dessert',
      prepMinutes: 15,
      servings: 4,
      ingredientsText: 'Mangoes | 3 pcs | Produce',
      stepsText: 'Blend and chill.',
      imageUrl: '',
      dietaryTags: ['vegetarian', 'gluten-free'],
      authorUid: 'm2',
      authorName: 'Arjun',
      createdAtMs: 3,
      updatedAtMs: 3,
    },
    {
      id: 'r4',
      householdId: 'family-home',
      title: 'Slow-Cooked Rajma',
      mealCategory: 'Dinner',
      prepMinutes: 65,
      servings: 6,
      ingredientsText: 'Kidney Beans | 2 cups | Pantry',
      stepsText: 'Simmer slowly.',
      imageUrl: '',
      dietaryTags: ['vegetarian', 'gluten-free', 'dairy-free'],
      authorUid: 'm1',
      authorName: 'Maya',
      createdAtMs: 4,
      updatedAtMs: 4,
    },
  ];

  // Multi-select dietary badges use AND logic
  assert.deepEqual(
    filterFamilyRecipes(sampleRecipes, {
      category: 'All',
      dietaryTags: ['gluten-free', 'dairy-free'],
      prepTime: 'all',
      searchQuery: '',
    }).map((r) => r.id),
    ['r2', 'r4']
  );

  // Combined dietary + prep time filter
  assert.deepEqual(
    filterFamilyRecipes(sampleRecipes, {
      category: 'All',
      dietaryTags: ['gluten-free'],
      prepTime: 'under_20',
      searchQuery: '',
    }).map((r) => r.id),
    ['r3']
  );

  // Slow cook (45+ min) filter
  assert.deepEqual(
    filterFamilyRecipes(sampleRecipes, {
      category: 'All',
      dietaryTags: [],
      prepTime: 'over_45',
      searchQuery: '',
    }).map((r) => r.id),
    ['r4']
  );

  // Search query matches dietary tag labels too
  assert.deepEqual(
    filterFamilyRecipes(sampleRecipes, {
      category: 'All',
      dietaryTags: [],
      prepTime: 'under_30',
      searchQuery: 'dairy-free',
    }).map((r) => r.id),
    ['r2']
  );

  // validateRecipeInput normalizes dietaryTags
  const validated = validateRecipeInput({
    title: 'Quinoa Salad',
    mealCategory: 'Lunch',
    prepMinutes: 18,
    servings: 4,
    ingredientsText: 'Quinoa | 1 cup | Pantry',
    stepsText: 'Cook quinoa and toss with herbs.',
    imageUrl: '',
    dietaryTags: ['dairy-free', 'vegetarian'],
  });
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.deepEqual(validated.data.dietaryTags, ['vegetarian', 'dairy-free']);
  }
});

test('formatFirebaseAuthError distinguishes unauthorized domains, popup blocking, and dismissal', () => {
  const unauth = formatFirebaseAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    'mchaitanya.vercel.app'
  );
  assert.equal(unauth.code, 'auth/unauthorized-domain');
  assert.equal(unauth.shouldFallbackToRedirect, false);
  assert.match(unauth.message ?? '', /mchaitanya\.vercel\.app/);
  assert.match(unauth.message ?? '', /Authorized domains/);

  const blocked = formatFirebaseAuthError(
    new Error('Firebase: Error (auth/popup-blocked).'),
    'mchaitanya.vercel.app'
  );
  assert.equal(blocked.code, 'auth/popup-blocked');
  assert.equal(blocked.shouldFallbackToRedirect, true);
  assert.match(blocked.message ?? '', /blocked/i);

  const closed = formatFirebaseAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(closed.message, null);
  assert.equal(closed.shouldFallbackToRedirect, false);

  const network = formatFirebaseAuthError({ code: 'auth/network-request-failed' });
  assert.equal(network.code, 'auth/network-request-failed');
  assert.match(network.message ?? '', /Network error/i);
});

test('computeExpenseSettlements minimizes monthly transfers across family members', () => {
  const expenses: HouseExpense[] = [
    {
      id: 'e1',
      householdId: 'family-home',
      description: 'Market run',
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
  ];
  // Total = 21000 across 3 members -> fair share = 7000 each
  // Maya: +8000, Arjun: -1000, Priya: -7000
  const summary = computeMonthlyExpenseSummary(expenses, sampleMembers, '2026-12');
  const settlements = computeExpenseSettlements(summary.byMember);
  assert.equal(settlements.length, 2);
  assert.deepEqual(settlements[0], {
    fromUid: 'm3',
    fromName: 'Priya',
    toUid: 'm1',
    toName: 'Maya',
    amountCents: 7000,
  });
  assert.deepEqual(settlements[1], {
    fromUid: 'm2',
    fromName: 'Arjun',
    toUid: 'm1',
    toName: 'Maya',
    amountCents: 1000,
  });
});

test('scaleIngredientQuantity scales decimals, fractions, mixed numbers, and preserves non-numeric text', () => {
  assert.equal(scaleIngredientQuantity('1.5 cups', 2), '3 cups');
  assert.equal(scaleIngredientQuantity('1/4 cup', 2), '0.5 cup');
  assert.equal(scaleIngredientQuantity('1 1/2 tbsp', 2), '3 tbsp');
  assert.equal(scaleIngredientQuantity('400 g', 0.5), '200 g');
  assert.equal(scaleIngredientQuantity('2 medium', 1.5), '3 medium');
  assert.equal(scaleIngredientQuantity('to taste', 3), 'to taste');
  assert.equal(scaleIngredientQuantity('1.5 cups', 1), '1.5 cups');
});

test('buildExpensesCsv escapes quotes, commas, and formula prefixes safely', () => {
  const csv = buildExpensesCsv([
    {
      id: 'e1',
      householdId: 'family-home',
      description: 'Weekly "Market", Fresh',
      amountCents: 12550,
      category: 'Groceries',
      monthKey: '2026-12',
      expenseDate: '2026-12-10',
      paidByUid: 'm1',
      paidByName: 'Maya',
      notes: '=SUM(A1)',
      loggedByUid: 'm1',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.equal(
    lines[1],
    '2026-12-10,"Weekly ""Market"", Fresh",Groceries,Maya,125.50,\'=SUM(A1)'
  );
});

test('getTodayWeekdayShort and validateProfileUpdateInput enforce expected values', () => {
  assert.equal(getTodayWeekdayShort(new Date(2026, 11, 14)), 'Mon');
  assert.equal(getTodayWeekdayShort(new Date(2026, 11, 13)), 'Sun');

  assert.equal(validateProfileUpdateInput({ displayName: '  ', avatarColor: 'spruce' }).ok, false);
  const ok = validateProfileUpdateInput({ displayName: '  Maya K  ', avatarColor: 'teal' });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.displayName, 'Maya K');
    assert.equal(ok.data.avatarColor, 'teal');
  }
});

import {
  DEMO_INVITE_CODE,
  generateNestInviteCode,
  INVITE_CODE_REGEX,
  isValidInviteCode,
  normalizeInviteCode,
  validateEmailAuthInput,
  validateHouseholdNameInput,
} from './householdLogic';

test('generateNestInviteCode produces unambiguous 6-char uppercase codes and excludes 0/O/1/I', () => {
  for (let i = 0; i < 40; i += 1) {
    const code = generateNestInviteCode();
    assert.equal(code.length, 6);
    assert.match(code, INVITE_CODE_REGEX);
    assert.equal(/[0O1I]/.test(code), false);
  }
  assert.equal(isValidInviteCode(DEMO_INVITE_CODE), true);
  assert.equal(isValidInviteCode('0O1IAB'), false);
  assert.equal(normalizeInviteCode('  ne-st 26xx '), 'NEST26');
});

test('validateHouseholdNameInput, validateEmailAuthInput, and Email auth error messages', () => {
  assert.equal(validateHouseholdNameInput('   ').ok, false);
  const home = validateHouseholdNameInput('  The Sharma Home ');
  assert.equal(home.ok, true);
  if (home.ok) assert.equal(home.data.name, 'The Sharma Home');

  assert.equal(
    validateEmailAuthInput({ email: 'invalid', password: 'secret', mode: 'signin' }).ok,
    false
  );
  assert.equal(
    validateEmailAuthInput({ email: 'maya@example.com', password: '123', mode: 'signin' }).ok,
    false
  );
  assert.equal(
    validateEmailAuthInput({
      email: 'maya@example.com',
      password: 'password123',
      displayName: '   ',
      mode: 'signup',
    }).ok,
    false
  );
  const okSignup = validateEmailAuthInput({
    email: '  Maya@Example.com ',
    password: 'password123',
    displayName: 'Maya',
    mode: 'signup',
  });
  assert.equal(okSignup.ok, true);

  const wrongCred = formatFirebaseAuthError({ code: 'auth/invalid-credential' });
  assert.match(wrongCred.message ?? '', /Incorrect email or password/i);
  const inUse = formatFirebaseAuthError({ code: 'auth/email-already-in-use' });
  assert.match(inUse.message ?? '', /already exists/i);
});


