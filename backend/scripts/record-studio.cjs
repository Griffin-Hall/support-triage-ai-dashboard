// The capture set accepts only the checked-in fictional examples.
const { writeFileSync, readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { examples, version, validateAnswer } = require('../dist/studio');
const { runCodex } = require('../dist/codexStudio');
const { evaluateRules } = require('../dist/evaluation');
const file = resolve(__dirname, '../../frontend/src/studio/recordings.json');
(async () => {
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const captures = {};
  for (const e of examples.filter((e) => e.id !== 'outage')) {
    const old = previous[e.id];
    const c = old?.text === e.body && old.version === version ? old : await runCodex(e.body);
    validateAnswer(c.answer);
    captures[e.id] = c;
    console.log(e.id, c.answer.kind, c.answer.items.length, c.ms + 'ms');
  }
  const { matches, modelMatches, total, urgent, detected, errors } = evaluateRules();
  writeFileSync(file, JSON.stringify(captures, null, 2) + '\n');
  writeFileSync(
    resolve(__dirname, '../../frontend/src/studio/benchmark.json'),
    JSON.stringify({ matches, modelMatches, total, urgent, detected, errors }, null, 2) + '\n'
  );
})().catch(() => {
  console.error('Recording failed. Check Codex sign-in and CLI support. The existing set was preserved.');
  process.exitCode = 1;
});
