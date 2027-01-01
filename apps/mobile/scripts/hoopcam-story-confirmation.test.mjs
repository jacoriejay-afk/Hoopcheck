import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";

const composer=readFileSync(new URL("../components/MediaPostComposer.tsx",import.meta.url),"utf8");
const implementation=composer.slice(composer.indexOf("  async function publishCameraStory(){"),composer.indexOf("  async function publish() {")).replace("const audience:StoryAudience=", "const audience=");
class PublicationUnconfirmed extends Error {}
async function run({policy,chosen="community",fail,changeOwner=false,hide=false,canPublish=true,storyPublished=null,cameraFeedPublished=null}){
 const photo={uri:"file:/camera.jpg"},scope={enabled:true,userId:"owner",revision:1};
 const seen={requests:0,redirects:0,confirmations:[],messages:[],uncertain:[],cleared:0,posting:[],destinations:[]};
 const execute=new Function("ctx", "with(ctx){"+implementation+";return publishCameraStory();}");
 await execute({
  photoStoriesEnabled:true,communityPhotoStoriesEnabled:policy,storyAudience:chosen,
  cameraPhoto:photo,canPublish,enabled:true,photos:[photo],working:{current:false},
  unconfirmed:false,storyUnconfirmed:false,storyPublished,cameraFeedPublished,publicationBlocked:false,originReviewRequired:false,
  generation:{current:1},captureScope:{current:scope},userId:"owner",controller:{current:null},
  setBusy(){},setUploading(){},setCameraPosting(v){seen.posting.push(v)},setMessage(v){seen.messages.push(v)},caption:"story",
  AbortController,setTimeout,clearTimeout,PublicationUnconfirmed,process:{env:{}},
  expoPhotoBody(){},firstPartyMediaFetch(){},token:async()=>"token",awaitAbortable:f=>f(),
  publishPhotoStory:async(...args)=>{seen.requests++;assert.equal(seen.posting.at(-1),"story","posting feedback must precede the request");seen.audience=args[8];seen.policy=args[9];if(changeOwner){scope.userId="switched";scope.revision++;}if(hide){scope.enabled=false;scope.revision++;}if(fail)throw fail;},
  setPhotos(){seen.cleared++},setPreviousCameraPhoto(){},setCameraDestinationSheet(v){seen.destinations.push(v)},setStoryPublished(v){seen.confirmations.push(v)},
  setStoryUnconfirmed(v){seen.uncertain.push(v)},onPublished(){seen.redirects++},
 });
 return seen;
}
test("HoopCam publishes to followers only without community policy, and retains an explicit confirmation",async()=>{
 const seen=await run({policy:false});
 assert.equal(seen.requests,1);
 assert.equal(seen.audience,"followers");
 assert.equal(seen.policy,false);
 assert.equal(seen.redirects,0);
 assert.equal(seen.cleared,1);
 assert.deepEqual(seen.destinations,[]);
 assert.deepEqual(seen.posting,["story",null]);
 assert.deepEqual(seen.confirmations,[{owner:"owner",audience:"followers"}]);
 assert.match(composer,/if\(cameraPhoto&&\(storyPublished\?\.owner===userId\|\|cameraFeedPublished\?\.owner===userId\)\)return cameraPhotoSuspended\|\|!enabled\?null/);
});
test("HoopCam community Story is policy-gated and still has no direct auto-post or access bypass",async()=>{
 const seen=await run({policy:true});
 assert.equal(seen.audience,"community");
 assert.equal(seen.policy,true);
 assert.equal((await run({policy:true,canPublish:false})).requests,0);
 assert.match(composer,/photoStoriesEnabled&&communityPhotoStoriesEnabled\?<Button secondary accessibilityRole="radio"/);
});
test("HoopCam retains the draft on unconfirmed publication and hides any old-account success",async()=>{
 const uncertain=await run({policy:true,fail:new PublicationUnconfirmed("unknown")});
 assert.deepEqual(uncertain.uncertain,[true]);
 assert.equal(uncertain.cleared,0);
 assert.deepEqual(uncertain.posting,["story",null]);
 assert.deepEqual(uncertain.confirmations,[]);
 const switched=await run({policy:true,changeOwner:true});
 assert.equal(switched.cleared,0);
 assert.deepEqual(switched.confirmations,[]);
});
test("temporarily hiding a same-owner camera does not unlock an unconfirmed Story",async()=>{
 const seen=await run({policy:false,hide:true,fail:new PublicationUnconfirmed("unknown")});
 assert.deepEqual(seen.uncertain,[true]);
 assert.equal(seen.cleared,0);
});

test("a confirmed draft cannot publish a second Story",async()=>{
 const seen=await run({policy:true,storyPublished:{owner:"owner",audience:"community"}});
 assert.equal(seen.requests,0);
 assert.deepEqual(seen.posting,[]);
 const confirmedFeed=await run({policy:true,cameraFeedPublished:{owner:"owner",postId:"exact-confirmed-post"}});
 assert.equal(confirmedFeed.requests,0);
 assert.deepEqual(confirmedFeed.posting,[]);
});

test("photo review offers one guarded decision; selection alone never publishes",()=>{
 const review=composer.slice(composer.indexOf('testID="hoopcam-photo-review"'),composer.indexOf('  </KeyboardAvoidingView>:null}</>;'));
 assert.doesNotMatch(review,/<Sheet open=|setCameraDestinationSheet/);
 assert.match(review,/cameraPhotoCaptionControl[\s\S]*accessibilityRole="radiogroup"/);
 assert.match(review,/photoStoriesEnabled&&communityPhotoStoriesEnabled[\s\S]*setStoryAudience\("community"\);setCameraDestination\("story"\)/);
 assert.equal([...review.matchAll(/void publishCameraStory\(\)/g)].length,1);
 assert.match(review,/if\(cameraDestination==="story"\)void publishCameraStory\(\);else void publish\(\)/);
 assert.doesNotMatch(review,/sendCameraPhoto\(|Send in HoopChat/);
 assert.match(review,/cameraPhotoShare\?<Button/);
 assert.match(review,/externalShare/);
});
