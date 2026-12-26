import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {peopleQuery,parsePeople,parsePersonCard,peopleAvatar,peopleRoles,peopleOwnsUnifiedResults,parsePeoplePublicConsent} from "../../../lib/social/people-contract.ts";
import {readPeopleDiscovery,readPeoplePublicConsent} from "../../../lib/social/people-client.ts";
import {peopleText,peopleCopyLanguages} from "../../../lib/mobile-copy/people-copy.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),own=id(1),peer=id(2),session=id(90),project="https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
const identity={id:peer,name:"Sample Hooper",username:"samplehooper",role:"fan",avatar:null};
const page=(rows=[identity],has_more=false,viewer=own)=>({status:"ok",viewer,rows,has_more});
const follow={enabled:true,status:"ok",target_mode:"private",relationship:"none",content_allowed:false,followers_count:4,following_count:0,posts_count:null};
const card={status:"ok",viewer:own,person:identity,mode:"private",locked:true,player_directory:false,follow_view:follow};
test("People name and exact handle input; no wildcard/empty lookup",()=>{
 assert.equal(peopleQuery("@SampleHooper"),"@samplehooper");assert.equal(peopleQuery("Šarūnas"),"Šarūnas");assert.equal(peopleQuery("李明"),"李明");
 for(const x of ["","@a","@bad handle","%_","a","\u0000xy","a".repeat(101)])assert.equal(peopleQuery(x),null,x);
});
test("strict bounded identity receipts, no wrong user, surplus private fields or fake counts",()=>{
 assert.equal(parsePeople(page(),own,"sample",0,project).status,"ok");
 for(const r of [page([identity],false,peer),page([identity,identity]),page([{...identity,email:"hidden"}]),page([{...identity,role:"team"}]),page([identity],true),page([{...identity,username:"other"}])])
  assert.equal(parsePeople(r,own,"@samplehooper",0,project).status,"unavailable");
 const c=parsePersonCard(card,own,peer,project);assert.equal(c.status,"ok");assert.equal(c.follow_view.posts_count,null);assert.equal(c.follow_view.followers_count,4);
 for(const r of [{...card,person:{...identity,id:own}},{...card,player_directory:true},{...card,locked:false},{...card,follow_view:{...follow,followers_count:"0"}},{...card,mode:"public"}])
  assert.equal(parsePersonCard(r,own,peer,project).status,"unavailable");
 assert.equal(parsePersonCard({...card,follow_view:null},own,peer,project).status,"ok");
});
test("only approved-shape same-project and owner scoped public avatar",()=>{
 const src=project+"/storage/v1/object/public/profile-avatars/"+peer+"/avatar-fixture.jpg";
 assert.equal(peopleAvatar(src,peer,project),src);
 for(const value of [src+"?token=x",src+"#x",src.replace(peer,own),src.replace(project,"https://example.com"),src.replace("public/","sign/"),src.replace("avatar-fixture.jpg","../avatar-fixture.jpg")])
  assert.equal(peopleAvatar(value,peer,project),null,value);
});
const makeToken=(owner,sid=session,aal="aal1")=>["eyJhbGciOiJub25lIn0",Buffer.from(JSON.stringify({sub:owner,session_id:sid,exp:Math.floor(Date.now()/1000)+360,aal})).toString("base64url"),"fixture"].join(".");
function client(response,options={}){
 const first=makeToken(own);let current={user:{id:own},access_token:first},verified=0;
 const calls=[];
 const auth={async getSession(){return {data:{session:current},error:null};},async getUser(token){verified++;if(options.revoke&&verified>1)return {error:{message:"revoked"},data:{user:null}};return {error:null,data:{user:{id:current.user.id,factors:options.mfa?[{id:id(96),factor_type:"totp",status:"verified"}]:[]}}};}};
 const rpc=(name,args)=>{calls.push({name,args});return {setHeader(key,value){calls.at(-1).header=[key,value];return {async abortSignal(signal){if(options.switch)current={user:{id:peer},access_token:makeToken(peer,id(91))};if(options.abort)options.abort.abort();return {data:response,error:options.error?{message:"unavailable"}:null};}};}};};
 return {auth,rpc,calls,first};
}
test("actual signed search and card client entry, captured bearer only",async()=>{
 let c=client(page()),signal=new AbortController().signal;
 const a=await readPeopleDiscovery(c,"search",own,"Sample",0,project,signal);
 assert.equal(a.status,"ok");assert.deepEqual(c.calls,[{name:"search_social_people",args:{p_query:"Sample",p_limit:12,p_offset:0},header:["Authorization","Bearer "+c.first]}]);
 c=client(card);const b=await readPeopleDiscovery(c,"profile",own,peer,0,project,signal);
 assert.equal(b.status,"ok");assert.equal(c.calls[0].name,"get_social_person");assert.deepEqual(c.calls[0].args,{p_person:peer});
});
test("actual client rejects late account switch, revocation, abort and MFA before bearer call",async()=>{
 for(const options of [{switch:true},{revoke:true},{mfa:true},{error:true}]){
  const c=client(page(),options);const r=await readPeopleDiscovery(c,"search",own,"Sample",0,project,new AbortController().signal);assert.equal(r.status,"unavailable");
  if(options.mfa)assert.equal(c.calls.length,0);
 }
 const controller=new AbortController(),c=client(page(),{abort:controller});assert.equal((await readPeopleDiscovery(c,"search",own,"Sample",0,project,controller.signal)).status,"unavailable");
});
test("all 19 languages have social labels and discovery disclosure",()=>{
 assert.deepEqual(peopleCopyLanguages.sort(),["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"].sort());
 for(const l of peopleCopyLanguages)for(const k of ["people","profile","placeholder","discoverable","restricted","playerDirectory","confirmPublicDiscovery",...peopleRoles])assert.ok(peopleText(l,k),l+" "+k);
});
test("All group ownership: hold/error/offline preserves directory, People loading/ready wins only in eligible scope",()=>{
 assert.equal(peopleOwnsUnifiedResults(true,true,undefined),true);
 assert.equal(peopleOwnsUnifiedResults(true,false,"ok"),true);
 for(const status of ["held","unavailable",undefined])assert.equal(peopleOwnsUnifiedResults(true,false,status),false);
 for(const status of ["ok","held","unavailable",undefined])assert.equal(peopleOwnsUnifiedResults(false,true,status),false);
});
test("both global searches and dedicated profile routes use same signed API, not directory cache",()=>{
 const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
 const web=read("../../../app/search/page.tsx"),native=read("../app/search.tsx"),webCard=read("../../../app/people/[id]/page.tsx"),nativeCard=read("../app/people/[id].tsx");
 for(const source of [web,native]){assert.match(source,/usePeopleSearch\(supabase,/);assert.match(source,/HOOPCHECK_PEOPLE_DISCOVERY_ENABLED/);assert.match(source,/peopleRows/);}
 assert.match(web,/href=\{"\/people\/"\+person.id\} prefetch=\{false\}/);assert.match(native,/pathname:"\/people\/\[id\]"/);
 for(const source of [webCard,nativeCard]){assert.match(source,/usePersonCard\(supabase,/);assert.doesNotMatch(source,/\.from\("profiles"\)/);assert.match(source,/player_directory/);}
 assert.match(web,/!peopleOwnsAll && resultsCurrent/);assert.match(native,/includePlayers&&!peopleOwnsAll/);assert.match(native,/focused&&!offline&&selectedKind==="all"/);assert.match(web,/signedIn&&typeFilter==="all"/);assert.match(web,/if\(!people.active\)history.remember/);assert.match(native,/const disk=peopleEnabled\|\|/);assert.match(native,/if\(!people.active\)remember/);
 const adapter=read("../../../lib/social/people-client.ts");assert.doesNotMatch(adapter,/\.from\(|service_role|AsyncStorage|localStorage/);
 const lifecycle=read("../../../lib/social/use-people.ts");assert.match(lifecycle,/onAuthStateChange/);assert.match(lifecycle,/controller.abort/);assert.doesNotMatch(lifecycle,/AsyncStorage|localStorage/);
});

test("explicit owner disclosure receipt and transport, no caller-selected target or replay",async()=>{
 const receipt={status:"ok",viewer:own,needs_confirmation:true,registered:false};
 assert.equal(parsePeoplePublicConsent(receipt,own,false).status,"ok");
 for(const r of [{...receipt,viewer:peer},{...receipt,registered:true},{...receipt,extra:"wrong"},{...receipt,needs_confirmation:"true"}])assert.equal(parsePeoplePublicConsent(r,own,false).status,"unavailable");
 assert.equal(parsePeoplePublicConsent(receipt,own,true).status,"unavailable");
 const after={status:"ok",viewer:own,needs_confirmation:false,registered:true};
 assert.equal(parsePeoplePublicConsent(after,own,true).status,"ok");
 assert.equal(parsePeoplePublicConsent(after,own,false).status,"unavailable");
 let c=client(receipt);assert.equal((await readPeoplePublicConsent(c,own,false,new AbortController().signal)).status,"ok");
 assert.deepEqual(c.calls,[{name:"my_people_public_discovery",args:{p_confirm_current_public:false},header:["Authorization","Bearer "+c.first]}]);
 c=client(after);assert.equal((await readPeoplePublicConsent(c,own,true,new AbortController().signal)).status,"ok");
 assert.equal(c.calls.length,1);assert.deepEqual(c.calls[0].args,{p_confirm_current_public:true});
 for(const options of [{switch:true},{revoke:true},{mfa:true},{error:true}]){
  c=client(after,options);assert.equal((await readPeoplePublicConsent(c,own,true,new AbortController().signal)).status,"unavailable");
  assert.ok(c.calls.length<=1);
 }
 const abort=new AbortController();c=client(after,{abort});assert.equal((await readPeoplePublicConsent(c,own,true,abort.signal)).status,"unavailable");assert.equal(c.calls.length,1);
});
test("both privacy settings require explicit confirmation, shared owner and lifecycle fence",()=>{
 const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
 const web=read("../../../components/FollowAccountPrivacy.tsx"),native=read("../components/FollowPrivacySetting.tsx");
 for(const source of [web,native]){
  assert.match(source,/usePeoplePublicConsent\(supabase,owner,/);assert.match(source,/HOOPCHECK_PEOPLE_DISCOVERY_ENABLED/);
  assert.match(source,/needs_confirmation/);assert.match(source,/confirmPublicDiscovery/);assert.match(source,/peopleConsent\.confirm/);
 }
 assert.match(web,/window\.confirm/);assert.match(native,/Alert\.alert/);assert.match(native,/active&&!offline/);
 const consent=read("../../../lib/social/use-people-consent.ts");
 assert.match(consent,/onAuthStateChange/);assert.match(consent,/current\.run!==snapshot\?\.run/);assert.match(consent,/scope\.current!==current/);
 assert.equal((consent.match(/bounded\(true,current\.controller\)/g)||[]).length,1);assert.match(consent,/committedKey\.current!==key/);assert.match(consent,/Promise\.race/);
 assert.match(consent,/useLayoutEffect\(\(\)=>\{\s*committedKey\.current=key;/);
 assert.match(consent,/return\(\)=>\{\s*committedKey\.current=null;[\s\S]*?current\.controller\.abort\(\);scope\.current=null;/);
 assert.match(consent,/\},\[client,key\]\);/);
 assert.equal((consent.match(/committedKey\.current=key/g)||[]).length,1);
 assert.doesNotMatch(consent,/AsyncStorage|localStorage/);
});
