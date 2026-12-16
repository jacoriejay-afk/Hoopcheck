import {test} from "node:test";
import assert from "node:assert/strict";
import {nativeDestination} from "../src/native/deepLinks.ts";
import {rememberDestination,takeDestination} from "../src/native/pendingDestination.ts";

const post="11111111-1111-4111-8111-111111111111";
const comment="22222222-2222-4222-8222-222222222222";
const channel="33333333-3333-4333-8333-333333333333";
const feed="/feed?post="+post+"&comments=1&focus=1&comment="+comment;
const group="/hoopgroups?channel="+channel+"&parent="+post+"&comment="+comment;
const club="/team-hub/groups/"+channel+"?post="+post+"&comment="+comment;
test("comment links survive native ingress and the sign-in handoff without retaining other parameters",()=>{
 const old=process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS;
 process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS="true";
 try {
  for(const [url,target] of [[feed+"&token=discard#post-"+post,feed],[group+"&token=discard",group],[club+"&token=discard",club]]){
    assert.equal(nativeDestination("https://hoopcheck.online"+url),target);
    rememberDestination(url);
    assert.equal(takeDestination(),target);
    assert.equal(takeDestination(),null);
  }
  assert.equal(nativeDestination("https://example.invalid"+feed),"/");
  assert.equal(nativeDestination(feed+"#post-"+channel),"/feed");
  assert.equal(nativeDestination(feed+"&comment="+post).includes("comment="),false);
  assert.equal(nativeDestination(group+"&invitation="+post),"/hoopgroups");
  assert.equal(nativeDestination(group+"&parent="+comment),"/hoopgroups");
  assert.equal(nativeDestination(club+"&post="+comment),"/team-hub/groups/"+channel);
  process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS="false";
  for(const url of [feed,group,club])assert.equal(nativeDestination(url).includes("comment="),false);
 } finally {
  if(old===undefined)delete process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS;
  else process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS=old;
 }
});

test("scoped fan comment links preserve only the authorized directory target across sign-in",()=>{
 const old=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED;
 process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED="true";
 try {
  for(const directory of ["teams","womens"]){
   const base="/"+directory+"/"+post;
   const suffix="?fanGroup="+channel+"&fanPost="+post+"&fanComment="+comment;
   const target=base+suffix;
   assert.equal(nativeDestination("https://hoopcheck.online"+target+"&token=discard"),target);
   rememberDestination(target+"&token=discard");
   assert.equal(takeDestination(),target);
   assert.equal(nativeDestination(target+"&fanGroup="+post),base);
   assert.equal(nativeDestination(base+"?fanGroup="+channel),base);
  }
  assert.equal(nativeDestination("/womens/teams/"+post+"?fanGroup="+channel+"&fanPost="+post+"&fanComment="+comment),"/womens/"+post+"?fanGroup="+channel+"&fanPost="+post+"&fanComment="+comment);
 } finally {
  if(old===undefined)delete process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED;
  else process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED=old;
 }
});
