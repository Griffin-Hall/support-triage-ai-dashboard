import {
  catalog,
  customers,
  enter,
  receive,
  release,
  restock,
  seed,
  shortage,
  total,
  type Line,
  type Data,
} from '../orders/data.ts';
import { parseEmail } from '../../../backend/src/localParser.ts';
import { examples, validateAnswer, version, type Capture } from '../../../backend/src/studio.ts';
import recordings from './recordings.json' with { type: 'json' };

export { examples };
export type Example = (typeof examples)[number];
export type Trace = { label: string; detail: string; warn?: boolean };
export type Run = {
  id: number;
  title: string;
  source: 'Live Codex' | 'Codex replay' | 'Simulated outage' | 'Live fallback';
  events: Trace[];
  result?: Result;
  elapsed: number;
  time: string;
  failed?: boolean;
  editedReply?: string;
};
export const actionLabels = {
  approve: 'Approve & reserve',
  hold: 'Approve & place on hold',
  restock: 'Receive missing stock & retry',
  release: 'Release order',
  clarify: 'Save clarification request',
  duplicate: 'Dismiss duplicate',
  escalate: 'Escalate to support',
  report: 'Save briefing',
  second: 'Confirm additional review',
  manual: 'Queue manual review',
  done: 'Completed',
};
export type Result = {
  capture: Capture;
  db: Data;
  customer: number;
  lines: Line[];
  missing: [number, number][];
  action: keyof typeof actionLabels;
  reason: string;
  history: Trace[];
  strict: boolean;
};
export function replay(e: Example): Capture {
  const r = recordings[e.id as keyof typeof recordings];
  if (!r || r.text !== e.body || r.version !== version) throw Error('Recording does not match this message.');
  return { ...r, answer: validateAnswer(r.answer) };
}
export function fallback(text: string): Capture {
  const start = performance.now();
  const d = parseEmail(text);
  return {
    text,
    at: new Date().toISOString(),
    input: null,
    output: null,
    version: 'local-v1',
    ms: Math.ceil(performance.now() - start),
    answer: {
      company: d.customer === null ? '' : customers[d.customer][0],
      items: d.lines.map(([p, quantity]) => ({ sku: catalog[p][0], quantity })),
      kind: 'order',
      addressChange: d.warnings.some((w) => w.includes('destination')),
      urgency: 'normal',
      reply:
        text === examples.find((e) => e.id === 'outage')?.body
          ? 'Hi Jordan,\n\nI can ask the warehouse to pack the stands and hubs together so you only pay one receiving fee. I’ll check whether everything can travel in one shipment before we release the order.\n\nBest,\nRiley'
          : '',
    },
  };
}
export function review(text: string, capture: Capture, strict: boolean): Result {
  if (text !== capture.text) throw Error('Mismatched input');
  const a = validateAnswer(capture.answer);
  const customer = customers.findIndex((c) => c[0] === a.company);
  const lines: Line[] = a.items.map((i) => [catalog.findIndex((p) => p[0] === i.sku), i.quantity]);
  const db = seed();
  db.events = [];
  const missing: [number, number][] = [];
  const history: Trace[] = [];
  let action: Result['action'] = 'manual',
    reason = 'A reviewer must resolve the missing customer or items.';
  const knownPO = customer === 5 && /\bPO-4110\b/i.test(text);
  if (a.kind === 'report') {
    action = 'report';
    reason = 'Check the summary against the shift figures.';
  } else if (a.kind === 'support') {
    action = 'escalate';
    reason =
      a.urgency === 'urgent'
        ? 'Urgent case. Route to the on-call manager.'
        : 'Route this request to a support agent.';
  } else if (knownPO) {
    const existing = db.orders.find((o) => o.customer === 5 && o.state === 'Entered')!;
    action = 'duplicate';
    reason = 'PO-4110 already belongs to order #' + existing.id + '. No second reservation is allowed.';
  } else if (a.addressChange || /\b(redirect|instead|new address|new office)\b/i.test(text)) {
    action = 'clarify';
    reason = 'Confirm the full destination with the customer before shipping.';
  } else if (
    customer >= 0 &&
    lines.length &&
    text.toLowerCase().includes(a.company.toLowerCase()) &&
    !(capture.version === 'local-v1' && parseEmail(text).warnings.length)
  ) {
    const preview = structuredClone(db);
    const o = receive(preview, customer, lines);
    catalog.forEach((_, p) => {
      const q = shortage(preview, o, p);
      if (q) missing.push([p, q]);
    });
    action = missing.length ? 'hold' : 'approve';
    reason = missing.length
      ? missing.map(([p, q]) => q + ' more ' + catalog[p][0] + ' needed').join(', ') + '. Nothing reserved.'
      : 'All items available. Confirm products and destination.';
    if (strict && total(o) >= 1000) {
      action = 'second';
      reason = 'Orders worth CAD 1,000 or more require an additional review in this simulation.';
    }
  }
  history.push({ label: 'Policy check', detail: reason, warn: !['approve', 'report'].includes(action) });
  return { capture, customer, lines, db, missing, action, reason, history, strict };
}
export function decide(result: Result): Result {
  const r = structuredClone(result),
    db = r.db;
  let reason = '',
    next: Result['action'] = 'done';
  switch (r.action) {
    case 'done':
      throw Error('Already complete.');
    case 'second':
      next = r.missing.length ? 'hold' : 'approve';
      reason = 'Additional review confirmed. Final approval required.';
      break;
    case 'hold':
    case 'approve': {
      const o = receive(db, r.customer, r.lines);
      enter(db, o);
      next = o.state === 'On hold' ? 'restock' : 'release';
      reason =
        next === 'restock'
          ? 'Stock hold recorded. Receive the missing units to proceed.'
          : 'Stock reserved for order #' + o.id + '. Ready to release.';
      break;
    }
    case 'restock': {
      for (const [p, q] of r.missing) restock(db, p, q);
      enter(db, db.orders[0]);
      if (db.orders[0].state !== 'Entered') throw Error('Stock is still short.');
      reason =
        'Received ' +
        r.missing.map(([p, q]) => q + ' × ' + catalog[p][0]).join(', ') +
        '. All lines reserved.';
      next = 'release';
      break;
    }
    case 'release':
      release(db, db.orders[0]);
      reason = 'Order #' + db.orders[0].id + ' released. Stock deducted once.';
      break;
    case 'escalate':
      reason =
        'Case routed to ' +
        (r.capture.answer.urgency === 'urgent' ? 'the on-call manager.' : 'the support queue.');
      break;
    case 'clarify':
      reason = 'Address clarification saved. The order remains blocked.';
      break;
    case 'duplicate':
      reason = 'Duplicate dismissed. Inventory unchanged.';
      break;
    case 'report':
      reason = 'Briefing saved to this session’s run history.';
      break;
    case 'manual':
      reason = 'Queued for manual review. No stock reserved.';
      break;
  }
  r.history.push({ label: actionLabels[r.action], detail: reason });
  return { ...r, action: next, reason };
}
