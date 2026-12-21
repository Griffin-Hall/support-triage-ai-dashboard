import { copyFileSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dir = 'studio/dist';
const html = join(dir, 'index.html');
const policy =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
writeFileSync(
  html,
  readFileSync(html, 'utf8').replace(
    '<head>',
    '<head>\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '"/>'
  )
);
copyFileSync('studio/live.mp4', join(dir, 'live.mp4'));
const assets = readdirSync(join(dir, 'assets'));
assert.deepEqual(readdirSync(dir).sort(), ['assets', 'index.html', 'live.mp4']);
assert.equal(assets.filter((x) => x.endsWith('.js')).length, 1);
for (const file of assets) {
  assert.match(file, /^[\w-]+\.(?:js|css|woff2)$/);
  if (file.endsWith('.woff2')) continue;
  const content = readFileSync(join(dir, 'assets', file), 'utf8');
  assert.doesNotMatch(
    content,
    /__studio|X-Triage-Client|localhost|127\.0\.0\.1|api\.openai|\/api\/|VITE_API|postgresql:\/\//i
  );
}
console.log('Verified replay-only artifact with outbound connections disabled.');
