import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Explicit loopback only. Use a disposable database for integration tests.
const base = process.env.TEST_API_URL;
const session = randomUUID();
async function request(path, body, expected = 200, id = session) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Demo-Session-Id': id },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, expected, path);
  return response.json();
}
test('Intake, review and escalation stay in sync with reporting', { skip: !base }, async () => {
  assert.equal(new URL(base).hostname, '127.0.0.1');
  const start = await request('/stats');
  const subject = 'Duplicate invoice ' + randomUUID();
  const intake = {
    customerName: 'Sample Buyer',
    customerEmail: 'buyer@example.test',
    subject,
    body: 'Please check this payment and invoice charge.',
  };
  await request('/tickets', { ...intake, subject: ' ' }, 400);
  const ticket = await request('/tickets', intake, 201);
  const url = '/tickets/' + ticket.id;
  assert.equal(ticket.aiAnalysis.aiProvider, 'KEYWORD_FALLBACK');
  assert.equal(
    (await request('/tickets?search=buyer%40example.test')).tickets.some((t) => t.id === ticket.id),
    true
  );
  await request(url + '/escalation', { reason: ' ' }, 400);
  await request(url + '/escalation', { reason: 'Check receipt' });
  assert.equal((await request('/stats')).overview.escalated, start.overview.escalated + 1);
  assert.equal((await request('/tickets?escalated=true')).tickets[0].escalation, 'Check receipt');
  if (start.dailyTicketsMeta.mode === 'simulated') await request(url, undefined, 404, randomUUID());
  await request(url + '/escalation', { reason: null });
  assert.equal((await request('/stats')).overview.escalated, start.overview.escalated);
  await request(url + '/regenerate', {});
  await request(url + '/reply', { finalReply: ' ' }, 400);
  await request(url + '/reply', { finalReply: 'Checked the receipt.', aiTag: 'TECHNICAL', aiPriority: 'HIGH' });
  const closed = await request(url);
  assert.equal(closed.status, 'CLOSED');
  assert.equal(closed.aiAnalysis.aiTag, 'TECHNICAL');
  assert.equal(closed.aiAnalysis.originalTag, ticket.aiAnalysis.aiTag);
  await request(url + '/escalation', { reason: 'Again' }, 409);
  await request(url + '/reply', { finalReply: 'Again' }, 409);
  assert.equal((await request('/stats')).overview.closedTickets, start.overview.closedTickets + 1);
});
