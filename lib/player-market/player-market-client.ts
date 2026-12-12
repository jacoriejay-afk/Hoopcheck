/** Shared client contract. No service credentials, persistence or direct table access.
 * The server transport remains unavailable until the private adapter is accepted. */
export type MarketPlayer = { player_id:string; username:string|null; display_name:string|null; position:string|null; years_pro:number|null; available_from:string; expires_at:string };
export type MarketJob = { id:string; team_name:string; country:string|null; title:string; position:string; description:string; deadline:string };
export type MarketApplication = { id:string; opportunity_id:string; status:"submitted"|"viewed"|"shortlisted"|"withdrawn"|"closed"; submitted_at:string };
export type MarketRecruiterTeam={team_id:string;team_name:string;country:string|null};
export type MarketRecruiterJob={id:string;team_id:string;team_name:string;title:string;position:string;status:"draft"|"active"|"filled"|"closed";deadline:string};
export type MarketRecruiterApplicant={id:string;opportunity_id:string;player_id:string;display_name:string|null;position:string|null;years_pro:number|null;status:MarketApplication["status"];submitted_at:string};
export type MarketAlertPreference={enabled:boolean;position:string;country:string};
export type MarketAlert=MarketJob & {match_reason:string};
export type MarketOperation =
 | { action:"discover";position:string;region:string;offset:number }
 | { action:"jobs";position:string;offset:number }
 | { action:"my_applications" }
 | { action:"set_availability";days:number;regions:string[];from:string|null }
 | { action:"apply";jobId:string;shareConsent:true }
 | { action:"withdraw";applicationId:string }
 | { action:"save_job";jobId:string;save:boolean }
 | { action:"save_player";playerId:string;save:boolean }
 | { action:"recruiter_teams" }
 | { action:"recruiter_jobs";offset:number }
 | { action:"recruiter_applicants";jobId:string;offset:number }
 | { action:"draft_job";teamId:string;title:string;position:string;description:string;deadline:string }
 | { action:"close_job";jobId:string;filled:boolean }
 | { action:"recruiter_transition";applicationId:string;status:"viewed"|"shortlisted"|"closed" }
 | { action:"my_alert_preferences" }
 | { action:"set_alert_preferences";enabled:boolean;position:string;country:string }
 | { action:"my_matching_alerts";offset:number }
 | { action:"dismiss_alert";jobId:string };
export type MarketResult<T> = { ok:true; data:T } | { ok:false; error:string };
export type MarketTransport = <T>(operation:MarketOperation,signal?:AbortSignal)=>Promise<MarketResult<T>>;
export const MARKET_UNAVAILABLE="Player Market is not available yet. Your profile and account have not been changed.";
export const unavailableMarketTransport:MarketTransport=async()=>({ok:false,error:MARKET_UNAVAILABLE});
export const marketPageSize=24;
export const marketPositions=["","PG","SG","SF","PF","C"] as const;
export function validMarketId(value:unknown):value is string {return typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);}
export function normalizeRegions(input:string):string[] {return [...new Set(input.split(",").map(x=>x.trim()).filter(Boolean))].slice(0,12);}
export function validAvailability(days:number,regions:string[],from:string|null):boolean {
 if(days===0)return from===null&&regions.length===0;
 if(!Number.isInteger(days)||days<1||days>90||regions.length>12||regions.some(x=>x.trim().length<1||x.length>80)||!from||!/^\d{4}-\d{2}-\d{2}$/.test(from))return false;
 const stamp=Date.parse(from+"T00:00:00Z");
 return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===from;
}
export function marketStatusLabel(status:MarketApplication["status"]):string {
 return {submitted:"Submitted",viewed:"Viewed",shortlisted:"Shortlisted",withdrawn:"Withdrawn",closed:"Closed"}[status];
}
export function canWithdraw(status:MarketApplication["status"]):boolean {return status==="submitted"||status==="viewed"||status==="shortlisted";}

/** The private dispatcher returns at most 24 rows; never request an offset outside its contract. */
export function marketNextPageAllowed(offset:number,count:number){
 return Number.isSafeInteger(offset)&&offset>=0&&offset+marketPageSize<=10000&&count===marketPageSize;
}
export function validRecruiterPage(rows:readonly {id:string;opportunity_id?:string}[],opportunity?:string){
 if(!Array.isArray(rows)||rows.length>marketPageSize||opportunity!==undefined&&!validMarketId(opportunity))return false;
 const ids=new Set<string>();
 for(const row of rows){
  if(!row||!validMarketId(row.id)||ids.has(row.id.toLowerCase()))return false;
  if(opportunity!==undefined&&(!validMarketId(row.opportunity_id)||row.opportunity_id.toLowerCase()!==opportunity.toLowerCase()))return false;
  ids.add(row.id.toLowerCase());
 }
 return true;
}
