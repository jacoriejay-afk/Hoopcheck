import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { canPinPermanentProfilePost, withProfilePinsFirst } from "../../../lib/hoopfeed/profile-pins.ts";

test("pinned profile posts must be approved, permanent and not a story",()=>{
 const valid={status:"approved",expires_at:null,post_kind:"discussion"};
 assert.equal(canPinPermanentProfilePost(valid),true);
 for(const patch of [{status:"pending"},{post_kind:"story"},{expires_at:"2099-01-01"},{post_kind:undefined}])
  assert.equal(canPinPermanentProfilePost({...valid,...patch}),false);
});

test("profile layout prioritizes pins without mutating the chronological input or duplicating posts",()=>{
 const input=[{id:"1"},{id:"2",is_pinned:true},{id:"3",is_pinned:false},{id:"4",is_pinned:true}];
 assert.deepEqual(withProfilePinsFirst(input).map(post=>post.id),["2","4","1","3"]);
 assert.deepEqual(input.map(post=>post.id),["1","2","3","4"]);
});

test("pin update rechecks its permanent-post and owner boundaries at write time",()=>{
 const source=readFileSync(new URL("../../../app/api/hoopfeed/moderate/route.ts",import.meta.url),"utf8");
 const pin=source.slice(source.indexOf("// Profile-only pinning:"),source.indexOf("// Re-share permanent"));
 assert.match(pin,/!canPinPermanentProfilePost\(targetPost\)/);
 assert.match(pin,/\.eq\("id", postId\)\.eq\("author_id", user\.id\)/);
 assert.match(pin,/if \(pinned\) pinUpdate = pinUpdate\.eq\("status", "approved"\)\.is\("expires_at", null\)\.neq\("post_kind", "story"\)/);
});
