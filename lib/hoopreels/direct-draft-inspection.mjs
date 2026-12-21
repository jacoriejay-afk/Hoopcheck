// Review-only bridge to the existing bounded video decoder. No Storage
// credentials, network adapter, DB write, safety approval, or provider call.
import {inspectVideoBytes} from "../../scripts/run-story-video-inspection.mjs";

const bucket="hoopreels-private-drafts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const maxBytes=50*1024*1024;
const unavailable=()=>Error("Exact private Reel source unavailable.");
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const stamp=s=>typeof s==="string"&&s.length<=40&&/^\d{4}-\d{2}-\d{2}T/.test(s)&&Number.isFinite(Date.parse(s));
const validId=s=>typeof s==="string"&&uuid.test(s);

function sourceFor(owner,draft,source){
 if(!validId(owner)||!validId(draft)||!source||source.state!=="staged_private"
  ||source.ownerId!==owner||source.draftId!==draft||source.bucket!==bucket
  ||source.path!==owner+"/"+draft+".mp4"||!validId(source.objectId)
  ||typeof source.version!=="string"||!source.version||source.version.length>256||/\s/.test(source.version)
  ||!stamp(source.updatedAt)||source.mime!=="video/mp4"||!integer(source.size,1,maxBytes))throw unavailable();
 const {path,objectId,version,updatedAt,size,mime}=source;
 return Object.freeze({bucket,path,objectId,version,updatedAt,size,mime});
}

/**
 * readExact is an isolated server adapter that must pin the actual storage
 * GET to the version handed to it and limit incoming bytes before buffering.
 * Its binding must be sourced from Storage, not copied from the request.
 * isStillCurrent checks the database for this exact owned source, including
 * withdrawal, expiry, account/media permission, and the same version. Neither
 * callback belongs to a client API. A successful decode is not moderation.
 */
export async function inspectDirectReelDraft({owner,draft,source,readExact,isStillCurrent}){
 const key=sourceFor(owner,draft,source);
 if(await isStillCurrent({owner,draft,key})!==true)throw unavailable();
 const result=await readExact(key);
 if(!result||!Buffer.isBuffer(result.bytes)||result.bytes.length!==key.size
  ||Object.keys(key).some(k=>result.binding?.[k]!==key[k]))throw unavailable();
 if(await isStillCurrent({owner,draft,key})!==true)throw unavailable();
 const facts=await inspectVideoBytes(result.bytes,key.mime);
 if(facts.state!=="verified"||!sha.test(facts.sha256)||!integer(facts.duration_ms,1,60000)
  ||!integer(facts.width,1,1920)||!integer(facts.height,1,1920)||typeof facts.audio!=="boolean")throw unavailable();
 if(await isStillCurrent({owner,draft,key})!==true)throw unavailable();
 return {
  ownerId:owner,draftId:draft,objectId:key.objectId,version:key.version,updatedAt:key.updatedAt,
  size:key.size,mime:key.mime,sha256:facts.sha256,durationMs:facts.duration_ms,
  width:facts.width,height:facts.height,audio:facts.audio,result:"decoded_private_source",
 };
}
