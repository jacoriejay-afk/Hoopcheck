import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { searchDirectory, searchResultPath, cleanDirectorySearch } from '../src/native/directorySearch.ts';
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
