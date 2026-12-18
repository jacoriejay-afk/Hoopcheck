import test from "node:test";
import assert from "node:assert/strict";
import {socialAuthorDestination} from "../../../lib/social-profile-route.ts";
import {mainDockSelection} from "../src/native/mainDock.ts";
const viewer="11111111-1111-4111-8111-111111111111";
const author="22222222-2222-4222-8222-222222222222";
test("social navigation only links own or existing eligible public player profiles",()=>{
  assert.equal(socialAuthorDestination(viewer,"fan",viewer,"fan"),"own");
  assert.equal(socialAuthorDestination(viewer,"player",author,"player"),"player");
  assert.equal(socialAuthorDestination(viewer,"coach",author,"player"),"player");
  assert.equal(socialAuthorDestination(viewer,"fan",author,"player"),null);
  assert.equal(socialAuthorDestination(viewer,"player",author,"coach"),null);
  assert.equal(socialAuthorDestination(viewer,"player","../account","player"),null);
  assert.equal(socialAuthorDestination(null,"player",author,"player"),null);
  assert.equal(socialAuthorDestination(viewer,"player",author,"player",true),"official");
});
test("native dock keeps communities with Feed or Home and alerts with HoopChat",()=>{
  for(const path of ["/hoopgroups","/hoopgroups/abc","/team-hub/groups/abc"]){
    assert.equal(mainDockSelection(path,true),"feed");
    assert.equal(mainDockSelection(path,false),"home");
  }
  assert.equal(mainDockSelection("/notifications"),"messages");
});
