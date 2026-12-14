import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { searchDirectory, searchResultPath, cleanDirectorySearch, readSearchCountries } from '../src/native/directorySearch.ts';
function fixture(request) {
  return createClient('https://sandbox.example', 'test-key', { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: request } });
}
test('global search preserves directory eligibility and emits only public fields', async () => {
  const requests = [];
  const groups = await searchDirectory(fixture(async (input, options) => {
    requests.push({ url: new URL(String(input)), method: options.method, body: options.body ? JSON.parse(options.body) : null });
    return Response.json([{ id: 'fixture', name: 'Fixture' }]);
  }), 'Olympia', true);
  assert.equal(groups.length, 6);
  assert.equal(requests.length, 6);
  for (const { url, method, body } of requests) {
    if (url.pathname.endsWith('/rpc/search_public_players_page')) {
      assert.equal(method, 'POST');
      assert.deepEqual(body, { p_query: 'Olympia', p_country: '', p_position: '', p_verified_only: false, p_limit: 7, p_offset: 0 });
      assert.equal(url.searchParams.has('select'), false);
    } else {
      assert.equal(method, 'GET'); assert.equal(url.searchParams.get('limit'), '7');
      assert.ok(!/email|birth|address|phone|salary/.test(url.searchParams.get('select')));
      assert.equal(url.searchParams.get('active'), 'eq.true');
      const mens = url.pathname === '/rest/v1/teams' || url.pathname === '/rest/v1/leagues';
      assert.equal(url.searchParams.get('basketball_type'), mens ? 'eq.mens' : null);
      assert.equal(url.searchParams.get('order'), 'name.asc,id.asc');
    }
  }
  assert.ok(requests.every(({ url }) => !url.pathname.endsWith('/profiles')));

});
test('one unavailable directory does not hide successful search results', async () => {
  const groups = await searchDirectory(fixture(async input => {
    const url = new URL(String(input));
    return url.pathname.endsWith('/womens_teams') ? new Response('{}', { status: 503 }) : Response.json([{ id: 'fixture', name: 'Fixture' }]);
  }), 'Test');
  assert.equal(groups.find(g => g.kind === 'women').failed, true);
  assert.deepEqual(groups.find(g => g.kind === 'women').rows, []);
  assert.equal(groups.find(g => g.kind === 'teams').rows.length, 1);
});
test('short or punctuation-only searches never query the database', async () => {
  let calls = 0;
  const client = fixture(async () => { calls++; return Response.json([]); });
  for (const input of ['', 'a', '(),.%']) assert.deepEqual(await searchDirectory(client, input), []);
  assert.equal(calls, 0);
  assert.equal(cleanDirectorySearch('a'.repeat(1000)).length, 100);
});
test('results navigate to canonical native routes and reject path injection', () => {
  assert.equal(searchResultPath('teams', 'fixture'), '/teams/fixture');
  assert.equal(searchResultPath('women', 'fixture'), '/womens/fixture');
  assert.equal(searchResultPath('womens-leagues', 'fixture'), '/womens/leagues/fixture');
  assert.equal(searchResultPath('players', 'fixture'), '/players/fixture');
  assert.equal(searchResultPath('coaches', 'fixture'), '/coaches/fixture');
  for (const value of ['../other', 'https://evil.example', 'fixture?x=1']) assert.equal(searchResultPath('teams', value), null);
});


test('player search fails closed until a verified non-fan viewer allows it', async () => {
  const requests = [];
  await searchDirectory(fixture(async input => { requests.push(new URL(String(input)).pathname); return Response.json([]); }), 'player');
  assert.equal(requests.length, 5); assert.ok(requests.every(path => !path.endsWith('/profiles')));
});
test('username search preserves underscores and strips the display @ prefix',async()=>{
 let body;
 await searchDirectory(fixture(async(input,options)=>{if(String(input).includes('/rpc/'))body=JSON.parse(options.body);return Response.json([]);}), '@Hooper_23',true);
 assert.equal(body.p_username,'hooper_23');
});

test('subsequent global search pages retain stable ordering, offset and role gates',async()=>{
 const requests=[];await searchDirectory(fixture(async(input,options)=>{requests.push({url:new URL(String(input)),body:options.body?JSON.parse(options.body):null});return Response.json([]);}), 'Olympia',true,{teams:6,players:12});
 const team=requests.find(r=>r.url.pathname.endsWith('/teams'));assert.equal(team.url.searchParams.get('offset'),'6');assert.equal(team.url.searchParams.get('limit'),'7');assert.equal(team.url.searchParams.get('order'),'name.asc,id.asc');
 assert.equal(requests.find(r=>r.body)?.body.p_offset,12);
});

test("explicit handles match exactly, invalid handles and ineligible player viewers never query players",async()=>{
 const requests=[];
 const client=fixture(async(input,options)=>{requests.push(new URL(String(input)).pathname);return Response.json([{id:'one',username:'hooper_23'},{id:'two',username:'hooper_234'}]);});
 const result=await searchDirectory(client,'@Hooper_23',true);
 assert.deepEqual(result.find(g=>g.kind==='players').rows.map(row=>row.id),['one']);
 assert.equal(requests.length,1);
 requests.length=0;
 await searchDirectory(client,'@bad!',true);
 await searchDirectory(client,'@Hooper_23',false);
 assert.deepEqual(requests,[]);
});
test("lookahead exposes a next page only when additional rows exist",async()=>{
 for(const n of [6,7]){
 const groups=await searchDirectory(fixture(async()=>Response.json(Array.from({length:n},(_,i)=>({id:'r'+i,name:'Fixture'})))),'Olympia',true);
 assert.ok(groups.every(g=>g.rows.length===6 && g.hasMore===(n===7)));
 }
});


test('country and verified-only filters reach every directory query (CF-8 SM-03/SM-04)', async () => {
  const requests = [];
  const groups = await searchDirectory(fixture(async (input, options) => {
    requests.push({ url: new URL(String(input)), body: options.body ? JSON.parse(options.body) : null });
    return Response.json([{ id: 'fixture', name: 'Fixture' }]);
  }), 'Olympia', true, {}, undefined, { country: 'Greece', verifiedOnly: true });
  assert.equal(groups.length, 6);
  const pageRpc = requests.find(r => r.url.pathname.endsWith('/rpc/search_public_players_page'));
  assert.deepEqual(pageRpc.body, { p_query: 'Olympia', p_country: 'Greece', p_position: '', p_verified_only: true, p_limit: 7, p_offset: 0 });
  const tables = requests.filter(r => !r.url.pathname.includes('/rpc/'));
  assert.equal(tables.length, 5);
  for (const { url } of tables) assert.equal(url.searchParams.get('country'), 'eq.Greece');
});
test('without filters, table queries carry no country parameter and RPC defaults hold', async () => {
  const requests = [];
  await searchDirectory(fixture(async (input, options) => { requests.push({ url: new URL(String(input)), body: options.body ? JSON.parse(options.body) : null }); return Response.json([]); }), 'Olympia', true);
  for (const { url } of requests.filter(r => !r.url.pathname.includes('/rpc/'))) assert.equal(url.searchParams.get('country'), null);
  const pageRpc = requests.find(r => r.url.pathname.endsWith('/rpc/search_public_players_page'));
  assert.equal(pageRpc.body.p_country, '');
  assert.equal(pageRpc.body.p_verified_only, false);
});
test('exact username search forwards the country filter and verified-only drops unverified matches', async () => {
  const bodies = [];
  const client = fixture(async (input, options) => { bodies.push(JSON.parse(options.body)); return Response.json([{ id: 'one', username: 'hooper_23', player_verified: false }]); });
  const unverified = await searchDirectory(client, '@Hooper_23', true, {}, undefined, { country: 'Spain', verifiedOnly: true });
  assert.equal(bodies[0].p_username, 'hooper_23');
  assert.equal(bodies[0].p_country, 'Spain');
  assert.deepEqual(unverified.find(g => g.kind === 'players').rows, []);
  const allowed = await searchDirectory(client, '@Hooper_23', true, {}, undefined, { country: 'Spain', verifiedOnly: false });
  assert.deepEqual(allowed.find(g => g.kind === 'players').rows.map(row => row.id), ['one']);
  await searchDirectory(client, '@Hooper_23', true);
  assert.equal(bodies.at(-1).p_country, null);
});
test('fan viewers never query player RPCs even when filters are set', async () => {
  const requests = [];
  await searchDirectory(fixture(async input => { requests.push(new URL(String(input)).pathname); return Response.json([]); }), 'Olympia', false, {}, undefined, { country: 'Greece', verifiedOnly: true });
  assert.equal(requests.length, 5);
  assert.ok(requests.every(path => !path.includes('search_public_players')));
});
test('country options come from the directory overview and fail closed', async () => {
  const client = fixture(async () => Response.json({ mens: 3, womens: 2, coaches: 1, leagues: 4, countries: [{ country: 'Spain', total: 3 }, { country: ' Greece ', total: 2 }, { country: 'Spain', total: 1 }, { country: '', total: 1 }] }));
  assert.deepEqual(await readSearchCountries(client), ['Greece', 'Spain']);
  const failing = fixture(async () => new Response('{}', { status: 503 }));
  assert.deepEqual(await readSearchCountries(failing), []);
});

test("selected directory search queries only that category and retains role boundaries",async()=>{
 const calls=[];
 const client=fixture(async input=>{calls.push(new URL(String(input)).pathname);return Response.json([]);});
 await searchDirectory(client,"Olympia",true,{},undefined,{},"womens-leagues");
 assert.deepEqual(calls,["/rest/v1/womens_leagues"]);
 calls.length=0;
 await searchDirectory(client,"Olympia",false,{},undefined,{},"players");
 assert.deepEqual(calls,[]);
});

test('HoopWorld country handoff excludes a country-name collision across both basketball directories',async()=>{
 const {worldRouteCountry}=await import('../src/native/hoopWorld.ts');
 const country=worldRouteCountry('Georgia','Georgia');
 const paths=[];
 const groups=await searchDirectory(fixture(async input=>{
  const url=new URL(String(input));
  assert.equal(url.searchParams.get('country'),'eq.Georgia');
  paths.push(url.pathname);
  return Response.json([{id:'local',name:'Local club',country:'Georgia'}]);
 }), 'Georgia',false,{},undefined,{country});
 assert.ok(paths.includes('/rest/v1/womens_teams'));
 assert.ok(paths.includes('/rest/v1/womens_leagues'));
 assert.ok(paths.includes('/rest/v1/teams'));
 assert.ok(paths.includes('/rest/v1/leagues'));
 assert.ok(!paths.some(path=>path.includes('search_public_players')));
 assert.equal(groups.find(group=>group.kind==='women').rows[0].country,'Georgia');
});
