import type {HoopCamTrim} from "./hoopCamEdit";

export type TimelineCursor="start"|"end"|"playhead";
export const MIN_CAMERA_TRIM_MS=500;
export function cameraTimelineDuration(seconds:number){
 return Number.isFinite(seconds)?Math.max(0,Math.min(60_000,Math.floor(seconds*1000))):0;
}
export function cameraTimelinePoint(value:number,max:number){
 return Number.isFinite(value)?Math.min(Math.max(0,Math.round(value)),Math.max(0,max)):0;
}
export function cameraTimelineDrag(kind:TimelineCursor,deltaPx:number,width:number,duration:number,trim:HoopCamTrim,playhead:number){
 if(duration<MIN_CAMERA_TRIM_MS||!Number.isFinite(width)||width<=0||!Number.isFinite(deltaPx))return {trim,playhead};
 const initial=kind==="start"?trim.startMs:kind==="end"?trim.endMs:playhead;
 const time=cameraTimelinePoint(initial+deltaPx/width*duration,duration);
 if(kind==="start")return {trim:{...trim,startMs:Math.min(time,trim.endMs-MIN_CAMERA_TRIM_MS)},playhead};
 if(kind==="end")return {trim:{...trim,endMs:Math.max(time,trim.startMs+MIN_CAMERA_TRIM_MS)},playhead};
 return {trim,playhead:time};
}
