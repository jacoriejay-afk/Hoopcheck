import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {validateStoryVideoInput} from "../src/native/storyVideoStaging.ts";

const source=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
const command=source.slice(source.indexOf(" async function submitVideoStory("),source.indexOf(" function completeFeed("))
 .replace("receipt:HighlightRenderReceipt","receipt");
function harness({enabled=true,fail=false,changedOwner=false}={}){
 const receipt={uri:"file:///rendered.mp4"};
 const id="faef62ad-aa4c-41bc-b306-3fd678f9f755";
 const asOwner={current:true};
 const uploads=[],messages=[],routes=[],confirmed=[];
 let unsettled=fail;
 const run=new Function("ctx","with(ctx){"+command+";return submitVideoStory;}");
 const submit=run({hoopCamStoriesAvailable:enabled,lock:{current:false},generation:{current:1},current:()=>asOwner.current,
  canWriteFeed:true,brandedRef:{current:receipt},consent:true,storyUploads:{current:new WeakMap()},randomUUID:()=>id,
  router:{navigate:path=>routes.push(path)},setBusy(){},setStoryPendingReceipt(){},setMessage:v=>messages.push(v),setConfirmedStoryReceipt:value=>confirmed.push(value),hoopCamPreviewLifetime:{hold(){return ()=>{};}},
  uploadAbort:{current:null},mounted:{current:true},setTimeout,clearTimeout,AbortController,process:{env:{}},
  authorizeFeed:async()=>({token:"owner-token",video:{type:"video/mp4",size:20,durationMs:4200}}),
  validateStoryVideoInput,owner:"owner",uploadVideoFile(){},firstPartyMediaFetch(){},
  stageVideoStoryDraft:async(_api,_project,owner,token,input)=>{uploads.push({owner,token,input});if(changedOwner)asOwner.current=false;if(unsettled){unsettled=false;throw Error("lost response");}},
  readCurrentOwnerToken:async()=>"owner-token"
 });
 return {submit:()=>submit(receipt),uploads,messages,routes,id,receipt,confirmed};
}
test("HoopCam sends one private Story upload before exposing the status entry, never claims publication",async()=>{
 const h=harness();
 await h.submit();
 assert.deepEqual(h.uploads,[{owner:"owner",token:"owner-token",input:{id:h.id,content_type:"video/mp4",size:20,duration_ms:4200}}]);
 assert.match(h.messages.at(-1),/isn’t published/);
 assert.deepEqual(h.confirmed,[h.receipt]);
 assert.equal(h.routes.length,0);
 await h.submit();
 assert.equal(h.uploads.length,1);
 assert.deepEqual(h.routes,[{pathname:"/feed",params:{stories:"1"}}]);
 assert.doesNotMatch(command,/publishReviewedVideoStory|publishMediaPost/);
});
test("HoopCam retries an ambiguous private upload with the same ID",async()=>{
 const h=harness({fail:true});await h.submit();assert.match(h.messages.at(-1),/not confirmed/);
 await h.submit();assert.deepEqual(h.confirmed,[h.receipt]);assert.equal(h.uploads.length,2);assert.equal(h.uploads[0].input.id,h.uploads[1].input.id);
});
test("video intake is default off and does not show another account’s receipt",async()=>{
 const off=harness({enabled:false});await off.submit();assert.equal(off.uploads.length,0);assert.deepEqual(off.confirmed,[]);
 const swapped=harness({changedOwner:true});await swapped.submit();assert.equal(swapped.routes.length,0);assert.deepEqual(swapped.confirmed,[]);assert.doesNotMatch(swapped.messages.at(-1),/received/);
 for(const flag of ["STAGING","REVIEW_LIFECYCLE"])assert.ok(source.includes("EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_"+flag+"_ENABLED"));
 assert.match(source,/EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED/);
});


test("the story plus opens HoopCam while the rail still opens existing stories",()=>{
 const rail=readFileSync(new URL("../components/HoopStoriesRail.tsx",import.meta.url),"utf8");
 assert.match(rail,/testID="hoopstories-your-story"[^>]*onPress=\{ownStory\?\(\)=>openStory\(ownStory\):create\}/);
 assert.match(rail,/onPress=\{\(\)=>openStory\(unseen\?\?row\)\}/);
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 const dashboard=readFileSync(new URL("../app/dashboard.tsx",import.meta.url),"utf8");
 assert.match(feed,/<HoopStoriesRail[^\n]*onCreate=\{[^\n]*pathname:\"\/account\/highlight-camera\"[^\n]*story:\"1\"/);
 assert.doesNotMatch(dashboard,/<HoopStoriesRail/);
});
