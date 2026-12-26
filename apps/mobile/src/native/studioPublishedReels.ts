import type {CuratedNativeReel,NativeReelCatalog} from "./nativeReelCatalog";
export type StudioPublishedReel={id:string;caption:string|null;createdAt:string;checks:number|null};
export function studioPublishedReels(catalog:NativeReelCatalog,owner:string,checks:readonly {post_id:string;checks_count:number}[]=[]):StudioPublishedReel[]{
 if(!catalog.configured)return [];
 const confirmed=new Map(checks.filter(row=>Number.isSafeInteger(row.checks_count)&&row.checks_count>=0).map(row=>[row.post_id,row.checks_count]));
 return catalog.posts.filter((post:CuratedNativeReel)=>post.authorId===owner).map(post=>({
  id:post.id,caption:post.caption,createdAt:post.createdAt,checks:confirmed.get(post.id)??null,
 })).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.id.localeCompare(b.id));
}


/** A successfully read held catalog is not evidence of an empty published grid. */
export function studioReelReadOutcome(allowed:boolean,catalogRead:PromiseSettledResult<NativeReelCatalog|null>,receiptStatus:"fulfilled"|"rejected"){
 const catalog=catalogRead.status==="fulfilled"?catalogRead.value:null;
 return {
  playbackPaused:allowed&&catalog?.configured===false,
  complete:catalogRead.status==="fulfilled"&&receiptStatus==="fulfilled"&&(!allowed||catalog?.configured===true),
 };
}
