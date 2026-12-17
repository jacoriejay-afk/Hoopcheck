export const HOOPCAM_PRESETS=[{id:"none",label:"Original",title:""},{id:"gameday",label:"Game day",title:"GAME DAY"},{id:"training",label:"Training",title:"TRAINING"},{id:"highlight",label:"Highlight",title:"HIGHLIGHT"},{id:"spotlight",label:"Spotlight",title:"PLAYER SPOTLIGHT"},{id:"scoreboard",label:"Scoreboard",title:"SCOREBOARD"},{id:"stats",label:"Player stats",title:"PLAYER STATS"}] as const;
export type HoopCamPreset=typeof HOOPCAM_PRESETS[number]["id"];
export const HOOPCAM_FILTERS=[{id:"original",label:"Original",swatch:"#777777"},{id:"golden",label:"Golden Hour",swatch:"#FFAF50"},{id:"arena",label:"Arena Lights",swatch:"#508BFF"},{id:"court",label:"Court Heat",swatch:"#FF5733"},{id:"night",label:"Night Game",swatch:"#242C50"}] as const;
export type HoopCamFilter=typeof HOOPCAM_FILTERS[number]["id"];
export type HoopCamTrim={startMs:number;endMs:number};
export const HOOPCAM_SPEEDS=[50,100,150,200] as const;
export type HoopCamSpeed=typeof HOOPCAM_SPEEDS[number];
export const HOOPCAM_STICKERS=[{id:"bucket",label:"BUCKET"},{id:"andone",label:"AND ONE"},{id:"clutch",label:"CLUTCH"},{id:"defense",label:"LOCKDOWN"},{id:"three",label:"3 POINTS"},{id:"work",label:"WORK MODE"}] as const;
export const HOOPCAM_EMOJI_STICKERS=[{id:"emoji_ball",label:"🏀"},{id:"emoji_fire",label:"🔥"},{id:"emoji_trophy",label:"🏆"},{id:"emoji_star",label:"⭐"}] as const;
export const HOOPCAM_STICKER_POSITIONS=["upper","middle","lower"] as const;
export type HoopCamStickerPosition=typeof HOOPCAM_STICKER_POSITIONS[number]|`xy:${number},${number}`;
export type HoopCamSticker={id:typeof HOOPCAM_STICKERS[number]["id"]|typeof HOOPCAM_EMOJI_STICKERS[number]["id"];position:HoopCamStickerPosition};
export function freeStickerPosition(x:number,y:number):HoopCamStickerPosition {if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid sticker placement");return `xy:${Math.max(234,Math.min(766,Math.round(x)))},${Math.max(33,Math.min(967,Math.round(y)))}`;}
export function parseFreeStickerPosition(position:string){const m=/^xy:(\d{1,3}),(\d{1,3})$/.exec(position);if(!m)return null;const x=Number(m[1]),y=Number(m[2]);return x>=234&&x<=766&&y>=33&&y<=967&&position===`xy:${x},${y}`?{x,y}:null;}
export const HOOPCAM_INK=[{id:"orange",hex:"#FF6B21"},{id:"white",hex:"#FFFFFF"},{id:"blue",hex:"#4FA3FF"},{id:"green",hex:"#43E07B"}] as const;
export const HOOPCAM_MAX_STROKES=12,HOOPCAM_MAX_POINTS=80;
export type HoopCamPoint={x:number;y:number};
export type HoopCamStroke={color:typeof HOOPCAM_INK[number]["id"];points:HoopCamPoint[]};
export type HoopCamEdit={preset:HoopCamPreset;caption:string;filter?:HoopCamFilter;trim?:HoopCamTrim;speed?:HoopCamSpeed;sticker?:HoopCamSticker;drawing?:HoopCamStroke[];floatingText?:HoopCamFloatingText;spotlight?:HoopCamPoint[]};
export function validateHoopCamSpotlight(points:HoopCamPoint[]):HoopCamPoint[]{
 if(!Array.isArray(points)||points.length!==3)throw Error("Mark the player at the start, middle and end.");
 return points.map(p=>{if(!p||![p.x,p.y].every(n=>Number.isInteger(n)&&n>=100&&n<=900))throw Error("Invalid spotlight position");return {x:p.x,y:p.y};});
}
export function encodeHoopCamSpotlight(points:HoopCamPoint[]):string[]{return validateHoopCamSpotlight(points).map(p=>p.x+","+p.y);}
export function hoopCamSpotlightAt(points:HoopCamPoint[],fraction:number):HoopCamPoint{
 const p=validateHoopCamSpotlight(points);if(!Number.isFinite(fraction))throw Error("Invalid spotlight time");
 const t=Math.min(1,Math.max(0,fraction))*2,i=Math.min(1,Math.floor(t)),f=t-i;
 return {x:p[i].x+(p[i+1].x-p[i].x)*f,y:p[i].y+(p[i+1].y-p[i].y)*f};
}
export const HOOPCAM_TEXT_SIZES=[24,32,40] as const;
export const HOOPCAM_TEXT_ROTATIONS=[0,45,90,135,180,225,270,315] as const;
export type HoopCamTextRotation=typeof HOOPCAM_TEXT_ROTATIONS[number];
export type HoopCamFloatingText={text:string;x:number;y:number;color:HoopCamStroke["color"];size:typeof HOOPCAM_TEXT_SIZES[number];rotation?:number;alignment?:"left"|"center"|"right"};
export function rotateHoopCamText(value:number=0,step:1|-1):HoopCamTextRotation{return HOOPCAM_TEXT_ROTATIONS[(Math.round((((value%360)+360)%360)/45)+step+8)%8];}
export function clampHoopCamTextPoint(x:number,y:number):HoopCamPoint{
 if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid text position");
 return {x:Math.max(250,Math.min(750,Math.round(x))),y:Math.max(200,Math.min(800,Math.round(y)))};
}
// Single-line bounded UTF-16 contract shared with both native exporters. Keep ZWJ, combining marks and variation selectors intact.
export function validHoopCamOverlayText(text:string,maxUnits:number){return typeof text==="string"&&text.length<=maxUnits&&!/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/u.test(text);}
export function cleanHoopCamOverlayText(text:string,unicode:boolean){return unicode?text.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/gu,""):text.replace(/[^\x20-\x7e]/g,"");}
export function legacyHoopCamOverlayText(text:string){return !/[^\x20-\x7e]/.test(text);}
export function validateHoopCamFloatingText(value:HoopCamFloatingText):HoopCamFloatingText{
 if(!value||typeof value.text!=="string"||!value.text.trim()||!validHoopCamOverlayText(value.text,24)||!Number.isInteger(value.x)||value.x<250||value.x>750||!Number.isInteger(value.y)||value.y<200||value.y>800||!HOOPCAM_INK.some(c=>c.id===value.color)||!HOOPCAM_TEXT_SIZES.some(s=>s===value.size)||(value.rotation!==undefined&&(!Number.isInteger(value.rotation)||!((value.rotation>=-180&&value.rotation<=180)||[225,270,315].includes(value.rotation)))))throw Error("Invalid movable text");
 if(value.alignment!==undefined&&!["left","center","right"].includes(value.alignment))throw Error("Invalid text alignment");
 return {text:value.text,x:value.x,y:value.y,color:value.color,size:value.size,...(value.rotation?{rotation:value.rotation}:{}),...(value.alignment&&value.alignment!=="center"?{alignment:value.alignment}:{})};
}
export function encodeHoopCamFloatingText(value:HoopCamFloatingText):string[]{
 const t=validateHoopCamFloatingText(value);return [t.text,String(t.x),String(t.y),t.color,String(t.size),...(t.alignment?[String(t.rotation??0),t.alignment]:t.rotation?[String(t.rotation)]:[])];
}
export function validateHoopCamDrawing(value:HoopCamStroke[]):HoopCamStroke[]{
 if(!Array.isArray(value)||value.length>HOOPCAM_MAX_STROKES)throw Error("Invalid HoopCam drawing");
 return value.map(stroke=>{
  if(!stroke||!HOOPCAM_INK.some(c=>c.id===stroke.color)||!Array.isArray(stroke.points)||stroke.points.length<2||stroke.points.length>HOOPCAM_MAX_POINTS)throw Error("Invalid HoopCam stroke");
  return {color:stroke.color,points:stroke.points.map(p=>{if(!p||![p.x,p.y].every(n=>Number.isInteger(n)&&n>=0&&n<=1000))throw Error("Invalid HoopCam point");return {x:p.x,y:p.y};})};
 });
}
export function encodeHoopCamDrawing(value:HoopCamStroke[]):string[]{
 return validateHoopCamDrawing(value).map(s=>s.color+":"+s.points.map(p=>p.x+","+p.y).join(";"));
}
export function hoopCamPoint(x:number,y:number,width:number,height:number):HoopCamPoint{
 if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)throw Error("Invalid drawing surface");
 const bound=(n:number)=>Math.max(0,Math.min(1000,Math.round(n)));
 return {x:bound(x/width*1000),y:bound(y/height*1000)};
}
export function validateHoopCamSticker(value:HoopCamSticker):HoopCamSticker{
 if(!value||![...HOOPCAM_STICKERS,...HOOPCAM_EMOJI_STICKERS].some(s=>s.id===value.id)||(!HOOPCAM_STICKER_POSITIONS.some(p=>p===value.position)&&!parseFreeStickerPosition(value.position)))throw Error("Invalid HoopCam sticker");
 return {id:value.id,position:value.position};
}
export function validateHoopCamTrim(trim:HoopCamTrim):HoopCamTrim{
 if(!trim||!Number.isSafeInteger(trim.startMs)||!Number.isSafeInteger(trim.endMs)||trim.startMs<0||trim.endMs>60000||trim.endMs-trim.startMs<500)throw Error("Select a clip of at least 0.5 seconds within the recording.");
 return {startMs:trim.startMs,endMs:trim.endMs};
}
function normalizeHoopCamDigits(value:string):string {
 return value.trim().replace(/[\u0660-\u0669\u06f0-\u06f9\uff10-\uff19]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)<=0x0669?0x0660:c.charCodeAt(0)<=0x06f9?0x06f0:0xff10)));
}
// Accept decimal input from common localized keyboards; never accept grouping, signs or exponents.
function normalizeTrimInput(value:string):string {
 return normalizeHoopCamDigits(value).replace(/[,\u066b\uff0e]/g,".");
}
export function parseHoopCamTrim(start:string,end:string):HoopCamTrim|undefined{
 const a=normalizeTrimInput(start),b=normalizeTrimInput(end);
 if(a===""&&b==="")return undefined;
 if(!/^\d{1,2}(\.\d{1,3})?$/.test(a)||!/^\d{1,2}(\.\d{1,3})?$/.test(b))throw Error("Enter start and end times in seconds.");
 return validateHoopCamTrim({startMs:Math.round(Number(a)*1000),endMs:Math.round(Number(b)*1000)});
}
export function hoopCamTitle(preset:HoopCamPreset){return HOOPCAM_PRESETS.find(p=>p.id===preset)?.title??"";}
export function validateHoopCamEdit(value:HoopCamEdit):HoopCamEdit{
 if(!value||!HOOPCAM_PRESETS.some(p=>p.id===value.preset)||typeof value.caption!=="string"||!validHoopCamOverlayText(value.caption,40))throw Error("Invalid HoopCam title");
 if(value.filter!==undefined&&!HOOPCAM_FILTERS.some(f=>f.id===value.filter))throw Error("Invalid HoopCam filter");
 if(value.speed!==undefined&&!HOOPCAM_SPEEDS.some(s=>s===value.speed))throw Error("Invalid HoopCam speed");
 const trim=value.trim===undefined?undefined:validateHoopCamTrim(value.trim);
 if(value.spotlight!==undefined&&(trim||(value.speed??100)!==100))throw Error("Player spotlight currently requires the full clip at normal speed.");
 if(trim&&(trim.endMs-trim.startMs)/(value.speed??100)*100>60000)throw Error("Trim the clip to keep the edited video within 60 seconds.");
 return {preset:value.preset,caption:value.caption,...(value.filter!==undefined?{filter:value.filter}:{}),...(trim?{trim}:{}),...(value.speed!==undefined?{speed:value.speed}:{}),...(value.sticker!==undefined?{sticker:validateHoopCamSticker(value.sticker)}:{}),...(value.drawing!==undefined?{drawing:validateHoopCamDrawing(value.drawing)}:{}),...(value.floatingText!==undefined?{floatingText:validateHoopCamFloatingText(value.floatingText)}:{}),...(value.spotlight!==undefined?{spotlight:validateHoopCamSpotlight(value.spotlight)}:{})};
}

export function formatHoopCamScore(home:string,away:string,homeScore:string,awayScore:string,period:string):string{
 const team=(value:string)=>{const v=value.trim().toUpperCase();if(!/^[A-Z0-9]{1,5}$/.test(v))throw Error("Enter team abbreviations of 1–5 letters or numbers.");return v;};
 const score=(value:string)=>{const digits=normalizeHoopCamDigits(value);if(!/^\d{1,3}$/.test(digits))throw Error("Enter scores from 0 to 999.");return Number(digits);};
 const p=period.trim().toUpperCase();
 if(!["","Q1","Q2","Q3","Q4","H1","H2","OT","FINAL"].includes(p))throw Error("Choose a valid period.");
 return team(home)+" "+score(homeScore)+" - "+score(awayScore)+" "+team(away)+(p?" | "+p:"");
}
export function formatHoopCamStats(points:string,rebounds:string,assists:string,steals:string,blocks:string):string{
 const values=[[points,"PTS"],[rebounds,"REB"],[assists,"AST"],[steals,"STL"],[blocks,"BLK"]];
 const parts=values.filter(([v])=>v.trim()!=="").map(([v,label])=>{const digits=normalizeHoopCamDigits(v);if(!/^\d{1,3}$/.test(digits))throw Error("Enter stats from 0 to 999.");return Number(digits)+" "+label;});
 if(!parts.length)throw Error("Enter at least one statistic.");
 return parts.join(" ");
}

// Preview coordinates use the same 720 × 1280 canvas as the native renderers.
export const HOOPCAM_CANVAS={width:720,height:1280} as const;
export const HOOPCAM_PREVIEW_TINTS:Record<HoopCamFilter,string>={original:"transparent",golden:"rgba(255,175,80,0.141176)",arena:"rgba(80,139,255,0.117647)",court:"rgba(255,87,51,0.101961)",night:"rgba(36,44,80,0.188235)"};
export function hoopCamStickerFrame(position:HoopCamSticker["position"]){const free=parseFreeStickerPosition(position);return {x:free?free.x*720/1000-168:192,y:free?free.y*1280/1000-42:({upper:260,middle:598,lower:936} as const)[position as typeof HOOPCAM_STICKER_POSITIONS[number]],width:336,height:84};}
export function hoopCamTextFrame(value:HoopCamFloatingText){const v=validateHoopCamFloatingText(value);return {x:v.x*720/1000-180,y:v.y*1280/1000-40,width:360,height:80,fontSize:legacyHoopCamOverlayText(v.text)?Math.min(v.size,332/Math.max(1,v.text.length)):v.size,rotation:v.rotation??0};}
