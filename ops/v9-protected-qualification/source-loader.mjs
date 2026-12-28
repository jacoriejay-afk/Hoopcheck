// REVIEW ONLY. Exact production-source dependency loader, no broad TS resolution.
import {register,stripTypeScriptTypes} from 'node:module';import {isMainThread} from 'node:worker_threads';import {readFile} from 'node:fs/promises';
if(isMainThread)register(import.meta.url,import.meta.url);
const allowed=new Set(["app/api/hoopfeed/moderate/route.ts", "apps/mobile/src/native/replyGifs.ts", "lib/auth/mfa-core.ts", "lib/hoopfeed/content-origin.ts", "lib/hoopfeed/photo-story-ack.ts", "lib/hoopfeed/post-screening.ts", "lib/hoopfeed/profile-pins.ts", "lib/hoopfeed/trust-screening.ts", "lib/hoopfeed/video-source-review.ts", "lib/hoopfeed/visual-review.ts", "lib/membership-tier.ts", "lib/server/comment-media-v9-jwks.ts","lib/server/comment-media-v9-protected-transport.ts","lib/server/comment-media-v9-protected-lockdown.ts","lib/server/comment-media-v9-qualification.ts","lib/server/comment-media-authorizer.ts","lib/server/comment-media-intake.ts","lib/server/comment-media-review.ts","lib/server/comment-media-inline-export-review.ts","apps/mobile/src/native/accountExport.ts","apps/mobile/src/native/firstPartyJsonTypes.ts"].map(p=>new URL("../../"+p,import.meta.url).href));
export async function resolve(specifier,context,nextResolve){
 if(allowed.has(context.parentURL)){
  if(specifier==='next/server')return nextResolve('next/server.js',context);
  if(specifier.startsWith('.')){const u=new URL(specifier,context.parentURL).href;for(const x of [u,u+'.ts'])if(allowed.has(x))return {url:x,shortCircuit:true};}
 }
 return nextResolve(specifier,context);
}
export async function load(url,context,nextLoad){
 if(!allowed.has(url))return nextLoad(url,context);
 return {format:'module',source:stripTypeScriptTypes(await readFile(new URL(url),'utf8')),shortCircuit:true};
}
