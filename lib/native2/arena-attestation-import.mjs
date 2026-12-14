// Offline operator adapter for an independently approved venue issuer.
// This is a proposed signed-envelope contract, not a claim about any existing
// provider. No public API, network, key generation or automatic approval.
import {createPublicKey,createHash,verify} from "node:crypto";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const fields=["id","issuerId","userId","gameId","venueId","observedAt"];
const fail=()=>Error("Arena evidence unavailable or unconfirmed");
export function verifyArenaEvidence({raw,signature,issuerId,publicKey,enabled=false,now=Date.now()}={}){
 if(enabled!==true||!Buffer.isBuffer(raw)||raw.length<1||raw.length>2048||
 typeof signature!=="string"||!/^[A-Za-z0-9_-]{86}$/.test(signature)||
 typeof issuerId!=="string"||!uuid.test(issuerId)||typeof publicKey!=="string"||publicKey.length>4096||
 !Number.isSafeInteger(now)||now<0)throw fail();
 try{
  const key=createPublicKey(publicKey);
  if(key.asymmetricKeyType!=="ed25519")throw fail();
  const bytes=Buffer.from(raw),sig=Buffer.from(signature,"base64url");
  if(sig.length!==64||sig.toString("base64url")!==signature||!verify(null,Buffer.concat([Buffer.from("HoopCheck Arena evidence v1\n"),bytes]),key,sig))throw fail();
  const decoded=new TextDecoder("utf-8",{fatal:true}).decode(bytes),event=JSON.parse(decoded);
  if(!event||typeof event!=="object"||Array.isArray(event)||Object.keys(event).length!==fields.length||
     !fields.every(k=>typeof event[k]==="string")||!fields.slice(0,5).every(k=>uuid.test(event[k]))||
     event.issuerId!==issuerId||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(event.observedAt))throw fail();
  const observed=Date.parse(event.observedAt);
  if(!Number.isFinite(observed)||new Date(observed).toISOString()!==event.observedAt||observed>now)throw fail();
  // Require a single canonical encoding, eliminating duplicate keys,
  // reordered fields, alternate escapes and ambiguous signed representations.
  const canonical=JSON.stringify(Object.fromEntries(fields.map(k=>[k,event[k]])));
  if(decoded!==canonical)throw fail();
  return {...event,digest:createHash("sha256").update(bytes).digest("hex")};
 }catch{throw fail();}
}
export async function importApprovedArenaEvidence({query,...options}={}){
 if(typeof query!=="function")throw fail();
 const e=verifyArenaEvidence(options);
 // Only an approved direct PostgreSQL operator connection may supply query.
 // Not a browser client, Supabase service role or caller-provided RPC.
 const result=await query("select public.import_native2_arena_attestation($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::text,$7::timestamptz) as imported",
 [e.id,e.issuerId,e.userId,e.gameId,e.venueId,e.digest,e.observedAt]);
 if(result?.rows?.length!==1||result.rows[0]?.imported!==true)throw fail();
 return {state:"pending_review"};
}
