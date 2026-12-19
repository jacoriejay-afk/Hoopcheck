import {HOOPCAM_FILTERS,HOOPCAM_INK,HOOPCAM_MAX_STROKES,HOOPCAM_MAX_POINTS,validHoopCamOverlayText,type HoopCamFilter,type HoopCamStroke} from "./hoopCamEdit.ts";
export const PHOTO_TEXT_FONTS=["system","glass","court","serif","mono"] as const;
export type PhotoTextFont=(typeof PHOTO_TEXT_FONTS)[number];
export type PhotoLabel={text:string;x:number;y:number;size:number;rotation:number;align:"left"|"center"|"right";color:HoopCamStroke["color"];font?:PhotoTextFont};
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
export function validPhotoEdit(e:PhotoEdit){return HOOPCAM_FILTERS.some(f=>f.id===e.filter)&&e.strokes.length<=HOOPCAM_MAX_STROKES&&e.strokes.every(s=>HOOPCAM_INK.some(c=>c.id===s.color)&&s.points.length>=2&&s.points.length<=HOOPCAM_MAX_POINTS&&s.points.every(p=>[p.x,p.y].every(n=>Number.isInteger(n)&&n>=0&&n<=1000)))&&[e.text,e.sticker].every(l=>JSON.stringify(l)===JSON.stringify(boundPhotoLabel(l))&&HOOPCAM_INK.some(c=>c.id===l.color)&&["left","center","right"].includes(l.align)&&(l.font===undefined||PHOTO_TEXT_FONTS.includes(l.font)));}

/** Read real PNG dimensions: native SVG export is density dependent. */
export function photoPngDimensions(base64:string){const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",raw=base64.replace(/^data:image\/png;base64,/,"").replace(/\s/g,"").slice(0,32);const bytes:number[]=[];for(let i=0;i<raw.length;i+=4){const n=[0,1,2,3].map(j=>alphabet.indexOf(raw[i+j]));if(n.some(v=>v<0))throw Error("Invalid photo export");bytes.push((n[0]<<2)|(n[1]>>4),((n[1]&15)<<4)|(n[2]>>2),((n[2]&3)<<6)|n[3]);}if(bytes.length<24||bytes.slice(0,8).join(",")!=="137,80,78,71,13,10,26,10"||bytes.slice(12,16).join(",")!=="73,72,68,82")throw Error("Invalid photo export");const dimension=(i:number)=>bytes[i]*16777216+bytes[i+1]*65536+bytes[i+2]*256+bytes[i+3];const width=dimension(16),height=dimension(20);if(width<1||height<1||width>4096||height>4096||width*height>12_000_000)throw Error("Photo export dimensions unavailable");return {width,height};}
