import assert from 'node:assert/strict';
import {readFileSync} from "node:fs";
import {test} from 'node:test';
import {setFeedCheckAlertConsent,notificationPath} from '../src/native/notifications.ts';
import {feedCheckAlertCopy} from '../../../lib/mobile-copy/feed-check-alert-copy.ts';
const uid='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
function fixture({response=true,switched=false,foreign=false}={}){
 const calls=[];let reads=0;
 const session=()=>({error:null,data:{session:{user:{id:(foreign||switched&&reads>2)?other:uid},access_token:'signed-fixture'}}});
 const db={
   auth:{getSession:async()=>{reads++;return session()},getUser:async token=>{assert.equal(token,'signed-fixture');return {data:{user:{id:foreign?other:uid}},error:null}}},
   rpc(name,args){calls.push({name,args});
    return {setHeader(header,value){calls.push({header,value});return this},abortSignal(signal){assert.equal(signal.aborted,false);return Promise.resolve({data:response,error:null})}}}
 };
 return {db,calls};
}
test('intentional Check opt-in and opt-out use only signed current-owner RPC',async()=>{
 for(const enabled of [true,false]){
   const {db,calls}=fixture({response:enabled});
   assert.equal(await setFeedCheckAlertConsent(db,uid,enabled,new AbortController().signal),enabled);
   assert.deepEqual(calls,[{name:'hoopfeed_check_alert_consent',args:{p_enabled:enabled}},{header:'Authorization',value:'Bearer signed-fixture'}]);
 }
});
test('foreign and changed account, or dark gate refusal, cannot show success',async()=>{
 let {db,calls}=fixture({foreign:true});await assert.rejects(setFeedCheckAlertConsent(db,uid,true,new AbortController().signal));assert.equal(calls.length,0);
 ({db}=fixture({switched:true}));await assert.rejects(setFeedCheckAlertConsent(db,uid,true,new AbortController().signal));
 ({db}=fixture({response:false}));await assert.rejects(setFeedCheckAlertConsent(db,uid,true,new AbortController().signal));
});
test('all supported locales render generic copy and existing owner post route',()=>{
 for(const language of ['en','es','fr','de','tr','pt','it','el','ar','ru','az','pl','zh','ja','sr','fi','he','lt','uk']){
  const copy=feedCheckAlertCopy(language);
  assert.equal(Object.keys(copy).length,7);
  assert.ok(Object.values(copy).every(s=>typeof s==='string'&&s.length));
 }
 assert.equal(notificationPath({target_type:'feed_post',target_id:uid}),'/feed?post='+uid);
 assert.equal(notificationPath({target_type:'feed_post',target_id:uid},'web'),'/feed#post-'+uid);
});

test('Check preference state resets with same owner-scoped private-alert cleanup',()=>{
 const web=readFileSync(new URL('../../../app/notifications/page.tsx',import.meta.url),'utf8');
 const native=readFileSync(new URL('../app/notifications.tsx',import.meta.url),'utf8');
 assert.match(web,/owner\.current=null;setPushPreference\(null\);setPushMessage\(""\);pushLock\.current=null;setPushBusy\(false\);locked\.current=false;setCheckPrefMessage\(null\)/);
 assert.match(native,/owner\.current = null;setTagAlert\(null\);setPushPreference\(null\);setPushMessage\(""\);pushLock\.current=null;setPushBusy\(false\); setRows\(\[\]\);setCheckPrefMessage\(null\)/);
 for(const screen of [web,native]){
  const update=screen.slice(screen.indexOf('async function updateCheckAlerts'));
  assert.match(update,/if\(rev!==generation\.current\|\|owner\.current!==uid/);
  assert.match(update,/if\(pushLock\.current===rev\)\{pushLock\.current=null;if\(rev===generation\.current\)/);
 }
});
