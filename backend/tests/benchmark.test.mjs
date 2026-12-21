import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractionCases } from '../dist/extractionCases.js';
import { catalog, customers } from '../dist/orderDomain.js';

test('benchmark labels only use real accounts and SKUs, and ids are unique', () => {
  const skus = new Set(catalog.map((c) => c[0]));
  const accounts = new Set(['', ...customers.map((c) => c[0])]);
  assert.equal(new Set(extractionCases.map((c) => c.id)).size, extractionCases.length);
  for (const c of extractionCases) {
    assert.ok(accounts.has(c.expect.company), c.id + ' company');
    assert.ok(c.expect.kinds.length > 0, c.id + ' kinds');
    for (const [sku, qty] of c.expect.items) {
      assert.ok(skus.has(sku), c.id + ' sku ' + sku);
      assert.ok(Number.isInteger(qty) && qty >= 1 && qty <= 999, c.id + ' qty');
    }
  }
});
