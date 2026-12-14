/** Own-account chronology of verified club affiliations, never a public transfer announcement. */
export type VerifiedClubClaim={id:string;team_id:string|null;womens_team_id:string|null;season_start_year:number;season_end_year:number;verification_status:string;start_date?:string|null;end_date?:string|null;historicalClub?:{name:string;league?:string|null;country?:string|null}|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function day(value:unknown){if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d$/.test(value))return null;const t=Date.parse(value+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?t:null;}
type Change={id:string;from:string;to:string;lastRecordedEnd:string;nextRecordedStart:string};
type Result={state:"available"|"unavailable";changes:Change[]};
type DatedClub = { key:string; name:string; start:number; end:number; startId:string; endId:string; startDate:string; endDate:string };
const unavailable=():Result=>({state:"unavailable",changes:[]});
export function verifiedClubChanges(rows:readonly VerifiedClubClaim[],partial:boolean):Result{
 if(partial||!Array.isArray(rows)||rows.length>100)return unavailable();
 // A contradictory duplicate receipt must never resurrect a revoked claim.
 const statuses=new Map<string,string>();
 const claims=new Map<string,DatedClub>();
 for(const row of rows){
  if(!row||typeof row!=="object"||typeof row.id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(row.id)||typeof row.verification_status!=="string")return unavailable();
  const priorStatus=statuses.get(row.id);
  if(priorStatus!==undefined&&priorStatus!==row.verification_status)return unavailable();
  statuses.set(row.id,row.verification_status);
  if(row.verification_status!=="verified")continue;
  const id=row.team_id??row.womens_team_id;
  const start=day(row.start_date),end=day(row.end_date);
  const name=typeof row.historicalClub?.name==="string"?row.historicalClub.name.trim():null;
  if(typeof id!=="string"||!uuid.test(id)||!((typeof row.team_id==="string"&&row.womens_team_id===null)||(typeof row.womens_team_id==="string"&&row.team_id===null))||start===null||end===null||end<start||!name||name.length>160||!Number.isInteger(row.season_start_year)||!Number.isInteger(row.season_end_year)||row.season_end_year<row.season_start_year||row.season_end_year>row.season_start_year+1||new Date(start).getUTCFullYear()<row.season_start_year||new Date(end).getUTCFullYear()>row.season_end_year)return unavailable();
  const item:DatedClub={key:(row.womens_team_id?"womens:":"mens:")+id.toLowerCase(),name,start,end,startId:row.id,endId:row.id,startDate:row.start_date!,endDate:row.end_date!};
  const prior=claims.get(row.id);
  if(prior){
   if(JSON.stringify(prior)!==JSON.stringify(item))return unavailable();
   continue; // identical receipts are not additional affiliations
  }
  claims.set(row.id,item);
 }
 const complete=[...claims.values()].sort((a,b)=>a.start-b.start||a.end-b.end||a.startId.localeCompare(b.startId));
 const periods:DatedClub[]=[];
 for(const item of complete){
  const prior=periods[periods.length-1];
  if(prior&&item.start<=prior.end){
   // Overlapping verified records with the same identity and name describe
   // one affiliation. Preserve the actual earliest/latest recorded dates.
   // Conflicting clubs or ambiguous overlapping names still abstain.
   if(item.key!==prior.key||item.name!==prior.name)return unavailable();
   if(item.end>prior.end){prior.end=item.end;prior.endId=item.endId;prior.endDate=item.endDate;}
  }else periods.push({...item});
 }
 const changes:Change[]=[];
 for(let i=1;i<periods.length;i++){
  const before=periods[i-1],after=periods[i];
  if(after.key===before.key)continue; // same canonical club despite name or league changes
  changes.push({id:before.endId+":"+after.startId,from:before.name,to:after.name,lastRecordedEnd:before.endDate,nextRecordedStart:after.startDate});
 }
 return {state:"available",changes:changes.reverse()};
}
