import test from "node:test";
import assert from "node:assert/strict";
import {deletionSteps} from "../lib/server/account-deletion-orchestrator.ts";
import { removeApprovedAccountMedia, removeApprovedStoryMedia, removeApprovedAuthIdentity, blockAndRevokeApprovedSessions } from "../lib/server/account-deletion-cleanup.ts";
const lease={requestId:"11111111-1111-4111-8111-111111111111",ownerId:"22222222-2222-4222-8222-222222222222",fence:"33333333-3333-4333-8333-333333333333",policyVersion:"fixture",completed:deletionSteps.slice(0,6)};
const object={id:"44444444-4444-4444-8444-444444444444",bucket:"profile-avatars",path:lease.ownerId+"/fixture.png",ownerId:lease.ownerId,version:"v1"};
const plan={requestId:lease.requestId,ownerId:lease.ownerId,policyVersion:lease.policyVersion,objects:[object]};
const missing={status:404,code:"user_not_found"};
function fixture(){
 let current=object,user=true;
 const calls=[];
 const guards={assertLease:async()=>{},assertFrozen:async()=>{},readObject:async()=>current,assertNoRemainingMedia:async()=>{if(current)throw Error("Remaining media");},assertReadyForAuthDeletion:async()=>{}};
 const admin={storage:{from:bucket=>({remove:async paths=>{calls.push(["remove",bucket,paths]);current=null;return{error:null};}})},auth:{admin:{getUserById:async()=>user?{data:{user:{id:lease.ownerId}},error:null}:{data:{user:null},error:missing},deleteUser:async(id,soft)=>{calls.push(["delete",id,soft]);user=false;return{error:null};}}}};
 return {admin,guards,calls,change:value=>{current=value;}};
}
test("remove only approved current owner object; retry is idempotent",async()=>{
 const f=fixture();
 assert.equal((await removeApprovedAccountMedia(f.admin,lease,plan,f.guards)).confirmed,true);
 assert.equal((await removeApprovedAccountMedia(f.admin,lease,plan,f.guards)).confirmed,true);
 assert.deepEqual(f.calls,[["remove",object.bucket,[object.path]]]);
});
test("reject foreign media, team logos, duplicates, path traversal and replaced object before effects",async()=>{
 for(const bad of [{...object,ownerId:lease.requestId},{...object,bucket:"team-logos"},{...object,path:"../other.png"}]){
  const f=fixture();await assert.rejects(removeApprovedAccountMedia(f.admin,lease,{...plan,objects:[object,bad]},f.guards));assert.deepEqual(f.calls,[]);
 }
 const f=fixture();f.change({...object,version:"v2"});
 await assert.rejects(removeApprovedAccountMedia(f.admin,lease,plan,f.guards),/version changed/);assert.deepEqual(f.calls,[]);
 await assert.rejects(removeApprovedAccountMedia(f.admin,lease,{...plan,objects:[object,object]},f.guards),/Duplicate/);
});
test("missing write freeze or remaining media prevents acknowledged cleanup",async()=>{
 const f=fixture();f.guards.assertFrozen=async()=>{throw Error("not frozen");};
 await assert.rejects(removeApprovedAccountMedia(f.admin,lease,plan,f.guards),/not frozen/);assert.deepEqual(f.calls,[]);
 const g=fixture();g.guards.assertNoRemainingMedia=async()=>{throw Error("provider media remains");};
 await assert.rejects(removeApprovedAccountMedia(g.admin,lease,plan,g.guards),/provider media remains/);
});
test("hard delete requires all previous proofs, exact user and confirmed absence",async()=>{
 const f=fixture();f.guards.assertReadyForAuthDeletion=async()=>{throw Error("unresolved retention");};
 await assert.rejects(removeApprovedAuthIdentity(f.admin,lease,f.guards),/unresolved retention/);assert.deepEqual(f.calls,[]);
 f.guards.assertReadyForAuthDeletion=async()=>{};
 assert.equal((await removeApprovedAuthIdentity(f.admin,lease,f.guards)).confirmed,true);
 assert.equal((await removeApprovedAuthIdentity(f.admin,lease,f.guards)).confirmed,true);
 assert.deepEqual(f.calls,[["delete",lease.ownerId,false]]);
});
test("ambiguous missing-user response or non-removal cannot mark completion",async()=>{
 const f=fixture();f.admin.auth.admin.getUserById=async()=>({error:{status:404,code:"unexpected"}});
 await assert.rejects(removeApprovedAuthIdentity(f.admin,lease,f.guards),/lookup not confirmed/);assert.deepEqual(f.calls,[]);
 const g=fixture();g.admin.auth.admin.deleteUser=async()=>({error:null});
 await assert.rejects(removeApprovedAuthIdentity(g.admin,lease,g.guards),/absence not confirmed/);
});

function sessionFixture(){
 let banned=false,active=true;const calls=[];
 const rpc=async(name,args)=>{
  assert.equal(args.p_owner,lease.ownerId);assert.equal(args.p_request,lease.requestId);assert.equal(args.p_fence,lease.fence);
  return {error:null,data:name==="verify_deletion_auth_login_block"?banned:name==="verify_deletion_session_absence"?!active:name==="assert_deletion_frozen_session_step"};
 };
 const admin={rpc,auth:{getUser:async token=>({error:null,data:{user:{id:token==="owner-bearer"?lease.ownerId:lease.requestId}}}),
 admin:{updateUserById:async(id,options)=>{assert.equal(id,lease.ownerId);assert.equal(options.ban_duration,"8760h");calls.push("ban");banned=true;return{error:null,data:{user:{id}}};},
 signOut:async(token,scope)=>{assert.equal(token,"owner-bearer");assert.equal(scope,"global");calls.push("revoke");active=false;return{error:null};}}}};
 return{admin,guards:{assertLease:async()=>{},assertFrozen:async()=>{}},calls,clearSessions:()=>{active=false;}};
}
test("Auth ban is not session revocation; scheduled requests fail closed without a bearer",async()=>{
 const f=sessionFixture();
 await assert.rejects(blockAndRevokeApprovedSessions(f.admin,lease,f.guards),/Existing sessions require/);
 assert.deepEqual(f.calls,["ban"]);
 f.clearSessions();
 assert.equal((await blockAndRevokeApprovedSessions(f.admin,lease,f.guards)).confirmed,true);
 assert.deepEqual(f.calls,["ban"]);
});
test("verified owner bearer revokes global sessions, other owners never trigger effects",async()=>{
 const f=sessionFixture();
 await assert.rejects(blockAndRevokeApprovedSessions(f.admin,lease,f.guards,"other-bearer"),/owner mismatch/);
 assert.deepEqual(f.calls,[]);
 assert.equal((await blockAndRevokeApprovedSessions(f.admin,lease,f.guards,"owner-bearer")).confirmed,true);
 assert.deepEqual(f.calls,["ban","revoke"]);
});
test("ban acknowledgement and session absence require independent proof",async()=>{
 const f=sessionFixture();f.admin.auth.admin.updateUserById=async id=>({error:null,data:{user:{id}}});
 await assert.rejects(blockAndRevokeApprovedSessions(f.admin,lease,f.guards,"owner-bearer"),/login block not confirmed/);
 const g=sessionFixture();g.admin.auth.admin.signOut=async()=>({error:null});
 await assert.rejects(blockAndRevokeApprovedSessions(g.admin,lease,g.guards,"owner-bearer"),/sessions or login block not verified/);
 const h=sessionFixture();h.guards.assertFrozen=async()=>{throw Error("not frozen");};
 await assert.rejects(blockAndRevokeApprovedSessions(h.admin,lease,h.guards,"owner-bearer"),/not frozen/);assert.deepEqual(h.calls,[]);
});

test("approved media targets and lease are snapshotted before asynchronous proofs",async()=>{
 const f=fixture(),mutableLease={...lease},mutableObject={...object},mutablePlan={...plan,objects:[mutableObject]};
 f.guards.assertFrozen=async()=>{mutableLease.ownerId=lease.requestId;mutableObject.path="foreign/path.png";mutablePlan.objects.push({...object,path:"foreign/path.png"});};
 assert.equal((await removeApprovedAccountMedia(f.admin,mutableLease,mutablePlan,f.guards)).confirmed,true);
 assert.deepEqual(f.calls,[["remove",object.bucket,[object.path]]]);
});
test("a lease lost while reading the media catalog prevents effect dispatch",async()=>{
 const f=fixture();let reads=0,lost=false;
 f.guards.readObject=async()=>{if(++reads===2)lost=true;return object;};
 f.guards.assertLease=async()=>{if(lost)throw Error("lease expired");};
 await assert.rejects(removeApprovedAccountMedia(f.admin,lease,plan,f.guards),/lease expired/);
 assert.deepEqual(f.calls,[]);
});
test("a lease lost during the final Auth deletion proof prevents dispatch",async()=>{
 const f=fixture();let proofs=0,lost=false;
 f.guards.assertReadyForAuthDeletion=async()=>{if(++proofs===2)lost=true;};
 f.guards.assertLease=async()=>{if(lost)throw Error("lease expired");};
 await assert.rejects(removeApprovedAuthIdentity(f.admin,lease,f.guards),/lease expired/);
 assert.deepEqual(f.calls,[]);
});

test("scheduled revocation is independently disabled and requires positive readback",async()=>{
 const prior=process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED;
 try{
  const f=sessionFixture();let calls=0;const original=f.admin.rpc;
  f.admin.rpc=async(name,args)=>{
   if(name==="revoke_approved_deletion_auth_sessions"){calls++;assert.equal(args.p_owner,lease.ownerId);f.clearSessions();return {error:null,data:true};}
   return original(name,args);
  };
  delete process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED;
  await assert.rejects(blockAndRevokeApprovedSessions(f.admin,lease,f.guards,undefined,{allowReviewedCatalogRevocation:true}),/Existing sessions require/);
  process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED="true";
  await assert.rejects(blockAndRevokeApprovedSessions(f.admin,lease,f.guards),/Existing sessions require/);
  assert.equal(calls,0);
  assert.equal((await blockAndRevokeApprovedSessions(f.admin,lease,f.guards,undefined,{allowReviewedCatalogRevocation:true})).confirmed,true);
  assert.equal(calls,1);
  assert.equal((await blockAndRevokeApprovedSessions(f.admin,lease,f.guards,undefined,{allowReviewedCatalogRevocation:true})).confirmed,true);
  assert.equal(calls,1);
  const g=sessionFixture();const r=g.admin.rpc;
  g.admin.rpc=async(name,args)=>name==="revoke_approved_deletion_auth_sessions"?{error:null,data:true}:r(name,args);
  await assert.rejects(blockAndRevokeApprovedSessions(g.admin,lease,g.guards,undefined,{allowReviewedCatalogRevocation:true}),/sessions or login block not verified/);
 }finally{if(prior===undefined)delete process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED;else process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED=prior;}
});

test("private group media removal requires matching owner path and API readback",async()=>{
 const f=fixture(), group={...object,bucket:"hoopchat-group-private"};
 f.change(group);
 await assert.rejects(removeApprovedAccountMedia(f.admin,lease,{...plan,objects:[{...group,path:lease.requestId+"/other.jpg"}]},f.guards),/Unapproved/);
 assert.deepEqual(f.calls,[]);
 assert.equal((await removeApprovedAccountMedia(f.admin,lease,{...plan,objects:[group]},f.guards)).confirmed,true);
 assert.deepEqual(f.calls,[["remove",group.bucket,[group.path]]]);
});

test("cleanup snapshots and freezes the exact checkpoint prefix before awaiting guards",async()=>{
 const f=fixture(),source={...lease,completed:[...lease.completed]},expected=[...source.completed];
 const assertSnapshot=async(current)=>{
  assert.ok(Object.isFrozen(current)&&Object.isFrozen(current.completed));
  assert.deepEqual(current.completed,expected);
  assert.throws(()=>current.completed.push("remove_user_media"),TypeError);
  source.completed.splice(0);
 };
 f.guards.assertLease=assertSnapshot;f.guards.assertFrozen=assertSnapshot;
 assert.equal((await removeApprovedAccountMedia(f.admin,source,plan,f.guards)).confirmed,true);
 assert.equal(f.calls.length,1);
 for(const completed of [undefined,["wrong"],[deletionSteps[1]],new Array(1)]){
  const g=fixture();
  await assert.rejects(removeApprovedAccountMedia(g.admin,{...lease,completed},plan,g.guards),/Invalid deletion lease/);
  assert.deepEqual(g.calls,[]);
 }
});

test("Story media entry is distinct from D5 and cannot erase unrelated buckets or paths",async()=>{
 const f=fixture(),{completed,...base}=lease,story={...base,scope:"story-video-cleanup"};
 // D5 is not admitted without its actual completed prefix, even if the
 // four-field lease names a Story-shaped object.
 const storyObject={...object,bucket:"hoopfeed-private-videos",path:`story-quarantine/${story.ownerId}/${story.requestId}.mp4`};
 const storyPlan={...plan,objects:[storyObject]};
 await assert.rejects(removeApprovedAccountMedia(f.admin,story,storyPlan,f.guards),/Invalid deletion lease/);
 // The independent adapter does not accept a D5 claim masquerading as Story.
 await assert.rejects(removeApprovedStoryMedia(f.admin,{...story,completed},storyPlan,f.guards),/Invalid Story cleanup scope/);
 for(const bad of [object,{...storyObject,path:storyObject.path.replace(story.requestId,story.fence)},{...storyObject,version:null}]){
  await assert.rejects(removeApprovedStoryMedia(f.admin,story,{...plan,objects:[bad]},f.guards),/Unapproved media object/);
 }
 assert.deepEqual(f.calls,[]);
 f.change(storyObject);
 assert.equal((await removeApprovedStoryMedia(f.admin,story,storyPlan,f.guards)).confirmed,true);
 assert.deepEqual(f.calls,[["remove",storyObject.bucket,[storyObject.path]]]);
});
