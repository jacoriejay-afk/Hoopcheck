import {preSignConfiguredOrigin,preSignTeam} from "../../../../lib/pre-sign/checks.ts";
import {parsePayHistory,type PayMonth} from "../../../../lib/pre-sign/pay-history.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";

type PayHistoryResult={kind:"denied"}|{kind:"available";months:PayMonth[]};

/** Keep pay reports bound to the configured backend and caller's unchanged
 * session. The server remains solely responsible for entitlement and RLS. */
export async function readPreSignPayHistory({origin,teamId,getToken,request,signal}:{
 origin:unknown;teamId:string;getToken:()=>Promise<string>;request:NativeJsonFetch;signal:AbortSignal;
}):Promise<PayHistoryResult>{
 const api=preSignConfiguredOrigin(origin),team=preSignTeam("men",teamId);
 const invalid=()=>Error("Payment reports unavailable.");
 if(!api||!team||signal.aborted)throw invalid();
 const url=api+"/api/team-pay-checkins?teamId="+encodeURIComponent(team.id);
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,signal,"Payment reports unavailable.");
 const bearer=await bounded(getToken);
 if(typeof bearer!=="string"||!bearer||bearer.length>8192||/\s/.test(bearer)||signal.aborted)throw invalid();
 const response=await bounded(()=>request(url,{method:"GET",headers:{Authorization:"Bearer "+bearer},cache:"no-store",redirect:"error",signal}));
 if(response.redirected||response.url!==url||await bounded(getToken)!==bearer||signal.aborted)throw invalid();
 if(response.status===403)return {kind:"denied"};
 if(!response.ok)throw invalid();
 const months=parsePayHistory(await bounded(()=>response.json()));
 if(await bounded(getToken)!==bearer||signal.aborted)throw invalid();
 return {kind:"available",months};
}
