import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {chromium} from "playwright";
import ts from "typescript";

const require=createRequire(import.meta.url);
const fixture=JSON.parse(await readFile(new URL("./fixtures/reels-hls-synthetic.json",import.meta.url),"utf8"));
let browser;
try {
  // Checked-in synthetic VOD; no runtime encoder, provider request or real user video.
  const code=ts.transpileModule(await readFile(new URL("../lib/hoopreels/web-signed-playback.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  browser=await chromium.launch({channel:"chrome",headless:true,args:["--autoplay-policy=no-user-gesture-required"]});
  const page=await browser.newPage();
  const requests=[];
  await page.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==="stream.mux.com"){
      const name=url.pathname.slice(1);
      if(!/^(index\.m3u8|index\d+\.m4s|init\.mp4)$/.test(name)){await route.abort();return;}
      requests.push(name);
      await route.fulfill({status:200,contentType:name.endsWith(".m3u8")?"application/vnd.apple.mpegurl":"video/mp4",headers:{"access-control-allow-origin":"*","cache-control":"no-store"},body:name.endsWith(".m3u8")?fixture[name]:Buffer.from(fixture[name],"base64")});
    }else if(url.hostname==="image.mux.com"){await route.fulfill({status:204});}
    else {await route.abort();}
  });
  await page.setContent('<video id="reel" muted playsinline controls></video>');
  await page.addScriptTag({path:require.resolve("hls.js")});
  assert.equal(await page.evaluate(()=>globalThis.Hls.isSupported()),true,"Hosted Chrome must support MSE");
  await page.addScriptTag({content:code.replace("export function startSignedWebPlayback","function startSignedWebPlayback")+"\nglobalThis.hcStart=startSignedWebPlayback;"});
  await page.evaluate(()=>{
    const video=document.getElementById("reel");
    Object.defineProperty(video,"canPlayType",{value:()=>""});
    globalThis.hcStatus=[];
    globalThis.hcStop=globalThis.hcStart(video,{hlsUrl:"https://stream.mux.com/index.m3u8?token=synthetic.test.token",posterUrl:"https://image.mux.com/test/thumbnail.jpg?token=synthetic.test.token",expiresAt:Date.now()+120000},document,status=>globalThis.hcStatus.push(status),async()=>({default:globalThis.Hls}));
  });
  await page.waitForFunction(()=>document.getElementById("reel").readyState>=2,{},{timeout:15000});
  await page.evaluate(()=>document.getElementById("reel").play());
  await page.waitForFunction(()=>document.getElementById("reel").currentTime>0.15,{},{timeout:10000});
  assert.ok(requests.includes("index.m3u8")&&requests.includes("init.mp4")&&requests.some(n=>n.endsWith(".m4s")));
  const result=await page.evaluate(()=>{
    const video=document.getElementById("reel");
    const status=globalThis.hcStatus.slice();
    globalThis.hcStop();
    return {status,src:video.getAttribute("src"),poster:video.getAttribute("poster"),paused:video.paused};
  });
  assert.deepEqual(result,{status:["ready"],src:null,poster:null,paused:true});
  console.log("Signed Reel offline Chrome MSE manifest, segments, playback and teardown passed.");
  // Use the actual local exporter with a synthetic fragmented MP4, not a mocked receipt.
  const compile=async path=>ts.transpileModule(await readFile(new URL(path,import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const policy=await compile("../lib/hoopreels/browser-segment-policy.ts");
  const exporter=await compile("../lib/hoopreels/browser-segment-export.ts");
  await page.addScriptTag({content:"(()=>{const exports={};"+policy+";globalThis.hcClipPolicy=exports;})();"});
  await page.addScriptTag({content:"(()=>{const exports={};const require=name=>{if(name==='./browser-segment-policy')return globalThis.hcClipPolicy;throw Error(name);};"+exporter+";globalThis.hcClipExport=exports;})();"});
  const rendered=await page.evaluate(async({init,first,second})=>{
    const api=globalThis.hcClipExport;
    if(!api.browserReelAvailable())throw Error("Hosted Chrome does not support local export.");
    const bytes=[init,first,second].map(s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
    const file=new File(bytes,"synthetic.mp4",{type:"video/mp4"});
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),30000);
    try{
      const duration=await api.inspectBrowserClip(file,controller.signal);
      if(duration<1.5)throw Error("Synthetic input duration was not verified.");
      const a={id:"a",file,size:file.size,duration,start:0.2,end:0.8};
      const b={id:"b",file,size:file.size,duration,start:0.9,end:1.5};
      const single=await api.exportBrowserReel([a],controller.signal);
      const singleDuration=await api.inspectBrowserClip(single,controller.signal);
      const combined=await api.exportBrowserReel([b,a],controller.signal);
      const combinedDuration=await api.inspectBrowserClip(combined,controller.signal);
      const canceled=new AbortController();canceled.abort();
      let rejected=false;try{await api.exportBrowserReel([a,b],canceled.signal);}catch{rejected=true;}
      return {singleSize:single.size,singleDuration,combinedSize:combined.size,combinedDuration,rejected};
    }finally{clearTimeout(timer);}
  },{init:fixture["init.mp4"],first:fixture["index0.m4s"],second:fixture["index1.m4s"]});
  assert.ok(rendered.singleSize>0&&rendered.combinedSize>0&&rendered.singleDuration>0&&Math.abs(rendered.singleDuration-0.6)<=0.75&&Math.abs(rendered.combinedDuration-1.2)<=0.75&&rendered.rejected);
  console.log("Local Reel single trim, multi-clip export, actual media decode and cancellation passed.");
} finally {
  await browser?.close();
}
