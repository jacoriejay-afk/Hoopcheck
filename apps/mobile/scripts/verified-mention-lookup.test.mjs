import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mentionPrefix,visibleMentionCandidates} from "../../../lib/hoopfeed/mention-lookup.ts";
import {trailingMention,insertMention,readMentionSuggestions} from "../src/native/mentionSuggestions.ts";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
test("mention lookup returns minimal followed public projection and suppresses blocked/deleting IDs",()=>{
 const rows=[{id:id(1),username:"hooper_self"},{id:id(2),username:"hooper_two",display_name:"Two",current_country:"PRIVATE"},{id:id(3),username:"hooper_three"},{id:id(4),username:"hooper_four"},{id:id(5),username:"hooper_five"},{id:id(6),username:"not_hooper"}];
 assert.deepEqual(visibleMentionCandidates(rows,"hooper",id(1),[id(3)],[id(4)],[id(2),id(3),id(4)]),[{id:id(2),username:"hooper_two",display_name:"Two"}]);
 assert.equal(mentionPrefix("@Ho"),"ho");
 for(const invalid of ["a","%","ab,","a".repeat(21),null])assert.equal(mentionPrefix(invalid),null);
});
test("composer only inserts a matching trailing username and preserves invalid drafts",()=>{
 assert.equal(trailingMention("great @HO"),"ho");
 assert.equal(trailingMention("email@ho"),null);
 assert.equal(trailingMention("https://foo/@ho"),null);
 assert.equal(insertMention("great @HO","ho","hooper"),"great @hooper ");
 assert.equal(insertMention("great @xx","ho","hooper"),"great @xx");
 assert.equal(insertMention("@ho","ho","hooper",4),"@ho");
});
test("native lookup rejects changed account and malformed or foreign suggestions",async()=>{
 let calls=0;
 const client={auth:{getSession:async()=>({data:{session:{user:{id:id(++calls===1?1:9)},access_token:"token"}},error:null})}};
 const request=async url=>({url,ok:true,status:200,redirected:false,json:async()=>({ok:true,suggestions:[{id:id(2),username:"hooper",display_name:null}]})});
 await assert.rejects(readMentionSuggestions(client,"https://hoopcheck.online",id(1),"ho",new AbortController().signal,request));
 const stable={auth:{getSession:async()=>({data:{session:{user:{id:id(1)},access_token:"token"}},error:null})}};
 assert.deepEqual(await readMentionSuggestions(stable,"https://hoopcheck.online",id(1),"ho",new AbortController().signal,request),[{id:id(2),username:"hooper",display_name:null}]);
 await assert.rejects(readMentionSuggestions(stable,"https://hoopcheck.online",id(1),"zz",new AbortController().signal,request));
});
test("server keeps suggestions disabled by default and checks real identity, membership and access",()=>{
 const route=readFileSync(new URL("../../../app/api/hoopfeed/mentions/route.ts",import.meta.url),"utf8");
 assert.match(route,/HOOPCHECK_VERIFIED_MENTION_LOOKUP_ENABLED!=="true"/);
 assert.match(route,/db.auth.getUser\(token\)/);
 assert.match(route,/viewer.rpc\("can_use_unified_hoopfeed"\)/);
 assert.match(route,/viewer.rpc\("search_public_players_by_username"/);
 assert.match(route,/account_deletion_requests/);
 assert.match(route,/user_blocks/);
 assert.match(route,/follow_relationships/);
 assert.match(route,/Cache-Control":"private, no-store"/);
 assert.doesNotMatch(route,/\.insert\(|\.upsert\(|\.update\(/);
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 assert.match(feed,/mentionLookupEnabled && uid && canWrite && focused && blocksVerified/);
 assert.match(feed,/current===draft\?insertMention/);
});

test("native mention results reject redirect and wrong or absent response URL before decoding",async()=>{
 const client={auth:{getSession:async()=>({data:{session:{user:{id:id(1)},access_token:"token"}},error:null})}};
 for(const mode of ["redirect","wrong","empty"]){
  let reads=0;
  await assert.rejects(readMentionSuggestions(client,"https://hoopcheck.online",id(1),"ho",new AbortController().signal,async(url,init)=>{
   assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
   return {ok:true,status:200,url:mode==="wrong"?url+"&extra=1":mode==="empty"?"":url,redirected:mode==="redirect",json:async()=>{reads++;return {ok:true,suggestions:[]};}};
  }));
  assert.equal(reads,0);
 }
 const ui=readFileSync(new URL("../components/MentionSuggestions.tsx",import.meta.url),"utf8");
 assert.match(ui,/readMentionSuggestions\([^\n]*firstPartyJsonFetch/);
 assert.match(ui,/JSON.stringify\(\[owner,origin,prefix,draft\]\)/);
});
