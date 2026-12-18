export type TipOffEdge="header"|"dock";
export const tipOffSweepMs=8200;

export function tipOffTracerWidth(width:number) {
  return Number.isFinite(width)&&width>=96 ? Math.min(96,Math.round(width*.32)) : 0;
}

/** Opposite directions on the two bars, with invisible endpoints to avoid a loop jump. */
export function tipOffEdgeSample(phase:number,width:number,strip:number,edge:TipOffEdge) {
  "worklet";
  const p=Math.max(0,Math.min(1,phase));
  const opacity=p<=0||p>=1 ? 0 : Math.sin(Math.PI*p);
  const offset=edge==="header"?p:1-p;
  return {x:(width+strip)*offset-strip,opacity};
}
