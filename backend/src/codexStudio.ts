import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { catalog, customers, seed, reserved } from './orderDomain';
import { instruction, validateAnswer, version, type Capture } from './studio';

export function permit(ip?: string, host?: string, origin?: string, client?: string, content?: string) {
  return (
    ip === '127.0.0.1' &&
    /^127\.0\.0\.1:\d+$/.test(host || '') &&
    origin === 'http://' + host &&
    client === 'studio' &&
    content === 'application/json'
  );
}
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'company', 'items', 'urgency', 'addressChange', 'reply'],
  properties: {
    kind: { type: 'string', enum: ['order', 'report', 'support'] },
    company: { type: 'string', enum: ['', ...customers.map((c) => c[0])] },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['sku', 'quantity'],
        properties: {
          sku: { type: 'string', enum: catalog.map((c) => c[0]) },
          quantity: { type: 'integer' },
        },
      },
    },
    urgency: { type: 'string', enum: ['normal', 'urgent'] },
    addressChange: { type: 'boolean' },
    reply: { type: 'string' },
  },
};
export function readEvents(raw: string) {
  const events = raw
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const end = events[events.length - 1];
  if (
    end?.type !== 'turn.completed' ||
    events.some(
      (e) =>
        e.type === 'turn.failed' || e.item?.type === 'command_execution' || e.item?.type === 'mcp_tool_call'
    )
  )
    throw Error('Incomplete run');
  const message = events.filter((e) => e.type === 'item.completed' && e.item?.type === 'agent_message').pop();
  const number = (n: unknown) => (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null);
  return {
    answer: validateAnswer(JSON.parse(message.item.text)),
    input: number(end.usage?.input_tokens),
    output: number(end.usage?.output_tokens),
  };
}
export async function runCodex(text: string, signal?: AbortSignal): Promise<Capture> {
  if (!text.trim() || text.length > 2000) throw Error('Invalid input');
  const start = performance.now();
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8' };
  // Use the same restricted environment for both invocations. Decline API-key sessions.
  await new Promise<void>((resolve, reject) => {
    execFile(
      'codex',
      ['login', 'status'],
      { cwd: tmpdir(), timeout: 5000, signal, env },
      (err, out, diagnostics) => {
        if (!err && /logged in (using|with) chatgpt/i.test(out + diagnostics)) resolve();
        else reject(Error('ChatGPT sign-in required'));
      }
    );
  });
  const dir = await mkdtemp(join(tmpdir(), 'triage-intake-'));
  const path = join(dir, 'answer.json');
  try {
    await writeFile(path, JSON.stringify(schema), { mode: 0o600 });
    // Use the same initial balances as the browser. The operator desk has its own stock.
    const db = seed();
    const existing = db.orders.find((o) => o.customer === 5 && o.state === 'Entered');
    const prompt = [
      instruction,
      'Available stock [SKU, product, free units] ' +
        JSON.stringify(catalog.map(([sku, name], p) => [sku, name, db.stock[p] - reserved(db, p)])),
      ...(existing && /\bPO-4110\b/i.test(text) && /Forma Design/i.test(text)
        ? [
            'Forma Design PO-4110 is already recorded as order #' +
              existing.id +
              ' with 10 wireless headsets reserved.',
          ]
        : []),
      'Accounts ' + JSON.stringify(customers.map((c) => c[0])),
      'Message ' + JSON.stringify(text),
    ].join('\n');
    const raw = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        'codex',
        [
          'exec',
          '--ignore-user-config',
          '--ephemeral',
          '--skip-git-repo-check',
          '--sandbox',
          'read-only',
          '-c',
          'features.shell_tool=false',
          '-c',
          'web_search="disabled"',
          '--output-schema',
          path,
          '--json',
          '-',
        ],
        { cwd: dir, timeout: 75000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, signal, env },
        (err, stdout) => (err ? reject(Error('Codex unavailable')) : resolve(stdout))
      );
      child.stdin?.on('error', () => reject(Error('Input closed')));
      child.stdin?.end(prompt);
    });
    return {
      ...readEvents(raw),
      version,
      text,
      at: new Date().toISOString(),
      ms: Math.round(performance.now() - start),
    };
  } finally {
    await unlink(path).catch(() => {});
    await rmdir(dir).catch(() => {});
  }
}
