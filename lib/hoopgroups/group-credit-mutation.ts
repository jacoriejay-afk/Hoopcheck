import {groupCreditLines} from "./group-credit-display.ts";
import {readBoundedAccountJson} from "../server/account-export-input.ts";
export type Scope={p_space:string;p_channel:string};
type Mutation={rpc:"invite_hoop_group_credit";args:Scope&{p_post:string;p_target:string;p_kind:"tag"|"collaboration"};state:"pending"}
 |{rpc:"decide_hoop_group_credit";args:Scope&{p_invite:string;p_action:"accept"|"decline"};state:"accepted"|"declined"};
export type Bindings={enabled:()=>boolean;connect:(authorization:string,signal:AbortSignal)=>Readonly<{
 verify:()=>Promise<string|null>;
 mutate:(mutation:Mutation)=>Promise<Readonly<{data:unknown;error:unknown}>>;
 pending:(scope:Scope)=>Promise<Readonly<{data:unknown;error:unknown}>>;
}>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const id=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Vary":"Authorization","X-Content-Type-Options":"nosniff"};
function parse(value:unknown):Mutation|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const q=value as Record<string,unknown>, keys=Object.keys(q).sort().join(",");
 if(!id(q.spaceId)||!id(q.channelId))return null;
 const scope={p_space:q.spaceId,p_channel:q.channelId};
 if(q.action==="invite"&&keys==="action,channelId,kind,postId,spaceId,targetId"&&id(q.postId)&&id(q.targetId)&&(q.kind==="tag"||q.kind==="collaboration"))
  return {rpc:"invite_hoop_group_credit",args:{...scope,p_post:q.postId,p_target:q.targetId,p_kind:q.kind},state:"pending"};
 if((q.action==="accept"||q.action==="decline")&&keys==="action,channelId,inviteToken,spaceId"&&id(q.inviteToken))
  return {rpc:"decide_hoop_group_credit",args:{...scope,p_invite:q.inviteToken,p_action:q.action},state:q.action==="accept"?"accepted":"declined"};
 return null;
}
export async function groupCreditMutation(request:Request,bindings:Bindings):Promise<Response>{
 const reject=(status:number)=>Response.json({error:"Group credit action was not confirmed."},{status,headers});
 if(!bindings.enabled())return reject(503);
 if(request.method!=="POST"||new URL(request.url).search)return reject(400);
 const bearer=request.headers.get("Authorization");
 if(!bearer||bearer.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))return reject(401);
 const deadline=AbortSignal.any([request.signal,AbortSignal.timeout(10000)]);
 let mutation:Mutation|null;
 try{mutation=parse(await readBoundedAccountJson(request,deadline,512));}catch{return reject(400);}
 if(!mutation)return reject(400);
 try{
  const session=bindings.connect(bearer,deadline);
  const actor=await session.verify();
  if(!id(actor)||deadline.aborted||!bindings.enabled())return reject(403);
  const r=await session.mutate(mutation);
  if(r.error||deadline.aborted||!bindings.enabled())return reject(503);
  if(!r.data||typeof r.data!=="object"||Array.isArray(r.data))return reject(403);
  const receipt=r.data as Record<string,unknown>;
  if(Object.keys(receipt).sort().join(",")!=="ok,state"||receipt.ok!==true||receipt.state!==mutation.state)return reject(503);
  if(await session.verify()!==actor||deadline.aborted||!bindings.enabled())return reject(403);
  return Response.json({ok:true,state:mutation.state},{headers});
 }catch{return reject(503);}
}

export async function groupCreditPending(request:Request,bindings:Bindings):Promise<Response>{
 const reject=(status:number)=>Response.json({error:"Group credit invitations are unavailable."},{status,headers});
 if(!bindings.enabled())return reject(503);
 if(request.method!=="GET")return reject(400);
 const bearer=request.headers.get("Authorization");
 if(!bearer||bearer.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))return reject(401);
 const search=new URL(request.url).searchParams,p_space=search.get("spaceId"),p_channel=search.get("channelId");
 if([...search.keys()].length!==2||search.getAll("spaceId").length!==1||search.getAll("channelId").length!==1||!id(p_space)||!id(p_channel))return reject(400);
 const deadline=AbortSignal.any([request.signal,AbortSignal.timeout(10000)]);
 try {
  const connection=bindings.connect(bearer,deadline),actor=await connection.verify();
  if(!id(actor)||deadline.aborted||!bindings.enabled())return reject(403);
  const result=await connection.pending({p_space,p_channel});
  if(result.error||deadline.aborted||!bindings.enabled()||!Array.isArray(result.data)||result.data.length>20)return reject(503);
  const invitations=[];
  for(const row of result.data){
   if(!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).sort().join(",")!=="authorLabel,expiresAt,inviteToken,kind"
    ||!id(row.inviteToken)||typeof row.expiresAt!=="string"||!Number.isFinite(Date.parse(row.expiresAt))
    ||!groupCreditLines([{kind:row.kind,displayName:row.authorLabel}]).length)return reject(503);
   invitations.push({inviteToken:row.inviteToken,authorLabel:row.authorLabel,kind:row.kind,expiresAt:row.expiresAt});
  }
  if(await connection.verify()!==actor||deadline.aborted||!bindings.enabled())return reject(403);
  return Response.json({ok:true,invites:invitations.filter(x=>Date.parse(x.expiresAt)>Date.now())},{headers});
 }catch{return reject(503);}
}
