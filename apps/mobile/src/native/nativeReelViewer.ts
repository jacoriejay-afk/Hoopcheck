import type { CuratedNativeReel } from "./nativeReelCatalog.ts";

const safetyBuffer = 90_000;
const maxLocalLifetime = 120_000;

/** In-memory authorization is deliberately shorter than the signed grant. */
export function reelCatalogDeadline(posts: readonly CuratedNativeReel[], receivedAt: number): number {
  return Math.min(receivedAt + maxLocalLifetime, ...posts.map(post => post.source.expiresAt - safetyBuffer));
}

/** No fallback to raw HoopFeed media. Filtering is independent of the player. */
export function eligibleCuratedReels(posts: readonly CuratedNativeReel[], hidden: readonly string[], excludedAuthors: readonly string[], now: number): CuratedNativeReel[] {
  const hiddenIds = new Set(hidden.map(id => id.toLowerCase()));
  const excluded = new Set(excludedAuthors.map(id => id.toLowerCase()));
  return posts.filter(post => !hiddenIds.has(post.id.toLowerCase()) && !excluded.has(post.authorId.toLowerCase()) && post.source.expiresAt > now + safetyBuffer);
}

/** Playback remains foreground-only and stops before a signed grant expires. */
export function shouldPlaySignedReel(requested: boolean, appState: string | null, expiresAt: number, now: number): boolean {
  return requested && appState === "active" && Number.isFinite(expiresAt) && Number.isFinite(now) && expiresAt > now + safetyBuffer;
}

/** Only a normal expiry or refreshed token can start a fresh foreground authorization. */
export function shouldRenewReelCatalog(reason: string, live: boolean, aborted: boolean, appState: string | null): boolean {
  return live && !aborted && appState === "active" && (reason === "deadline" || reason === "token-refresh");
}

/** A mounted neighbour may buffer only under the current in-memory grant. */
export function reelPageIndex(offset:number,height:number,count:number):number{
 if(!Number.isFinite(offset)||!Number.isFinite(height)||height<=0||!Number.isSafeInteger(count)||count<1)return 0;
 return Math.max(0,Math.min(count-1,Math.round(offset/height)));
}
export function reelPageMode(index:number,selected:number,count:number,foreground:boolean,deadline:number,now:number):"play"|"preload"|"poster"{
 if(!foreground||!Number.isFinite(deadline)||!Number.isFinite(now)||deadline<=now||!Number.isSafeInteger(index)||!Number.isSafeInteger(selected)||index<0||index>=count||selected<0||selected>=count)return "poster";
 return index===selected?"play":index===selected+1?"preload":"poster";
}


/** Native preload is opt-in per measured, unmetered connection. Unknown is off. */
export function canPreloadReel(connection:{type:string;isConnected:boolean|null;isInternetReachable:boolean|null;details:{isConnectionExpensive?:boolean}|null}):boolean{
 return (connection.type==="wifi"||connection.type==="ethernet")&&connection.isConnected===true&&connection.isInternetReachable===true&&connection.details?.isConnectionExpensive===false;
}

/** A swipe must actually travel vertically; diagonal drags and quick taps do not page. */
export function reelVerticalStep(x:number,y:number,velocityY:number):0|1|-1{
 if(![x,y,velocityY].every(Number.isFinite)||Math.abs(y)<=Math.abs(x)*1.5)return 0;
 if(Math.abs(y)<60&&!(Math.abs(y)>=30&&Math.sign(y)===Math.sign(velocityY)&&Math.abs(velocityY)>=700))return 0;
 return y<0?1:-1;
}

/** UI events/native callbacks can outlive the current foreground catalog. */
export function canUseSelectedReel(selected:boolean,signal:AbortSignal|undefined,appState:string|null,deadline:number,expiresAt:number,now:number):boolean{
 return selected&&signal!==undefined&&!signal.aborted&&Number.isFinite(deadline)&&now<deadline&&shouldPlaySignedReel(true,appState,expiresAt,now);
}
