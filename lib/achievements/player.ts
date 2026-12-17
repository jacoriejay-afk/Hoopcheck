export const achievementKinds=["award","honor","championship","milestone"] as const;
export const achievementLabels={award:"Award",honor:"Honor",championship:"Championship",milestone:"Milestone"} as const;
export type AchievementKind=typeof achievementKinds[number];
export type AchievementDraft={kind:AchievementKind;title:string;awardingBody:string;date:string;evidence:string};
export type Achievement={id:string;kind:AchievementKind;title:string;body:string;date:string};
export type OwnAchievement=Achievement&{status:"pending"|"approved"|"rejected"|"withdrawn";reviewNote:string|null};
export const emptyAchievement:AchievementDraft={kind:"award",title:"",awardingBody:"",date:"",evidence:""};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const text=(value:unknown,max:number):value is string=>typeof value==="string"&&value.trim().length>0&&value.length<=max;
const dateValid=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const isKind=(value:unknown):value is AchievementKind=>achievementKinds.some(kind=>value===kind);
const isStatus=(value:unknown):value is OwnAchievement["status"]=>value==="pending"||value==="approved"||value==="rejected"||value==="withdrawn";
export function achievementSubmission(draft:AchievementDraft,now=new Date()){
 const title=draft.title.trim(),body=draft.awardingBody.trim(),date=draft.date.trim(),link=draft.evidence.trim();
 if(!isKind(draft.kind)||!text(title,100)||!text(body,100)||/[\u0000-\u001f\u007f]/.test(title+body))throw Error("Add the exact achievement and awarding organization.");
 if(!dateValid(date)||date<"1900-01-01"||date>now.toISOString().slice(0,10))throw Error("Enter the award date as YYYY-MM-DD, not a future date.");
 let url:URL;
 try{
  if(/\s/.test(link))throw Error();
  url=new URL(link);
  if(url.protocol!=="https:"||url.username||url.password||url.port||!url.hostname.includes(".")||url.href.length>500)throw Error();
 }catch{throw Error("Add a public HTTPS link to the official award evidence.");}
 return {p_kind:draft.kind,p_title:title,p_awarding_body:body,p_awarded_on:date,p_evidence_url:url.href};
}
export function parsePublishedAchievements(value:unknown):Achievement[]{
 return readRows(value,25,false) as Achievement[];
}
export function parseOwnAchievements(value:unknown):OwnAchievement[]{
 return readRows(value,50,true) as OwnAchievement[];
}
function readRows(value:unknown,limit:number,own:boolean):(Achievement|OwnAchievement)[]{
 if(!Array.isArray(value)||value.length>limit)throw Error("Achievement response could not be confirmed.");
 const seen=new Set<string>();
 return value.map(data=>{
  if(!data||typeof data!=="object")throw Error("Invalid achievement.");
  const r=data as Record<string,unknown>;
  if(!text(r.id,36)||!uuid.test(r.id)||seen.has(r.id)||!isKind(r.kind)||!text(r.title,100)||!text(r.awarding_body,100)||!text(r.awarded_on,10)||!dateValid(r.awarded_on))throw Error("Invalid achievement.");
  if(!own&&Object.keys(r).some(k=>!["id","kind","title","awarding_body","awarded_on"].includes(k)))throw Error("Invalid published achievement.");
  seen.add(r.id);
  const base={id:r.id,kind:r.kind,title:r.title,body:r.awarding_body,date:r.awarded_on};
  if(!own)return base;
  if(!isStatus(r.status)||!(r.review_note===null||text(r.review_note,500)))throw Error("Invalid achievement status.");
  return {...base,status:r.status,reviewNote:r.review_note};
 });
}
export function achievementId(value:unknown):value is string{return typeof value==="string"&&uuid.test(value);}
export const achievementStatusLabels={pending:"Under review",approved:"Approved",rejected:"Not approved",withdrawn:"Withdrawn"} as const;
export type AchievementOperation={kind:"list";after?:string}|{kind:"public";player:string}|{kind:"submit";input:ReturnType<typeof achievementSubmission>}|{kind:"withdraw";id:string};
export async function achievementRpc(op:AchievementOperation,signal:AbortSignal,rpc:(name:string,args:Record<string,unknown>,signal:AbortSignal)=>PromiseLike<{data:unknown;error:{code?:string}|null}>){
 if(signal.aborted)throw Error("Achievement request interrupted.");
 if(op.kind==="public"&&!achievementId(op.player)||op.kind==="list"&&op.after!==undefined&&!achievementId(op.after)||op.kind==="withdraw"&&!achievementId(op.id))throw Error("Invalid achievement link.");
 const [name,args]=op.kind==="public"?["read_published_player_achievements",{p_player:op.player}] as const:
  op.kind==="list"?["list_my_player_achievements",{p_after:op.after??null}] as const:
  op.kind==="submit"?["submit_player_achievement",op.input] as const:["withdraw_my_player_achievement",{p_claim:op.id}] as const;
 const result=await rpc(name,args,signal);
 if(signal.aborted)throw Error("Achievement request interrupted.");
 if(result.error)throw Error(result.error.code==="23505"?"This achievement has already been submitted. Refresh to see its status.":"Achievement request could not be confirmed.");
 if(op.kind==="public")return {kind:op.kind,rows:parsePublishedAchievements(result.data)} as const;
 if(op.kind==="list"){
  const rows=parseOwnAchievements(result.data);
  if(rows.some((row,i)=>row.id<=(i?rows[i-1].id:op.after??"")))throw Error("Invalid achievement page.");
  return {kind:op.kind,rows} as const;
 }
 if(op.kind==="submit"&&achievementId(result.data))return {kind:op.kind,id:result.data} as const;
 if(op.kind==="withdraw"&&result.data===true)return {kind:op.kind,id:op.id} as const;
 throw Error("Achievement decision could not be confirmed. Refresh the saved status.");
}
