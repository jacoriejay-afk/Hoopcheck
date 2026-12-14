const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHUNK_SIZE=50;
const MAX_IDS=2000;
const CONCURRENT_READS=4;
type Row={id:string};
type Read<T>=(ids:string[])=>PromiseLike<{data:T[]|null;error:unknown}>;

/** Keep UUID IN requests small enough for browsers, proxies and PostgREST.
 * Distinguish a failed or stale lookup from a confirmed empty directory. */
export async function readScheduleDirectory<T extends Row>(
  candidateIds:readonly string[], read:Read<T>, current:()=>boolean,
) {
  const ids=[...new Set(candidateIds)];
  if(ids.length>MAX_IDS||ids.some(id=>!UUID.test(id)))throw Error("Invalid fixture directory scope");
  const pages:string[][]=[];
  for(let i=0;i<ids.length;i+=CHUNK_SIZE)pages.push(ids.slice(i,i+CHUNK_SIZE));
  const rows:T[]=[];
  for(let i=0;i<pages.length;i+=CONCURRENT_READS){
    if(!current())throw Error("Fixture directory scope changed");
    const group=await Promise.all(pages.slice(i,i+CONCURRENT_READS).map(async page=>{
      const result=await read(page);
      if(result.error||!Array.isArray(result.data)||result.data.length>page.length)throw Error("Fixture directory unavailable");
      const allowed=new Set(page),seen=new Set<string>();
      for(const row of result.data){
        if(!row||!allowed.has(row.id)||seen.has(row.id))throw Error("Unexpected fixture directory result");
        seen.add(row.id);
      }
      return result.data;
    }));
    if(!current())throw Error("Fixture directory scope changed");
    for(const page of group)rows.push(...page);
  }
  return rows;
}
