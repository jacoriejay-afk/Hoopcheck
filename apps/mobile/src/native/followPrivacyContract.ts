export const followUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type FollowMode = "public"|"private";
export type FollowRelationship = "none"|"requested"|"following";
export type FollowStatus = "ok"|"held"|"unavailable"|"confirmation_required";
export type FollowAction = "follow"|"withdraw"|"unfollow"|"approve"|"decline"|"approve_all";
type Receipt={enabled:boolean;status:FollowStatus};
export type FollowAccountMode=Receipt&{mode:FollowMode|null;pending_count:number|null};
export type FollowRelation=Receipt&{target_mode:FollowMode|null;relationship:FollowRelationship|null;pending_count:number|null;changed:boolean|null};
export type FollowProfileView=FollowRelation&{content_allowed:boolean;followers_count:number|null;following_count:number|null;posts_count:number|null};
export type FollowRequest={requester_id:string;requested_at:string;display_name:string|null};
export type FollowRequestPage=Receipt&{rows:FollowRequest[];pending_count:number|null;has_more:boolean};
export type FollowCursor={requested_at:string;requester_id:string};
const record=(x:unknown):Record<string,unknown>=> x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const mode=(x:unknown):FollowMode|null=>x==="public"||x==="private"?x:null;
const relation=(x:unknown):FollowRelationship|null=>x==="none"||x==="requested"||x==="following"?x:null;
const count=(x:unknown):number|null=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0?x:null;
const failure=(x:Record<string,unknown>):Receipt=>({enabled:false,status:x.enabled===false&&x.status==="held"?"held":"unavailable"});
export const emptyMode=(x:unknown=null):FollowAccountMode=>({...failure(record(x)),mode:null,pending_count:null});
export const emptyRelation=(x:unknown=null):FollowRelation=>({...failure(record(x)),target_mode:null,relationship:null,pending_count:null,changed:null});
export const emptyProfile=(x:unknown=null):FollowProfileView=>({...emptyRelation(x),content_allowed:false,followers_count:null,following_count:null,posts_count:null});
export const emptyRequests=(x:unknown=null):FollowRequestPage=>({...failure(record(x)),rows:[],pending_count:null,has_more:false});
export function parseFollowMode(value:unknown):FollowAccountMode{
 const r=record(value),m=mode(r.mode),n=count(r.pending_count);
 return r.enabled===true&&(r.status==="ok"||r.status==="confirmation_required")&&m&&n!==null?{enabled:true,status:r.status,mode:m,pending_count:n}:emptyMode(r);
}
export function parseFollowRelation(value:unknown,action?:FollowAction):FollowRelation{
 const r=record(value),m=mode(r.target_mode),rel=relation(r.relationship),n=count(r.pending_count),changed=typeof r.changed==="boolean"?r.changed:null;
 if(r.enabled!==true||r.status!=="ok")return emptyRelation(r);
 if(action){
  if(n===null||changed===null)return emptyRelation(r);
  if(action==="approve"||action==="decline"||action==="approve_all")return {enabled:true,status:"ok",target_mode:null,relationship:null,pending_count:n,changed};
  if(!m&&!(r.target_mode===null&&r.content_allowed===false&&changed===true&&rel==="none"&&(action==="withdraw"||action==="unfollow")))return emptyRelation(r);
 }else if(!m)return emptyRelation(r);
 if(!rel||(m==="public"&&rel==="requested")||(action==="follow"&&rel==="none")||((action==="withdraw"||action==="unfollow")&&rel!=="none"))return emptyRelation(r);
 return {enabled:true,status:"ok",target_mode:m,relationship:rel,pending_count:n,changed};
}
export function parseFollowProfile(value:unknown,own=false):FollowProfileView{
 const r=record(value),result=parseFollowRelation(r);
 if(result.status!=="ok"||typeof r.content_allowed!=="boolean"||(!own&&r.content_allowed&&result.target_mode==="private"&&result.relationship!=="following"))return emptyProfile(r);
 return {...result,content_allowed:r.content_allowed,followers_count:count(r.followers_count),following_count:count(r.following_count),posts_count:count(r.posts_count)};
}
export function parseFollowRequests(value:unknown,limit:number):FollowRequestPage{
 const r=record(value),n=count(r.pending_count);
 if(r.enabled!==true||r.status!=="ok"||n===null||typeof r.has_more!=="boolean"||!Array.isArray(r.rows)||r.rows.length>limit||r.rows.length>n)return emptyRequests(r);
 const rows:FollowRequest[]=[],seen=new Set<string>();
 for(const item of r.rows){const row=record(item),id=row.requester_id,at=row.requested_at;
  if(typeof id!=="string"||!followUuid.test(id)||seen.has(id)||typeof at!=="string"||!Number.isFinite(Date.parse(at)))return emptyRequests(r);
  seen.add(id);rows.push({requester_id:id,requested_at:at,display_name:typeof row.display_name==="string"?row.display_name.trim().slice(0,200)||null:null});
 }
 if(r.has_more&&rows.length===0)return emptyRequests(r);
 return {enabled:true,status:"ok",rows,pending_count:n,has_more:r.has_more};
}
export function followActionFor(receipt:FollowRelation):{label:"follow"|"request"|"requested"|"following";action:"follow"|"withdraw"|"unfollow"}|null{
 if(!receipt.enabled||receipt.status!=="ok"||!receipt.target_mode)return null;
 return receipt.relationship==="following"?{label:"following",action:"unfollow"}:receipt.relationship==="requested"?{label:"requested",action:"withdraw"}:receipt.relationship==="none"?{label:receipt.target_mode==="private"?"request":"follow",action:"follow"}:null;
}
