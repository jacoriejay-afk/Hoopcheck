type RailStory={author_id:string;expires_at:string};

/** Return the first visible story per author and the next real expiry boundary. */
export function storyRailSnapshot<T extends RailStory>(rows:readonly T[],now:number,blockedIds:readonly string[]){
 const blocked=new Set(blockedIds),seen=new Set<string>();
 const authors:T[]=[];
 let nextExpiry:number|null=null;
 for(const row of rows){
  if(blocked.has(row.author_id))continue;
  const expiry=Date.parse(row.expires_at);
  if(!Number.isFinite(expiry)||expiry<=now)continue;
  if(nextExpiry===null||expiry<nextExpiry)nextExpiry=expiry;
  if(seen.has(row.author_id))continue;
  seen.add(row.author_id);authors.push(row);
 }
 return {authors,nextExpiry};
}
