const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const USERNAME=/^[a-z0-9_]{3,20}$/i;
export type MentionCandidate={id:string;username:string;display_name:string|null};
export function mentionPrefix(value:unknown):string|null{
 return typeof value==="string"&&/^@?[a-z0-9_]{2,20}$/i.test(value)?value.replace(/^@/,"").toLowerCase():null;
}
/** Reduce a caller-authorized directory projection to a bounded, minimal response. */
export function visibleMentionCandidates(rows:readonly unknown[],prefix:string,owner:string,blocked:readonly string[],deleting:readonly string[],followed:readonly string[]|null):MentionCandidate[]{
 if(!mentionPrefix(prefix)||!UUID.test(owner)||rows.length>20)return [];
 const exclude=new Set([owner,...blocked,...deleting].map(id=>id.toLowerCase()));
 const allowed=followed===null?null:new Set(followed.map(id=>id.toLowerCase()));
 const result:MentionCandidate[]=[];
 const seen=new Set<string>(),names=new Set<string>();
 for(const item of rows){
  if(!item||typeof item!=="object")continue;
  const row=item as Record<string,unknown>;
  if(typeof row.id!=="string"||!UUID.test(row.id)||typeof row.username!=="string"||!USERNAME.test(row.username))continue;
  const id=row.id.toLowerCase(),username=row.username.toLowerCase();
  if(!username.startsWith(prefix.toLowerCase())||exclude.has(id)||(allowed&&!allowed.has(id))||seen.has(id)||names.has(username))continue;
  seen.add(id);names.add(username);
  result.push({id,username,display_name:typeof row.display_name==="string"?row.display_name.slice(0,100):null});
 }
 return result;
}
