"use client";
import {useEffect,useRef,useState} from "react";
import {supabase,supabaseUrl,supabaseKey} from "../lib/supabase";
import {ownCoverPhoto,coverLimit} from "../lib/profile-cover-photo";

export const privateCoverEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_PRIVATE_COVERS_ENABLED==="true";
async function prepare(file:File):Promise<Blob>{
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15000000)throw Error("Choose a JPEG, PNG or WebP photo up to 15 MB.");
  const image=await createImageBitmap(file);
  try{
    if(image.width*image.height>80000000)throw Error("Choose a smaller photo.");
    const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=400;
    const context=canvas.getContext("2d");if(!context)throw Error("Photo preparation unavailable.");
    const width=Math.min(image.width,image.height*3),height=width/3;
    context.fillStyle="#111";context.fillRect(0,0,1200,400);
    context.drawImage(image,(image.width-width)/2,(image.height-height)/2,width,height,0,0,1200,400);
    const result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.8));
    if(!result||result.size>coverLimit)throw Error("Choose a smaller photo.");return result;
  }finally{image.close();}
}
export default function PrivateCoverPhoto({owner,edit=false}:{owner:string;edit?:boolean}){
  const [photo,setPhoto]=useState<{owner:string;uri:string|null}|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const generation=useRef(0),working=useRef(false);
  useEffect(()=>{const gen=++generation.current;setPhoto(null);setMessage("");setBusy(false);working.current=false;
    if(privateCoverEnabled&&owner)void ownCoverPhoto(supabase,owner,supabaseUrl,supabaseKey,"read").then(uri=>{if(gen===generation.current)setPhoto({owner,uri});}).catch(()=>{if(gen===generation.current&&edit)setMessage("Cover photo unavailable. Colors remain available.");});
    return()=>{generation.current++;};
  },[owner,edit]);
  async function change(file?:File){
    if(working.current||!owner)return;working.current=true;setBusy(true);setMessage("");const gen=generation.current;
    try{const blob=file?await prepare(file):undefined;if(gen!==generation.current)return;
      const uri=await ownCoverPhoto(supabase,owner,supabaseUrl,supabaseKey,file?"save":"remove",blob);
      if(gen===generation.current){setPhoto({owner,uri});setMessage(file?"Cover photo saved.":"Cover photo removed.");}
    }catch(error){if(gen===generation.current)setMessage(error instanceof Error?error.message:"Cover photo unavailable.");}
    finally{if(gen===generation.current){working.current=false;setBusy(false);}}
  }
  if(!privateCoverEnabled||!owner)return null;
  const uri=photo?.owner===owner?photo.uri:null;
  if(!edit)return uri?<img src={uri} alt="" style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover",borderRadius:"inherit"}}/>:null;
  return <fieldset><legend>Cover photo (optional)</legend><p className="muted">Private to your member account. Remove it to return to your cover color.</p>{uri&&<img src={uri} alt="Saved cover photo" style={{width:"100%",aspectRatio:"3 / 1",objectFit:"cover",borderRadius:"var(--hc-radius-card)"}}/>}<label>Choose or replace photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void change(file);}}/></label>{uri&&<button type="button" className="btn dark" disabled={busy} onClick={()=>void change()}>Remove cover photo</button>}{busy&&<p role="status">Updating cover photo…</p>}{message&&<p role="status">{message}</p>}</fieldset>;
}
