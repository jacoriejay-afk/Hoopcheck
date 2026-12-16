"use client";
import {findReplyGif as findBundledReplyGif,replyGifs} from "../apps/mobile/src/native/replyGifs";
const replyGifsEnabled = process.env.NEXT_PUBLIC_HOOPCHECK_REPLY_GIFS === "true";
export const findReplyGif = (body:string) => replyGifsEnabled ? findBundledReplyGif(body) : undefined;
export function ReplyGif({body}:{body:string}) {
 const gif=findReplyGif(body);
 return gif?<span style={{display:"inline-grid",placeItems:"center",background:"#131316",width:144,maxWidth:"100%",height:104,borderRadius:12,overflow:"hidden"}}>
   <style>{".hc-reply-gif-static{display:none}@media(prefers-reduced-motion:reduce){.hc-reply-gif-animation{display:none!important}.hc-reply-gif-static{display:inline!important}}"}</style>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img className="hc-reply-gif-animation" style={{maxWidth:"100%",width:144,height:104,borderRadius:0}} src={gif.uri} width={144} height={104} alt={gif.label+" GIF"}/>
   <span className="hc-reply-gif-static" role="img" aria-label={gif.label+" GIF"} style={{color:"#ff5a1f",fontSize:36}}>{gif.symbol}</span>
 </span>:null;
}
export function ReplyGifPicker({value,onSelect,disabled}:{value:string;onSelect:(value:string)=>void;disabled?:boolean}) {
 if(!replyGifsEnabled || (value.trim()&&!findReplyGif(value)))return null;
 return <div role="group" aria-label="GIF replies">{replyGifs.map(gif=><button key={gif.token} type="button" disabled={disabled} aria-pressed={value===gif.token} onClick={()=>onSelect(value===gif.token?"":gif.token)}>{gif.symbol} {gif.label} GIF</button>)}</div>;
}
