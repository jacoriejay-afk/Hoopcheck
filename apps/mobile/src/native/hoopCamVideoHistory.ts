import type {HoopCamPreset,HoopCamFilter,HoopCamPoint,HoopCamFloatingText,HoopCamStroke,HoopCamSticker,HoopCamSpeed} from "./hoopCamEdit.ts";
export type VideoEditState={preset:HoopCamPreset;caption:string;filter:HoopCamFilter;spotlight:HoopCamPoint[]|undefined;floatingText:HoopCamFloatingText|undefined;drawing:HoopCamStroke[];sticker:HoopCamSticker|undefined;speed:HoopCamSpeed;trimStart:string;trimEnd:string};
export const initialVideoEdit=():VideoEditState=>({preset:"none",caption:"",filter:"original",spotlight:undefined,floatingText:undefined,drawing:[],sticker:undefined,speed:100,trimStart:"",trimEnd:""});
type Change={ [K in keyof VideoEditState]:{type:"set";key:K;value:VideoEditState[K]|((old:VideoEditState[K])=>VideoEditState[K]);at:number} }[keyof VideoEditState];
export type VideoEditAction=Change|{type:"undo"|"redo"|"clearHistory"};
export type VideoHistory={value:VideoEditState;past:VideoEditState[];future:VideoEditState[];last:{group:string;at:number}|null};
export const initialVideoHistory=():VideoHistory=>({value:initialVideoEdit(),past:[],future:[],last:null});
export function videoHistoryReducer(state:VideoHistory,action:VideoEditAction):VideoHistory{
 if(action.type==="clearHistory")return {...state,past:[],future:[],last:null};
 if(action.type==="undo"){const value=state.past.at(-1);return value?{value,past:state.past.slice(0,-1),future:[state.value,...state.future].slice(0,24),last:null}:state;}
 if(action.type==="redo"){const value=state.future[0];return value?{value,past:[...state.past,state.value].slice(-24),future:state.future.slice(1),last:null}:state;}
 if(action.type!=="set")return state;
 const old=state.value[action.key],value=typeof action.value==="function"?(action.value as (v:typeof old)=>typeof old)(old):action.value;
 if(JSON.stringify(old)===JSON.stringify(value))return state;
 const group=action.key==="trimStart"||action.key==="trimEnd"?"trim":action.key;
 const coalesce=["trim","floatingText","caption","sticker"].includes(group)&&state.last?.group===group&&action.at-state.last.at<350&&action.at>=state.last.at;
 return {value:{...state.value,[action.key]:value},past:coalesce?state.past:[...state.past,state.value].slice(-24),future:[],last:{group,at:action.at}};
}
