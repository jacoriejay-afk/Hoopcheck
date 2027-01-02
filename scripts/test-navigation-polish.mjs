import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

// Exercise the actual component callback bodies in isolation, without loading Expo or React.
const native = readFileSync(new URL('../apps/mobile/components/TabBar.tsx', import.meta.url), 'utf8');
const web = readFileSync(new URL('../components/PageTransition.tsx', import.meta.url), 'utf8');
const selectBody = native.match(/function navigateDock\(target:string, action:\(\)=>void\) \{([\s\S]*?)\n  \}/)?.[1];
const clockBody = native.match(/function dockNavigationTime\(\) \{([\s\S]*?)\n\}/)?.[1];
const transitionBody = web.match(/useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[pathname\]\);/)?.[1];
assert.ok(selectBody && clockBody && transitionBody, 'Component callback source must be present');
function nativeFixture(withPerformance = true) {
  let now = 1000, fail = false;
  const calls = [], taps = [], pending = { current: null };
  const context = { path: '/dashboard', pendingDockNavigation:pending, ...(withPerformance ? { performance: { now: () => now } } : {}), Date: { now: () => now }, haptic: x => taps.push(x), router: { navigate(route) { if (fail) throw Error('navigation failed'); calls.push(route); } } };
  const navigate = vm.runInNewContext(`(() => { function dockNavigationTime() {${clockBody}}; return (target, action) => {${selectBody}}; })()`, context);
  const select = route => {
    if (route === context.path) return;
    navigate(route, () => context.router.navigate(route));
  };
  return { select, calls, taps, pending, setTime: x => { now = x; }, setFail: x => { fail = x; } };
}
test('current destination is a no-op', () => { const f = nativeFixture(); f.select('/dashboard'); assert.equal(f.calls.length, 0); });
test('duplicate taps are suppressed', () => { const f = nativeFixture(); f.select('/feed'); f.setTime(1100); f.select('/feed'); assert.equal(f.calls.length, 1); assert.equal(f.taps.length, 1); });
test('stalled destination is retryable at 750 ms', () => { const f = nativeFixture(); f.select('/feed'); f.setTime(1750); f.select('/feed'); assert.deepEqual(f.calls, ['/feed','/feed']); });
test('a different destination remains responsive', () => { const f = nativeFixture(); f.select('/feed'); f.select('/search'); assert.deepEqual(f.calls, ['/feed','/search']); });
test('synchronous navigation error clears pending state', () => { const f = nativeFixture(); f.setFail(true); assert.throws(() => f.select('/feed'), /navigation failed/); assert.equal(f.pending.current, null); f.setFail(false); f.select('/feed'); assert.deepEqual(f.calls,['/feed']); });
test('missing performance clock uses bounded Date.now fallback', () => { const f = nativeFixture(false); f.select('/feed'); f.setTime(1100); f.select('/feed'); assert.equal(f.calls.length, 1); f.setTime(1750); f.select('/feed'); assert.equal(f.calls.length, 2); });
test('wall clock rollback cannot permanently block navigation', () => { const f = nativeFixture(false); f.select('/feed'); f.setTime(900); f.select('/feed'); assert.equal(f.calls.length, 2); });
test('tab presses use the navigation guard and reset it when the path changes', () => {
  assert.match(native,/useLayoutEffect\(\(\)=>\{pendingDockNavigation\.current=null;\},\[path\]\)/);
  assert.match(native,/navigateDock\(mainDockRoutes\[item.id\],\(\)=>router.navigate\(mainDockRoutes\[item.id\]\)\)/);
  assert.match(native,/navigateDock\("\/membership",\(\)=>router.push\("\/membership"\)\)/);
});
function transition({node = null, reduced = false, previous = '/old'} = {}) {
  const previousPath = {current: previous};
  const cleanup = vm.runInNewContext(`(() => {${transitionBody}})()`, {pathname:'/new', previousPath, frame:{current:node}, document:{visibilityState:'visible'}, window:{matchMedia:()=>({matches:reduced})}});
  return {cleanup,previousPath};
}
test('unsupported Web Animations API is safe', () => { assert.equal(transition({node:{}}).cleanup, undefined); });
test('missing animation node is safe', () => { assert.equal(transition().cleanup, undefined); });
test('reduced motion skips animations', () => { transition({reduced:true,node:{animate(){assert.fail('should not animate');}}}); });
test('unchanged path skips animations', () => { transition({previous:'/new',node:{animate(){assert.fail('should not animate');}}}); });
test('supported transition animates and cancels on cleanup', () => { let calls=0,cancelled=0; const {cleanup,previousPath}=transition({node:{animate(){calls++;return {cancel(){cancelled++;}};}}}); assert.equal(calls,1); assert.equal(previousPath.current,'/new'); cleanup(); assert.equal(cancelled,1); });
