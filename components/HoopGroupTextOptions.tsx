"use client";
import {useId,useState} from "react";
import {appendGroupPostAccent,appendGroupPostMarker,groupPostAccents,groupPostMarkers} from "../apps/mobile/src/native/groupPostAccents.mjs";
export default function HoopGroupTextOptions({draft,disabled,onChange}:{draft:string;disabled:boolean;onChange:(next:string)=>void}){
 const [open,setOpen]=useState(false),panel=useId();
 const add=(next:string)=>{if(disabled||next===draft)return;onChange(next);setOpen(false);};
 return <div>
  <button type="button" className="btn" aria-controls={panel} aria-expanded={open} disabled={disabled} onClick={()=>setOpen(value=>!value)}>Post text options</button>
  <div hidden={!open} id={panel} role="group" aria-label="Customize discussion text">{open&&<>
   {groupPostAccents.map(item=>{
    const next=appendGroupPostAccent(draft,item.emoji);
    return <button key={item.emoji} type="button" className="btn" aria-label={item.label} disabled={disabled||next===draft} onClick={()=>add(next)}>{item.emoji}</button>;
   })}
   {groupPostMarkers.map(item=>{
    const next=appendGroupPostMarker(draft,item.id);
    return <button key={item.id} type="button" className="btn" aria-label={item.label} disabled={disabled||next===draft} onClick={()=>add(next)}>{item.glyph}</button>;
   })}
  </>}</div>
 </div>;
}
