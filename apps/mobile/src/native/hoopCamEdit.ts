export const HOOPCAM_PRESETS=[{id:"none",label:"Original",title:""},{id:"gameday",label:"Game day",title:"GAME DAY"},{id:"training",label:"Training",title:"TRAINING"},{id:"highlight",label:"Highlight",title:"HIGHLIGHT"},{id:"spotlight",label:"Spotlight",title:"PLAYER SPOTLIGHT"}] as const;
export type HoopCamPreset=typeof HOOPCAM_PRESETS[number]["id"];
export type HoopCamEdit={preset:HoopCamPreset;caption:string};
export function hoopCamTitle(preset:HoopCamPreset){return HOOPCAM_PRESETS.find(p=>p.id===preset)?.title??"";}
export function validateHoopCamEdit(value:HoopCamEdit):HoopCamEdit{
 if(!value||!HOOPCAM_PRESETS.some(p=>p.id===value.preset)||typeof value.caption!=="string"||value.caption.length>40||/[^\x20-\x7e]/.test(value.caption))throw Error("Invalid HoopCam title");
 return {preset:value.preset,caption:value.caption};
}
