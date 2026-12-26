export const peoplePageSize=12;
export const peopleMaxOffset=200;
export const peopleUuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const peopleRoles=["player","coach","manager","scout","agent","fan"] as const;
export type PeopleRole=typeof peopleRoles[number];
export type PersonIdentity={id:string;name:string|null;username:string|null;role:PeopleRole;avatar:string|null};
export type PeopleSearch={status:"ok";rows:PersonIdentity[];has_more:boolean}|{status:"held"|"unavailable";rows:[];has_more:false};
export type PersonFollowView={enabled:true;status:"ok";target_mode:"public"|"private";relationship:"none"|"following"|"requested";content_allowed:boolean;followers_count:number|null;following_count:number|null;posts_count:number|null;pending_count:null;changed:null};
export type PersonCard={status:"ok";person:PersonIdentity;mode:"public"|"private";locked:boolean;player_directory:boolean;follow_view:PersonFollowView|null}|{status:"held"|"unavailable"};
const record=(x:unknown):Record<string,unknown>|null=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:null;
const keys=(r:Record<string,unknown>,expected:string[])=>Object.keys(r).length===expected.length&&expected.every(k=>Object.prototype.hasOwnProperty.call(r,k));
const count=(x:unknown):x is number|null=>x===null||typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
const modes=(x:unknown):x is "public"|"private"=>x==="public"||x==="private";
const handle=/^[A-Za-z0-9_]{3,20}$/;
export function peopleQuery(input:string):string|null{
 const term=input.normalize("NFC").trim();
 if(term.length>100)return null;
 if(term.startsWith("@"))return handle.test(term.slice(1))?term.toLowerCase():null;
 return term.length>=2&&/[\p{L}\p{N}]/u.test(term)&&!/[\u0000-\u001f\u007f]/.test(term)?term:null;
}
export function peopleAvatar(value:unknown,id:string,project:string|undefined):string|null{
 if(typeof value!=="string"||value.length>2048||!peopleUuid.test(id)||!project)return null;
 try{
  const url=new URL(value),base=new URL(project);
  const prefix="/storage/v1/object/public/profile-avatars/"+id.toLowerCase()+"/";
  return url.protocol==="https:"&&url.origin===base.origin&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.startsWith(prefix)
  &&/^avatar-[A-Za-z0-9-]{1,180}\.(jpg|jpeg|png|webp)$/.test(url.pathname.slice(prefix.length))?url.href:null;
 }catch{return null;}
}
export function parsePerson(value:unknown,project:string|undefined):PersonIdentity|null{
 const r=record(value);if(!r||!keys(r,["id","name","username","role","avatar"])||typeof r.id!=="string"||!peopleUuid.test(r.id)
 ||!peopleRoles.includes(r.role as PeopleRole)||!(r.name===null||typeof r.name==="string"&&r.name.trim()===r.name&&r.name.length>0&&r.name.length<=100)
 ||!(r.username===null||typeof r.username==="string"&&handle.test(r.username))
 ||(r.name===null&&r.username===null)||!(r.avatar===null||typeof r.avatar==="string"))return null;
 return {id:r.id,name:r.name as string|null,username:r.username as string|null,role:r.role as PeopleRole,avatar:peopleAvatar(r.avatar,r.id,project)};
}
export const emptyPeople=(status:"held"|"unavailable"="unavailable"):PeopleSearch=>({status,rows:[],has_more:false});
export function parsePeople(value:unknown,owner:string,query:string,offset:number,project:string|undefined):PeopleSearch{
 const r=record(value);if(!r)return emptyPeople();
 if(r.status==="held"&&keys(r,["status"]))return emptyPeople("held");
 if(r.status!=="ok"||!keys(r,["status","viewer","rows","has_more"])||r.viewer!==owner||!Array.isArray(r.rows)||r.rows.length>peoplePageSize||typeof r.has_more!=="boolean"
 ||(r.has_more&&(r.rows.length!==peoplePageSize||offset+peoplePageSize>peopleMaxOffset)))return emptyPeople();
 const rows=r.rows.map(row=>parsePerson(row,project));
 if(rows.some(row=>!row))return emptyPeople();
 const valid=rows as PersonIdentity[];
 if(new Set(valid.map(row=>row.id)).size!==valid.length)return emptyPeople();
 if(query.startsWith("@")&&(valid.length>1||r.has_more||valid.some(row=>row.username?.toLowerCase()!==query.slice(1).toLowerCase())))return emptyPeople();
 return {status:"ok",rows:valid,has_more:r.has_more};
}
function parseFollowView(value:unknown,mode:"public"|"private"):PersonFollowView|null{
 const r=record(value);if(!r||!keys(r,["enabled","status","target_mode","relationship","content_allowed","followers_count","following_count","posts_count"])
 ||r.enabled!==true||r.status!=="ok"||r.target_mode!==mode||!["none","following","requested"].includes(String(r.relationship))
 ||typeof r.content_allowed!=="boolean"||!count(r.followers_count)||!count(r.following_count)||!count(r.posts_count))return null;
 if((mode==="public"&&r.relationship==="requested")||(mode==="private"&&r.relationship==="following"&&!r.content_allowed))return null;
 return {enabled:true,status:"ok",target_mode:mode,relationship:r.relationship as PersonFollowView["relationship"],content_allowed:r.content_allowed,
 followers_count:r.followers_count,following_count:r.following_count,posts_count:r.posts_count,pending_count:null,changed:null};
}
export function parsePersonCard(value:unknown,owner:string,target:string,project:string|undefined):PersonCard{
 const r=record(value);if(r?.status==="held"&&keys(r,["status"]))return {status:"held"};
 if(!r||!keys(r,["status","viewer","person","mode","locked","player_directory","follow_view"])||r.status!=="ok"||r.viewer!==owner||!modes(r.mode)||typeof r.locked!=="boolean"||typeof r.player_directory!=="boolean")return {status:"unavailable"};
 const person=parsePerson(r.person,project),follow_view=parseFollowView(r.follow_view,r.mode);
 if(!person||person.id!==target||(r.follow_view!==null&&!follow_view)||(r.player_directory&&(r.locked||person.role!=="player"))
 ||(target!==owner&&!r.locked&&follow_view?.content_allowed!==true))return {status:"unavailable"};
 return {status:"ok",person,mode:r.mode,locked:r.locked,player_directory:r.player_directory,follow_view};
}
export function personLabel(person:PersonIdentity){return person.name??(person.username?"@"+person.username:"");}
// Keep the directory fallback for held/failed/offline People; the All view
// hides the old player-only group only while the signed People request owns it.
export function peopleOwnsUnifiedResults(active:boolean,loading:boolean,status:PeopleSearch["status"]|undefined):boolean{
 return active&&(loading||status==="ok");
}

export type PeoplePublicConsent={status:"ok";needs_confirmation:boolean;registered:boolean}|{status:"held"|"unavailable"};
export function parsePeoplePublicConsent(value:unknown,owner:string,confirm:boolean):PeoplePublicConsent{
 const r=record(value);
 if(r?.status==="held"&&keys(r,["status"]))return {status:"held"};
 if(!r||r.status!=="ok"||!keys(r,["status","viewer","needs_confirmation","registered"])||r.viewer!==owner
  ||typeof r.needs_confirmation!=="boolean"||typeof r.registered!=="boolean"
  ||(r.registered&&(!confirm||r.needs_confirmation))||(confirm&&r.needs_confirmation))return {status:"unavailable"};
 return {status:"ok",needs_confirmation:r.needs_confirmation,registered:r.registered};
}
