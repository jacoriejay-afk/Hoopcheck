import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
// Review-only orchestration. No production adapter or scheduler is supplied.
// All effects must use a durable request/step idempotency key and lease fencing.
// Never infer completion from a timeout, a missing row, or an HTTP 202.
export const deletionSteps = [
  "approve_scope", "capture_completion_contact", "freeze_account_writes",
  "revoke_sessions", "preserve_lawful_billing_records", "revoke_apple_authorizations",
  "remove_user_media", "remove_or_anonymize_user_data", "delete_auth_identity",
  "verify_erasure", "notify_completion", "remove_completion_contact",
] as const;
export type DeletionStep = typeof deletionSteps[number];
export type DeletionLease = {
  requestId: string; ownerId: string; fence: string; completed: readonly DeletionStep[];
  policyVersion: string;
};
type StepResult = { confirmed: true; receipt: string };
export type DeletionAdapters = {
  enabled: () => Promise<boolean>;
  claim: () => Promise<DeletionLease | null>;
  // Must reject stale leases and guarantee one execution boundary per step.
  assertLease: (lease: DeletionLease) => Promise<void>;
  execute: (lease: DeletionLease, step: DeletionStep, idempotencyKey: string) => Promise<StepResult>;
  checkpoint: (lease: DeletionLease, step: DeletionStep, receipt: string) => Promise<void>;
  complete: (lease: DeletionLease) => Promise<void>;
  // Only store controlled codes, never error details, provider credentials or PII.
  fail: (lease: DeletionLease, code: "invalid_checkpoint" | "step_not_confirmed") => Promise<void>;
};
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function validCheckpointPrefix(value: unknown): value is readonly DeletionStep[] {
  return Array.isArray(value) && value.length <= deletionSteps.length &&
    Array.from(value).every((step,index)=>step===deletionSteps[index]);
}
// Redacted step diagnostic for operator logs: the step that failed and a
// sanitized error label (controlled codebase messages and database error
// codes only; identifiers, URLs and addresses are stripped before logging).
export type DeletionStepDiagnostic = { step: string; error: string; where?: string };
export function sanitizeDeletionDiagnostic(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "unknown");
  return raw
    .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, "<uuid>")
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "<address>")
    .slice(0, 200);
}
// Operator-only origin of a step failure: up to three stack frames reduced
// to function name + file basename + line. No paths, identifiers or values.
export function sanitizeDeletionStack(error: unknown): string | undefined {
  const stack = error instanceof Error ? error.stack : undefined;
  if (typeof stack !== "string") return undefined;
  const frames: string[] = [];
  for (const line of stack.split("\n").slice(1)) {
    const match = /^\s*at\s+(?:([^\s(]+)\s+)?\(?([^()\s]+):(\d+):\d+\)?\s*$/.exec(line);
    if (!match) continue;
    const file = (match[2] ?? "").split(/[\\/]/).pop() ?? "";
    if (!file) continue;
    frames.push((match[1] ? match[1] + "@" : "") + file + ":" + match[3]);
    if (frames.length >= 3) break;
  }
  return frames.length ? frames.join(" <- ") : undefined;
}
export async function runDeletionCandidate(adapter: DeletionAdapters, beforeClaimSignal?: AbortSignal, onDiagnostic?: (diagnostic: DeletionStepDiagnostic) => void): Promise<"disabled"|"idle"|"completed"|"retry"|"aborted"> {
  if (beforeClaimSignal?.aborted) return "aborted";
  const enabled = await adapter.enabled();
  // Recheck after the asynchronous readiness gate, immediately before claiming
  // a job. Once dispatched, let the durable lease resolve and finish/retry;
  // cancellation must not abandon an already-started irreversible lifecycle.
  if (beforeClaimSignal?.aborted) return "aborted";
  if (!enabled) return "disabled";
  const claimed = await adapter.claim();
  if (!claimed) return beforeClaimSignal?.aborted ? "aborted" : "idle";
  if (typeof claimed.requestId!=="string" || !uuid.test(claimed.requestId) ||
      typeof claimed.ownerId!=="string" || !uuid.test(claimed.ownerId) ||
      typeof claimed.fence!=="string" || !uuid.test(claimed.fence) ||
      typeof claimed.policyVersion!=="string" || !claimed.policyVersion.trim() ||
      claimed.policyVersion.length>100 || !validCheckpointPrefix(claimed.completed)) {
    // Do not attempt to mutate a malformed lease supplied by the scheduler.
    throw new Error("Invalid deletion lease or checkpoint sequence.");
  }
  // Keep each authenticated request snapshot immutable. Advance the prefix only
  // after its durable checkpoint is acknowledged, never on an effect alone.
  let lease: DeletionLease = Object.freeze({
    requestId:claimed.requestId, ownerId:claimed.ownerId, fence:claimed.fence,
    policyVersion:claimed.policyVersion, completed:Object.freeze([...claimed.completed]),
  });
  async function boundary() {
    if (!await adapter.enabled()) throw new Error("Deletion worker disabled.");
    await adapter.assertLease(lease);
    if (!await adapter.enabled()) throw new Error("Deletion worker disabled.");
  }
  let currentStep: string = lease.completed.length < deletionSteps.length ? deletionSteps[lease.completed.length] : "complete";
  try {
    for (const step of deletionSteps.slice(lease.completed.length)) {
      currentStep = step;
      await boundary();
      const result = await adapter.execute(lease,step,lease.requestId+":"+step);
      if(result?.confirmed!==true||typeof result.receipt!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(result.receipt))
        throw new Error("Deletion step not acknowledged.");
      await boundary();
      await adapter.checkpoint(lease,step,result.receipt);
      // The next effect must see the complete, durably acknowledged prefix.
      // Preserve request, owner, fence and policy; never mutate an effect's lease.
      lease = Object.freeze({...lease,completed:Object.freeze([...lease.completed,step])});
    }
    currentStep = "complete";
    await boundary();
    await adapter.complete(lease);
    return "completed";
  } catch (error) {
    // Disabled or fenced-out workers must leave the lease to expire, without
    // further writes. An in-flight effect cannot be canceled by this switch;
    // retries still depend on durable per-step idempotency.
    if (onDiagnostic) { try { onDiagnostic({step: currentStep, error: sanitizeDeletionDiagnostic(error), where: sanitizeDeletionStack(error)}); } catch { /* diagnostics never affect the outcome */ } }
    try { await boundary(); await adapter.fail(lease,"step_not_confirmed"); } catch { /* durable scheduler owns retry */ }
    return "retry";
  }
}

// Durable database RPC integration; no scheduler or live effect implementations registered.
type Effect = (lease: DeletionLease, idempotencyKey: string) => Promise<{confirmed:true;receipt:string}>;
export type DeletionEffects = Record<DeletionStep, Effect>;
type Rpc = {rpc:(name:string,args?:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>};
function bindings(lease: DeletionLease) {
 return {p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence};
}
function decodeClaim(value:unknown):DeletionLease|null {
 if(!Array.isArray(value)||value.length>1)throw Error("Invalid deletion claim.");
 if(!value.length)return null;
 const row=value[0];
 if(!row||typeof row!=="object"||!uuid.test(row.request_id)||!uuid.test(row.owner_id)||!uuid.test(row.fence)||
  typeof row.policy_version!=="string"||!row.policy_version||row.policy_version.length>100||
  !validCheckpointPrefix(row.completed))throw Error("Invalid deletion claim.");
 return {requestId:row.request_id,ownerId:row.owner_id,fence:row.fence,policyVersion:row.policy_version,completed:row.completed};
}
export function createDeletionWorkerAdapter(client:Rpc,effects:DeletionEffects,enabled:boolean):DeletionAdapters {
 async function rpc(name:string,args?:Record<string,unknown>){
  const r=await client.rpc(name,args);
  if(r.error){
   // Preserve only the database error code (e.g. a SQLSTATE or PostgREST
   // code); never the message, which can carry row or request details.
   const code=(r.error as {code?:unknown})?.code;
   throw Error("Deletion worker database acknowledgement failed."+(typeof code==="string"&&/^[A-Za-z0-9_]{1,32}$/.test(code)?" code="+code:""));
  }
  return r.data;
 }
 async function acknowledged(name:string,args:Record<string,unknown>){
  if(await rpc(name,args)!==true)throw Error("Deletion worker transition not confirmed.");
 }
 const isEnabled=()=>enabled&&process.env.ACCOUNT_DELETION_WORKER_ENABLED==="true"&&deletionSteps.every(step=>typeof effects[step]==="function");
 return {
  enabled:async()=>isEnabled(),
  claim:async()=>decodeClaim(await rpc("claim_account_deletion_worker")),
  assertLease:async lease=>acknowledged("assert_account_deletion_worker",bindings(lease)),
  execute:async(lease,step,key)=>{
   if(!isEnabled()||key!==lease.requestId+":"+step||typeof effects[step]!=="function")throw Error("Deletion effect unavailable.");
   await acknowledged("assert_account_deletion_worker",bindings(lease));
   // The inner RPC is asynchronous: the outer orchestration boundary alone
   // cannot prevent a dispatch if the kill switch changes during this RPC.
   if(!isEnabled())throw Error("Deletion effect unavailable.");
   return effects[step](lease,key);
  },
  checkpoint:async(lease,step,receipt)=>acknowledged("checkpoint_account_deletion_worker",{...bindings(lease),p_step:step,p_receipt:receipt}),
  complete:async lease=>acknowledged("complete_account_deletion_worker",bindings(lease)),
  fail:async(lease,code)=>acknowledged("fail_account_deletion_worker",{...bindings(lease),p_code:code}),
 };
}
export async function runOneApprovedDeletion(client:Rpc,effects:DeletionEffects,enabled=false) {
 return runDeletionCandidate(createDeletionWorkerAdapter(client,effects,enabled));
}

// Scheduler-callable entry point. No public endpoint, cron registration or
// credentials are supplied by this module. The durable RPC lease is the
// cross-process fence; the in-process lock also prevents overlapping ticks.
export type DeletionTickResult = {
 status:"disabled"|"idle"|"retry"|"busy"|"aborted"|"error"|"limit";
 completed:number;
};
export function createDeletionWorkerTick(client:Rpc,effects:DeletionEffects,options:{enabled?:boolean;maxJobs?:number;onDiagnostic?:(diagnostic: DeletionStepDiagnostic) => void}={}){
 const maxJobs=options.maxJobs??1;
 if(!Number.isSafeInteger(maxJobs)||maxJobs<1||maxJobs>5)throw Error("Invalid deletion batch limit.");
 // Registration is an immutable server-side snapshot, not a request payload.
 const registered=Object.freeze({...effects});
 const adapter=createDeletionWorkerAdapter(client,registered,options.enabled===true);
 let running=false;
 return async function tick(signal?:AbortSignal):Promise<DeletionTickResult>{
  if(running)return {status:"busy",completed:0};
  if(signal?.aborted)return {status:"aborted",completed:0};
  running=true;
  let completed=0;
  try{
   if(!await adapter.enabled())return {status:"disabled",completed};
   while(completed<maxJobs){
    if(signal?.aborted)return {status:"aborted",completed};
    // Do not interrupt an irreversible in-flight effect. A durable checkpoint
    // or retry decision must precede stopping; cancellation blocks new claims.
    const outcome=await runDeletionCandidate(adapter,signal,options.onDiagnostic);
    if(outcome!=="completed")return {status:outcome,completed};
    completed++;
    if(signal?.aborted)return {status:"aborted",completed};
   }
   return {status:"limit",completed};
  }catch{
   // Report only a controlled aggregate outcome; never expose lease IDs,
   // provider errors or account details to the scheduler/monitoring layer.
   return {status:"error",completed};
  }finally{running=false;}
 };
}


/** Provider-specific worker step. Supply the reviewed Apple cryptographic
 * revoke helper from #1080 after dependency integration. Never log envelopes.
 * The worker may retry after an Apple success and before database ACK:
 * Apple documents that /auth/revoke returns 200 for previously invalidated tokens.
 */
export async function revokeDeletionAppleAuthorizations(client:Rpc,lease:DeletionLease,revoke:(envelope:string,owner:string,subject:string)=>Promise<void>,assertAuthorized:()=>Promise<void>=async()=>{}) {
 const args=Object.freeze(bindings(lease));
 const owner=lease.ownerId;
 async function assertLease(){
  await assertAuthorized();
  const check=await client.rpc("assert_account_deletion_worker",args);
  if(check.error||check.data!==true)throw Error("Deletion lease lost.");
  await assertAuthorized();
 }
 async function list(){
  const r=await client.rpc("list_account_deletion_apple_revocations",args);
  if(r.error||!Array.isArray(r.data)||r.data.length>32)throw Error("Apple revocation scope not confirmed.");
  const seen=new Set<string>();
  for(const row of r.data){
   if(!row||typeof row.apple_subject!=="string"||!row.apple_subject||row.apple_subject.length>255||
      typeof row.envelope!=="string"||row.envelope.length>12000||!/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(row.envelope)||
      typeof row.envelope_digest!=="string"||!/^[a-f0-9]{64}$/.test(row.envelope_digest)||seen.has(row.apple_subject)||
      createHash("sha256").update(row.envelope,"utf8").digest("hex")!==row.envelope_digest)throw Error("Invalid Apple revocation scope.");
   seen.add(row.apple_subject);
  }
  return Object.freeze(r.data.map(row=>Object.freeze({apple_subject:row.apple_subject as string,envelope:row.envelope as string,envelope_digest:row.envelope_digest as string})));
 }
 await assertAuthorized();
 const rows=await list();
 for(const row of rows){
  await assertLease();
  await revoke(row.envelope,owner,row.apple_subject);
  // An external response can arrive after the lease expires. Keep the vault
  // credential for a fenced retry rather than acknowledging a stale worker.
  await assertLease();
  const ack=await client.rpc("ack_account_deletion_apple_revocation",{...args,p_subject:row.apple_subject,p_digest:row.envelope_digest});
  if(ack.error||ack.data!==true)throw Error("Apple revocation acknowledgement failed.");
 }
 await assertLease();
 if((await list()).length!==0)throw Error("Apple authorizations remain.");
 await assertLease();
 return {confirmed:true as const,receipt:"apple_revocations_verified"};
}

// Optional transactional delivery integration. No provider account, spend, or
// live activation is implied by this adapter. Key rotation/retention and
// verified non-relay contact availability must be approved before rollout.
type CompletionUser={id:string;email?:string;email_confirmed_at?:string};
type CompletionConfig={key:Buffer;apiKey:string;from:string;signedDelivery?:boolean};
export function createCompletionEffects(client:Rpc,readUser:(id:string)=>Promise<CompletionUser>,config:CompletionConfig,request:typeof fetch=fetch,assertAuthorized:(lease:DeletionLease)=>Promise<void>=async()=>{}){
 // The delivery and contact scrub precede the final database transition.
 const subject="An update on your HoopCheck account deletion";
 const previousSubject="Your HoopCheck account deletion is complete";
 const body="Your HoopCheck account is closed. We are finishing the deletion process. Any independently managed subscription must still be managed with its billing provider. If you have questions, contact HoopCheck support.";
 const emailPattern=/^[^\s@<>(),;:\x00-\x1f\x7f]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/;
 if(config.key.length!==32||!config.apiKey||!emailPattern.test(config.from)||!config.from.toLowerCase().endsWith("@hoopcheck.online"))throw Error("Completion delivery not configured.");
 const aad=(l:DeletionLease)=>Buffer.from(JSON.stringify(["hoopcheck-deletion-contact-v1",l.requestId,l.ownerId,l.policyVersion]));
 const validContact=(email:unknown):email is string=>typeof email==="string"&&email.length<=254&&emailPattern.test(email)&&!email.toLowerCase().endsWith("@privaterelay.appleid.com");
 function seal(l:DeletionLease,email:string){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",config.key,iv);
  cipher.setAAD(aad(l));
  const encrypted=Buffer.concat([cipher.update(email,"utf8"),cipher.final()]);
  return ["v1",iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),encrypted.toString("base64url")].join(".");
 }
 function unseal(l:DeletionLease,value:unknown){
  if(typeof value!=="string"||value.length>2048||!/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value))throw Error("Completion contact invalid.");
  const [,i,t,c]=value.split(".");const iv=Buffer.from(i,"base64url"),tag=Buffer.from(t,"base64url");
  if(iv.length!==12||tag.length!==16)throw Error("Completion contact invalid.");
  const decipher=createDecipheriv("aes-256-gcm",config.key,iv);decipher.setAAD(aad(l));decipher.setAuthTag(tag);
  const email=Buffer.concat([decipher.update(Buffer.from(c,"base64url")),decipher.final()]).toString("utf8");
  if(!validContact(email))throw Error("Verified non-relay completion contact required.");
  return email;
 }
 async function action(l:DeletionLease,name:string,extra:Record<string,unknown>={}){
  await assertAuthorized(l);
  const r=await client.rpc("account_deletion_completion_action",{...bindings(l),p_action:name,...extra});
  await assertAuthorized(l);
  if(r.error||!r.data||typeof r.data!=="object"||Array.isArray(r.data))throw Error("Completion state unavailable.");
  return r.data as Record<string,unknown>;
 }
 async function mail(l:DeletionLease,method:"GET"|"POST",path:string, payload?:unknown,key?:string){
  await assertAuthorized(l);
  const result=await request("https://api.resend.com"+path,{method,headers:{Authorization:"Bearer "+config.apiKey,"Content-Type":"application/json",...(key?{"Idempotency-Key":key}:{})},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),...(payload?{body:JSON.stringify(payload)}:{})});
  if(!result.ok)throw Error("Completion provider unavailable.");
  const value:unknown=await result.json();
  await assertAuthorized(l);
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Completion provider response invalid.");
  return value as Record<string,unknown>;
 }
 return {
  capture_completion_contact:async(l:DeletionLease)=>{
   const old=await action(l,"capture_read");
   const signed=config.signedDelivery===true;
   if(signed?(old.signed_mode!==true||old.signed_active!==true):old.signed_mode===true)throw Error("Completion contact delivery mode mismatch.");
   if(old.envelope){if(signed&&old.capture_bound!==true)throw Error("Signed completion contact requires reconciliation.");unseal(l,old.envelope);return {confirmed:true as const,receipt:"completion_contact_captured"};}
   await assertAuthorized(l);
   const user=await readUser(l.ownerId);
   if(user.id!==l.ownerId||!user.email_confirmed_at||!validContact(user.email))throw Error("Verified non-relay completion contact required.");
   if((await action(l,"capture",{p_envelope:seal(l,user.email)})).ok!==true)throw Error("Completion contact not captured.");
   return {confirmed:true as const,receipt:"completion_contact_captured"};
  },
  notify_completion:async(l:DeletionLease)=>{
   let state=await action(l,"read");const email=unseal(l,state.envelope);
   const signed=config.signedDelivery===true;
   if(signed?(state.signed_mode!==true||state.signed_active!==true):state.signed_mode===true)throw Error("Completion delivery mode mismatch.");
   if(state.delivered===true){
    if(signed&&state.signed_ready!==true)throw Error("Signed completion delivery requires reconciliation.");
    return {confirmed:true as const,receipt:"completion_email_delivered"};
   }
   if(signed){
    if(config.from!=="privacy@hoopcheck.online")throw Error("Signed completion sender mismatch.");
    if(!state.provider_id){
     // An unknown prior provider outcome is held; never retry the POST in signed mode.
     if(state.first_attempt_at)throw Error("Signed completion delivery requires reconciliation.");
     state=await action(l,"prepare_signed",{p_envelope:createHash("sha256").update(email,"utf8").digest("hex")});
     const tag=state.delivery_tag;
     if(state.signed_mode!==true||state.signed_active!==true||typeof tag!=="string"||!uuid.test(tag)||state.first_attempt_at||state.provider_id)throw Error("Signed completion preparation unavailable.");
     state=await action(l,"begin");
     if(state.signed_mode!==true||state.signed_active!==true||state.delivery_tag!==tag||!state.first_attempt_at||state.provider_id)throw Error("Signed completion intent unavailable.");
     const sent=await mail(l,"POST","/emails",{from:config.from,to:[email],subject,text:body,tags:[{name:"hoopcheck_deletion_delivery",value:tag}]},"deletion-complete/"+l.requestId);
     if(typeof sent.id!=="string"||!uuid.test(sent.id))throw Error("Completion acceptance unverified.");
     state=await action(l,"accepted",{p_provider:sent.id});
     if(state.provider_id!==sent.id||state.delivery_tag!==tag)throw Error("Completion acceptance mismatch.");
    }
    if(typeof state.provider_id!=="string"||!uuid.test(state.provider_id)||state.signed_mode!==true||state.signed_active!==true||state.signed_ready!==true)throw Error("Signed provider delivery pending.");
    if((await action(l,"delivered",{p_provider:state.provider_id})).delivered!==true)throw Error("Completion delivery not recorded.");
    return {confirmed:true as const,receipt:"completion_email_delivered"};
   }
   if(!state.provider_id){
    state=await action(l,"begin");
    const start=typeof state.first_attempt_at==="string"?Date.parse(state.first_attempt_at):NaN;
    // Resend idempotency expires after 24h. Never automatically resend an
    // ambiguous delivery outside a conservative 23h reconciliation window.
    if(!Number.isFinite(start)||start>Date.now()+60000||Date.now()-start>=23*3600000)throw Error("Completion delivery requires reconciliation.");
    const sent=await mail(l,"POST","/emails",{from:config.from,to:[email],subject,text:body},"deletion-complete/"+l.requestId);
    if(typeof sent.id!=="string"||!uuid.test(sent.id))throw Error("Completion acceptance unverified.");
    state=await action(l,"accepted",{p_provider:sent.id});
   }
   const id=state.provider_id;
   if(typeof id!=="string"||!uuid.test(id))throw Error("Completion provider ID invalid.");
   const delivery=await mail(l,"GET","/emails/"+id);
   if(delivery.id!==id||!Array.isArray(delivery.to)||delivery.to.length!==1||delivery.to[0]!==email||(delivery.subject!==subject&&delivery.subject!==previousSubject)||delivery.last_event!=="delivered")throw Error("Completion delivery not confirmed.");
   if((await action(l,"delivered",{p_provider:id})).delivered!==true)throw Error("Completion delivery not recorded.");
   return {confirmed:true as const,receipt:"completion_email_delivered"};
  },
  remove_completion_contact:async(l:DeletionLease)=>{
   if((await action(l,"scrub")).ok!==true)throw Error("Completion contact scrub not confirmed.");
   return {confirmed:true as const,receipt:"completion_contact_scrubbed"};
  },
 };
}
