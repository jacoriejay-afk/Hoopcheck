const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const tagId=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
export type TagKind="post"|"photo"|"video"|"collaboration";
export type TagKey={post_id:string;tagged_id:string;kind:TagKind;media_index:number};
export type TagCommand=TagKey&{action:"create"|"accept"|"remove"};
export type IdentityTag=TagKey&{author_id:string;state:"pending"|"accepted";created_at:string};
export function parseTagKey(input:unknown):TagKey|null{
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const row=input as Record<string,unknown>;
 const {post_id,tagged_id,kind,media_index}=row;
 if(!tagId(post_id)||!tagId(tagged_id)||(kind!=="post"&&kind!=="photo"&&kind!=="video"&&kind!=="collaboration")||typeof media_index!=="number"||!Number.isInteger(media_index))return null;
 if(kind==="photo"?media_index<1||media_index>4:media_index!==0)return null;
 return {post_id:post_id.toLowerCase(),tagged_id:tagged_id.toLowerCase(),kind,media_index};
}
export function parseTagCommand(input:unknown):TagCommand|null{
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const row=input as Record<string,unknown>;
 if(Object.keys(row).sort().join(",")!=="action,kind,media_index,post_id,tagged_id")return null;
 const key=parseTagKey(row);
 return key&&(row.action==="create"||row.action==="accept"||row.action==="remove")?{...key,action:row.action}:null;
}
export function parseTagRows(input:unknown,actor:string,post?:string):IdentityTag[]|null{
 if(!tagId(actor)||!Array.isArray(input)||input.length>50)return null;
 const seen=new Set<string>(),result:IdentityTag[]=[];
 for(const row of input){
  const key=parseTagKey(row);
  if(!key||!tagId(row.author_id)||row.author_id===key.tagged_id||(row.author_id!==actor&&key.tagged_id!==actor)||(post&&key.post_id!==post)||(row.state!=="pending"&&row.state!=="accepted")||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at)))return null;
  const identity=JSON.stringify(key);if(seen.has(identity))return null;seen.add(identity);
  result.push({...key,author_id:row.author_id,state:row.state,created_at:row.created_at});
 }
 return result;
}

export type PostCollaborator = { post_id: string; profile_id: string; username: string };
export function parseCollaborators(input: unknown, posts: readonly string[]): PostCollaborator[] | null {
 if (!Array.isArray(input) || input.length > posts.length * 10) return null;
 const seen = new Set<string>();
 const rows: PostCollaborator[] = [];
 for (const row of input) {
  if (!row || !posts.includes(row.post_id) || !tagId(row.profile_id) || typeof row.username !== "string" || !/^[A-Za-z0-9_]{3,20}$/.test(row.username)) return null;
  const key = row.post_id + "/" + row.profile_id;
  if (seen.has(key)) return null;
  seen.add(key);
  rows.push({post_id:row.post_id,profile_id:row.profile_id,username:row.username});
 }
 return rows;
}
