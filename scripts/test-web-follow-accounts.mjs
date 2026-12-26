import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {parseAccountView,parseAccountMode,parseRelationship,parseRequests,followAction,lockAccountContent,isPersonFollow,followAccountsEnabled} from "../lib/follow-account-web-contract.ts";
const ok={enabled:true,status:"ok"},id="01234567-1234-1234-1234-123456789012";
test("new control default-dark and excludes organization following",()=>{
  assert.equal(followAccountsEnabled,false);
  assert.equal(isPersonFollow("team"),false);assert.equal(isPersonFollow("league"),false);
  assert.equal(isPersonFollow("account"),true);
});
test("mode change cannot accept held, pending, missing, invalid or fabricated count",()=>{
  for(const status of ["held","pending","confirmation_required","unavailable"])assert.throws(()=>parseAccountMode({enabled:true,status,mode:"private",pending_count:0}));
  assert.throws(()=>parseAccountMode({...ok,mode:"private",pending_count:null}));
  assert.deepEqual(parseAccountMode({...ok,mode:"private",pending_count:0}),{mode:"private",pending_count:0});
});
test("relationship transition is server-confirmed and pending is not Following",()=>{
  assert.equal(followAction("none"),"follow");assert.equal(followAction("requested"),"withdraw");assert.equal(followAction("following"),"unfollow");
  assert.throws(()=>parseRelationship({...ok,target_mode:"private",relationship:"requested"},"follow"));
  assert.equal(parseRelationship({...ok,target_mode:"private",relationship:"requested",pending_count:0,changed:true},"follow").relationship,"requested");
  assert.equal(parseRelationship({...ok,target_mode:null,relationship:"none",content_allowed:false,pending_count:0,changed:true},"withdraw").relationship,"none");
});
test("profile lock fails closed, optional zero counts retained",()=>{
  assert.equal(lockAccountContent(null),true);
  assert.equal(lockAccountContent(parseAccountView({...ok,target_mode:"private",relationship:"requested",content_allowed:false})),true);
  assert.equal(lockAccountContent(parseAccountView({...ok,target_mode:"private",relationship:"following",content_allowed:true})),false);
  const view=parseAccountView({...ok,target_mode:"private",relationship:"none",content_allowed:false,followers_count:0});assert.equal(view.followers_count,0);assert.equal(view.following_count,null);assert.equal(view.posts_count,null);
  assert.equal(parseAccountView({...ok,target_mode:"private",relationship:"none",content_allowed:false,posts_count:0}).posts_count,0);
  assert.throws(()=>parseAccountView({...ok,target_mode:"private",relationship:"none"}));
});
test("malformed state/action receipts cannot authorize, and permitted own/approved states remain",()=>{
  const privateView={...ok,target_mode:"private",relationship:"none",content_allowed:true};
  assert.throws(()=>parseAccountView(privateView));
  assert.throws(()=>parseAccountView({...privateView,relationship:"requested"}));
  assert.equal(parseAccountView(privateView,true).content_allowed,true); // verified owner only
  assert.equal(parseAccountView({...privateView,relationship:"following"}).content_allowed,true);
  assert.throws(()=>parseAccountView({...privateView,relationship:"following"},false,true));
  assert.throws(()=>parseAccountView({...privateView,relationship:"requested"},true));
  assert.throws(()=>parseAccountView({...privateView,target_mode:"public",relationship:"requested",content_allowed:false}));
  assert.equal(parseAccountView({...privateView,target_mode:"public",content_allowed:false}).content_allowed,false);
  assert.equal(parseAccountView({...privateView,target_mode:"public",content_allowed:true},false,true).content_allowed,true);
  assert.throws(()=>parseAccountView({...privateView,target_mode:"public",content_allowed:true,posts_count:0},false,true));
  const receipt={...ok,relationship:"none",content_allowed:false,target_mode:null,pending_count:0,changed:true};
  for(const action of ["withdraw","unfollow"]){
    assert.equal(parseRelationship(receipt,action).relationship,"none");
    assert.throws(()=>parseRelationship({...receipt,changed:false},action));
    assert.throws(()=>parseRelationship({...receipt,target_mode:undefined},action));
    assert.throws(()=>parseRelationship({...receipt,target_mode:"invalid"},action));
    assert.throws(()=>parseRelationship({...receipt,content_allowed:true},action));
    assert.throws(()=>parseRelationship({...receipt,target_mode:"private",relationship:"following"},action));
  }
  assert.throws(()=>parseRelationship({...receipt,target_mode:"public",relationship:"requested"},"follow"));
  assert.throws(()=>parseRelationship({...receipt,target_mode:"public",relationship:"none"},"follow"));
  assert.equal(parseRelationship({...receipt,target_mode:"private",relationship:"following",changed:false},"follow").relationship,"following");
  assert.deepEqual(parseRelationship({...receipt,target_mode:"private",relationship:"following"},"approve"),{target_mode:null,relationship:null,pending_count:0});
  assert.throws(()=>parseRelationship({...receipt,target_mode:"private",pending_count:1},"approve_all"));
});
test("request list validates bounded identity rows and refuses unknown status",()=>{
 const row={requester_id:id,requested_at:"2026-12-25T00:00:00Z",display_name:null,avatar_url:null,private_email:"do not expose"};
 const result=parseRequests({...ok,pending_count:1,rows:[row],has_more:false});
 assert.equal(result.rows[0].display_name,null);assert.equal("private_email" in result.rows[0],false);
 assert.throws(()=>parseRequests({...ok,pending_count:2,rows:[row,row],has_more:false}));
 assert.throws(()=>parseRequests({...ok,pending_count:0,rows:[row],has_more:false}));
 assert.throws(()=>parseRequests({...ok,pending_count:1,rows:[],has_more:true}));
});
test("Web surfaces use signed RPC branch; no raw person edge mutation or profile protected subtrees while locked",()=>{
 const file=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
 const btn=file("components/FollowButton.tsx");assert.match(btn,/followAccountsEnabled&&isPersonFollow\(props.targetType\)/);
 const transport=file("lib/follow-account-web.ts");assert.match(transport,/verifiedAlertSession\(supabase,signal,expectedOwner\)/);assert.match(transport,/scope.bearer!==latest.bearer/);assert.match(transport,/parseAccountView\(r.data,r.owner===target\)/);assert.match(transport,/parseAccountView\(r.data,false,true\)/);
 for(const profile of ["app/players/[id]/page.tsx","app/fans/[id]/page.tsx","app/agents/[id]/page.tsx"]){const src=file(profile);assert.match(src,/!followView.value.content_allowed\).*?<LockedFollowProfile/s);}
 const privacy=file("components/FollowAccountPrivacy.tsx");assert.match(privacy,/window.confirm\(t\("makePublicWarning"\)\)/);assert.match(privacy,/await setMode/);
 const notif=file("components/NotificationBell.tsx");assert.match(notif,/unread\+pendingFollows/);assert.match(notif,/markRead\(\)/);
 const api=file("app/api/network/agents/route.ts");assert.match(api,/caller.rpc\("public_follow_account_view"/);assert.match(api,/caller.auth.getUser\(auth.slice\(7\)\)/);assert.match(api,/parseAccountView\(result.data,own,!auth\)/);assert.match(api,/if\(recheckAccountView\)accountView=await recheckAccountView\(\)/);
});
