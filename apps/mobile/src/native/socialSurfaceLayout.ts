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
