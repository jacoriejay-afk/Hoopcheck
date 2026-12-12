import assert from "node:assert/strict";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {chromium} from "playwright";
import ts from "typescript";

const require=createRequire(import.meta.url);
const directory=await mkdtemp(join(tmpdir(),"hc-hls-"));
let browser;
try {
  // A locally generated synthetic VOD, never a provider request or real user video.
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=c=black:s=160x96:r=25","-t","2","-c:v","libx264","-pix_fmt","yuv420p","-g","25","-hls_time","1","-hls_playlist_type","vod","-hls_segment_type","fmp4","-f","hls",join(directory,"index.m3u8")],{timeout:20000});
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
      await route.fulfill({status:200,contentType:name.endsWith(".m3u8")?"application/vnd.apple.mpegurl":"video/mp4",headers:{"access-control-allow-origin":"*","cache-control":"no-store"},body:await readFile(join(directory,name))});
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
} finally {
  await browser?.close();
  await rm(directory,{recursive:true,force:true});
}
