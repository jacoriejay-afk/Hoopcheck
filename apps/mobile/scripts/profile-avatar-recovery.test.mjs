import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { act, create } from 'react-test-renderer';

import { ordinaryRawEffects, rawEffectsFor } from "./review-raw-effects-fixture.mjs";
let reviewMode=false;
const reviewRawEffects=rawEffectsFor(Object.freeze({mode:"apple-review",review:Object.freeze({})}));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url), exports = {};
const code = ts.transpileModule(readFileSync(new URL('../components/ProfileAvatar.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const stubs = {
  "../src/native/reviewRawEffects": {nativeRawCapabilityAllowed: capability => (reviewMode?reviewRawEffects:ordinaryRawEffects).nativeRawCapabilityAllowed(capability)},
  'react-native': { Text: 'Text', View: 'View' },
  'expo-image': { Image: 'Image' },
  '../src/motion/Provider': { useMotionSetting: () => true },
  '../src/native/avatarCachePolicy': require('../src/native/avatarCachePolicy.ts'),
  '../src/theme': { useEntryTheme: () => ({ chip: '#111', onChip: '#fff' }) },
  '../src/native/playerProfiles': { safeAvatar: url => url?.startsWith('https://') ? url : null },
};
new Function('require', 'exports', code)(id => stubs[id] ?? require(id), exports);
const avatar = props => React.createElement(exports.ProfileAvatar, props);
const props = { name: '  Élodie', url: 'https://fixture.test/a.jpg' };

test('profile avatar has immediate accessible fallback and bounds a stalled request', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let tree;
  await act(async () => { tree = create(avatar(props)); });
  try {
    assert.equal(tree.root.findByType('Text').props.children, 'É');
    assert.equal(tree.root.findByType('Image').props.accessibilityElementsHidden, true);
    assert.equal(tree.root.findByType('Image').props.cachePolicy, 'none');
    assert.equal(tree.root.findByType('Image').props.recyclingKey, props.url);
    assert.equal(tree.root.findByType('Image').props.transition, 0);
    const staleLoad = tree.root.findByType('Image').props.onLoad;
    await act(async () => t.mock.timers.tick(8000));
    assert.equal(tree.root.findAllByType('Image').length, 0);
    await act(async () => staleLoad());
    assert.equal(tree.root.findAllByType('Image').length, 0);
    await act(async () => tree.update(avatar({ ...props, url: 'https://fixture.test/b.jpg' })));
    assert.equal(tree.root.findByType('Image').props.style.opacity, 0);
    await act(async () => tree.root.findByType('Image').props.onLoad());
    await act(async () => t.mock.timers.tick(8000));
    assert.equal(tree.root.findByType('Image').props.style.opacity, 1);
    assert.equal(tree.root.findByType('Image').props.accessibilityElementsHidden, false);
    assert.equal(tree.root.findAllByType('Text').length, 0);
    await act(async () => tree.update(avatar({ ...props, url: 'https://fixture.test/c.jpg' })));
    assert.equal(tree.root.findByType('Image').props.style.opacity, 0);
    await act(async () => tree.root.findByType('Image').props.onError());
    assert.equal(tree.root.findAllByType('Image').length, 0);
  } finally { await act(async () => tree.unmount()); }
});

test('missing avatar fallback preserves Unicode code points and normalized accents', async () => {
  for (const [name, initial] of [['  E\u0301lodie', 'É'], ['𐐨name', '𐐀'], ['李明', '李'], ['   ', 'P']]) {
    let tree;
    await act(async () => { tree = create(avatar({ name, url: null })); });
    try {
      assert.equal(tree.root.findByType('Text').props.children, initial);
      assert.equal(tree.root.findAllByType('Image').length, 0);
    } finally { await act(async () => tree.unmount()); }
  }
});

test('only immutable configured-project public avatar URLs allow persistent cache', () => {
  const { avatarCachePolicy } = require('../src/native/avatarCachePolicy.ts');
  const project = 'https://fixture.supabase.co';
  const url = project + '/storage/v1/object/public/profile-avatars/11111111-1111-4111-8111-111111111111/avatar-1790000000000-ab12.jpg';
  assert.equal(avatarCachePolicy(url, project), 'memory-disk');
  for (const candidate of [url+'?token=opaque', url+'#fragment', url.replace('/public/', '/sign/'), url.replace('fixture', 'other'), url.replace('avatar-1790000000000-ab12', 'avatar'), url.replace('profile-avatars', 'profile-private-covers')]) {
    assert.equal(avatarCachePolicy(candidate, project), 'none');
  }
  assert.equal(avatarCachePolicy(url, undefined), 'none');
});

test('initial avatar warmup dedupes approved public objects and only samples the first four visible rows', () => {
  const { visibleAvatarPrefetchUrls } = require('../src/native/avatarCachePolicy.ts');
  const project='https://fixture.supabase.co';
  const url=project+'/storage/v1/object/public/profile-avatars/11111111-1111-4111-8111-111111111111/avatar-1790000000000-ab12.jpg';
  const second=url.replace('ab12','cd34');
  const row=(avatar_url,avatar_moderation_status="approved")=>({profiles:{avatar_url,avatar_moderation_status}});
  assert.deepEqual(visibleAvatarPrefetchUrls([row(url),row(url),row(second,"pending"),row(second+"?token=fixture"),row(second)],project),[url]);
  assert.deepEqual(visibleAvatarPrefetchUrls([row(url)],undefined),[]);
});

test("Review never mounts remote ProfileAvatar artwork, even with isolated or production public/signed URLs", async()=>{
 reviewMode=true;
 try{
  for(const url of ["https://oibsppyngtbfaitlxlvl.supabase.co/storage/v1/object/public/profile-avatars/avatar.jpg","https://ucbdceaieyenljcwlhnj.supabase.co/storage/v1/object/public/club-logos/logo.png","https://fixture.test/image.png?token=fixture"]){
   let tree;
   await act(async()=>{tree=create(React.createElement(exports.ProfileAvatar,{name:"Player",url}));});
   try{assert.equal(tree.root.findAllByType("Image").length,0);}
   finally{await act(async()=>tree.unmount());}
  }
 }finally{reviewMode=false;}
});

test("Feed cannot prefetch avatar bytes from Review before native image capability is separately approved",()=>{
 const source=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 assert.match(source,/const avatarWarmList=nativeRawCapabilityAllowed\("private-media"\) && lookaheadEligible/);
 assert.match(source,/if\(!nativeRawCapabilityAllowed\("private-media"\)\|\|avatarWarmList[\s\S]+?ExpoImage\.prefetch/);
 assert.equal(reviewRawEffects.nativeRawCapabilityAllowed("private-media"),false);
 assert.equal(ordinaryRawEffects.nativeRawCapabilityAllowed("private-media"),true);
});
