import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRuntimeControls, runtimeUpdate } from '../lib/adminRuntimeControls.ts';
const sql = readFileSync(new URL('../supabase/candidates/admin_runtime_controls_review_only.sql', import.meta.url),'utf8');
test('runtime flag is strict, not truthiness',()=>{for(const x of [null,{}, {feed_publication_paused:'true',revision:0},{feed_publication_paused:true,revision:-1},{feed_publication_paused:true,revision:1.5}])assert.equal(parseRuntimeControls(x),null);});
test('pause and resume advance the revision without modifying other settings',()=>{for(const feed_publication_paused of [true,false])assert.deepEqual(runtimeUpdate({feed_publication_paused,fan_feed_publication_paused:false,revision:2}),{feed_publication_paused,fan_feed_publication_paused:false,revision:3});});
test('reject exhausted revision',()=>assert.throws(()=>runtimeUpdate({feed_publication_paused:true,fan_feed_publication_paused:false,revision:2147483647})));
test('SQL candidate defaults to existing behavior and only guards new publications',()=>{assert.match(sql,/feed_publication_paused boolean NOT NULL DEFAULT false/);assert.match(sql,/BEFORE INSERT ON public\.feed_posts/);assert.doesNotMatch(sql,/(?:DROP POLICY|ALTER TABLE public\.feed_posts|BEFORE UPDATE ON public\.feed_posts)/);});
test('SQL candidate uses owner MFA, audit, revision and serialization guards',()=>{for(const x of [/ENABLE ROW LEVEL SECURITY/,/auth\.jwt\(\)->>'aal' = 'aal2'/,/is_approved_claim_owner\(\)/,/NEW\.revision <> OLD\.revision \+ 1/,/INSERT INTO public\.hc_runtime_controls_audit/,/FOR SHARE/,/RAISE EXCEPTION 'New HoopFeed publications temporarily paused'/])assert.match(sql,x);});

test("FanFeed is an independently controlled insert guard",()=>{assert.deepEqual(runtimeUpdate({feed_publication_paused:false,fan_feed_publication_paused:true,revision:4}),{feed_publication_paused:false,fan_feed_publication_paused:true,revision:5});assert.match(sql,/BEFORE INSERT ON public\.fan_feed_posts/);assert.match(sql,/fan_feed_publication_paused boolean NOT NULL DEFAULT false/);assert.match(sql,/previous_fan_feed/);});
