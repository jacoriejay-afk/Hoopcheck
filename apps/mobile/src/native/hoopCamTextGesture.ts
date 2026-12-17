type Point={x:number;y:number};
type Size=24|32|40;
const sizes=[24,32,40] as const;

function distance([a,b]:readonly [Point,Point]){
 return Math.hypot(b.x-a.x,b.y-a.y);
}
function angle([a,b]:readonly [Point,Point]){
 return Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
}
export function hoopCamTwoFingerEdit(initial:readonly [Point,Point],current:readonly [Point,Point],size:Size,rotation:number,canRotate:boolean){
 const from=distance(initial),to=distance(current);
 if(![from,to,rotation].every(Number.isFinite)||from<8||to<8)return null;
 const target=Math.min(40,Math.max(24,size*to/from));
 const sizeStep=sizes.reduce((best,next)=>Math.abs(next-target)<Math.abs(best-target)?next:best,size);
 const offset=angle(current)-angle(initial);
 const normalized=((rotation+offset+180)%360+360)%360-180;
 const snapped=Math.round(normalized/15)*15;
 return {size:sizeStep,...(canRotate?{rotation:snapped===0?0:snapped}:{})};
}
