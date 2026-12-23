/** Select at most one already-authorized visible post; order matches the timeline. */
export function activeTimelineVideo(posts: readonly {id:string;video_url?:string|null}[],visible:ReadonlySet<string>,eligible:boolean):string|undefined {
  return eligible ? posts.find(post=>Boolean(post.video_url)&&visible.has(post.id))?.id : undefined;
}

/** Only finite, bounded track dimensions can influence the timeline layout.
 * Expo's raw track size is not proof of display rotation; the player retains
 * contain mode, and this helper never guesses or swaps orientation. */
export function feedTrackAspectRatio(tracks:readonly {size?:{width?:number;height?:number}|null}[]):number|undefined {
  if(!tracks.length)return undefined;
  const ratios=tracks.map(track=>{
    const w=track.size?.width,h=track.size?.height;
    if(typeof w!=="number"||typeof h!=="number"||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return undefined;
    const ratio=w/h;
    return ratio>=.2&&ratio<=5?ratio:undefined;
  });
  const first=ratios[0];
  return first!==undefined&&ratios.every(ratio=>ratio!==undefined&&Math.abs(ratio/first-1)<=.03)?first:undefined;
}

/** A standard portrait clip fills typical phone width at its own ratio;
 * unusually tall/wide media stays inside a bounded scrollable card, never cropped. */
export function feedInlineVideoHeight(width:number,aspect:number|undefined,fallback:number,viewportHeight:number):number {
  if(!Number.isFinite(width)||width<=0||aspect===undefined||!Number.isFinite(aspect)||aspect<.2||aspect>5||!Number.isFinite(viewportHeight)||viewportHeight<=0)return fallback;
  const maxHeight=Math.max(88,Math.round(viewportHeight*.92));
  return Math.min(maxHeight,Math.max(88,Math.round(width/aspect)));
}
