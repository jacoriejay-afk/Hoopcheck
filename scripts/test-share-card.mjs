import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {test} from "node:test";
import {createRequire} from "node:module";
import ts from "typescript";
import sharp from "sharp";

const require=createRequire(import.meta.url);
async function load(relative,overrides={}){
 const source=await readFile(new URL(relative,import.meta.url),"utf8");
 const {outputText}=ts.transpileModule(source,{fileName:relative,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}});
 const exports={};
 new Function("require","exports","process",outputText)(id=>Object.hasOwn(overrides,id)?overrides[id]:require(id),exports,process);
 return exports;
}
const shared=await load("../lib/share-card/index.ts");
const renderer=await load("../lib/server/share-card-render.tsx",{"../share-card":shared});
const playerId="11111111-1111-4111-8111-111111111111";
const teamId="22222222-2222-4222-8222-222222222222";
const owner="33333333-3333-4333-8333-333333333333";
const player={kind:"player",id:playerId};
const team={kind:"team",id:teamId};
test("QR target matches existing canonical route and analytics allowlist",()=>{
 assert.equal(shared.shareCardPath({kind:"womens-team",id:teamId}),"/womens/"+teamId);
 const url=new URL(shared.shareCardLink(player));
 assert.equal(url.origin,"https://hoopcheck.online");
 assert.deepEqual(shared.attributedShareCardOpen(url.pathname,url.searchParams),{subject_type:"player",subject_id:playerId});
 assert.equal(shared.attributedShareCardOpen("/players/"+playerId+"/private",url.searchParams),null);
 assert.equal(shared.attributedShareCardOpen("/teams/"+teamId,url.searchParams),null);
});
test("only approved first-party avatar or crest paths can be fetched",()=>{
 const origin="https://fixture.supabase.co",avatar=origin+"/storage/v1/object/public/profile-avatars/"+playerId+"/head.png";
 assert.equal(renderer.approvedShareMedia(avatar,origin,player),avatar);
 for(const value of [avatar+"?token=secret",avatar.replace(playerId,owner),avatar.replace(origin,"https://outside.example"),avatar.replace("/public/","/sign/"),avatar.replace("head.png","%2e%2e/deep.jpg"),"file:///tmp/photo.png"])assert.equal(renderer.approvedShareMedia(value,origin,player),null);
});
test("server renderer produces real portrait and square PNGs and invalidates changes",async()=>{
 const model={subject:player,name:"Pro Hooper",context:"Guard · Club Insider",mediaUrl:null,stat:null};
 const portrait=await renderer.renderShareCard(model,"portrait");
 const same=await renderer.renderShareCard(model,"portrait");
 const square=await renderer.renderShareCard({...model,subject:team,name:"Club Insider",context:"Basketball league · United States"},"square");
 const updated=await renderer.renderShareCard({...model,context:"Guard · Club Insider II"},"portrait");
 assert.equal(portrait.cacheHit,false);assert.equal(same.cacheHit,true);assert.equal(portrait.version,same.version);
 assert.notEqual(portrait.version,updated.version);
 let m=await sharp(portrait.bytes).metadata();assert.deepEqual([m.format,m.width,m.height],["png",1080,1350]);
 m=await sharp(square.bytes).metadata();assert.deepEqual([m.format,m.width,m.height],["png",1080,1080]);
 assert.notEqual(renderer.shareCardVersion(model,"portrait","photo-version-one","brand"),renderer.shareCardVersion(model,"portrait","photo-version-two","brand"));
 if(process.env.HOOPCHECK_SHARE_FIXTURE_OUTPUT==="/tmp"){
  await writeFile("/tmp/HoopCheck-Share-Card-Player.png",portrait.bytes);
  await writeFile("/tmp/HoopCheck-Share-Card-Club.png",square.bytes);
 }
});
async function fixture(options={}){
 const token="header.payload.signature";
 const observed={rendered:null,accountReads:0};
 const playerRow={id:playerId,display_name:"Pro Hooper",player_position:"Guard",current_team:"Club Insider",bio:"MUST NOT EXPORT",current_country:"MUST NOT EXPORT"};
 const createClient=(_url,_key,config)=>{
  const scoped=Boolean(config.global.headers);
  return {
   auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:"yes",is_anonymous:false}}}),getClaims:async()=>({data:{claims:{role:"authenticated",sub:owner}}})},
   rpc:async name=>{
    if(name==="confirm_active_account_session")return {data:!options.revoked};
    if(name==="get_own_profile"){observed.accountReads++;return {data:{id:owner,account_type:options.role??"player",moderation_status:"normal"}};}
    if(name==="get_public_player_profile")return {data:!scoped&&options.private?[]:[playerRow]};
    throw Error("Unexpected database call");
   },
   from(table){
    if(table==="user_blocks")return {select:()=>chain({data:options.block?{blocked_id:playerId}:null})};
    if(table==="teams")return {select:()=>chain({data:options.inactive?null:{id:teamId,name:"Club Insider",country:"United States",league_name:"Basketball league",logo_url:null}})};
    if(table==="team_league_memberships")return {select:()=>chain({data:[{season:"2026–27"}]})};
    throw Error("Unexpected table");
   },
  };
 };
 function chain(result){const q={eq:()=>q,maybeSingle:()=>Promise.resolve(result),limit:()=>Promise.resolve(result)};return q;}
 const previousUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,previousKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 process.env.NEXT_PUBLIC_SUPABASE_URL="https://fixture.supabase.co";process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="fixture";
 const api=await load("../app/api/share-card/route.ts",{
  "@supabase/supabase-js":{createClient},"../../../lib/auth/mfa-core":{assuranceForVerifiedUser:()=>({required:!!options.mfa})},
  "../../../lib/server/share-card-render":{approvedShareMedia:()=>null,renderShareCard:async m=>{observed.rendered=m;return {version:"fixture-version",bytes:Buffer.from("fixture"),cacheHit:false};}},
  "../../../lib/share-card":shared
 });
 return {observed,async request(subject,authorized=true){try{return await api.GET(new Request("https://hoopcheck.online"+shared.shareCardRequest(subject),{headers:authorized?{Authorization:"Bearer "+token}:{}}));}finally{
  if(previousUrl===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;else process.env.NEXT_PUBLIC_SUPABASE_URL=previousUrl;
  if(previousKey===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=previousKey;
 }}};
}
test("API fails closed for private/deactivated profiles, blocking, fan player gate, MFA and missing sign-in",async()=>{
 for(const option of [{private:true},{block:true},{role:"fan"},{mfa:true},{revoked:true}]){
  const f=await fixture(option);const r=await f.request(player);
  assert.equal(r.status,option.mfa||option.revoked?401:404);assert.equal(f.observed.rendered,null);
 }
 const unsigned=await fixture();assert.equal((await unsigned.request(team,false)).status,401);
 const inactive=await fixture({inactive:true});assert.equal((await inactive.request(team)).status,404);
});
test("API shares same public team projection for eligible fans and players, with no review data",async()=>{
 const fan=await fixture({role:"fan"});const a=await fan.request(team);
 const playerFixture=await fixture();const b=await playerFixture.request(team);
 assert.equal(a.status,200);assert.equal(b.status,200);
 assert.deepEqual(fan.observed.rendered,playerFixture.observed.rendered);
 assert.match(a.headers.get("cache-control"),/no-store/);assert.equal(a.headers.get("content-type"),"image/png");
 const direct=await fixture();assert.equal((await direct.request(player)).status,200);
 assert.doesNotMatch(JSON.stringify(direct.observed.rendered),/MUST NOT EXPORT/);
 assert.equal(direct.observed.rendered.stat,null);
});
