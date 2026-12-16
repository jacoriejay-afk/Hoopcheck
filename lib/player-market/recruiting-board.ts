import type { MarketRecruiterApplicant, MarketRecruiterJob, MarketRecruiterTeam } from "./player-market-client.ts";

/** Derived only from current, already-authorized Recruiter HQ pages. No extra reads or mutations. */
export function recruitingBoard(teams: readonly MarketRecruiterTeam[],jobs: readonly MarketRecruiterJob[],selected:string,applicants:readonly MarketRecruiterApplicant[],now:number){
 const authorized=new Set(teams.map(t=>t.team_id)), seen=new Set<string>();
 const current=jobs.filter(job=>{
  if(!authorized.has(job.team_id)||seen.has(job.id))return false;
  seen.add(job.id);
  return true;
 });
 const active=current.filter(job=>job.status==="active");
 const actionable=Number.isFinite(now)?active.filter(job=>{
  const cutoff=Date.parse(job.deadline);
  return cutoff >= now && cutoff<=now+7*86400000;
 }).sort((a,b)=>Date.parse(a.deadline)-Date.parse(b.deadline)||a.id.localeCompare(b.id)):[];
 const job=current.find(j=>j.id===selected);
 const stages={submitted:0,viewed:0,shortlisted:0};
 const applicantIds=new Set<string>();
 if(job)for(const row of applicants){
  if(row.opportunity_id!==job.id||applicantIds.has(row.id))continue;
  if(row.status==="submitted"||row.status==="viewed"||row.status==="shortlisted"){stages[row.status]++;applicantIds.add(row.id);}
 }
 return {active:active.length,drafts:current.filter(job=>job.status==="draft").length,dueSoon:actionable,selectedTitle:job?.title??null,stages};
}
