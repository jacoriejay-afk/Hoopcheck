import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

// Decision 18 (owner, Dec 10 2026): the canonical card radius is 16px on web,
// iOS and Android. The web value is decided by the CSS cascade in app/layout.tsx
// import order, so this test resolves the cascade exactly as the browser does:
// every imported stylesheet in order, last --hc-radius-card declaration wins,
// var() references resolved against the imported :root scale.
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const layout = read('../../../app/layout.tsx');

function declarations(css, name) {
  const out = [];
  const re = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;]+);', 'g');
  let match;
  while ((match = re.exec(css))) out.push(match[1].trim());
  return out;
}
function resolve(value, vars) {
  let resolved = value;
  for (let depth = 0; depth < 5; depth++) {
    const match = /^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)$/.exec(resolved);
    if (!match) break;
    resolved = (vars[match[1]] ?? match[2] ?? '').trim();
  }
  return resolved;
}
function cascade() {
  const files = [...layout.matchAll(/import\s+"\.\/([\w.-]+\.css)"/g)].map(match => match[1]);
  assert.ok(files.includes('hoopcheck-theme-tokens.css'), 'tokens stylesheet must be imported');
  assert.ok(files.includes('hoopcheck-visual-final.css'), 'visual-final stylesheet must be imported');
  const vars = {};
  let effective;
  for (const file of files) {
    const css = read(`../../../app/${file}`);
    for (const name of ['--radius-md', '--radius-lg']) {
      for (const value of declarations(css, name)) vars[name] = value;
    }
    for (const value of declarations(css, '--hc-radius-card')) effective = value;
  }
  return { effective, vars };
}

test('Decision 18: the effective web card radius resolves to the canonical 16px', () => {
  const { effective, vars } = cascade();
  assert.ok(effective, 'a --hc-radius-card declaration must exist in the cascade');
  assert.equal(resolve(effective, vars), '16px');
});

test('the canonical token carries the card radius and the 20px hero override does not return', () => {
  const tokens = read('../../../app/hoopcheck-theme-tokens.css');
  assert.ok(declarations(tokens, '--hc-radius-card').includes('var(--radius-md)'));
  assert.equal(declarations(tokens, '--radius-md').pop(), '16px');
  assert.equal(declarations(tokens, '--radius-lg').pop(), '20px');
  const visualFinal = read('../../../app/hoopcheck-visual-final.css');
  assert.ok(!visualFinal.includes('--hc-radius-card: var(--radius-lg'),
    'visual-final must not re-point the card token at the 20px hero radius');
});

test('Asphalt uses the approved 16pt radius without importing web CSS', () => {
  const mobileTheme = read('../src/theme.ts');
  assert.match(mobileTheme, /radius:\s*\{\s*control: 16, card: 16, hero: 16, pill: 999 \}/);
});
