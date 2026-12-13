export const HOOPCAM_PRESETS=[{id:"none",label:"Original",title:""},{id:"gameday",label:"Game day",title:"GAME DAY"},{id:"training",label:"Training",title:"TRAINING"},{id:"highlight",label:"Highlight",title:"HIGHLIGHT"},{id:"spotlight",label:"Spotlight",title:"PLAYER SPOTLIGHT"}] as const;
export type HoopCamPreset=typeof HOOPCAM_PRESETS[number]["id"];
export const HOOPCAM_FILTERS=[{id:"original",label:"Original",swatch:"#777777"},{id:"golden",label:"Golden Hour",swatch:"#FFAF50"},{id:"arena",label:"Arena Lights",swatch:"#508BFF"},{id:"court",label:"Court Heat",swatch:"#FF5733"},{id:"night",label:"Night Game",swatch:"#242C50"}] as const;
export type HoopCamFilter=typeof HOOPCAM_FILTERS[number]["id"];
export type HoopCamEdit={preset:HoopCamPreset;caption:string;filter?:HoopCamFilter};
export function hoopCamTitle(preset:HoopCamPreset){return HOOPCAM_PRESETS.find(p=>p.id===preset)?.title??"";}
export function validateHoopCamEdit(value:HoopCamEdit):HoopCamEdit{
 if(!value||!HOOPCAM_PRESETS.some(p=>p.id===value.preset)||typeof value.caption!=="string"||value.caption.length>40||/[^\x20-\x7e]/.test(value.caption))throw Error("Invalid HoopCam title");
 if(value.filter!==undefined&&!HOOPCAM_FILTERS.some(f=>f.id===value.filter))throw Error("Invalid HoopCam filter");
 return {preset:value.preset,caption:value.caption,...(value.filter!==undefined?{filter:value.filter}:{})};
}
