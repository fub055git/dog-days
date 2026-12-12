// Text must stay readable (WCAG AA, 4.5:1) in both the light and dark colours in style.css.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');

const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
const blocks = [...css.matchAll(/:root[^{]*\{([^}]*)\}/g)].map((m) => vars(m[1]));
const [light, darkAuto, darkForced] = blocks;

const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((t, c, i) => t + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const PAIRS = [['accent-ink', 'accent'], ['good', 'soft'], ['card', 'good'],
  ...['ink', 'muted', 'accent'].flatMap((t) => ['bg', 'card', 'soft'].map((b) => [t, b])),
  ...['good', 'warn', 'danger'].map((t) => [t, 'card']), ['warn', 'soft']];

test('the two dark blocks match', () => { assert.equal(blocks.length, 3); assert.deepEqual(darkAuto, darkForced); });
for (const [name, theme] of [['light', light], ['dark', { ...light, ...darkAuto }]]) {
  test(`${name} colours are readable`, () => {
    for (const [t, b] of PAIRS) assert.ok(ratio(theme[t], theme[b]) >= 4.5, `${t} on ${b}: ${ratio(theme[t], theme[b]).toFixed(2)}`);
  });
}
test('status chips are readable', () => {
  for (const [t, b] of [['#2a211b', 'lv3'], ['#2a211b', 'lv2'], ['#ffffff', 'lv4']]) assert.ok(ratio(t, light[b]) >= 4.5, `${t} on ${b}: ${ratio(t, light[b]).toFixed(2)}`);
});
