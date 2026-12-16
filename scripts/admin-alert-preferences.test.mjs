import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdminAlertFilter, matchesAdminAlertPreference } from '../lib/admin-ops/alert-preferences.ts';
test('only supported filters are accepted',()=>{
 for(const v of ['all','urgent','security','billing']) assert.equal(parseAdminAlertFilter(v),v);
 for(const v of [null,'','ALL','admin',{},['urgent']]) assert.equal(parseAdminAlertFilter(v),null);
});
test('urgent alerts are always visible, regardless of selected category',()=>{
 for(const filter of ['all','urgent','security','billing']) assert.equal(matchesAdminAlertPreference({priority:'urgent',category:'technical'},filter),true);
});
test('high priority rows honor category and urgent-only preferences',()=>{
 assert.equal(matchesAdminAlertPreference({priority:'high',category:'billing'},'billing'),true);
 assert.equal(matchesAdminAlertPreference({priority:'high',category:'billing'},'security'),false);
 assert.equal(matchesAdminAlertPreference({priority:'high',category:'billing'},'urgent'),false);
 assert.equal(matchesAdminAlertPreference({priority:'high',category:'technical'},'all'),true);
 assert.equal(matchesAdminAlertPreference({priority:'normal',category:'security'},'all'),false);
});
