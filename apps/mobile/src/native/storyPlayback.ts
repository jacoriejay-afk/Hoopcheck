export const STORY_PHOTO_DURATION_MS = 6000;
export const storyFraction = (elapsed: number, duration: number): number =>
  Number.isFinite(elapsed) && Number.isFinite(duration) && duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : 0;

export function storyPlaybackOrder<T extends {author_id:string; id:string}>(rows:readonly T[]) {
  const groups = new Map<string,T[]>();
  for (const row of rows) {
    const group=groups.get(row.author_id);
    if(group) group.push(row);
    else groups.set(row.author_id,[row]);
  }
  return [...groups.values()];
}

export function classifyStorySwipe(dx:number,dy:number,rtl:boolean) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (dy>=72&&dy>Math.abs(dx)*1.4) return "close";
  if (Math.abs(dx)>=56&&Math.abs(dx)>Math.abs(dy)*1.4) return (rtl?dx>0:dx<0)?"next":"previous";
  return null;
}
