export type DockTravel={last:number;distance:number};

// Keep direction changes stable through small bounces and momentum events.
export function nextDockTravel(previous:DockTravel,rawY:number):{travel:DockTravel;compact:0|1|null}{
  "worklet";
  if(!Number.isFinite(rawY))return {travel:previous,compact:null};
  const y=Math.max(0,rawY),delta=y-previous.last;
  const distance=(delta>0&&previous.distance<0)||(delta<0&&previous.distance>0)?delta:previous.distance+delta;
  const travel={last:y,distance:Math.max(-40,Math.min(40,distance))};
  return {travel,compact:y<24?0:distance>=20?1:distance<=-14?0:null};
}
