"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {searchSurfaceText} from "../lib/mobile-copy/search-surface-copy";
import {normalizeRecentSearches} from "../apps/mobile/src/native/searchHistory";
type Snapshot={owner:string;items:string[]};
type Failure={owner:string;message:string};
export function useSearchHistory(owner:string|null|undefined){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[failure,setFailure]=useState<Failure|null>(null);
 const active=useRef(owner);
 useLayoutEffect(()=>{active.current=owner;return()=>{active.current=null;};},[owner]);
 const key=(id:string)=>"hc-search-history:"+id;
 const read=(id:string)=>normalizeRecentSearches(JSON.parse(window.localStorage.getItem(key(id))??"[]"));
 useEffect(()=>{
  if(!owner)return;
  const id=owner;
  const load=()=>{
   if(active.current!==id)return;
   try{setSnapshot({owner:id,items:read(id)});setFailure(null);}
   catch{setSnapshot({owner:id,items:[]});setFailure({owner:id,message:"Search history could not load."});}
  };
  load();
  const sync=(event:StorageEvent)=>{if(event.key===key(id)||event.key===null)load();};
  window.addEventListener("storage",sync);
  return()=>window.removeEventListener("storage",sync);
 },[owner]);
 function change(apply:(items:string[])=>string[],clear=false){
  if(!owner||active.current!==owner)return;
  try{
   const items=clear?[]:normalizeRecentSearches(apply(read(owner)));
   if(items.length)window.localStorage.setItem(key(owner),JSON.stringify(items));else window.localStorage.removeItem(key(owner));
   setSnapshot({owner,items});setFailure(null);
  }catch{setFailure({owner,message:"Search history could not be updated. Try again."});}
 }
 return {items:owner&&snapshot?.owner===owner?snapshot.items:[],error:owner&&failure?.owner===owner?failure.message:"",remember:(value:string)=>{if(value.trim().length>=2)change(items=>[value,...items]);},remove:(value:string)=>change(items=>items.filter(item=>item!==value)),clear:()=>change(()=>[],true)};
}
export function SearchHistory({items,error,language,onSelect,onRemove,onClear}:{items:string[];error:string;language:string;onSelect:(value:string)=>void;onRemove:(value:string)=>void;onClear:()=>void}){
 if(!items.length&&!error)return null;
 return <section className="hc-search-recent">
  <div className="hc-search-history-heading"><h2>{searchSurfaceText(language,"history")}</h2>
   <button type="button" aria-label={searchSurfaceText(language,"clearHistory")} onClick={onClear}>{searchSurfaceText(language,"clear")}</button>
  </div>
  {error&&<p role="alert">{searchSurfaceText(language,"historyError")}</p>}
  <ul>{items.map(item=><li key={item}><button type="button" dir="auto" onClick={()=>onSelect(item)}>{item}</button><button type="button" aria-label={searchSurfaceText(language,"remove",item)} onClick={()=>onRemove(item)}>×</button></li>)}</ul>
 </section>;
}
