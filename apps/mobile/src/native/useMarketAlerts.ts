import {useEffect,useRef,useState} from "react";
import {type MarketTransport,type MarketAlertPreference,type MarketAlert,marketPageSize,marketNextPageAllowed,validRecruiterPage} from "../../../../lib/player-market/player-market-client";
export function useMarketAlerts(transport:MarketTransport){
 const [preferences,setPreferences]=useState<MarketAlertPreference>({enabled:false,position:"",country:""}),[items,setItems]=useState<MarketAlert[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [offset,setOffset]=useState(0),[revision,setRevision]=useState(0),[more,setMore]=useState(false);
 const lock=useRef(false),generation=useRef(0);
 useEffect(()=>{const seq=++generation.current;const controller=new AbortController();let live=true;
 setLoading(true);setItems([]);setMore(false);setError("");
 async function load(){try{const [p,a]=await Promise.all([transport<MarketAlertPreference>({action:"my_alert_preferences"},controller.signal),transport<MarketAlert[]>({action:"my_matching_alerts",offset},controller.signal)]);
 if(!live)return;if(!p.ok||!a.ok){setError(!p.ok?p.error:!a.ok?a.error:"Alerts unavailable");return;}if(!validRecruiterPage(a.data))throw Error("Invalid alert page");setPreferences(p.data);setItems(a.data);setMore(marketNextPageAllowed(offset,a.data.length));
 }catch{if(live)setError("Alerts unavailable.");}finally{if(live)setLoading(false);}}
 void load();return()=>{live=false;controller.abort();if(generation.current===seq)generation.current++;};
 },[transport,offset,revision]);
 async function change(operation:Parameters<MarketTransport>[0],message:string){if(lock.current)return;lock.current=true;const seq=generation.current;setBusy(true);setError("");setNotice("");
 try{const r=await transport(operation);if(seq!==generation.current)return;if(r.ok){setNotice(message);setRevision(v=>v+1);}else setError(r.error);}catch{if(seq===generation.current)setError("Request failed. Refresh before retrying.");}finally{lock.current=false;setBusy(false);}}
 return {preferences,setPreferences,items,loading,busy,error,notice,offset,more,previous:()=>{if(!lock.current&&!loading)setOffset(n=>Math.max(0,n-marketPageSize));},next:()=>{if(!lock.current&&!loading&&more)setOffset(n=>n+marketPageSize);},
 retry:()=>setRevision(v=>v+1),save:()=>change({action:"set_alert_preferences",...preferences},"Alert preferences saved."),dismiss:(jobId:string)=>change({action:"dismiss_alert",jobId},"Opportunity dismissed.")};
}
