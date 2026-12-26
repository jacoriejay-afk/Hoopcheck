import type {SupabaseClient} from "@supabase/supabase-js";
import {readStableMfaSession} from "../auth/mfa-core.ts";
import {peopleQuery,peoplePageSize,peopleMaxOffset,peopleUuid,parsePeople,parsePersonCard,parsePeoplePublicConsent,emptyPeople,type PeopleSearch,type PersonCard,type PeoplePublicConsent} from "./people-contract.ts";
export type PeopleRequestKind="search"|"profile";
export type PeopleResult=PeopleSearch|PersonCard;
export const emptyPeopleResult=(kind:PeopleRequestKind):PeopleResult=>kind==="search"?emptyPeople():{status:"unavailable"};
/** Captured bearer, verified owner/MFA and server session proof before and after
 * RPC. No service client, raw profiles read, persisted response or implicit
 * fallback. Abort suppresses the result even if transport has already finished. */
export async function readPeopleDiscovery(client:SupabaseClient,kind:PeopleRequestKind,owner:string,input:string,offset:number,project:string|undefined,signal:AbortSignal):Promise<PeopleResult>{
 if(!peopleUuid.test(owner)||signal.aborted)return emptyPeopleResult(kind);
 const query=kind==="search"?peopleQuery(input):peopleUuid.test(input)?input:null;
 if(!query||!Number.isInteger(offset)||offset<0||offset>peopleMaxOffset||(kind==="search"&&query.startsWith("@")&&offset!==0))return emptyPeopleResult(kind);
 try{
  const before=await readStableMfaSession(client,owner);
  if(before.assurance.required||signal.aborted)return emptyPeopleResult(kind);
  const result=await client.rpc(kind==="search"?"search_social_people":"get_social_person",kind==="search"?{p_query:query,p_limit:peoplePageSize,p_offset:offset}:{p_person:query})
    .setHeader("Authorization","Bearer "+before.token).abortSignal(signal);
  if(result.error||signal.aborted)return emptyPeopleResult(kind);
  const after=await readStableMfaSession(client,owner);
  if(after.assurance.required||after.token!==before.token||signal.aborted)return emptyPeopleResult(kind);
  return kind==="search"?parsePeople(result.data,owner,query,offset,project):parsePersonCard(result.data,owner,query,project);
 }catch{return emptyPeopleResult(kind);}
}

/** The explicit owner-only confirmation has no target ID and no inferred
 * consent. A lost write receipt is never retried by this transport. */
export async function readPeoplePublicConsent(client:SupabaseClient,owner:string,confirm:boolean,signal:AbortSignal):Promise<PeoplePublicConsent>{
 if(!peopleUuid.test(owner)||typeof confirm!=="boolean"||signal.aborted)return {status:"unavailable"};
 try{
  const before=await readStableMfaSession(client,owner);
  if(before.assurance.required||signal.aborted)return {status:"unavailable"};
  const result=await client.rpc("my_people_public_discovery",{p_confirm_current_public:confirm})
    .setHeader("Authorization","Bearer "+before.token).abortSignal(signal);
  if(result.error||signal.aborted)return {status:"unavailable"};
  const after=await readStableMfaSession(client,owner);
  if(after.assurance.required||after.token!==before.token||signal.aborted)return {status:"unavailable"};
  return parsePeoplePublicConsent(result.data,owner,confirm);
 }catch{return {status:"unavailable"};}
}
