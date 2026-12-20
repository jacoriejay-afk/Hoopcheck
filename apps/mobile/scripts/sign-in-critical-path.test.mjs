import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRememberedEmailWrites} from "../src/native/rememberedEmailWrites.ts";
import {consumeSignupMembership,rememberSignupMembership} from "../src/native/signup-membership.ts";
import {consumeCareerSignup,rememberCareerSignup} from "../src/native/careerSignup.ts";

test("a later Forget cannot be overwritten by an earlier slow remembered-email write",async()=>{
 const queue=createRememberedEmailWrites(),items=new Map(),events=[];let finish;
 const store={getItem:async key=>items.get(key)??null,setItem:async(key,value)=>{events.push("started");await new Promise(resolve=>finish=resolve);items.set(key,value);events.push("saved");},removeItem:async key=>{items.delete(key);events.push("forgot");}};
 const remembering=queue.remember(store," PLAYER@Example.COM ");
 while(!finish)await Promise.resolve();
 const forgetting=queue.forget(store);
 assert.deepEqual(events,["started"]);
 finish();await remembering;await forgetting;
 assert.deepEqual(events,["started","saved","forgot"]);assert.equal(items.size,0);
});
test("failed preference persistence does not poison subsequent operations; only normalized email is stored",async()=>{
 const queue=createRememberedEmailWrites(),items=new Map();let fail=true;
 const store={getItem:async key=>items.get(key)??null,setItem:async(key,value)=>{if(fail)throw Error("disk");items.set(key,value);},removeItem:async key=>{items.delete(key);}};
 await assert.rejects(queue.remember(store,"old@example.com"));
 fail=false;await queue.remember(store," PLAYER@Example.COM ");
 assert.deepEqual([...items.values()],['["player@example.com"]']);
});
test("the independent signup hints retain owner scope and single-use behavior when consumed in parallel",async()=>{
 const map=new Map(),owner="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",other="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
 const store={getItem:async key=>map.get(key)??null,setItem:async(key,value)=>{map.set(key,value);},removeItem:async key=>{map.delete(key);}};
 await Promise.all([rememberSignupMembership(store,owner),rememberCareerSignup(store,owner)]);
 assert.deepEqual(await Promise.all([consumeSignupMembership(store,other),consumeCareerSignup(store,other)]),[false,false]);
 assert.deepEqual(await Promise.all([consumeSignupMembership(store,owner),consumeCareerSignup(store,owner)]),[true,true]);
 assert.deepEqual(await Promise.all([consumeSignupMembership(store,owner),consumeCareerSignup(store,owner)]),[false,false]);
});
test("password authentication still precedes the optional write and profile read; neither waits on remembered-email persistence",()=>{
 const s=readFileSync(new URL("../app/sign-in.tsx",import.meta.url),"utf8");
 assert.match(s,/if \(error\) throw error;\s*if \(!data\.user\) throw[\s\S]*?if\(remember\)void rememberedEmailWrites\.remember\(AsyncStorage,signInEmail\)\.catch\(\(\)=>\{\}\);\s*stage = "profile";\s*const profile = await readWithDeadline/);
 assert.match(s,/const \[offer,career\]=completeProfile\?await Promise\.all\(\[consumeSignupMembership\(hintStore,owner\),careerNext\?consumeCareerSignup\(hintStore,owner\)/);
 assert.match(s,/rememberedRead\.current\+\+;void rememberedEmailWrites\.forget\(AsyncStorage\)/);
 assert.match(s,/if\(session\?\.user\.id!==data\.user\.id\)return/);
 assert.match(s,/if \(session\?\.user\.id !== data\.user\.id\) return/);
 assert.match(s,/profile\?\.data && !profile\.data\.username\?\.trim\(\) \? "\/choose-username" : takeDestination\(\) \?\? "\/dashboard"/);
});
