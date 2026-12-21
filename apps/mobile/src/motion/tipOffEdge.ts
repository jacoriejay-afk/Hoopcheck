export type TipOffEdge="header"|"dock";
export const tipOffSweepMs=6800;

export function tipOffTracerWidth(width:number) {
  return Number.isFinite(width)&&width>=44 ? Math.min(40,Math.round(width*.31)) : 0;
}

/** Constant-distance closed path. Center the glow inside the hairline. */
export function tipOffEdgeSample(phase:number,width:number,height:number,radius:number,edge:TipOffEdge) {
  "worklet";
  if(width<44||height<4||!Number.isFinite(radius)||!Number.isFinite(width)||!Number.isFinite(height))return {x:0,y:0,angle:0,opacity:0,scale:1};
  const inset=2,w=width-2*inset,h=height-2*inset;
  const r=Math.max(.5,Math.min(radius-inset,w/2,h/2));
  const horizontal=w-2*r,vertical=h-2*r,quarter=Math.PI*r/2;
  const span=2*(horizontal+vertical)+4*quarter;
  const progress=Number.isFinite(phase)?Math.min(1,Math.max(0,phase)):0;
  let d=((edge==="header"?progress:1-progress)*span+horizontal*.5)%span;
  let x=r,y=0,angle=0,scale=1;
  for(let part=0;part<8;part++){
    const length=part%2===1?quarter:(part===0||part===4)?horizontal:vertical;
    if(d>=length&&part<7){d-=length;continue;}
    const fraction=length>0?d/length:0;
    if(part%2===0)scale=Math.min(1,.48+.52*Math.min(d,length-d)/18);
    if(part===0){x=r+d;y=0;angle=0;}
    else if(part===2){x=w;y=r+d;angle=90;}
    else if(part===4){x=w-r-d;y=h;angle=180;}
    else if(part===6){x=0;y=h-r-d;angle=270;}
    else{
      const corner=(part-1)/2;
      const a=(corner-1+fraction)*Math.PI/2;
      x=(corner<2?w-r:r)+r*Math.cos(a);
      y=(corner===0||corner===3?r:h-r)+r*Math.sin(a);
      angle=(corner+fraction)*90;
      // A shorter tangent prevents a long streak cutting across the corners.
      scale=.48;
    }
    break;
  }
  return {x:x+inset,y:y+inset,angle,opacity:1,scale};
}
