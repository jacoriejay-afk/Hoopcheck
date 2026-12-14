import {useEffect,useRef,useState} from "react";
import {type MarketTransport,type MarketAlertPreference,type MarketAlert,marketPageSize,marketNextPageAllowed,validRecruiterPage} from "../../../../lib/player-market/player-market-client";
export function useMarketAlerts(transport:MarketTransport){
 const [preferences,setPreferences]=useState<MarketAlertPreference>({enabled:false,position:"",country:""}),[items,setItems]=useState<MarketAlert[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [offset,setOffset]=useState(0),[revision,setRevision]=useState(0),[more,setMore]=useState(false);
 const lock=useRef<AbortController|null>(null),generation=useRef(0);
 const [consent,setConsent]=useState<string[]>([]);
 useEffect(()=>{setBusy(false);setNotice("");setPreferences({enabled:false,position:"",country:""});setOffset(0);return()=>{lock.current?.abort();lock.current=null;};},[transport]);
 useEffect(()=>{const seq=++generation.current;const controller=new AbortController();let live=true;
 setLoading(true);setItems([]);setConsent([]);setMore(false);setError("");
 async function load(){try{const [p,a]=await Promise.all([transport<MarketAlertPreference>({action:"my_alert_preferences"},controller.signal),transport<MarketAlert[]>({action:"my_matching_alerts",offset},controller.signal)]);
 if(!live)return;if(!p.ok||!a.ok){setError(!p.ok?p.error:!a.ok?a.error:"Alerts unavailable");return;}if(!validRecruiterPage(a.data))throw Error("Invalid alert page");setPreferences(p.data);setItems(a.data);setMore(marketNextPageAllowed(offset,a.data.length));
 }catch{if(live)setError("Alerts unavailable.");}finally{if(live)setLoading(false);}}
 void load();return()=>{live=false;controller.abort();if(generation.current===seq)generation.current++;};
 },[transport,offset,revision]);
 async function change(operation:Parameters<MarketTransport>[0],message:string){if(lock.current||loading||error)return;const request=new AbortController();lock.current=request;const seq=generation.current;setBusy(true);setError("");setNotice("");
 try{const r=await transport(operation,request.signal);if(lock.current!==request||request.signal.aborted||seq!==generation.current)return;if(r.ok){setNotice(message);setOffset(0);setRevision(v=>v+1);}else setError(r.error);}catch{if(lock.current===request&&!request.signal.aborted&&seq===generation.current)setError("Request failed. Refresh before retrying.");}finally{if(lock.current===request){lock.current=null;setBusy(false);}}}
 return {preferences,setPreferences,items,loading,busy,error,notice,offset,more,consent,
 setJobConsent:(jobId:string,checked:boolean)=>{if(lock.current||loading||error||!items.some(j=>j.id===jobId))return;setConsent(v=>checked?[...new Set([...v,jobId])]:v.filter(id=>id!==jobId));},
 apply:(jobId:string)=>{if(!consent.includes(jobId)||!items.some(j=>j.id===jobId))return;return change({action:"apply",jobId,shareConsent:true},"Application submitted. View Applications for its current status.");},previous:()=>{if(!lock.current&&!loading)setOffset(n=>Math.max(0,n-marketPageSize));},next:()=>{if(!lock.current&&!loading&&more)setOffset(n=>n+marketPageSize);},
 retry:()=>{if(!lock.current&&!loading)setRevision(v=>v+1);},save:()=>change({action:"set_alert_preferences",...preferences},"Alert preferences saved."),dismiss:(jobId:string)=>{if(!items.some(j=>j.id===jobId))return;return change({action:"dismiss_alert",jobId},"Dismissal acknowledged. Matching alerts refreshed.");}};
}
