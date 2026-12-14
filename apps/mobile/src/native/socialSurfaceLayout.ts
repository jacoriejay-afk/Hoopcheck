/** Shared layout budget only. User settings, permissions and content are not part of the calculation. */
export function socialSurfaceLayout(width:number,height:number,fontScale:number){
 const w=Number.isFinite(width)&&width>0?width:360;
 const h=Number.isFinite(height)&&height>0?height:640;
 const scale=Number.isFinite(fontScale)&&fontScale>0?Math.max(1,fontScale):1;
 const effectiveWidth=w/scale;
 return {
  wrapTabs:effectiveWidth<350,
  stackActions:effectiveWidth<340,
  compactThread:effectiveWidth<330,
  toolsMaxHeight:Math.min(220,Math.max(96,Math.floor(h*.28))),
 };
}

/** Budget against the actual Reel scroll viewport, below shared navigation and safe areas. */
export function reelVideoHeight(viewportHeight:number,fontScale:number):number {
 const height=Number.isFinite(viewportHeight)&&viewportHeight>0?viewportHeight:360;
 const scale=Number.isFinite(fontScale)&&fontScale>0?Math.max(1,fontScale):1;
 const controls=Math.min(168,Math.ceil(92*scale));
 return Math.min(720,Math.max(Math.min(120,Math.floor(height*.5)),Math.min(Math.round(height*.76),Math.floor(height-controls))));
}
