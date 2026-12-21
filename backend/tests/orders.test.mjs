import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.TEST_API_URL;
test('order review, duplicate events, isolation, stock contention and release', { skip: !base }, async () => {
  assert.equal(new URL(base).hostname, '127.0.0.1');
  const session = randomUUID();
  async function request(body, status = 200, id = session) {
    const r = await fetch(base + '/orders', {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Demo-Session-Id': id },
      body: body ? JSON.stringify({ key: randomUUID(), ...body }) : undefined,
    });
    assert.equal(r.status, status);
    return r.json();
  }
  const start = await request();
  assert.equal(start.orders.length, 30);
  await request({ type: 'receive', customer: 1, lines: [[4, -3]] }, 400);
  const intake = {
    type: 'receive',
    customer: 1,
    lines: [
      [4, 2],
      [4, 3],
    ],
    key: randomUUID(),
  };
  const [first, replay] = await Promise.all([request(intake), request(intake)]);
  assert.equal(first.sequence, replay.sequence);
  await request({ ...intake, customer: 2 }, 409);
  const second = await request({ ...intake, key: randomUUID() });
  assert.equal(second.orders.length, 32);
  const ids = [first.sequence, second.sequence];
  await Promise.all(ids.map((id) => request({ type: 'enter', id })));
  const db = await request();
  const orders = db.orders.filter((o) => ids.includes(o.id));
  const a = orders.find((o) => o.state === 'Entered'),
    b = orders.find((o) => o.state === 'On hold');
  assert.ok(a && b);
  await request({ type: 'release', id: b.id }, 409);
  const released = await request({ type: 'release', id: a.id });
  assert.equal(released.stock[4], 1);
  await request({ type: 'release', id: a.id }, 409);
  const restock = { type: 'restock', product: 4, qty: 4, key: randomUUID() };
  await request(restock);
  await request(restock);
  await request({ type: 'enter', id: b.id });
  assert.equal((await request({ type: 'release', id: b.id })).stock[4], 0);
  assert.equal((await request(undefined, 200, randomUUID())).orders.length, 30);
  const run = await request({
    type: 'extract',
    text: 'Northline Studio, Vancouver. Please ship 12 mechanical keyboards and 4 wireless mice.',
  });
  const draft = run.runs[0];
  assert.deepEqual(draft.lines, [
    [1, 12],
    [0, 4],
  ]);
  assert.equal(draft.customer, 0);
  assert.equal(run.orders.length, 32);
  const approval = {
    type: 'approve',
    run: draft.id,
    customer: 0,
    lines: [
      [1, 10],
      [0, 4],
    ],
  };
  const result = await request(approval);
  assert.equal(result.runs[0].orderNumber, result.sequence);
  assert.equal(result.runs[0].corrected, true);
  await request(approval, 409);
});
