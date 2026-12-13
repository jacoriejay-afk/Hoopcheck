export type BrowserClip={id:string;size:number;duration:number;start:number;end:number};
export const MAX_BROWSER_BYTES=50*1024*1024;
export function validateBrowserClips<T extends BrowserClip>(clips:readonly T[],min=1){
 if(clips.length<min||clips.length>6||new Set(clips.map(c=>c.id)).size!==clips.length||
 clips.some(c=>!c.id||!Number.isSafeInteger(c.size)||c.size<1||!Number.isFinite(c.duration)||c.duration<=0||c.duration>180||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end>c.duration||c.end-c.start<0.25)||
 clips.reduce((n,c)=>n+c.size,0)>MAX_BROWSER_BYTES||clips.reduce((n,c)=>n+c.end-c.start,0)>60)throw Error("Use up to six clips, 50 MB of source files and 60 seconds of selected video.");
 return clips;
}
export function reorderBrowserClips<T>(clips:readonly T[],index:number,step:-1|1):T[]{
 const next=[...clips];if(!Number.isInteger(index)||index<0||index>=next.length||index+step<0||index+step>=next.length)return next;
 [next[index],next[index+step]]=[next[index+step],next[index]];return next;
}
export function browserReelMime(supported:(mime:string)=>boolean):string|null{
 return ["video/mp4;codecs=avc1.42001e,mp4a.40.2","video/webm;codecs=vp8,opus","video/webm;codecs=vp9,opus","video/mp4","video/webm"].find(supported)??null;
}
