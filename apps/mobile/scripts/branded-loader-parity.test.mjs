import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
const native = readFileSync(new URL('../components/HoopCheckLoading.tsx', import.meta.url), 'utf8');
const web = readFileSync(new URL('../../../components/HoopLoading.tsx', import.meta.url), 'utf8');
test('native loader retains the website orbit, brand and indeterminate track structure', () => {
  assert.match(web, /hc-brand-loader__orbit/);
  assert.match(web, /hc-brand-loader__track/);
  assert.match(native, /<BrandLogo\s*\/>/);
  assert.match(native, /<BrandMark size=\{compact \? 17 : 23\}/);
  assert.match(native, /translateX: reduced \|\| !foreground \? \(t\.loading\.trackWidth - t\.loading\.trackThumb\) \/ 2 :/);
  assert.match(native, /accessibilityRole="progressbar"/);
  assert.match(native, /accessibilityState=\{\{ busy: true \}\}/);
  assert.doesNotMatch(native, /accessibilityValue=|setTimeout\(/);
});
test('native loader stops animation on background, reduce motion and unmount', () => {
  assert.match(native, /!reduced && foreground/);
  assert.match(native, /return \(\) => cancelAnimation\(phase\)/);
  assert.match(native, /const foreground = useAppForeground\(\)/);
  assert.match(readFileSync(new URL('../src/native/useActiveScreen.ts', import.meta.url), 'utf8'), /subscription\?\.remove\(\)/);
});
