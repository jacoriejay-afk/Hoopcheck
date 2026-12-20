// In-memory, per-mounted-feed and owner-scoped. Nothing is written to disk;
// only an exact successful owner deletion may add an opaque post ID.
export type ConfirmedFeedDeletions=ReadonlyMap<string,ReadonlySet<string>>;

export function rememberConfirmedFeedDeletion(previous:ConfirmedFeedDeletions,owner:string,postId:string):ConfirmedFeedDeletions {
  if(previous.get(owner)?.has(postId))return previous;
  const next=new Map(previous);
  next.set(owner,new Set([...(previous.get(owner)??[]),postId]));
  return next;
}
export function withoutConfirmedFeedDeletions<T extends {id:string}>(rows:T[],confirmed:ConfirmedFeedDeletions,owner:string|undefined):T[] {
  const deleted=owner?confirmed.get(owner):undefined;
  if(!deleted?.size||!rows.some(row=>deleted.has(row.id)))return rows;
  return rows.filter(row=>!deleted.has(row.id));
}
