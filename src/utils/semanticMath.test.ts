import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cosineSimilarity,
  isSafeExternalUrl,
  rankByCosineSimilarity,
  similarityToPercent,
  validateSmartSearchRequest,
} from './semanticMath';

test('cosineSimilarity computes exact normalized dot product and guards empty vectors', () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([3, 4], [6, 8]), 1);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 1]), 0);
  assert.equal(similarityToPercent(0.846), 85);
  assert.equal(similarityToPercent(-0.2), 0);
});

test('rankByCosineSimilarity sorts descending, filters by minScore, and excludes self ID', () => {
  const ranked = rankByCosineSimilarity(
    [1, 0],
    [
      { id: 'item_a', kind: 'grocery', vector: [0.2, 0.98] },
      { id: 'item_b', kind: 'expense', vector: [0.99, 0.14] },
      { id: 'item_self', kind: 'grocery', vector: [1, 0] },
      { id: 'item_c', kind: 'chore', vector: [0.7, 0.7] },
    ],
    { excludeId: 'item_self', minScore: 0.5, topK: 5 }
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'item_b');
  assert.equal(ranked[1].id, 'item_c');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('validateSmartSearchRequest enforces bounds, MIME allowlists, and non-empty queries', () => {
  assert.equal(
    validateSmartSearchRequest({
      queryText: '   ',
      items: [{ id: '1', kind: 'grocery', title: 'Milk', text: 'Whole milk' }],
    }).ok,
    false
  );

  assert.equal(
    validateSmartSearchRequest({
      queryText: '',
      media: { mimeType: 'application/pdf', data: 'SGVsbG8=' },
      items: [{ id: '1', kind: 'grocery', title: 'Milk', text: 'Whole milk' }],
    }).ok,
    false
  );

  const valid = validateSmartSearchRequest({
    queryText: 'monthly bills',
    media: { mimeType: 'image/png', data: 'SGVsbG8=' },
    items: [{ id: 'exp_1', kind: 'expense', title: 'Electricity', text: 'Electricity bill' }],
  });
  assert.equal(valid.ok, true);
});

test('isSafeExternalUrl allows https/http and blocks javascript/data schemes', () => {
  assert.equal(isSafeExternalUrl('https://maps.google.com/?cid=12345'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeExternalUrl(''), false);
});
