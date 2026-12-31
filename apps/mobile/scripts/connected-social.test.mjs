import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {socialAuthorDestination} from "../../../lib/social/social-profile-route.ts";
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
test("native dock keeps communities with Feed or Home and alerts separate from HoopChat",()=>{
  for(const path of ["/hoopgroups","/hoopgroups/abc","/team-hub/groups/abc"]){
    assert.equal(mainDockSelection(path,true),"feed");
    assert.equal(mainDockSelection(path,false),"home");
  }
  assert.equal(mainDockSelection("/notifications"),null);
});

test("native profile links and post pagination stay within Metro's shared roots",()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
  const metro=read("../metro.config.js");
  for(const [consumer,module] of [["../app/feed.tsx","social-profile-route"],["../components/NativeProfilePosts.tsx","use-profile-feed"]]){
    assert.ok(read(consumer).includes(`from "../../../lib/social/${module}"`));
    assert.ok(read(`../../../lib/social/${module}.ts`).length>0);
  }
  assert.ok(metro.includes('path.resolve(__dirname, "../../lib/social")'));
  assert.ok(metro.includes('path.resolve(__dirname, "../../lib/game-schedule")'));
  assert.ok(metro.includes('path.resolve(__dirname, "../../lib/mobile-copy")'));
});
