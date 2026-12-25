import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const view=read("../components/PhotoStories.tsx");
test("native Story entry renders a viewer first and never falls into the old create form",()=>{
 const fallback=view.indexOf('if(Platform.OS!=="web")return <Modal visible');
 assert.ok(view.indexOf("if(current||chatTicket)return")<fallback);
 assert.ok(fallback<view.indexOf("Create a Story",fallback));
 assert.match(view.slice(fallback,view.indexOf('return <Modal visible presentationStyle="fullScreen" animationType={reduced?"none":"slide"}',fallback)),/Opening Story[\s\S]*Try again/);
});
test("a selected Story remains exact through retry, and viewer close returns to Feed on native",()=>{
 const intent=view.slice(view.indexOf("   if(id){"),view.indexOf("  }catch(error)"));
 assert.match(intent,/row\.id===id&&storyVisible\(row\)&&!verifiedBlocks\.current\.includes\(row\.author_id\)/);
 assert.match(intent,/if\(Platform\.OS==="web"\)initialEntry\.current=undefined/);
 assert.match(view,/const returnToRail=useCallback\(\(\)=>\{\s*if\(Platform\.OS!=="web"\)\{close\(\);return;\}/);
});
test("both native create entry points use HoopCam without relaxing the destination guard",()=>{
 const feed=read("../app/feed.tsx");
 const choose=feed.slice(feed.indexOf("function choosePostTarget"),feed.indexOf("async function shareComment"));
 assert.match(choose,/postDestinationState\(destination,destinationAccess\)!=="ready"\)return/);
 assert.match(choose,/destination==="story"[\s\S]*highlight-camera[\s\S]*story:"1"/);
 assert.match(choose,/if\(Platform\.OS==="web"\)\{setStoryResume\(null\);setInitialStoryId\(undefined\);setStoryOwner\(uid\);return;\}/);
 assert.match(feed,/onCreate=\{\(\)=>\{cameraReturn\.current=true;router\.push\(\{pathname:"\/account\/highlight-camera",params:\{capture:"1",fromFeed:"1",story:"1"\}/);
});

test("a newly blocked author cannot be selected and native block closes the viewer",()=>{
 assert.match(view,/stories\.filter\(row=>storyVisible\(row\)&&!verifiedBlocks\.current\.includes\(row\.author_id\)\)/);
 assert.match(view,/if\(Platform\.OS==="web"\)setSelected\(null\);else close\(\);void onBlock/);
});
