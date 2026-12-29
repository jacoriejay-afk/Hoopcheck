import AsyncStorage from "../lib/scopedAsyncStorage";
import {Platform} from "react-native";
import {supabase} from "../lib/supabase";
import {nativeEnvironment} from "../lib/runtimeEnvironment.ts";
import {createDirectoryHandoff,createDirectoryStore,type SavedDirectoryData} from "./directoryPerfStore";
import {resetPlayerProfilePrefetch} from "./playerProfilePrefetch";
import {readWithDeadline} from "./readDeadline";
import {teamDirectoryQuery,teamDirectoryScope,cleanTeamSearch,type TeamFacet} from "./teamDirectory";

const storage=createDirectoryStore(AsyncStorage);
const handoff=createDirectoryHandoff();
let generation=0;
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type DirectoryRead<T>={data:T|null;error:unknown};
type Request<T>=(signal:AbortSignal)=>PromiseLike<DirectoryRead<T>>;
type Query<T>={key:string;subject:string;request:Request<T>};

export function resetDirectoryPerformance(purge:boolean){
  generation++;
  handoff.clear();
  resetPlayerProfilePrefetch();
  if(purge)void storage.clear();
}
async function sessionScope(){
  const epoch=generation;
  const session=await readWithDeadline(()=>supabase.auth.getSession(),2500);
  if(session.error||epoch!==generation)throw Error("Directory access changed");
  const owner=session.data.session?.user.id||"anonymous";
  const token=session.data.session?.access_token||null;
  return {owner,key:(key:string)=>JSON.stringify([epoch,owner,token,key]),valid:()=>epoch===generation};
}
function fetchQuery<T>(request:Request<T>){
  const controller=new AbortController();
  return readWithDeadline(()=>request(controller.signal),12000).then(value=>{
    if(value.error)throw value.error;
    return value;
  }).finally(()=>controller.abort());
}
export function prefetchDirectory<T>(query:Query<T>,offline:boolean){
  // The user only authorized native press-down/route prefetch.
  if(offline||Platform.OS==="web"||nativeEnvironment().review)return;
  void sessionScope().then(scope=>{
    if(!scope.valid())return;
    return handoff.prefetch(scope.key(query.key),()=>fetchQuery(query.request));
  }).catch(()=>{});
}
export async function readViewedDirectory<T>(query:Query<T>,offline:boolean,preview?:(entry:SavedDirectoryData<T>)=>void){
  const failure={data:null,error:Error("Directory unavailable"),savedAt:null};
  if(nativeEnvironment().review){
    if(offline)return failure;
    try{return {...await fetchQuery(query.request),savedAt:null};}catch{return failure;}
  }
  let snapshot:SavedDirectoryData<T>|null=null;
  try{
    const scope=await sessionScope();
    const valid=scope.valid;
    const persist=Platform.OS!=="web"&&scope.owner!=="anonymous";
    const view=async()=>{
      if(!persist)return;
      const entry=await storage.read<T>(scope.owner,query.key);
      if(valid()&&entry){snapshot=entry;preview?.(entry);}
    };
    if(offline){
      await view();
      const entry=snapshot as SavedDirectoryData<T>|null;
      return valid()&&entry?{data:entry.data,error:null,savedAt:entry.fetchedAt}:failure;
    }
    const network=handoff.read(scope.key(query.key),()=>fetchQuery(query.request));
    let settled=false;
    const cached=persist?storage.read<T>(scope.owner,query.key).then(entry=>{
      if(valid()&&entry){snapshot=entry;if(!settled)preview?.(entry);}
    }):Promise.resolve();
    try{
      const response=await network;
      settled=true;
      if(!valid())return failure;
      if(persist){
        if(response.data!==null)void storage.write(scope.owner,query.key,query.subject,{fetchedAt:Date.now(),data:response.data});
        else void storage.remove(scope.owner,query.key);
      }
      return {...response,savedAt:null};
    }catch{
      await cached;
      const entry=snapshot as SavedDirectoryData<T>|null;
      return valid()&&entry?{data:entry.data,error:null,savedAt:entry.fetchedAt}:failure;
    }
  }catch{return failure;}
}
export function teamDetailsQuery(women:boolean,id:string):Query<{id:string;name:string;country:string|null;city:string|null;league_id?:string|null;league_name:string|null;logo_url:string|null;logo_bg:string|null;website?:string|null}>{
  return {key:"detail:"+(women?"women:":"men:")+id,subject:"team:"+(women?"women:":"men:")+id,request:async signal=>{
    if(!idPattern.test(id))return {data:null,error:Error("Invalid team")};
    if(nativeEnvironment().review){
      if(women)return {data:null,error:null};
      try{
        const {readReviewDirectory}=await import("./reviewDirectory.ts");
        const {club}=await readReviewDirectory(supabase,signal);
        return {data:club.id===id?{...club,league_id:null,logo_url:null,logo_bg:null,website:null}:null,error:null};
      }catch(error){return {data:null,error};}
    }
    const table=supabase.from(women?"womens_teams":"teams");
    const hasWebsite=!women||process.env.EXPO_PUBLIC_HOOPCHECK_DIRECTORY_PARITY_COLUMNS_ENABLED==="true";
    const columns="id,name,country,city,league_id,league_name,logo_url,logo_bg"+(hasWebsite?",website":"");
    let query=table.select(columns).eq("id",id).eq("active",true);
    if(!women)query=query.eq("basketball_type","mens");
    return await query.abortSignal(signal).maybeSingle();
  }};
}
export function directoryTeamPage(women:boolean,term:string,start:number,facet?:TeamFacet){
  const key=teamDirectoryScope(women,term,facet);
  return {key:`list:teams:${key}:${start}`,subject:`list:teams:${key}`,request:async(signal:AbortSignal)=>{
    if(nativeEnvironment().review){
      if(women||start!==0)return {data:[],error:null};
      try{
        const {readReviewDirectory}=await import("./reviewDirectory.ts");
        const {club}=await readReviewDirectory(supabase,signal);
        const clean=cleanTeamSearch(term).toLocaleLowerCase();
        const matches=!clean||clean.split(" ").every(word=>[club.name,club.country,club.city,club.league_name].some(value=>value?.toLocaleLowerCase().includes(word)));
        const visible=matches&&(!facet?.country||club.country===facet.country)&&(!facet?.league||club.league_name===facet.league);
        return {data:visible?[{...club,logo_url:null,logo_bg:null,website:null}]:[],error:null};
      }catch(error){return {data:null,error};}
    }
    return await teamDirectoryQuery(supabase,women,term,start,facet).abortSignal(signal);
  }};
}
export const prefetchTeamDetail=(women:boolean,id:string,offline:boolean)=>{
  if(idPattern.test(id))prefetchDirectory(teamDetailsQuery(women,id),offline);
};

export async function openDirectorySearchCache(){
  if(nativeEnvironment().review)return null;
  const scope=await sessionScope();
  if(Platform.OS==="web"||scope.owner==="anonymous"||!scope.valid())return null;
  return {
    async read<T>(key:string):Promise<SavedDirectoryData<T>|null>{
      if(!scope.valid())return null;
      const row=await storage.read<T>(scope.owner,"list:search:"+key);
      return scope.valid()?row:null;
    },
    save<T>(key:string,data:T) {
      if(scope.valid())void storage.write(scope.owner,"list:search:"+key,"search:"+key,{fetchedAt:Date.now(),data});
    },
  };
}
