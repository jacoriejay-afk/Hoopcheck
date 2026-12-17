"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {readPlayerHighlights,type PlayerHighlight} from "../lib/hoopreels/player-highlights";
import {reelSharePath} from "../lib/hoopreels/share-link";
import VerifiedAccountBoundary from "./VerifiedAccountBoundary";

export default function PlayerPublishedHighlights({playerId}:{playerId:string}){
 return <VerifiedAccountBoundary><Highlights key={playerId} playerId={playerId}/></VerifiedAccountBoundary>;
}
function Highlights({playerId}:{playerId:string}){
 const [rows,setRows]=useState<PlayerHighlight[]>([]);
 useEffect(()=>{
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);
  void readPlayerHighlights({client:supabase,origin:location.origin,player:playerId,signal:c.signal}).then(
   rows=>{if(!c.signal.aborted)setRows(rows);},()=>{if(!c.signal.aborted)setRows([]);});
  return ()=>{clearTimeout(timer);c.abort();};
 },[playerId]);
 if(!rows.length)return null;
 return <section className="dashboard-card"><h2>Published highlights</h2><ul>{rows.map((row,index)=><li key={row.id}><Link href={reelSharePath(row.id)!}>{row.caption||"Watch highlight "+(index+1)}</Link></li>)}</ul></section>;
}
