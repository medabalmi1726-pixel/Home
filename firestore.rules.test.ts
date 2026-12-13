import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);

test('firestore.rules starts with rules_version 2 and default-deny catch-all', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('all blueprint collections have explicit match blocks in firestore.rules', () => {
  const requiredMatches = [
    'match /familyInvites/{inviteKey}',
    'match /households/{householdId}',
    'match /members/{memberUid}',
    'match /fcmTokens/{tokenId}',
    'match /groceries/{itemId}',
    'match /chores/{choreId}',
    'match /announcements/{announcementId}',
    'match /expenses/{expenseId}',
    'match /notifications/{notificationId}',
    'match /messages/{messageId}',
    'match /recipes/{recipeId}',
    'match /mealPlans/{planId}',
    'match /liveLocations/{memberUid}',
  ];
  for (const block of requiredMatches) {
    assert.ok(rulesContent.includes(block), `Missing rule block: ${block}`);
  }
  assert.equal(Object.keys(blueprint.firestore).length, requiredMatches.length);
});

test('Dirty Dozen #1-3: rules require verified email and private family allowlist', () => {
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesContent.includes("userEmail() == 'medabalmi1726@gmail.com'"));
  assert.ok(rulesContent.includes('exists(/databases/$(database)/documents/familyInvites/$(userEmailKey()))'));
  assert.ok(!rulesContent.includes('allow read: if isSignedIn()'));
  assert.ok(!rulesContent.includes('allow list: if isSignedIn()'));
});

test('Dirty Dozen #4-5: PII email collection isolates list to admin and get to admin or self', () => {
  assert.ok(rulesContent.includes('allow list: if isFamilyAdmin();'));
  assert.ok(rulesContent.includes('inviteKey == userEmailKey() && existing().email == userEmail()'));
});

test('Dirty Dozen #6-12: strict key gates, ID hardening, server timestamps, and bounded arrays exist', () => {
  assert.ok(rulesContent.includes("incoming().role == 'member'"));
  assert.ok(rulesContent.includes('data.keys().hasOnly('));
  assert.ok(rulesContent.includes('affectedKeys().hasOnly('));
  assert.ok(rulesContent.includes('incoming().createdAt == request.time'));
  assert.ok(rulesContent.includes('incoming().updatedAt == request.time'));
  assert.ok(rulesContent.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));
  assert.ok(rulesContent.includes('arr.size() <= 20'));
  assert.ok(rulesContent.includes('data.amountCents is int'));
});

test('LiveLocation subcollection enforces owner-only writes and valid coordinate bounds', () => {
  assert.ok(rulesContent.includes('function isValidLiveLocation(data, householdId, memberUid)'));
  assert.ok(rulesContent.includes('data.lat >= -90.0'));
  assert.ok(rulesContent.includes('data.lng <= 180.0'));
  assert.ok(rulesContent.includes('data.accuracyMeters <= 50000'));
  assert.ok(rulesContent.includes('request.auth.uid == memberUid'));
});

test('FamilyRecipe enforces bounded dietaryTags allowlist', () => {
  assert.ok(rulesContent.includes('function isBoundedDietaryTags(arr)'));
  assert.ok(rulesContent.includes("arr.hasOnly(['vegetarian', 'gluten-free', 'dairy-free'])"));
  assert.ok(rulesContent.includes('arr.size() <= 3'));
});

