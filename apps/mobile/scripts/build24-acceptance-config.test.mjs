import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const config = new URL('../app.config.js', import.meta.url);
const profile = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8')).build['build24-acceptance'];
const good = { HOOPCHECK_ACCEPTANCE_BUILD: '1', EXPO_PUBLIC_HOOPCHECK_API_URL: 'https://acceptance.example.test', HOOPCHECK_ACCEPTANCE_API_ORIGIN: 'https://acceptance.example.test', EXPO_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.co', HOOPCHECK_ACCEPTANCE_SUPABASE_ORIGIN: 'https://fixture.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture' };
function run(overrides = {}, base = good) {
  const env = { PATH: process.env.PATH, ...base, ...overrides };
  return spawnSync(process.execPath, ['-e', `require(${JSON.stringify(config.pathname)})({config:{plugins:[]}})`], { env, encoding: 'utf8' });
}
function fails(overrides, pattern) { const r = run(overrides); assert.equal(r.status, 1); assert.match(r.stderr, pattern); }
test('dedicated store profile and update channel', () => {assert.equal(profile.extends,'production');assert.equal(profile.environment,'preview');assert.equal(profile.distribution,'store');assert.equal(profile.channel,'build24-acceptance');assert.equal(profile.env.HOOPCHECK_ACCEPTANCE_BUILD,'1');});
test('explicit approved targets pass', () => assert.equal(run().status, 0));
test('ordinary build unchanged', () => assert.equal(run({}, {}).status, 0));
test('missing API cannot fall back', () => fails({EXPO_PUBLIC_HOOPCHECK_API_URL:''}, /Missing or invalid/));
test('public API refused even if configured', () => fails({EXPO_PUBLIC_HOOPCHECK_API_URL:'https://hoopcheck.online', HOOPCHECK_ACCEPTANCE_API_ORIGIN:'https://hoopcheck.online'}, /public HoopCheck API/));
test('API drift refused', () => fails({EXPO_PUBLIC_HOOPCHECK_API_URL:'https://other.example.test'}, /API target mismatch/));
test('database drift refused', () => fails({EXPO_PUBLIC_SUPABASE_URL:'https://other.supabase.co'}, /database target mismatch/));
test('non-origin or insecure URL rejected', () => {for(const value of ['http://acceptance.example.test','https://user:pass@acceptance.example.test','https://acceptance.example.test/api','https://acceptance.example.test?token=x','https://acceptance.example.test#x','https://acceptance.example.test:8443']) fails({EXPO_PUBLIC_HOOPCHECK_API_URL:value}, /Invalid HTTPS origin/);});
test('secret key refused', () => fails({EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_secret_fixture'}, /public Supabase key/));
test('legacy anon key scoped to intended project', () => {const jwt=claims=>'header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';assert.equal(run({EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:jwt({role:'anon',ref:'fixture'})}).status,0);fails({EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:jwt({role:'service_role',ref:'fixture'})},/public Supabase key/);fails({EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:jwt({role:'anon',ref:'other'})},/public Supabase key/);});
test('EAS profile activates guard even without marker', () => fails({HOOPCHECK_ACCEPTANCE_BUILD:'',EAS_BUILD_PROFILE:'build24-acceptance',EXPO_PUBLIC_HOOPCHECK_API_URL:''}, /Missing or invalid/));
