"use client";
import {useLanguage} from "./LanguageProvider";
import {composerText,type FeedComposerKey} from "../lib/mobile-copy/feed-composer-copy";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {supabase} from "../lib/supabase";
import {readMentionSuggestions,trailingMention,insertMention,type MentionSuggestion} from "../apps/mobile/src/native/mentionSuggestions";
import {FEED_DISCLOSURES,feedCaptionSignals,setFeedDisclosure,hasSourceReviewDisclosure,setSourceReviewDisclosure} from "../lib/hoopfeed/content-origin";
import {screenFeedCaption} from "../lib/hoopfeed/post-screening";
import {screenFeedTrust,feedTrustWarnings} from "../lib/hoopfeed/trust-screening";
export type WebDraftTag={id:string;username:string};
export function WebFeedComposerDialog({open,locked,onClose,children}:{open:boolean;locked:boolean;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const dialog=ref.current;if(!dialog)return;
  if(open&&!dialog.open)dialog.showModal();else if(!open&&dialog.open)dialog.close();
  return ()=>{if(dialog.open)dialog.close();};
 },[open]);
 return <dialog ref={ref} aria-label="Create HoopFeed post" className="hc-web-feed-composer-dialog" onCancel={event=>{event.preventDefault();if(!locked)onClose();}}>{open?children:null}</dialog>;
}
function Lookup({owner,query,enabled,onSelect}:{owner:string;query:string;enabled:boolean;onSelect:(row:MentionSuggestion,prefix:string)=>void}){
 const prefix=trailingMention(query),scope=JSON.stringify([owner,prefix,query]);
 const [result,setResult]=useState<{scope:string;rows:MentionSuggestion[];failed:boolean}|null>(null);
 useEffect(()=>{
  if(!enabled||!prefix)return;
  const controller=new AbortController();let alive=true;
  const deadline=setTimeout(()=>controller.abort(),12000);
  const timer=setTimeout(()=>{void readMentionSuggestions(supabase,window.location.origin,owner,prefix,controller.signal).then(rows=>{if(alive&&!controller.signal.aborted)setResult({scope,rows,failed:false});}).catch(()=>{if(alive)setResult({scope,rows:[],failed:true});}).finally(()=>clearTimeout(deadline));},300);
  return()=>{alive=false;clearTimeout(timer);clearTimeout(deadline);controller.abort();};
 },[scope,enabled,owner,prefix]);
 if(!enabled||!prefix)return null;
 const current=result?.scope===scope?result:null;
 return <div className="hc-web-feed-lookup" aria-label="Eligible followed players">{!current?<small role="status">Finding players…</small>:current.failed?<small role="status">Player lookup unavailable.</small>:!current.rows.length?<small>No eligible players found.</small>:current.rows.map(row=><button className="btn dark" type="button" key={row.id} onClick={()=>onSelect(row,prefix)}> @{row.username}{row.display_name?" · "+row.display_name:""}</button>)}</div>;
}
export function WebFeedComposerTools({owner,draft,onChange,disabled,canMention,canTag,selected,onSelect}:{owner:string;draft:string;onChange:(value:string)=>void;disabled:boolean;canMention:boolean;canTag:boolean;selected:WebDraftTag[];onSelect:(value:WebDraftTag[])=>void}){
 const {language}=useLanguage();const ct=(key:FeedComposerKey)=>composerText(language,key);
 const [sourceOpen,setSourceOpen]=useState(false),[tagsOpen,setTagsOpen]=useState(false),[query,setQuery]=useState("@"),[error,setError]=useState("");
 const signals=feedCaptionSignals(draft),screening=screenFeedCaption(draft),trust=screenFeedTrust(draft);
 function update(change:()=>string){try{onChange(change());setError("");}catch(e){setError(e instanceof Error?e.message:"Caption could not be changed.");}}
 function append(value:string){update(()=>{const next=draft+(draft&&!/\s$/.test(draft)?" ":"")+value;if(next.length>2000)throw Error("Caption limit reached.");return next;});}
 return <div className="hc-web-feed-tools">
  <small>{ct("community")} · {signals.mentions.length} mentions · {signals.hashtags.length} hashtags · {signals.links} links</small>
  <div className="actions">{canMention&&<button type="button" className="btn dark" disabled={disabled} onClick={()=>append("@")}>@ {ct("mention")}</button>}<button type="button" className="btn dark" disabled={disabled} onClick={()=>append("#")}># {ct("topic")}</button>{canTag&&<button type="button" className="btn dark" aria-expanded={tagsOpen} disabled={disabled} onClick={()=>setTagsOpen(v=>!v)}>{ct("tag")} ({selected.length})</button>}<button type="button" className="btn dark" aria-expanded={sourceOpen} disabled={disabled} onClick={()=>setSourceOpen(v=>!v)}>{ct("disclosure")}{signals.disclosure?" ✓":""}</button></div>
  <Lookup owner={owner} query={draft} enabled={canMention&&!disabled} onSelect={(row,prefix)=>update(()=>insertMention(draft,prefix,row.username))}/>
  {canTag&&tagsOpen&&<div className="hc-web-feed-tools"><p>Choose up to five followed public players. Send tag invitations only after confirmed publication.</p>{selected.map(row=><button type="button" className="btn dark" disabled={disabled} key={row.id} onClick={()=>onSelect(selected.filter(item=>item.id!==row.id))}>Remove @{row.username}</button>)}{selected.length<5&&<><label>Find player<input value={query} maxLength={21} disabled={disabled} onChange={event=>setQuery("@"+event.target.value.replace(/[^a-zA-Z0-9_]/g,"").slice(0,20))}/></label><Lookup owner={owner} query={query} enabled={!disabled} onSelect={row=>{if(selected.length<5&&!selected.some(item=>item.id===row.id)){onSelect([...selected,{id:row.id,username:row.username}]);setQuery("@");}}}/></>}</div>}
  {sourceOpen&&<div className="hc-web-feed-tools"><small>Disclose generative AI use or an uncertain source. Ordinary edits do not require an AI label. A source review does not establish authenticity.</small><div className="actions">{FEED_DISCLOSURES.map(item=><button type="button" key={item.id} className="btn dark" disabled={disabled} aria-pressed={signals.disclosure===item.id} onClick={()=>update(()=>setFeedDisclosure(draft,signals.disclosure===item.id?null:item.id))}>{ct(item.id)}</button>)}</div><label><input type="checkbox" checked={hasSourceReviewDisclosure(draft)} disabled={disabled} onChange={event=>update(()=>setSourceReviewDisclosure(draft,event.target.checked))}/> {ct("sourceReview")}</label></div>}
  {screening&&<small role="alert">{screening.message}</small>}{trust.blockCredentialRequest&&<small role="alert">Remove requests for passwords or security codes.</small>}{feedTrustWarnings(trust).map(warning=><small key={warning}>{warning}</small>)}{error&&<small role="alert">{error}</small>}
 </div>;
}
export function WebFeedTrustNotice({body}:{body:string}){
 const {language}=useLanguage();
 const disclosure=FEED_DISCLOSURES.find(item=>item.id===feedCaptionSignals(body).disclosure),warnings=feedTrustWarnings(screenFeedTrust(body));
 return disclosure||warnings.length?<aside className="hc-web-feed-tools" aria-label="Content source and safety notes">{disclosure&&<small>Author disclosure: {composerText(language,disclosure.id)}</small>}{warnings.length>0&&<><strong>Verify before acting</strong>{warnings.map(warning=><small key={warning}>{warning}</small>)}<small>Automated precaution, not a finding of fraud.</small></>}</aside>:null;
}
