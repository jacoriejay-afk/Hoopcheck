import {HOOPCAM_FILTERS,HOOPCAM_INK,HOOPCAM_MAX_STROKES,HOOPCAM_MAX_POINTS,validHoopCamOverlayText,type HoopCamFilter,type HoopCamStroke} from "./hoopCamEdit";
export type PhotoLabel={text:string;x:number;y:number;size:number;rotation:number;align:"left"|"center"|"right";color:HoopCamStroke["color"]};
export type PhotoEdit={filter:HoopCamFilter;strokes:HoopCamStroke[];text:PhotoLabel;sticker:PhotoLabel};
export const emptyLabel=():PhotoLabel=>({text:"",x:500,y:500,size:65,rotation:0,align:"center",color:"white"});
export const emptyPhotoEdit=():PhotoEdit=>({filter:"original",strokes:[],text:emptyLabel(),sticker:{...emptyLabel(),y:700,size:110}});
export const PHOTO_EMOJIS=["🏀","🔥","💪","🏆","⚡","🎯","⭐","👏","BUCKET","CLUTCH","AND ONE","WORK MODE"] as const;
export function boundPhotoLabel(label:PhotoLabel):PhotoLabel{
 const clamp=(n:number,min:number,max:number,fallback:number)=>Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback;
 return {...label,text:validHoopCamOverlayText(label.text,40)?label.text:"",x:clamp(label.x,80,920,500),y:clamp(label.y,80,920,500),size:clamp(label.size,28,160,65),rotation:clamp(label.rotation,-180,180,0)};
}
export function photoEditChanged(e:PhotoEdit){return e.filter!=="original"||e.strokes.length>0||Boolean(e.text.text.trim()||e.sticker.text.trim());}
export function photoExportSize(w:number,h:number){if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Photo dimensions unavailable");const scale=Math.min(1,1280/Math.max(w,h));return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};}
export function validPhotoEdit(e:PhotoEdit){return HOOPCAM_FILTERS.some(f=>f.id===e.filter)&&e.strokes.length<=HOOPCAM_MAX_STROKES&&e.strokes.every(s=>HOOPCAM_INK.some(c=>c.id===s.color)&&s.points.length>=2&&s.points.length<=HOOPCAM_MAX_POINTS&&s.points.every(p=>[p.x,p.y].every(n=>Number.isInteger(n)&&n>=0&&n<=1000)))&&[e.text,e.sticker].every(l=>JSON.stringify(l)===JSON.stringify(boundPhotoLabel(l))&&HOOPCAM_INK.some(c=>c.id===l.color)&&["left","center","right"].includes(l.align));}
