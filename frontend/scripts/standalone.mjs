// Package the verified static build as a portable interview demo.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = 'studio/dist';
const out = process.argv[2];
assert(out, 'Supply a new .html output filename');
const asset = (suffix, encoding) => {
  const files = readdirSync(join(root, 'assets')).filter((f) => f.endsWith(suffix));
  assert.equal(files.length, 1);
  return readFileSync(join(root, 'assets', files[0]), encoding);
};
const video = readFileSync(join(root, 'live.mp4'), 'base64');
const font = asset('.woff2', 'base64');
const css = asset('.css', 'utf8').replace(
  /url\([^)]*\.woff2[^)]*\)/g,
  () => 'url(data:font/woff2;base64,' + font + ')'
);
const js = asset('.js', 'utf8').replaceAll('./live.mp4', 'data:video/mp4;base64,' + video);
assert(js.includes('data:video/mp4;') && css.includes('data:font/woff2;'));
assert(!/<\/script/i.test(js) && !/<\/style/i.test(css));
const digest = (s) => "'sha256-" + createHash('sha256').update(s).digest('base64') + "'";
const base = readFileSync(join(root, 'index.html'), 'utf8');
assert(base.includes("connect-src 'none'"));
const html = base
  .replace("script-src 'self'", 'script-src ' + digest(js))
  .replace("style-src 'self'", 'style-src ' + digest(css))
  .replace("media-src 'self'", 'media-src data:')
  .replace("font-src 'self'", 'font-src data:')
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">' + js + '</script>')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>');
assert(!html.includes('./assets/'));
writeFileSync(out, html, { flag: 'wx' });
