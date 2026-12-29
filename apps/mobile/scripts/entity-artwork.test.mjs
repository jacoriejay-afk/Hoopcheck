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
const require = createRequire(import.meta.url);
const exports = {};
const code = ts.transpileModule(readFileSync(new URL('../components/EntityArtwork.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const stubs = {
  "../src/native/reviewRawEffects": {nativeRawCapabilityAllowed: capability => (reviewMode?reviewRawEffects:ordinaryRawEffects).nativeRawCapabilityAllowed(capability)},
  'react-native': { ActivityIndicator: 'Spinner', View: 'View' },
  'expo-image': { Image: 'Image' },
  '../src/directoryArtworkCache': require('../src/directoryArtworkCache.ts'),
  './DirectoryIdentity': { DirectoryCrest: 'Crest' },
  '../src/theme': { useEntryTheme: () => ({ border: '#444', surface: '#171717', accent: '#ff8a5c', crest: { panel: '#111' } }) },
};
new Function('require', 'exports', code)(id => stubs[id] ?? require(id), exports);

test('stalled artwork falls back, a new URL retries, and loaded artwork keeps its image', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let tree;
  const props = { name: 'Club', kind: 'teams', logoUrl: 'https://media.test/one.png' };
  await act(async () => { tree = create(React.createElement(exports.EntityArtwork, props)); });
  assert.equal(tree.root.findAllByType('Spinner').length, 0);
  assert.equal(tree.root.findAllByType('Crest').length, 1);
  assert.equal(tree.root.findByType('Image').props.style.opacity, 0);
  await act(async () => t.mock.timers.tick(8000));
  assert.equal(tree.root.findAllByType('Crest').length, 1);
  assert.equal(tree.root.findAllByType('Image').length, 0);
  await act(async () => tree.update(React.createElement(exports.EntityArtwork, { ...props, logoUrl: 'https://media.test/two.png' })));
  assert.equal(tree.root.findAllByType('Image').length, 1);
  await act(async () => tree.root.findByType('Image').props.onLoad());
  await act(async () => t.mock.timers.tick(8000));
  assert.equal(tree.root.findAllByType('Spinner').length, 0);
  assert.equal(tree.root.findAllByType('Image').length, 1);
  assert.equal(tree.root.findAllByType('Crest').length, 0);
  assert.equal(tree.root.findByType('Image').props.style.opacity, 1);
  await act(async () => tree.unmount());
});

test("Review never mounts remote EntityArtwork artwork, even with isolated or production public/signed URLs", async()=>{
 reviewMode=true;
 try{
  for(const url of ["https://oibsppyngtbfaitlxlvl.supabase.co/storage/v1/object/public/profile-avatars/avatar.jpg","https://ucbdceaieyenljcwlhnj.supabase.co/storage/v1/object/public/club-logos/logo.png","https://fixture.test/image.png?token=fixture"]){
   let tree;
   await act(async()=>{tree=create(React.createElement(exports.EntityArtwork,{name:"Club",kind:"teams",logoUrl:url,publicDirectoryLogo:true}));});
   try{assert.equal(tree.root.findAllByType("Image").length,0);}
   finally{await act(async()=>tree.unmount());}
  }
 }finally{reviewMode=false;}
});
