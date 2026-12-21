import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  catalog,
  customers,
  enter,
  receive,
  release,
  reserved,
  restock,
  seed,
  shortage,
} from '../src/orders/data.ts';

test('seeded destinations cover Canada and the US, with no overselling', () => {
  const db = seed();
  assert.equal(db.orders.length, 30);
  assert.deepEqual(new Set(db.orders.map((o) => customers[o.customer][6])), new Set(['CA', 'US']));
  catalog.forEach((_, p) => assert.ok(db.stock[p] >= reserved(db, p)));
});
test('competing orders reserve whole orders, retry a shortage and deduct only once', () => {
  const db = { sequence: 0, orders: [], events: [], stock: catalog.map((row) => row[3]) };
  const a = receive(db, 1, [
    [4, 2],
    [4, 3],
  ]);
  const b = receive(db, 0, [
    [4, 2],
    [0, 6],
  ]);
  enter(db, a);
  assert.equal(reserved(db, 4), 5);
  assert.equal(db.stock[4], 6);
  enter(db, b);
  assert.equal(b.state, 'On hold');
  assert.equal(shortage(db, b, 4), 1);
  assert.equal(reserved(db, 0), 0);
  assert.throws(() => release(db, b));
  release(db, a);
  assert.throws(() => release(db, a));
  assert.equal(db.stock[4], 1);
  restock(db, 4, 1);
  enter(db, b);
  release(db, b);
  assert.equal(db.stock[4], 0);
  assert.equal(reserved(db, 4), 0);
});
test('invalid requests leave inventory and order history intact', () => {
  const db = seed();
  const before = structuredClone(db);
  for (const q of [0, -1, 1.2, Infinity, NaN]) {
    assert.throws(() => receive(db, 1, [[4, q]]));
    assert.throws(() => restock(db, 1, q));
  }
  assert.deepEqual(db, before);
});
