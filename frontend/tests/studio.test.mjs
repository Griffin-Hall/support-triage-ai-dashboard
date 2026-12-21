import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examples, review, decide, replay, fallback } from '../src/studio/workflow.ts';
function start(i) {
  const e = examples[i];
  return review(e.body, e.id === 'outage' ? fallback(e.body) : replay(e), false);
}
test('the shortage example reserves only after restocking and releases once', () => {
  let r = start(0);
  assert.equal(r.action, 'hold');
  r = decide(r);
  assert.equal(r.action, 'restock');
  assert.equal(r.db.stock[4], 6);
  r = decide(r);
  assert.equal(r.db.stock[4], 14);
  r = decide(r);
  assert.equal(r.db.stock[4], 0);
  assert.throws(() => decide(r));
  assert.equal(start(0).db.stock[4], 6);
});
test('escalations, changed destinations, duplicates and reports cannot consume inventory', () => {
  for (const [i, action] of [
    [2, 'escalate'],
    [3, 'clarify'],
    [4, 'duplicate'],
    [6, 'report'],
  ]) {
    const r = start(i);
    assert.equal(r.action, action);
    const final = decide(r);
    assert.deepEqual(final.db, r.db);
    assert.equal(final.action, 'done');
  }
});
test('local fallback and approval policy remain reviewable', () => {
  assert.equal(start(5).capture.input, null);
  assert.equal(start(5).action, 'approve');
  const e = examples[1];
  assert.equal(review(e.body, replay(e), true).action, 'second');
  assert.throws(() => replay({ ...e, body: 'changed' }));
});

test('customer drafts answer the actual question and stay within the demo facts', () => {
  const drafts = examples.map((e, i) => start(i).capture.answer.reply);
  for (const [i, name] of ['Avery', 'Maya', 'Dana', 'Alex', 'Sam', 'Jordan'].entries()) {
    assert.match(examples[i].body, new RegExp(name));
    assert.match(drafts[i], new RegExp('^Hi ' + name + ','));
    assert.doesNotMatch(drafts[i], /local extraction|AI model|your request is for|best-effort/i);
  }
  assert.match(drafts[0], /\b(6|six)\b/i);
  assert.match(drafts[0], /\b(8|eight)\b/i);
  assert.match(drafts[1], /in stock|available|on hand/i);
  assert.match(drafts[1], /Friday/i);
  assert.doesNotMatch(drafts[1], /will arrive|guaranteed delivery|already shipped/i);
  assert.match(drafts[2], /manager/i);
  assert.match(drafts[3], /postal code/i);
  assert.match(drafts[4], /10409/);
  assert.match(drafts[5], /together|one shipment/i);
});
