/** Shared client contract. No service credentials, persistence or direct table access.
 * The server transport remains unavailable until the private adapter is accepted. */
export type MarketDivision = "all" | "mens" | "womens";
export const marketDivisions = ["all", "mens", "womens"] as const;
export function marketDivision(value:unknown):MarketDivision{return value==="mens"||value==="womens"?value:"all";}
export type MarketPlayer = { player_id:string; username:string|null; display_name:string|null; position:string|null; years_pro:number|null; available_from:string; expires_at:string; division?:Exclude<MarketDivision,"all">|null };
export type MarketBoardPlayer = MarketPlayer & {saved_at:string};
export type MarketJob = { id:string; team_name:string; country:string|null; title:string; position:string; description:string; deadline:string; recruiter_username?:string|null; recruiter_display_name?:string|null; recruiter_role?:string|null; division?:Exclude<MarketDivision,"all">|null };
export type MarketApplication = { id:string; opportunity_id:string; status:"submitted"|"viewed"|"shortlisted"|"withdrawn"|"closed"; submitted_at:string };
export type MarketRecruiterTeam={team_id:string;team_name:string;country:string|null};
export type MarketRecruiterJob={id:string;team_id:string;team_name:string;title:string;position:string;status:"draft"|"active"|"filled"|"closed";deadline:string};
export type MarketRecruiterApplicant={id:string;opportunity_id:string;player_id:string;display_name:string|null;position:string|null;years_pro:number|null;status:MarketApplication["status"];submitted_at:string};
export type MarketAlertPreference={enabled:boolean;position:string;country:string};
export type MarketAlert=MarketJob & {match_reason:string};
export type MarketOperation =
 | { action:"discover";position:string;region:string;offset:number }
 | { action:"discover_division";position:string;region:string;offset:number;division:MarketDivision }
 | { action:"scout_players";position:string;region:string;availableBy:string|null;offset:number }
 | { action:"my_board";offset:number }
 | { action:"jobs";position:string;offset:number }
 | { action:"jobs_division";position:string;offset:number;division:MarketDivision }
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

type RecruiterMutation=Extract<MarketOperation,{action:"draft_job"|"close_job"|"recruiter_transition"}>;
/** Verify the current authorized page before claiming persisted success.
 * Closing an application removes it from the privacy-filtered API; absence
 * cannot prove its state. Do not expand the projection or replay a write. */
export async function confirmRecruiterMutation(transport:MarketTransport,op:MarketOperation,scope:{jobOffset:number;applicantOffset:number;selected:string;jobs:MarketRecruiterJob[];applicants:MarketRecruiterApplicant[]},signal:AbortSignal):Promise<MarketResult<"confirmed"|"acknowledged">>{
 const uncertain:MarketResult<never>={ok:false,error:"Recruiting change could not be confirmed. Refresh and check status before retrying."};
 if(signal.aborted||!["draft_job","close_job","recruiter_transition"].includes(op.action))return uncertain;
 const action=op as RecruiterMutation;
 if(action.action==="close_job"&&!scope.jobs.some(j=>j.id===action.jobId))return uncertain;
 if(action.action==="recruiter_transition"&&(!scope.jobs.some(j=>j.id===scope.selected)||!scope.applicants.some(a=>a.id===action.applicationId&&a.opportunity_id===scope.selected)))return uncertain;
 try{
  const write=await transport<unknown>(action,signal);
  if(signal.aborted)return uncertain;
  if(!write.ok)return uncertain;
  if(action.action==="draft_job"){
   if(!validMarketId(write.data))return uncertain;
   const id=write.data,read=await transport<MarketRecruiterJob[]>({action:"recruiter_jobs",offset:0},signal);
   if(signal.aborted||!read.ok||!validRecruiterPage(read.data))return uncertain;
   const row=read.data.find(j=>j.id.toLowerCase()===id.toLowerCase());
   if(!row||row.team_id!==action.teamId||row.status!=="draft"||row.title!==action.title||row.position!==action.position||Date.parse(row.deadline)!==Date.parse(action.deadline))return uncertain;
  }else if(action.action==="close_job"){
   if(write.data!==true)return uncertain;
   const read=await transport<MarketRecruiterJob[]>({action:"recruiter_jobs",offset:scope.jobOffset},signal);
   if(signal.aborted||!read.ok||!validRecruiterPage(read.data)||!read.data.some(j=>j.id===action.jobId&&j.status===(action.filled?"filled":"closed")))return uncertain;
  }else{
   if(write.data!==true)return uncertain;
   const read=await transport<MarketRecruiterApplicant[]>({action:"recruiter_applicants",jobId:scope.selected,offset:scope.applicantOffset},signal);
   if(signal.aborted||!read.ok||!validRecruiterPage(read.data,scope.selected))return uncertain;
   const row=read.data.find(a=>a.id===action.applicationId);
   if(action.status==="closed")return row?uncertain:{ok:true,data:"acknowledged"};
   if(!row||row.status!==action.status)return uncertain;
  }
  return {ok:true,data:"confirmed"};
 }catch{return uncertain;}
}

/** The owner history is bounded at 100 rows. A full page does not establish absence. */
export const marketApplicationHistoryLimit=100;
export function validMarketApplicationHistory(rows:readonly MarketApplication[]):boolean {
 if(!Array.isArray(rows)||rows.length>marketApplicationHistoryLimit)return false;
 const ids=new Set<string>(),jobs=new Set<string>();
 for(const row of rows){
  if(!row||!validMarketId(row.id)||!validMarketId(row.opportunity_id)||!["submitted","viewed","shortlisted","withdrawn","closed"].includes(row.status)||typeof row.submitted_at!=="string"||!Number.isFinite(Date.parse(row.submitted_at)))return false;
  const id=row.id.toLowerCase(),job=row.opportunity_id.toLowerCase();if(ids.has(id)||jobs.has(job))return false;ids.add(id);jobs.add(job);
 }
 return true;
}
export function marketApplicationForJob(rows:readonly MarketApplication[],jobId:string){return rows.find(a=>a.opportunity_id.toLowerCase()===jobId.toLowerCase());}
