// Review-only worker core. Only a protected, independently verified durable journal adapter may supply proof/guards.
// No HTTP route, hosted registration, storage credentials or production activation here.
const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const uuidRe=new RegExp('^'+uuid+'$');
const paths=Object.freeze({'hoopfeed-private-images':new RegExp('^'+uuid+'/'+uuid+'\\.(jpg|jpeg|png|webp)$'),'hoopfeed-private-videos':new RegExp('^'+uuid+'/'+uuid+'\\.(mp4|webm|mov)$')});
const unavailable=()=>new Error('Withdrawal cleanup requires reconciliation');
const own=(proof)=>{
 if(!proof||!Object.hasOwn(paths,proof.bucket)||!paths[proof.bucket].test(proof.path??'')||!uuidRe.test(proof.ownerId??'')||!uuidRe.test(proof.objectId??'')||!uuidRe.test(proof.fence??'')||!proof.path.startsWith(proof.ownerId+'/')||typeof proof.version!=='string'||proof.version.length<1||proof.version.length>256||/\s/.test(proof.version)||!['claimed','issued'].includes(proof.state))throw unavailable();
 const captured=Date.parse(proof.capturedAt),after=Date.parse(proof.notBefore);
 if(!Number.isFinite(captured)||!Number.isFinite(after)||after<captured+3*60*60*1000||Date.now()<after)throw unavailable();
 return Object.freeze({...proof});
};
function state(observed,proof){
 if(observed?.state==='absent_confirmed')return 'absent_confirmed';
 return observed?.state==='present'&&observed.bucket===proof.bucket&&observed.path===proof.path&&observed.objectId===proof.objectId&&observed.version===proof.version?'exact':'unknown';
}
export async function cleanupWithdrawnFeedObject({enabled=false,proof,storage,guards}={}){
 if(enabled!==true)return 'disabled';
 const p=own(proof);
 // guards.verify must recheck exclusive durable fence, original withdrawal,
 // no new references, current bucket privacy/versioning and owner-deletion/draft fences.
 const verify=async()=>{if(await guards.verify(p)!==true)throw unavailable()};
 // inspect must combine exact provider inventory and independent catalog evidence.
 // A missing HEAD, RPC failure, version conflict or incomplete list is UNKNOWN.
 const inspect=async()=>state(await guards.inspect(p),p);
 const confirm=async()=>{await verify();if(await guards.recordAbsent(p)!==true)throw unavailable();return 'confirmed';};
 await verify();
 const before=await inspect();
 if(before==='absent_confirmed')return confirm();
 if(before!=='exact'||p.state==='issued')return 'reconciliation_required';
 // Atomic, one-time durable "issued" transition BEFORE the sole provider call.
 // A crash or lost transition receipt is never retried as a new delete.
 if(await guards.markIssued(p)!==true)return 'reconciliation_required';
 await verify();
 const atDispatch=await inspect();
 if(atDispatch==='absent_confirmed')return confirm();
 if(atDispatch!=='exact')return 'reconciliation_required';
 try{await storage.remove([p.path]);}catch{/* A lost/unconfirmed response never permits another remove. */}
 await verify();
 if(await inspect()!=='absent_confirmed')return 'reconciliation_required';
 return confirm();
}
