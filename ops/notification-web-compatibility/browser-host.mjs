// Protected ephemeral browser harness. No service credential enters renderer.
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {mkdtemp,readFile,rm,access} from "node:fs/promises";
import {constants} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {createRequire,stripTypeScriptTypes} from "node:module";
import {setTimeout as delay} from "node:timers/promises";
const PROJECT="https://oibsppyngtbfaitlxlvl.supabase.co";
const hold=x=>{if(!x)throw Error("browser held");};
const require=createRequire(import.meta.url);
const SDK=join(dirname(require.resolve("@supabase/supabase-js")),"../umd/supabase.js");
const candidates=["/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium"];
async function installedChrome(){for(const p of candidates){try{await access(p,constants.X_OK);return p;}catch{}}throw Error("preinstalled browser unavailable");}
async function readPort(profile,child){for(let i=0;i<60;i++){if(child.exitCode!==null||child.signalCode!==null)throw Error('browser exited');try{const [p]=(await readFile(join(profile,"DevToolsActivePort"),"utf8")).split("\n");if(/^\d{1,5}$/.test(p)&&Number(p)>0&&Number(p)<65536)return Number(p);}catch{}await delay(100);}throw Error("browser preflight held");}
function cdp(url){const ws=new WebSocket(url),pending=new Map();let n=0;const ready=new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});ws.addEventListener("message",e=>{const m=JSON.parse(e.data);const cb=pending.get(m.id);if(cb){pending.delete(m.id);m.error?cb.reject(Error("cdp held")):cb.resolve(m.result);}});return {async send(method,params={}){await ready;const id=++n;return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{pending.delete(id);reject(Error("cdp timeout"));},90000);pending.set(id,{resolve:v=>{clearTimeout(timeout);resolve(v)},reject:e=>{clearTimeout(timeout);reject(e)}});ws.send(JSON.stringify({id,method,params}));});},close(){ws.close();}}}
export async function openCompatibilityBrowser(){
 const bin=await installedChrome();
 const profile=await mkdtemp(join(tmpdir(),"hc-dm2-web-"));
 const staticFiles={
  "/": ["text/html; charset=utf-8","<!doctype html><meta charset=utf-8><script src=/sdk.js></script><script type=module src=/probe.mjs></script>"],
  "/sdk.js":["text/javascript; charset=utf-8",await readFile(SDK)],
  "/compat.mjs":["text/javascript; charset=utf-8",stripTypeScriptTypes(await readFile(new URL("../../lib/alerts/dm2-web-capability.ts",import.meta.url),"utf8"))],
  "/probe.mjs":["text/javascript; charset=utf-8",await readFile(new URL("./web-browser-probe.mjs",import.meta.url))]
 };
 const server=createServer((req,res)=>{const data=req.method==="GET"?staticFiles[req.url]:null;if(!data){res.writeHead(404);res.end();return;}res.writeHead(200,{"content-type":data[0],"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'self'; connect-src "+PROJECT+"; base-uri 'none'; frame-ancestors 'none'"});res.end(data[1]);});
 let child,session;
 const close=async()=>{try{session?.close();}catch{}if(child){child.kill("SIGTERM");for(let i=0;i<20&&child.exitCode===null;i++)await delay(50);if(child.exitCode===null)child.kill("SIGKILL");}server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true});};
 try{
  await new Promise((res,rej)=>{server.once("error",rej);server.listen(0,"127.0.0.1",res);});
  const web="http://127.0.0.1:"+server.address().port;
  // No ambient protected environment or service key inherited by Chrome.
  child=spawn(bin,["--headless=new","--no-first-run","--no-default-browser-check","--disable-background-networking","--disable-component-update","--disable-sync","--disable-default-apps","--disable-dev-shm-usage","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"--incognito","about:blank"],{stdio:"ignore",env:{PATH:"/usr/bin:/bin",HOME:profile,TMPDIR:profile,LANG:"C.UTF-8"}});
  child.once('error',()=>{});const port=await readPort(profile,child),local="http://127.0.0.1:"+port,targets=await fetch(local+"/json/list",{redirect:"error",signal:AbortSignal.timeout(3000)}).then(x=>x.json()),page=targets.find(x=>x.type==="page"&&typeof x.webSocketDebuggerUrl==="string");
  const ws=new URL(page?.webSocketDebuggerUrl??"");hold(ws.protocol==="ws:"&&["127.0.0.1","localhost"].includes(ws.hostname)&&Number(ws.port)===port&&!ws.username&&!ws.password);
  session=cdp(ws.href);await session.send("Page.enable");await session.send("Page.navigate",{url:web});
  let loaded=false;for(let i=0;i<60;i++){const r=await session.send("Runtime.evaluate",{expression:"typeof globalThis.runCompatibilityProbe === 'function' && typeof globalThis.supabase?.createClient === 'function'",returnByValue:true});if(r.result?.value===true){loaded=true;break;}await delay(100);}hold(loaded);
  return {async probe({anon,actors,message,conversation}){const input={anon,actors:actors.map(({slot,owner,accessToken})=>({slot,owner,accessToken})),message,conversation};const r=await session.send("Runtime.evaluate",{expression:"globalThis.runCompatibilityProbe("+JSON.stringify(input)+")",awaitPromise:true,returnByValue:true});hold(!r.exceptionDetails&&r.result?.value?.state==="actual_browser_cors_header_recipient_badge_mark_pass");return {state:"actual_browser_cors_header_recipient_badge_mark_pass"};},close};
 }catch{await close();throw Error("browser preflight held");}
}
