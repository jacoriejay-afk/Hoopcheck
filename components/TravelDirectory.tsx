"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {readTravelLabels,readTravelPage,travelTarget,travelKinds,TRAVEL_PAGE,type TravelKind,type TravelRow} from "../lib/travel-directory";
const labels:Record<TravelKind,string>={"mens-teams":"Men’s teams","womens-teams":"Women’s teams","mens-leagues":"Men’s leagues","womens-leagues":"Women’s leagues"};
export default function TravelDirectory({countryCode}:{countryCode:string}){
 const [kind,setKind]=useState<TravelKind|null>(null),[countries,setCountries]=useState<string[]|null>(null),[country,setCountry]=useState("");
 const [rows,setRows]=useState<TravelRow[]>([]),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[partial,setPartial]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function run(task:(signal:AbortSignal,current:()=>boolean)=>Promise<void>){
  pending.current?.abort();const c=new AbortController();pending.current=c;setBusy(true);setError("");
  const current=()=>pending.current===c&&!c.signal.aborted;
  const timer=window.setTimeout(()=>{if(current()){c.abort();pending.current=null;setBusy(false);setError("Directory request timed out. Try again.");}},15000);
  try{await task(c.signal,current);}catch{if(current())setError("Directory unavailable. Try again.");}
  finally{window.clearTimeout(timer);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 function choose(next:TravelKind){
  setKind(next);setCountries(null);setCountry("");setRows([]);setOffset(0);setMore(false);setPartial(false);
  void run(async(signal,current)=>{const result=await readTravelLabels(supabase,next,countryCode,signal);if(current()){setCountries(result.labels);setPartial(!result.complete);}});
 }
 function page(label:string,start:number){
  if(!kind||!countries?.includes(label))return;
  setCountry(label);setRows([]);setOffset(start);setMore(false);
  void run(async(signal,current)=>{const result=await readTravelPage(supabase,kind,label,start,signal);if(current()){setRows(result.rows);setMore(result.hasMore);}});
 }
 return <section className="card" aria-label="Travel basketball directory">
  <h2>Basketball in {countryCode}</h2>
  <p>Browse public directories for your saved country. This is not a location check-in.</p>
  <div className="actions">{travelKinds.map(value=><button key={value} className="btn dark" type="button" aria-pressed={kind===value} disabled={busy} onClick={()=>choose(value)}>{labels[value]}</button>)}</div>
  {countries&&countries.length===0?<p>No matching country label in the available catalog.</p>:null}
  {countries&&countries.length>0?<label>Catalog country <select value={country} disabled={busy} onChange={event=>{if(event.target.value)page(event.target.value,0);else{setCountry("");setRows([]);setMore(false);}}}><option value="">Choose country label</option>{countries.map(value=><option key={value}>{value}</option>)}</select></label>:null}
  {partial?<p>Country label scan is bounded and may be incomplete.</p>:null}
  {busy?<p role="status">Loading directory…</p>:null}
  {error?<div role="alert">{error} <button type="button" className="btn dark" onClick={()=>{if(country)page(country,offset);else if(kind)choose(kind);}}>Retry</button></div>:null}
  {!busy&&!error&&kind&&country?<><p>{country} · page {Math.floor(offset/TRAVEL_PAGE)+1}</p>{rows.length?<ul>{rows.map(row=><li key={row.id}><Link href={travelTarget(kind).path+row.id}>{row.name}</Link></li>)}</ul>:<p>No results on this page.</p>}<nav className="actions" aria-label="Travel directory pages">{offset>0?<button type="button" className="btn dark" onClick={()=>page(country,offset-TRAVEL_PAGE)}>Previous</button>:null}{more?<button type="button" className="btn dark" onClick={()=>page(country,offset+TRAVEL_PAGE)}>Next</button>:null}</nav></>:null}
 </section>;
}
