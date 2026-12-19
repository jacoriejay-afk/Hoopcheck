import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { act, create } from 'react-test-renderer';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync(new URL('../src/native/network.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
function setup() {
  const exports = {}, state = { owner: 'a', token: 'token-a', offline: false, writes: [], listener: null, appState: null, refreshes: 0 };
  const stubs = {
    'react-native': { Platform: { OS: 'ios' }, AppState: { currentState: 'active', addEventListener: (_, listener) => {
      state.appState = listener;
      return { remove() { state.appState = null; } };
    } } },
    './directoryPerformance': { resetDirectoryPerformance() {} },
    './telemetry': { traceFlow: (_, run) => run() },
    './readDeadline': { readWithDeadline: async run => run() },
    '@react-native-community/netinfo': { addEventListener: listener => { state.listener = listener; return () => { state.listener = null; }; }, fetch: async () => { state.networkStarts = (state.networkStarts ?? 0) + 1; await state.pendingNetwork; return { isConnected: !state.offline }; }, refresh: async () => { state.refreshes++; state.listener({ isConnected: !state.offline }); } },
    '../lib/supabase': { supabase: { auth: {
      getSession: async () => { const session = state.owner ? { user: { id: state.owner }, access_token: state.token } : null; await state.pendingIdentity; return { data: { session }, error: null }; },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    } } },
    './cache': { clearLegacyPlayerDirectoryCache: async () => {}, clearPublicCache: async () => {}, readCache: async () => ({ savedAt: 1, data: ['old'] }), writeCache: async (...args) => { state.writes.push(args); await state.pendingWrite; } },
  };
  new Function('require','exports',code)(id => stubs[id] ?? require(id), exports);
  return { state, ...exports };
}
test('unchanged network state does not trigger context consumers again', async () => {
  const { state, NetworkProvider, useNetwork } = setup();
  const renders = [];
  function Consumer() { renders.push(useNetwork()); return null; }
  let tree;
  await act(async () => { tree = create(React.createElement(NetworkProvider, null, React.createElement(Consumer))); });
  try {
    await act(async () => state.listener({ isConnected: true }));
    assert.equal(renders.length, 1);
    await act(async () => state.listener({ isConnected: false }));
    assert.equal(renders.length, 2);
    await act(async () => state.listener({ isConnected: false }));
    assert.equal(renders.length, 2);
    await act(async () => state.listener({ isConnected: true }));
    assert.deepEqual(renders.at(-1), { offline: false, revision: 1, directoryRevision:0 });
  } finally { await act(async () => tree.unmount()); }
});
test('cache reader rejects a network response after an account switch and retains normal success', async () => {
  const { state, useCachedRead } = setup();
  let reader, tree;
  function Consumer() { reader = useCachedRead(); return null; }
  await act(async () => { tree = create(React.createElement(Consumer)); });
  try {
    let result;
    await act(async () => { result = await reader.read('teams:page', async () => {
      state.owner = 'b'; return { data: ['old'], error: null };
    }); });
    assert.equal(result.data, null);
    assert.match(result.error.message, /Account changed/);
    assert.equal(state.writes.length, 0);
    await act(async () => { result = await reader.read('teams:page', async () => ({ data: ['current'], error: null })); });
    assert.deepEqual(result.data, ['current']);
    assert.deepEqual(state.writes, [['b:teams:page', ['current']]]);
  } finally { await act(async () => tree.unmount()); }
});

test('public cache rejects a same-owner replacement token before publishing or writing', async () => {
 const {state,useCachedRead}=setup();let reader,tree;
 function Consumer(){reader=useCachedRead();return null;}
 await act(async()=>{tree=create(React.createElement(Consumer));});
 try{
  let result;
  await act(async()=>{result=await reader.read('teams:page',async()=>{state.token='new-token';return {data:['stale'],error:null};});});
  assert.equal(result.data,null);assert.match(result.error.message,/Account changed/);assert.equal(state.writes.length,0);
 }finally{await act(async()=>tree.unmount());}
});

test('fresh directory data returns even while optional public-cache storage is pending', async () => {
  const { state, useCachedRead } = setup();
  let reader, tree;
  function Consumer() { reader = useCachedRead(); return null; }
  await act(async () => { tree = create(React.createElement(Consumer)); });
  let finishStorage;
  state.pendingWrite = new Promise(resolve => { finishStorage = resolve; });
  const fresh = { data: ['fresh'], error: null };
  let pendingRead;
  try {
    await act(async () => {
      pendingRead = reader.read('teams:page', async () => fresh);
      const result = await Promise.race([pendingRead, new Promise(resolve => setImmediate(() => resolve('still waiting')))]);
      assert.deepEqual(result, fresh);
    });
    assert.deepEqual(state.writes, [['a:teams:page', ['fresh']]]);
  } finally {
    finishStorage();
    await act(async () => { await pendingRead; tree.unmount(); });
  }
});

test('iOS resumes after a background network change without refreshing for a transient interruption', async () => {
  const { state, NetworkProvider, useNetwork } = setup();
  let snapshot, tree;
  function Consumer() { snapshot = useNetwork(); return null; }
  await act(async () => { tree = create(React.createElement(NetworkProvider, null, React.createElement(Consumer))); });
  try {
    await act(async () => state.listener({ isConnected: false }));
    assert.equal(snapshot.offline, true);
    await act(async () => { state.appState('inactive'); state.appState('active'); });
    assert.equal(state.refreshes, 0);
    await act(async () => {
      state.appState('background');
      state.offline = false;
      state.appState('inactive');
      state.appState('active');
      state.appState('active');
    });
    assert.equal(state.refreshes, 1);
    assert.equal(snapshot.offline, false);
    assert.equal(snapshot.revision, 1);
  } finally { await act(async () => tree.unmount()); }
});

test('public reachability overlaps secure storage without starting data before owner recheck', async () => {
  const {state,useCachedRead}=setup();
  let reader,tree,releaseIdentity,releaseNetwork,started=0,work;
  state.pendingIdentity=new Promise(resolve=>{releaseIdentity=resolve;});
  state.pendingNetwork=new Promise(resolve=>{releaseNetwork=resolve;});
  function Consumer(){reader=useCachedRead();return null;}
  await act(async()=>{tree=create(React.createElement(Consumer));});
  try {
    work=reader.read('teams:page',async()=>{started++;return {data:['new'],error:null};});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(state.networkStarts,1);
    assert.equal(started,0);
    state.owner='b';releaseIdentity();releaseNetwork();
    const result=await work;
    assert.match(result.error.message,/Account changed/);
    assert.equal(started,0);
    assert.equal(state.writes.length,0);
  } finally {releaseIdentity();releaseNetwork();await act(async()=>{await work;tree.unmount();});}
});
