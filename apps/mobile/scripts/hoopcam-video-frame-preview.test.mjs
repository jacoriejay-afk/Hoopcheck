import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createFramePreview} from "../src/native/framePreview.ts";
import {cameraTimelineDrag} from "../src/native/hoopCamTimeline.ts";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
function frames(){
 let next=0;
 const queued=new Map(),rendered=[];
 const frame=createFramePreview(cb=>{const id=next++;queued.set(id,cb);return id;},()=>{},v=>rendered.push(v));
 return {queued,rendered,frame,run:id=>{const fn=queued.get(id);queued.delete(id);fn();}};
}
test("drawing frame coalescing retains every accepted point, including the final point before release",()=>{
 const f=frames();let stroke={color:"orange",points:[]};
 for(let i=0;i<120;i++){stroke={...stroke,points:[...stroke.points,{x:i,y:i}]};f.frame.queue(stroke);}
 assert.equal(f.queued.size,1);
 assert.deepEqual(f.rendered,[]);
 f.frame.cancel(); // release commits the authoritative stroke separately
 const committed=stroke;
 f.run(0);
 assert.deepEqual(f.rendered,[]);
 assert.equal(committed.points.length,120);
 assert.deepEqual(committed.points.at(-1),{x:119,y:119});
});
test("trim queued movement cannot overwrite the exact release or a later drag",()=>{
 const f=frames(),trim={startMs:1000,endMs:9000};
 for(let dx=0;dx<150;dx++)f.frame.queue(cameraTimelineDrag("start",dx,300,10000,trim,0));
 assert.equal(f.queued.size,1);
 const release=cameraTimelineDrag("start",200,300,10000,trim,0);
 f.frame.cancel();
 const following=cameraTimelineDrag("playhead",150,300,10000,release.trim,0);
 f.frame.queue(following);
 f.run(0);assert.deepEqual(f.rendered,[]);
 f.run(1);assert.deepEqual(f.rendered,[following]);
 assert.equal(release.trim.startMs,7667);
 assert.deepEqual(following.trim,release.trim);
});
test("the actual video editor caches completed strokes and cancels transient work on release, tool change and unmount",()=>{
 const s=read("components/HoopCamDrawingEditor.tsx"),l=read("components/HoopCamPreviewLayers.tsx"),c=read("components/PrivateVideoCapture.tsx");
 assert.match(s,/const completed=useMemo\(\(\)=>strokes\.map[\s\S]*?,\[strokes\]\)/);
 assert.match(s,/current\.current=next;preview\.queue\(next\)/);
 assert.match(s,/const stroke=current\.current;preview\.cancel\(\);current\.current=null;setActive\(null\);[\s\S]*?onChange\(\[\.\.\.strokes,stroke\]\)/);
 assert.match(s,/useLayoutEffect\(\(\)=>\{preview\.cancel\(\);current\.current=null;setActive\(null\);\},\[preview,enabled,busy,width,height\]\)/);
 assert.match(s,/useEffect\(\(\)=>\(\)=>preview\.cancel\(\),\[preview\]\)/);
 assert.match(s,/function cancel\(\)\{preview\.cancel\(\)/);
 assert.match(l,/const completed=useMemo\(\(\)=>drawing\.map[\s\S]*?,\[drawing\]\)/);
 assert.match(c,/enabled=\{activeTool==="drawing"&&!branded\}/);
 assert.match(c,/<HoopCamTrimTimeline[\s\S]*?start=\{trimStart\} end=\{trimEnd\} busy=\{common\.busy\}/);
});
test("the timeline queues only local preview values and seeks/commits on release",()=>{
 const s=read("components/HoopCamTrimTimeline.tsx");
 assert.match(s,/cameraTimelineDrag\(state\.kind,e\.nativeEvent\.pageX-state\.x,state\.width,state\.duration,state\.initial\.trim,state\.initial\.playhead\)/);
 assert.match(s,/if\(finish\)\{previewFrame\.cancel\(\);drag\.current=null;setPreview\(null\);apply\(state\.kind,next\);\}else previewFrame\.queue\(next\)/);
 assert.match(s,/onResponderTerminate=\{\(\)=>\{previewFrame\.cancel\(\);drag\.current=null;setPreview\(null\);\}\}/);
 assert.match(s,/if\(drag\.current&&\(disabled\|\|drag\.current\.duration!==duration\|\|drag\.current\.width!==width\)\)\{previewFrame\.cancel\(\)/);
 assert.match(s,/onAccessibilityAction/);
});
