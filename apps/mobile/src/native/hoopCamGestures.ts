type TouchPoint={pageX:number;pageY:number};
export function touchDistance(touches:readonly TouchPoint[]):number{
 if(touches.length<2)return 0;
 return Math.hypot(touches[0].pageX-touches[1].pageX,touches[0].pageY-touches[1].pageY);
}
export function pinchZoom(base:number,initial:number,current:number):number{
 if(!Number.isFinite(base)||!Number.isFinite(initial)||!Number.isFinite(current)||initial<=0||current<=0)return Number.isFinite(base)?Math.max(0,Math.min(1,base)):0;
 return Math.max(0,Math.min(1,base+Math.log2(current/initial)*.35));
}
export function isDoubleTap(previous:number,now:number):boolean{
 return previous>0&&now>=previous&&now-previous<=280;
}

export function isGallerySwipe(dx:number,dy:number):boolean{
 return Number.isFinite(dx)&&Number.isFinite(dy)&&dy<=-72&&-dy>1.75*Math.abs(dx);
}
