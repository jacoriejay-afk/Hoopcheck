// Trusted server/operator test-fixture coordinator. No public endpoint,
// client upload grant, real user media, or publication. The caller must supply
// an independently verified synthetic owner and approved bounded fixture.
import {randomUUID,createHash} from "node:crypto";
import {createMuxTestIngest} from "./mux-ingest.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const upload=/^[A-Za-z0-9_-]{8,120}$/;
const unavailable=()=>Error("Reel test ingestion unavailable or requires reconciliation");
export async function reserveMuxTestUpload({admin,ownerId,fixtureBytes,approvedFixture=false,env=process.env,providerFactory=createMuxTestIngest,newId=randomUUID}={}){
 if(env.HOOPREELS_MUX_TEST_INGEST_ENABLED!=="true"||approvedFixture!==true||!admin||
 typeof ownerId!=="string"||!uuid.test(ownerId)||!Number.isSafeInteger(fixtureBytes)||fixtureBytes<1||fixtureBytes>10485760)throw unavailable();
 const reservationId=newId();
 if(typeof reservationId!=="string"||!uuid.test(reservationId))throw unavailable();
 // Factory validates provider config before consuming the finite attempt.
 const provider=providerFactory({env});
 const scope={p_owner:ownerId,p_reservation:reservationId};
 const reserved=await admin.rpc("reserve_hoopreels_test_ingest",{...scope,p_size:fixtureBytes});
 if(reserved.error||reserved.data!==true)throw unavailable();
 let grant;
 try{
  grant=await provider.create(reservationId);
  if(typeof grant?.uploadId!=="string"||!upload.test(grant.uploadId)||typeof grant.uploadUrl!=="string"||grant.expiresInSeconds!==600)throw unavailable();
 }catch{
  // A POST may have succeeded even if the receipt was lost. Never retry or
  // attempt cancellation by guessing the provider ID. Keep the durable record.
  try{await admin.rpc("finish_hoopreels_test_ingest",{...scope,p_upload_id:null});}catch{/* creation remains reserved */ }
  throw unavailable();
 }
 // Do not log or persist the URL. Release it only to the trusted operator
 // adapter after exact durable ACK and fresh owner eligibility in the DB.
 const finished=await admin.rpc("finish_hoopreels_test_ingest",{...scope,p_upload_id:grant.uploadId});
 if(finished.error||finished.data!=="issued")throw unavailable();
 return {reservationId,uploadId:grant.uploadId,uploadUrl:grant.uploadUrl,expiresInSeconds:600};
}

// Operator-only connection from the durable reservation to an actual bounded
// direct upload. A digest configured independently of the file proves the
// reviewed fixture bytes match; it does not grant media or identity approval.
// Every execution reserves a fresh, non-reusable attempt before the PUT.
// The attempt remains consumed even when the transfer outcome is unknown.
export async function ingestApprovedMuxFixture({admin,ownerId,bytes,approvedFixture=false,env=process.env,providerFactory=createMuxTestIngest,newId=randomUUID}={}){
 if(env.HOOPREELS_MUX_TEST_INGEST_ENABLED!=="true"||approvedFixture!==true||
    !Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>10485760||
    !/^[0-9a-f]{64}$/.test(env.HOOPREELS_MUX_APPROVED_FIXTURE_SHA256??""))throw unavailable();
 // Isolate the bytes from a mutable caller buffer across asynchronous steps.
 const fixture=Buffer.from(bytes);
 if(fixture.toString("ascii",4,8)!=="ftyp"||
    createHash("sha256").update(fixture).digest("hex")!==env.HOOPREELS_MUX_APPROVED_FIXTURE_SHA256)throw unavailable();
 const provider=providerFactory({env});
 if(typeof provider.transferFixture!=="function")throw unavailable();
 const grant=await reserveMuxTestUpload({admin,ownerId,fixtureBytes:fixture.length,approvedFixture,env,providerFactory:()=>provider,newId});
 try{
  const result=await provider.transferFixture(grant,fixture);
  if(result?.state!=="transfer_acknowledged")throw unavailable();
  return {state:"transfer_acknowledged",reservationId:grant.reservationId,uploadId:grant.uploadId};
 }catch{
  // The already-issued reservation retains the exact provider ID for a
  // separate status lookup. Do not send another PUT or release the URL.
  return {state:"requires_reconciliation",reservationId:grant.reservationId,uploadId:grant.uploadId};
 }
}
