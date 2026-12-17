"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { assertCurrentScope, verified } from "../lib/verified-scope";

const labels = {new:"New", in_progress:"In progress", closed:"Closed"} as const;
type Status = keyof typeof labels;
type Receipt = {id:string; type:string; created_at:string; inbox_status:Status|null; message?:string; updated_at?:string};
const category: Record<string,string> = {sponsor:"Sponsorship",donate:"Donation",inquire:"Business inquiry"};

export default function SignedBusinessInquiryStatus({staff=false,revision=0}:{staff?:boolean;revision?:number}) {
 const [rows,setRows]=useState<Receipt[]>([]);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [refresh,setRefresh]=useState(0);
 const pending=useRef<AbortController|null>(null);
 const stale=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);

 useEffect(()=>{
  const request=new AbortController();
  pending.current?.abort();
  pending.current=request;
  setRows([]);setNotice("");setBusy(true);
  const current=()=>pending.current===request&&!request.signal.aborted;
  const {data:auth}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   pending.current?.abort();pending.current=null;
   setRows([]);setBusy(false);setNotice("");
   if(event==="SIGNED_IN"||event==="TOKEN_REFRESHED") {
    clearTimeout(stale.current);
    stale.current=setTimeout(()=>setRefresh(old=>old+1),0);
   }
  });
  void (async()=>{
   try{
    const scope=await verified();
    if(!current())return;
    if(!scope){setNotice("Sign in to see inquiry status.");return;}
    const result=await (staff?supabase.rpc("admin_list_signed_business_inquiries",{p_limit:50}):supabase.rpc("my_business_inquiries"))
      .setHeader("Authorization",scope.bearer).abortSignal(request.signal);
    await assertCurrentScope(scope);
    if(!current())return;
    if(result.error){setNotice(result.error.code==="42501"?"Verified account access is required.":"Inquiry tracking is unavailable.");return;}
    setRows((result.data||[]) as Receipt[]);
    if(!result.data?.length)setNotice("No inquiries yet.");
   }catch{if(current())setNotice("Could not verify inquiry status. Refresh to try again.");}
   finally{if(current()){pending.current=null;setBusy(false);}}
  })();
  return()=>{auth.subscription.unsubscribe();request.abort();pending.current?.abort();pending.current=null;clearTimeout(stale.current);};
 },[staff,revision,refresh]);

 async function update(row:Receipt,next:Status) {
  if(!staff||!row.updated_at||pending.current||next===row.inbox_status)return;
  const request=new AbortController();pending.current=request;setBusy(true);setNotice("");
  const current=()=>pending.current===request&&!request.signal.aborted;
  try{
   const scope=await verified();
   if(!scope||!current())throw Error();
   const {data,error}=await supabase.rpc("admin_set_signed_business_inquiry_status",{
    p_id:row.id,p_expected_updated_at:row.updated_at,p_status:next,
   }).setHeader("Authorization",scope.bearer).abortSignal(request.signal);
   await assertCurrentScope(scope);
   if(!current())return;
   const result=Array.isArray(data)&&data.length===1?data[0]:null;
   if(error||result?.id!==row.id||result.inbox_status!==next||typeof result.updated_at!=="string")throw Error();
   setRows(all=>all.map(item=>item.id===row.id?{...item,inbox_status:next,updated_at:result.updated_at}:item));
   setNotice("Inquiry status updated.");
  }catch{if(current())setNotice("Update not confirmed. Refresh before retrying.");}
  finally{if(current()){pending.current=null;setBusy(false);}}
 }

 return <section className="dashboard-card" style={{marginTop:18}}>
  <h2>{staff?"Signed-in business inquiries":"My business inquiries"}</h2>
  <button type="button" className="btn" disabled={busy} onClick={()=>setRefresh(old=>old+1)}>{busy?"Loading…":"Refresh status"}</button>
  {notice&&<p role="status" className="muted">{notice}</p>}
  {rows.map(row=><article key={row.id} className="card" style={{overflowWrap:"anywhere",marginTop:12}}>
   <p>{category[row.type]??"Business inquiry"} · <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString()}</time></p>
   {staff&&<p style={{whiteSpace:"pre-wrap"}}>{row.message}</p>}
   {staff?<label>Inquiry status <select aria-label="Inquiry status" disabled={busy} value={row.inbox_status??""} onChange={e=>void update(row,e.target.value as Status)}>
    {!row.inbox_status&&<option value="" disabled>Not available</option>}
    {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
   </select></label>:<p>Status: {row.inbox_status?labels[row.inbox_status]:"Not available"}</p>}
  </article>)}
 </section>;
}
