export type FeedArrival = {id:string;author_id:string;created_at:string};
export const feedArrivalDelay = 60_000;

export function hasNewFeedArrival(head:readonly FeedArrival[], shown:readonly FeedArrival[], owner:string, blocked:readonly string[]) {
  const first=shown[0];
  const firstTime=first ? Date.parse(first.created_at) : -Infinity;
  const seen=new Set(shown.map(row=>row.id));
  const excluded=new Set([owner,...blocked]);
  return head.some(row=>{
    const timestamp=Date.parse(row.created_at);
    return !seen.has(row.id) && !excluded.has(row.author_id) && Number.isFinite(timestamp)
      && (timestamp>firstTime || (timestamp===firstTime && first && row.id>first.id));
  });
}

/** Serial scheduling; disposal clears timers and suppresses late results. */
export function watchFeedArrival(read:(signal:AbortSignal)=>Promise<boolean>, publish:(value:boolean)=>void, delay=feedArrivalDelay) {
  let disposed=false;
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  function schedule() {timer=setTimeout(tick,delay);}
  async function tick() {
    try {
      const result=await read(controller.signal);
      if (!disposed) publish(result);
    } catch { /* Optional freshness check; do not replace posts or show a fake state. */ }
    finally {if (!disposed) schedule();}
  }
  schedule();
  return ()=>{disposed=true;clearTimeout(timer);controller.abort();};
}
