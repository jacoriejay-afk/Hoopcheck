const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const kinds=new Set(["award","honor","championship","milestone"]);
const text=(value:unknown,max:number):value is string=>typeof value==="string"&&value.trim().length>0&&value.length<=max;
export type AchievementReviewRow={id:string;player_id:string;kind:string;title:string;awarding_body:string;awarded_on:string;evidence_url:string};
export function parseAchievementReviewRows(value:unknown,owner:string,after:string|null):AchievementReviewRow[]{
 if(!Array.isArray(value)||value.length>50)throw Error("Invalid review page");
 let previous=after;
 return value.map(raw=>{
  if(!raw||typeof raw!=="object")throw Error("Invalid review row");
  const r=raw as Record<string,unknown>;
  if(!text(r.id,36)||!uuid.test(r.id)||(previous!==null&&r.id<=previous)||!text(r.player_id,36)||!uuid.test(r.player_id)||r.player_id===owner||
    !text(r.kind,20)||!kinds.has(r.kind)||!text(r.title,100)||!text(r.awarding_body,100)||!text(r.awarded_on,10)||!/^\d{4}-\d{2}-\d{2}$/.test(r.awarded_on)||
    !text(r.evidence_url,500))throw Error("Invalid review row");
  previous=r.id;
  return {id:r.id,player_id:r.player_id,kind:r.kind,title:r.title,awarding_body:r.awarding_body,awarded_on:r.awarded_on,evidence_url:r.evidence_url};
 });
}
export function reviewAchievementDecision(row:AchievementReviewRow,approve:boolean,note:string,authorityConfirmed:boolean){
 const trimmed=note.trim();
 if(!uuid.test(row.id)||!text(trimmed,500)||(approve&&!authorityConfirmed))return null;
 return {p_claim:row.id,p_approve:approve,p_review_note:trimmed};
}
