import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEmail, extractEmail } from '../dist/orderExtraction.js';
import { compareMessage, evaluateRules } from '../dist/evaluation.js';

test('customer, product and quantity matching requires review of ambiguous destinations', () => {
  const draft = parseEmail('Northline Studio, change delivery to Toronto. 4 wireless mice, 3 KB-210.');
  assert.deepEqual(draft.lines, [
    [0, 4],
    [1, 3],
  ]);
  assert.equal(draft.customer, 0);
  assert.ok(draft.warnings.some((w) => w.includes('destination')));
  assert.equal(parseEmail('Northline Studio and Summit Supply').customer, null);
  assert.deepEqual(parseEmail('0 docks and -3 keyboards').lines, []);
});
test('offline mode has no provider dependency', async () => {
  const draft = await extractEmail('Summit Supply, Seattle. 8 laptop stands', 'outage');
  assert.match(draft.engine, /Simulated outage/);
  assert.deepEqual(draft.lines, [[3, 8]]);
  assert.equal(draft.tokens, null);
});
test('model output is validated, disagreements flagged and provider errors recover locally', async (t) => {
  const text = 'Summit Supply, Seattle. 8 laptop stands';
  const response = (sku) =>
    new Response(
      JSON.stringify({
        usage: { total_tokens: 110 },
        choices: [{ message: { content: JSON.stringify({ customer: 1, items: [{ sku, quantity: 5 }] }) } }],
      })
    );
  const fetch = t.mock.method(globalThis, 'fetch', async () => response('DS-410'));
  const provider = await extractEmail(text, 'model', 'YOUR_TEST_PLACEHOLDER');
  assert.equal(provider.tokens, 110);
  assert.deepEqual(provider.lines, [[3, 5]]);
  assert.ok(provider.warnings.length);
  fetch.mock.mockImplementation(async () => response('UNKNOWN'));
  const invalid = await extractEmail(text, 'model', 'YOUR_TEST_PLACEHOLDER');
  assert.match(invalid.engine, /fallback/);
  assert.deepEqual(invalid.lines, [[3, 8]]);
  fetch.mock.mockImplementation(async () => new Response('', { status: 503 }));
  assert.deepEqual((await extractEmail(text, 'model', 'YOUR_TEST_PLACEHOLDER')).lines, [[3, 8]]);
});
test('model abstains without known terms and reports every missed label', () => {
  assert.equal(compareMessage('zzzzzzzz').tag, null);
  const result = evaluateRules();
  assert.equal(result.modelMatches + result.modelErrors.length, result.total);
  assert.equal(result.matches + result.errors.filter((r) => r.expected !== r.predicted).length, result.total);
});
