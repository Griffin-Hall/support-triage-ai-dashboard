import { Router, type Request } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { isDemoModeEnabled } from '../demoMode';
import {
  catalog,
  customers,
  enter,
  receive,
  release,
  restock,
  seed,
  type Data,
  type Line,
  type Order,
} from '../orderDomain';
import { extractEmail } from '../orderExtraction';

const router = Router();
const prisma = new PrismaClient();
type Tx = Prisma.TransactionClient;
const key = z.string().uuid();
const product = z
  .number()
  .int()
  .min(0)
  .max(catalog.length - 1);
const fields = {
  key,
  customer: z
    .number()
    .int()
    .min(0)
    .max(customers.length - 1),
  lines: z
    .array(z.tuple([product, z.number().int().min(1).max(999)]))
    .min(1)
    .max(20),
};
const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('receive'), ...fields }),
  z.object({ type: z.literal('approve'), run: z.string().regex(/^[a-f0-9]{64}$/), ...fields }),
  z.object({ type: z.literal('enter'), id: z.number().int().positive(), key }),
  z.object({ type: z.literal('release'), id: z.number().int().positive(), key }),
  z.object({ type: z.literal('restock'), product, qty: z.number().int().min(1).max(9999), key }),
  z.object({
    type: z.literal('extract'),
    text: z.string().trim().min(1).max(4000),
    mode: z.enum(['local', 'outage', 'model']).default('local'),
    key,
  }),
]);
class Conflict extends Error {}
function scopeFor(req: Request) {
  if (!isDemoModeEnabled()) return 'training';
  const id = req.header('x-demo-session-id');
  return id && /^[a-zA-Z0-9_-]{12,80}$/.test(id) ? 'sample:' + id : null;
}
function orderRow(scope: string, o: Order) {
  return {
    scope,
    number: o.id,
    customer: o.customer,
    state: o.state,
    source: o.source,
    receivedAt: new Date(o.time),
    destination: customers[o.customer],
  };
}
function itemRows(scope: string, o: Order) {
  return o.lines.map(([product, quantity], line) => ({
    scope,
    number: o.id,
    line,
    quantity,
    product,
    priceCad: catalog[product][2],
  }));
}
async function initialize(tx: Tx, scope: string) {
  const db = seed();
  await tx.stock.createMany({
    data: db.stock.map((onHand, product) => ({ scope, product, sku: catalog[product][0], onHand })),
  });
  await tx.salesOrder.createMany({ data: db.orders.map((o) => orderRow(scope, o)) });
  await tx.salesItem.createMany({ data: db.orders.flatMap((o) => itemRows(scope, o)) });
  await tx.orderActivity.createMany({
    data: db.events.map((e) => ({
      scope,
      number: e.id,
      requestId: randomUUID(),
      fingerprint: 'seed',
      message: e.message,
      at: new Date(e.time),
    })),
  });
  await tx.orderWorkspace.update({ where: { id: scope }, data: { sequence: db.sequence } });
}
async function snapshot(tx: Tx, scope: string) {
  const workspace = await tx.orderWorkspace.findUniqueOrThrow({
    where: { id: scope },
    include: {
      inventory: { orderBy: { product: 'asc' } },
      orders: { orderBy: { number: 'desc' }, include: { items: { orderBy: { line: 'asc' } } } },
      activity: { orderBy: { at: 'desc' }, take: 300 },
      runs: { orderBy: { createdAt: 'desc' }, take: 100 },
    },
  });
  const data: Data = {
    sequence: workspace.sequence,
    stock: workspace.inventory.map((i) => i.onHand),
    orders: workspace.orders.map((o) => ({
      id: o.number,
      state: o.state as Order['state'],
      source: o.source,
      time: o.receivedAt.getTime(),
      customer: o.customer,
      lines: o.items.map((i) => [i.product, i.quantity] as Line),
    })),
    events: workspace.activity.map((e) => ({ time: e.at.getTime(), id: e.number, message: e.message })),
  };
  return { ...data, runs: workspace.runs.map(({ scope: _, ...rest }) => rest) };
}

router.all('/', async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return res.sendStatus(405);
  const scope = scopeFor(req);
  if (!scope) return res.status(400).json({ error: 'A browser session is required for sample orders.' });
  const parsed = req.method === 'POST' ? command.safeParse(req.body) : null;
  if (parsed && !parsed.success)
    return res.status(400).json({ error: 'Check order details, products and quantities.' });
  const input = parsed?.data;
  const apiKey = !isDemoModeEnabled() ? process.env.OPENAI_API_KEY : undefined;
  if (input?.type === 'extract' && input.mode === 'model' && !apiKey)
    return res.status(403).json({ error: 'Live extraction is disabled.' });
  try {
    const fingerprint = createHash('sha256')
      .update(JSON.stringify(input || {}))
      .digest('hex');
    // Inference never holds a database lock. Replays of completed requests reuse the stored result.
    const runId =
      input?.type === 'extract'
        ? createHash('sha256')
            .update(scope + '|' + input.key)
            .digest('hex')
        : undefined;
    const prior =
      input &&
      (await prisma.orderActivity.findUnique({ where: { scope_requestId: { scope, requestId: input.key } } }));
    const draft = input?.type === 'extract' && !prior ? await extractEmail(input.text, input.mode, apiKey) : null;
    const result = await prisma.$transaction(async (tx) => {
      // Serialize stock checks and writes only within this training workspace.
      const created =
        await tx.$executeRaw`INSERT INTO "OrderWorkspace" ("id","sequence") VALUES (${scope},0) ON CONFLICT DO NOTHING`;
      await tx.$queryRaw`SELECT id FROM "OrderWorkspace" WHERE id=${scope} FOR UPDATE`;
      if (created) await initialize(tx, scope);
      const data = await snapshot(tx, scope);
      if (!input) return data;
      const replay = await tx.orderActivity.findUnique({
        where: { scope_requestId: { scope, requestId: input.key } },
      });
      if (replay) {
        if (replay.fingerprint !== fingerprint)
          throw new Conflict('That request was already used for a different action.');
        return { ...data, affectedOrder: replay.number };
      }
      const before = [...data.stock];
      if (input.type === 'extract' && draft) {
        await tx.extraction.create({ data: { id: runId!, scope, text: input.text, ...draft } });
        data.events.unshift({ id: null, time: Date.now(), message: draft.engine + ' • email ready for review' });
      } else if (input.type === 'receive' || input.type === 'approve') {
        const o = receive(data, input.customer, input.lines, input.type === 'approve' ? 'Email' : 'Manual');
        if (input.type === 'approve') {
          const run = await tx.extraction.findFirst({ where: { scope, id: input.run, orderNumber: null } });
          if (!run) throw new Conflict('This draft is unavailable or has already been approved.');
          const corrected = run.customer !== o.customer || JSON.stringify(run.lines) !== JSON.stringify(o.lines);
          await tx.extraction.update({ where: { id: run.id }, data: { orderNumber: o.id, corrected } });
          data.events[0].message = corrected ? 'Email approved with corrections' : 'Email approved';
        }
        await tx.salesOrder.create({ data: orderRow(scope, o) });
        await tx.salesItem.createMany({ data: itemRows(scope, o) });
        await tx.orderWorkspace.update({ where: { id: scope }, data: { sequence: o.id } });
      } else if (input.type === 'restock') {
        restock(data, input.product, input.qty);
      } else if (input.type === 'enter' || input.type === 'release') {
        const order = data.orders.find((o) => o.id === input.id);
        if (!order) throw new Conflict('Order not found in this workspace.');
        try {
          if (input.type === 'enter') enter(data, order);
          else release(data, order);
        } catch (e) {
          throw new Conflict((e as Error).message);
        }
        await tx.salesOrder.update({
          where: { scope_number: { scope, number: order.id } },
          data: { state: order.state },
        });
      } else throw new Conflict('Refresh and try again.');
      for (const [product, onHand] of data.stock.entries()) {
        if (before[product] !== onHand)
          await tx.stock.update({ where: { scope_product: { scope, product } }, data: { onHand } });
      }
      const event = data.events[0];
      await tx.orderActivity.create({
        data: {
          scope,
          requestId: input.key,
          fingerprint,
          number: event.id,
          message: event.message,
          at: new Date(event.time),
        },
      });
      return { ...(await snapshot(tx, scope)), affectedOrder: event.id };
    });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ...result, affectedRun: runId, sample: isDemoModeEnabled(), modelEnabled: !!apiKey });
  } catch (err) {
    if (err instanceof Conflict) return res.status(409).json({ error: err.message });
    console.error(
      'Order operation failed',
      err instanceof Prisma.PrismaClientKnownRequestError ? err.code : 'unexpected'
    );
    return res.status(500).json({ error: 'Could not confirm the order operation. Refresh before retrying.' });
  }
});
export default router;
