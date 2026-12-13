export const FEED_DIRECTORY_KINDS=["teams","women","leagues","womens-leagues"] as const;
export type FeedDirectoryKind=typeof FEED_DIRECTORY_KINDS[number];
const fields={teams:"club_id",women:"womens_club_id",leagues:"league_id","womens-leagues":"womens_league_id"} as const;
export type FeedDirectoryField=typeof fields[FeedDirectoryKind];
export type FeedDirectoryTag={kind:FeedDirectoryKind;id:string;name?:string;country?:string};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function appendFeedDirectoryTag(form:FormData,tag?:FeedDirectoryTag){
 if(tag===undefined)return;
 if(!tag||!FEED_DIRECTORY_KINDS.includes(tag.kind)||typeof tag.id!=="string"||!uuid.test(tag.id)||Object.values(fields).some(field=>form.has(field)))throw Error("Choose one valid club or league.");
 form.append(fields[tag.kind],tag.id);
}
export function readFeedDirectoryTag(post:Partial<Record<FeedDirectoryField,string|null>>):FeedDirectoryTag|undefined{
 const matches=FEED_DIRECTORY_KINDS.flatMap(kind=>{const id=post[fields[kind]];return typeof id==="string"&&uuid.test(id)?[{kind,id}]:[];});
 return matches.length===1?matches[0]:undefined;
}
export const directoryTagLabels={teams:"Men's club",women:"Women's club",leagues:"Men's league","womens-leagues":"Women's league"} as const;
export const directoryTagTables={teams:"teams",women:"womens_teams",leagues:"leagues","womens-leagues":"womens_leagues"} as const;
