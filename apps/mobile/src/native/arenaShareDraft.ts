/** A normal user-authored discussion draft, never a trusted attendance badge. */
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const ARENA_SHARE_KEY="hoopcheck:arena-share:v1";
export const ARENA_SHARE_TTL_MS=5*60*1000;
const prefix="🏀 Arena Check-in — Self-reported / unverified";
const cleanLabel=(value:unknown)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\s+/g," ").trim().slice(0,401):"";
export function arenaAttendanceDraft(record:{status?:unknown;gameLabel?:unknown}):string|null{
 if(record.status!=="self_reported")return null;
 const label=cleanLabel(record.gameLabel);
 return prefix+"\n"+(label?"I attended "+label+".":"I attended a basketball game.")+"\nAttendance is self-reported, not verified by HoopCheck.";
}
type Draft={owner:string;text:string;expiresAt:number};
export function createArenaShareHandoff(owner:string,text:string,now:number):Draft|null{
 if(!uuid.test(owner)||!Number.isFinite(now)||!text.startsWith(prefix+"\n")||!text.endsWith("\nAttendance is self-reported, not verified by HoopCheck.")||text.length>650)return null;
 return {owner,text,expiresAt:now+ARENA_SHARE_TTL_MS};
}
export function readArenaShareHandoff(raw:string|null,owner:string,now:number):string|null{
 if(!raw||raw.length>1000||!uuid.test(owner)||!Number.isFinite(now))return null;
 try{
  const row=JSON.parse(raw);
  if(!row||row.owner!==owner||typeof row.text!=="string"||typeof row.expiresAt!=="number"||!Number.isFinite(row.expiresAt)||row.expiresAt<=now||row.expiresAt>now+ARENA_SHARE_TTL_MS)return null;
  return createArenaShareHandoff(owner,row.text,now)?.text??null;
 }catch{return null;}
}
