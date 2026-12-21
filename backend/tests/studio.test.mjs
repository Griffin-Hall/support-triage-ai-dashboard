import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAnswer, examples } from '../dist/studio.js';
import { permit, readEvents } from '../dist/codexStudio.js';

const good = {
  kind: 'order',
  company: 'Atlas & Co.',
  items: [{ sku: 'MC-550', quantity: 14 }],
  urgency: 'normal',
  reply: 'Thank you.',
  addressChange: false,
};
test('only bounded catalog lines and known accounts may enter review', () => {
  assert.deepEqual(validateAnswer(good), good);
  for (const patch of [
    { items: [{ sku: 'MC-550', quantity: 0 }] },
    { items: [{ sku: 'BAD', quantity: 4 }] },
    { company: 'unknown' },
    { kind: 'release' },
    { action: 'release' },
    { reply: 1 },
  ]) {
    assert.throws(() => validateAnswer({ ...good, ...patch }));
  }
  assert.equal(examples.length, 7);
});
test('the private bridge rejects foreign origins, hostname tricks and missing client headers', () => {
  const args = ['127.0.0.1', '127.0.0.1:5192', 'http://127.0.0.1:5192', 'studio', 'application/json'];
  assert.equal(permit(...args), true);
  for (const [i, x] of [
    '192.0.2.1',
    'untrusted.test:5192',
    'http://other.test',
    '',
    'text/plain',
  ].entries()) {
    const bad = [...args];
    bad[i] = x;
    assert.equal(permit(...bad), false);
  }
});
test('a failed or partial CLI response cannot become a recorded run', () => {
  const output = JSON.stringify({
    type: 'item.completed',
    item: { type: 'agent_message', text: JSON.stringify(good) },
  });
  assert.throws(() => readEvents(output));
  const end = JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 20, output_tokens: 4 } });
  assert.deepEqual(readEvents(output + '\n' + end).answer, good);
  assert.throws(() => readEvents(output + '\n' + JSON.stringify({ type: 'turn.failed' }) + '\n' + end));
});
