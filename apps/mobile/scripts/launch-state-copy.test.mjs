import assert from "node:assert/strict";
import {test} from "node:test";
import {nativeLanguageCopy,nativeDirection} from "../src/native/languageCopy.ts";
import {launchStateText} from "../src/native/launchStateCopy.ts";

test("release-state headings cover all supported locales without translating user content",()=>{
  assert.equal(Object.keys(nativeLanguageCopy).length,19);
  for(const language of Object.keys(nativeLanguageCopy)){
    for(const heading of ["HoopFeed couldn’t load","Privacy check incomplete","More posts to check","Post unavailable","Nothing saved yet","No matching posts","You’re caught up","Player Market is not available yet"]){
      const text=launchStateText(language,heading);
      assert.equal(typeof text,"string");
      assert.ok(text.trim());
      if(language!=="en")assert.notEqual(text,heading);
    }
    assert.equal(launchStateText(language,"New post body from a member"),null);
  }
  assert.equal(nativeDirection("ar"),"rtl");
  assert.equal(nativeDirection("he"),"rtl");
});
