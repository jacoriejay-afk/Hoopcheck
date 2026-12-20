import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createFramePreview} from "../src/native/framePreview.ts";
function frames(){
 let next=0;
 const scheduled=new Map(),cancelled=[];
 return {scheduled,cancelled,request:cb=>{const id=next++;scheduled.set(id,cb);return id;},cancel:id=>{cancelled.push(id);},run:id=>{const fn=scheduled.get(id);scheduled.delete(id);fn();}};
}
test("many pointer events queue one render with the full latest stroke, not discarded points",()=>{
 const f=frames(),renders=[],preview=createFramePreview(f.request,f.cancel,v=>renders.push(v));
 let stroke=[];
 for(let i=0;i<120;i++){stroke=[...stroke,{x:i,y:i}];preview.queue(stroke);}
 assert.equal(f.scheduled.size,1);
 assert.deepEqual(renders,[]);
 f.run(0);
 assert.deepEqual(renders,[stroke]);assert.equal(renders[0].length,120);
 preview.queue([...stroke,{x:120,y:120}]);f.run(1);assert.equal(renders[1].length,121);
});
test("a late cancelled frame cannot redraw an ended gesture or steal the next stroke's render",()=>{
 const f=frames(),renders=[],preview=createFramePreview(f.request,f.cancel,v=>renders.push(v));
 preview.queue("old");preview.cancel();preview.queue("new");
 assert.deepEqual(f.cancelled,[0]);
 f.run(0);assert.deepEqual(renders,[]);
 f.run(1);assert.deepEqual(renders,["new"]);
 preview.queue("cancelled on unmount");preview.cancel();f.run(2);assert.deepEqual(renders,["new"]);
});
test("photo canvas retains immutable completed strokes and commits the canonical latest gesture even between frames",()=>{
 const s=readFileSync(new URL("../components/HoopCamPhotoCanvas.native.tsx",import.meta.url),"utf8");
 assert.match(s,/const completedStrokes=useMemo\(\(\)=>edit\.strokes\.map[\s\S]*?\[edit\.strokes,viewW,viewH,short\]\)/);
 assert.match(s,/\{completedStrokes\}\s*\{active\?<Polyline/);
 assert.match(s,/const imageSource=useMemo\(\(\)=>\(\{uri:photo\.uri\}\),\[photo\.uri\]\)/);
 assert.match(s,/stroke\.current=\{\.\.\.s,points:\[\.\.\.s\.points,p\]\};strokePreview\.queue\(stroke\.current\)/);
 assert.match(s,/function finish\(e:GestureResponderEvent\)\{const s=stroke\.current,g=drag\.current;strokePreview\.cancel\(\);[\s\S]*?if\(s&&s\.points\.length>=2\)commit\(\{\.\.\.editRef\.current,strokes:\[\.\.\.editRef\.current\.strokes,s\]\}\)/);
 assert.match(s,/function cancel\(\)\{strokePreview\.cancel\(\);stroke\.current=null/);
 assert.match(s,/live\.current=false;revision\.current\+\+;strokePreview\.cancel\(\)/);
 assert.match(s,/if\(state!=="active"\)\{revision\.current\+\+;strokePreview\.cancel\(\)/);
 assert.match(s,/node\.toDataURL/);
});
