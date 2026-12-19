import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getThemePreference, getServerThemePreference, setThemePreference, subscribeThemePreference, themeIsDark } from '../src/native/themePreference.ts';
import { restorePreferences, createPreferenceWriter, defaultPreferences } from '../src/native/preferenceStore.ts';
test('the three Tip-Off appearances choose status bar and keyboard ink', () => {
  {
    assert.equal(themeIsDark('light'),false);
    assert.equal(themeIsDark('dark'),true);
    assert.equal(themeIsDark('tipoff-orange'),true);
  }
});
test('all theme subscribers update together and cleanup removes the listener', () => {
  setThemePreference('light'); const seen=[];
  const remove=subscribeThemePreference(()=>seen.push(getThemePreference()));
  setThemePreference('dark'); setThemePreference('dark'); setThemePreference('light');
  remove(); setThemePreference('dark');
  assert.deepEqual(seen,['dark','light']);
  assert.equal(getServerThemePreference(),'dark');
});
test('legacy and unsupported choices fall back to Tip-Off Dark', () => {
  assert.equal(restorePreferences('{}').theme,'dark');
  assert.equal(restorePreferences('{"theme":"dark"}').theme,'dark');
  assert.equal(restorePreferences('{"theme":"light"}').theme,'light');
  assert.equal(restorePreferences('{"theme":"tipoff-orange"}').theme,'tipoff-orange');
  assert.equal(restorePreferences('{"theme":"midnight"}').theme,'dark');
  assert.equal(restorePreferences('{"theme":"unknown"}').theme,'dark');
});
test('failed theme save cannot change a later unrelated persisted setting', async () => {
  let fail=true;
  const writer=createPreferenceWriter(defaultPreferences,async()=>{if(fail){fail=false;throw new Error('Storage unavailable');}});
  await assert.rejects(writer.update({theme:'light'}));
  const next=await writer.update({haptics:false});
  assert.equal(next.theme,'dark');
});

test('Light appearance persists without changing the app lock', async () => {
  let stored;
  const writer = createPreferenceWriter({...defaultPreferences,appLock:true}, async next => { stored=JSON.stringify(next); });
  await writer.update({theme:'light'});
  const restored=restorePreferences(stored);
  assert.equal(restored.theme,'light');
  assert.equal(restored.appLock,true);
  setThemePreference('light');
  assert.equal(getThemePreference(),'light');
  setThemePreference('dark');
});
