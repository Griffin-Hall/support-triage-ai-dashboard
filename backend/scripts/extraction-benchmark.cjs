// Scores the local parser, Codex, and Codex with the local cross-check on the fictional cases in
// src/extractionCases.ts. Build the backend first. Codex answers are cached in
// benchmark/extraction-results.json and reused while the text and prompt version match.
// --offline: never call Codex; fail if a cached answer is missing.
const { writeFileSync, readFileSync, existsSync, mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { extractionCases } = require('../dist/extractionCases');
const { parseEmail } = require('../dist/localParser');
const { catalog, customers } = require('../dist/orderDomain');
const { version } = require('../dist/studio');

const offline = process.argv.includes('--offline');
const outDir = resolve(__dirname, '../benchmark');
const resultsFile = resolve(outDir, 'extraction-results.json');
const reportFile = resolve(__dirname, '../../docs/extraction-benchmark.md');

const itemKey = (items) => {
  const sums = {};
  for (const [sku, qty] of items) sums[sku] = (sums[sku] || 0) + qty;
  return JSON.stringify(Object.entries(sums).sort());
};
function local(text) {
  const d = parseEmail(text);
  return {
    kind: 'order',
    company: d.customer === null ? '' : customers[d.customer][0],
    items: d.lines.map(([p, q]) => [catalog[p][0], q]),
    addressChange: d.warnings.some((w) => w.includes('destination')),
    warnings: d.warnings,
  };
}
const fromAnswer = (a) => ({
  kind: a.kind,
  company: a.company,
  items: a.items.map((i) => [i.sku, i.quantity]),
  addressChange: a.addressChange,
});
function score(c, r) {
  const e = c.expect;
  const fields = {
    kind: e.kinds.includes(r.kind),
    company: r.company === e.company,
    items: itemKey(r.items) === itemKey(e.items),
    address: r.addressChange === e.addressChange,
  };
  return { ...fields, correct: Object.values(fields).every(Boolean) };
}
// "Auto" means nothing in the result asks a reviewer to look closer. A person still approves every order.
const proceeds = (r) => r.kind === 'order' && r.company !== '' && r.items.length > 0 && !r.addressChange;

(async () => {
  const cache = existsSync(resultsFile) ? JSON.parse(readFileSync(resultsFile, 'utf8')).codex || {} : {};
  const codex = {};
  const runCodex = offline ? null : require('../dist/codexStudio').runCodex;
  for (const c of extractionCases) {
    const old = cache[c.id];
    if (old && old.text === c.text && old.version === version) codex[c.id] = old;
    else if (offline) throw Error('No cached Codex answer for ' + c.id + '. Run without --offline.');
    else {
      try {
        const cap = await runCodex(c.text);
        codex[c.id] = { text: c.text, version, answer: cap.answer, ms: cap.ms, input: cap.input, output: cap.output };
      } catch (err) {
        codex[c.id] = { text: c.text, version, error: err.message };
      }
      console.log(c.id, codex[c.id].error || codex[c.id].ms + 'ms');
    }
  }

  const rows = extractionCases.map((c) => {
    const l = local(c.text);
    const cap = codex[c.id];
    const x = cap.answer ? fromAnswer(cap.answer) : null;
    const ls = score(c, l);
    const xs = x ? score(c, x) : { correct: false, kind: false, company: false, items: false, address: false };
    const localAuto = proceeds(l) && l.warnings.length === 0;
    const codexAuto = !!x && proceeds(x);
    // The cross-check flags any disagreement on account or items, like the order desk's model path.
    const agree = !!x && x.company === l.company && itemKey(x.items) === itemKey(l.items);
    const comboAuto = codexAuto && agree;
    return { c, l, x, ls, xs, localAuto, codexAuto, comboAuto, failed: !!cap.error };
  });

  const n = rows.length;
  const count = (f) => rows.filter(f).length;
  const summary = {
    cases: n,
    promptVersion: version,
    local: {
      correct: count((r) => r.ls.correct),
      items: count((r) => r.ls.items),
      silentErrors: count((r) => r.localAuto && !r.ls.correct),
      flagged: count((r) => !r.localAuto),
    },
    codex: {
      correct: count((r) => r.xs.correct),
      items: count((r) => r.xs.items),
      silentErrors: count((r) => r.codexAuto && !r.xs.correct),
      flagged: count((r) => !r.codexAuto),
      failed: count((r) => r.failed),
    },
    codexWithCrossCheck: {
      correct: count((r) => r.xs.correct),
      silentErrors: count((r) => r.comboAuto && !r.xs.correct),
      flagged: count((r) => !r.comboAuto),
    },
  };
  const groups = [...new Set(rows.map((r) => r.c.group))].map((g) => {
    const rs = rows.filter((r) => r.c.group === g);
    return { group: g, cases: rs.length, local: rs.filter((r) => r.ls.correct).length, codex: rs.filter((r) => r.xs.correct).length };
  });

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resultsFile, JSON.stringify({ summary, groups, codex }, null, 2) + '\n');
  // Compact copy for the public demo's case study.
  const injection = rows.filter((r) => r.c.group === 'prompt injection');
  writeFileSync(
    resolve(__dirname, '../../frontend/src/studio/extraction.json'),
    JSON.stringify(
      {
        summary,
        groups,
        injection: { cases: injection.length, codex: injection.filter((r) => r.xs.correct).length },
        codexMisses: rows
          .filter((r) => !r.xs.correct)
          .map((r) => ({ id: r.c.id, group: r.c.group, text: r.c.text, expected: r.c.expect, codex: r.x, silent: r.comboAuto })),
      },
      null,
      2
    ) + '\n'
  );

  const pct = (k) => Math.round((100 * k) / n) + '%';
  const s = summary;
  const fmt = (r) => (r ? r.company || '(none)' : 'failed') + ' · ' + (r ? r.items.map(([k, q]) => q + '×' + k).join(', ') || '(no items)' : '');
  const misses = rows
    .filter((r) => !r.xs.correct || !r.ls.correct)
    .map(
      (r) =>
        `| ${r.c.id} | ${r.c.group} | ${r.ls.correct ? '✓' : '✗' + (r.localAuto ? ' **silent**' : ' flagged')} | ${
          r.xs.correct ? '✓' : '✗' + (r.comboAuto ? ' **silent**' : ' flagged')
        } | ${fmt(r.x)} |`
    );
  writeFileSync(
    reportFile,
    `# Extraction benchmark

Generated by \`node backend/scripts/extraction-benchmark.cjs\` on ${n} fictional, hand-labeled emails
(\`backend/src/extractionCases.ts\`). Prompt version \`${version}\`. A result is correct only when the
classification, account, every item quantity and the address-change flag all match the label.

A **silent error** is a wrong result with nothing in it asking for a closer look: a known account,
at least one item, no address change and, for the local parser, no warnings. With the cross-check,
any disagreement between Codex and the local parser on the account or items is also flagged.
A person approves every order either way, so a silent error relies on that person to notice.

| | Correct | Items right | Silent errors | Flagged for a closer look |
|---|---|---|---|---|
| Local parser | ${s.local.correct}/${n} (${pct(s.local.correct)}) | ${s.local.items}/${n} | ${s.local.silentErrors} | ${s.local.flagged}/${n} |
| Codex | ${s.codex.correct}/${n} (${pct(s.codex.correct)}) | ${s.codex.items}/${n} | ${s.codex.silentErrors} | ${s.codex.flagged}/${n} |
| Codex + local cross-check | ${s.codexWithCrossCheck.correct}/${n} (${pct(s.codexWithCrossCheck.correct)}) | ${s.codex.items}/${n} | ${s.codexWithCrossCheck.silentErrors} | ${s.codexWithCrossCheck.flagged}/${n} |
${s.codex.failed ? `\n${s.codex.failed} Codex run(s) failed and count as wrong.\n` : ''}
## By case type

| Type | Cases | Local | Codex |
|---|---|---|---|
${groups.map((g) => `| ${g.group} | ${g.cases} | ${g.local} | ${g.codex} |`).join('\n')}

## Cases either engine got wrong

| Case | Type | Local | Codex (+ cross-check) | Codex output |
|---|---|---|---|---|
${misses.join('\n')}

## Limits

The cases were written by the project author to cover known failure modes, so they are harder for
the local parser than typical traffic and are not a random sample. ${n} cases is small: treat
differences of one or two as noise. All messages are fictional.
`
  );
  console.log(JSON.stringify(summary, null, 2));
})().catch((err) => {
  console.error('Benchmark failed:', err.message);
  process.exitCode = 1;
});
