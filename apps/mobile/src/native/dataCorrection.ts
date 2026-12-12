/** Existing private support queue intake; no direct directory edits or automatic URL retrieval. */
export const correctionKinds=["teams","womens","leagues","womens/leagues"] as const;
export type CorrectionKind=typeof correctionKinds[number];
export const correctionFields=["name","league","country","city","season","logo","schedule","other"] as const;
export type CorrectionField=typeof correctionFields[number];
export const correctionSubject="Basketball data correction";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function correctionTicket(input:{kind:CorrectionKind;entityId:string;field:CorrectionField;correction:string;source:string}){
  if(!correctionKinds.includes(input.kind)||!correctionFields.includes(input.field)||!uuid.test(input.entityId.trim()))return null;
  const correction=input.correction.trim(),source=input.source.trim();
  if(correction.length<10||correction.length>1000||source.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(correction+source))return null;
  // Optional public evidence URL is text only; never fetch it automatically.
  if(source){
    try{const url=new URL(source);if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||!url.hostname.includes(".")||/\s/.test(source))return null;}catch{return null;}
  }
  return {subject:correctionSubject,category:"team_request" as const,priority:"normal" as const,
    description:["Directory record: https://hoopcheck.online/"+input.kind+"/"+input.entityId.trim().toLowerCase(),"Field: "+input.field,"Proposed correction: "+correction,"Public evidence: "+(source||"Not supplied")].join("\n")};
}

/** The record hint is public, never an authorization grant. No private text is carried in a URL. */
export function correctionRecord(kind:unknown,entityId:unknown):{kind:CorrectionKind;entityId:string}|null{
 if(typeof kind!=="string"||!correctionKinds.includes(kind as CorrectionKind)||typeof entityId!=="string"||!uuid.test(entityId))return null;
 return {kind:kind as CorrectionKind,entityId:entityId.toLowerCase()};
}
export function correctionRecordFromPath(path:string){
 const m=/^\/(teams|womens\/leagues|womens|leagues)\/([0-9a-f-]{36})$/i.exec(path);
 return m?correctionRecord(m[1],m[2]):null;
}
export function correctionRecordFromQuery(query:URLSearchParams){
 const kinds=query.getAll("correctionKind"),ids=query.getAll("correctionId");
 return kinds.length===1&&ids.length===1?correctionRecord(kinds[0],ids[0]):null;
}
export function correctionSupportPath(record:{kind:CorrectionKind;entityId:string},native=false){
 const valid=correctionRecord(record.kind,record.entityId);
 return valid?(native?"/account/support":"/support")+"?"+new URLSearchParams({correctionKind:valid.kind,correctionId:valid.entityId}).toString():null;
}

/** The existing support queue is the only write destination. Confirm the owner-bound returned row,
 * never treat a resolved HTTP call or an empty response as proof of a submitted ticket. */
export type SupportTicketDraft={subject:string;category:string;priority:string;description:string};
type SupportSessionResult={data:{session:{user:{id:string};access_token:string}|null};error:unknown};
type SupportTicketResult={data:unknown;error:unknown};
export async function submitOwnedSupportTicket(
 owner:string,ticket:SupportTicketDraft,
 readSession:()=>PromiseLike<SupportSessionResult>,
 insert:(row:SupportTicketDraft&{requester_id:string},token:string,signal:AbortSignal)=>PromiseLike<SupportTicketResult>,
 active:()=>boolean,timeoutMs=15000
):Promise<string>{
 if(!uuid.test(owner)||!active())throw Error("Session changed");
 const before=await readSession();
 if(!active()||before.error||before.data.session?.user.id!==owner||!before.data.session.access_token)throw Error("Session changed");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  // Keep the caller's mutation lock until the actual request settles; do not race
  // a write against a timeout promise or retry an uncertain committed insert.
  const result=await insert({...ticket,requester_id:owner},before.data.session.access_token,controller.signal);
  if(controller.signal.aborted||result.error||!active())throw Error("Submission could not be confirmed");
  const row=result.data as {id?:unknown;requester_id?:unknown}|null;
  if(!row||Array.isArray(row)||typeof row.id!=="string"||!uuid.test(row.id)||row.requester_id!==owner)throw Error("Invalid ticket receipt");
  const after=await readSession();
  if(!active()||controller.signal.aborted||after.error||after.data.session?.user.id!==owner)throw Error("Session changed");
  return row.id;
 }finally{clearTimeout(timer);}
}
