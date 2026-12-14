import { randomUUID } from "node:crypto";
import { processVerificationReservation } from "./verification-video-processing.mjs";
import { createVerificationSandbox } from "./verification-video-sandbox.mjs";
import { createVerificationSafetySandbox } from "./verification-video-safety.mjs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const unavailable = () => Error("Verification worker unavailable");

/** One bounded claim per invocation on the trusted worker host. No HTTP route,
 * interval, hosted schedule, credential setup or implicit safety clearance.
 * A failed or ambiguous claim is not automatically recycled. */
export async function runVerificationWorkerOnce({admin, image, screenInSandbox, enabled = false, sandboxFactory = createVerificationSandbox, processReservation = processVerificationReservation}) {
  if (enabled !== true || typeof screenInSandbox !== "function") throw unavailable();
  const validateInSandbox = sandboxFactory({image,enabled:true});
  if (typeof validateInSandbox !== "function") throw unavailable();
  const claim = randomUUID();
  const result = await admin.rpc("claim_native2_verification_processing",{p_claim:claim});
  if (result.error) throw unavailable();
  if (result.data === null) return {state:"idle"};
  const reservationId = result.data;
  if (typeof reservationId !== "string" || !UUID.test(reservationId)) throw unavailable();
  let successful = false;
  try {
    const processed = await processReservation({admin,reservationId,validateInSandbox,screenInSandbox,enabled:true});
    successful = processed?.state === "pending_review" && processed.assetId === reservationId;
  } catch { /* no private data in worker logs */ }
  const finish = await admin.rpc("finish_native2_verification_processing",{p_reservation:reservationId,p_claim:claim,p_success:successful});
  if (finish.error || finish.data !== true) throw unavailable();
  // Failure can be ambiguous; the database reconciles an existing receipt.
  return {state:successful?"pending_review":"requires_reconciliation"};
}

/** Operator entry for a dedicated, authorized local worker. Both pinned
 * images are required before claiming anything. No fallback or remote upload.
 * The scanner image must have independently approved real screening content. */
export async function runConfiguredVerificationWorkerOnce({admin,validationImage,safetyImage,enabled=false,validationFactory=createVerificationSandbox,safetyFactory=createVerificationSafetySandbox,worker=runVerificationWorkerOnce}={}){
 if(enabled!==true||!admin)throw unavailable();
 const pinned=/^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/;
 if(!pinned.test(validationImage??"")||!pinned.test(safetyImage??"")||validationImage===safetyImage||
    validationImage.split("@")[1]===safetyImage.split("@")[1])throw unavailable();
 const screenInSandbox=safetyFactory({image:safetyImage,enabled:true});
 if(typeof screenInSandbox!=="function")throw unavailable();
 return worker({admin,image:validationImage,screenInSandbox,enabled:true,sandboxFactory:validationFactory});
}
