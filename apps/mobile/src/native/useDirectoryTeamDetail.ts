import {useEffect,useState} from "react";
import {readViewedDirectory,teamDetailsQuery} from "./directoryPerformance";
import {visibleDirectoryDetail} from "./directoryDetailTransition";
import {DETAIL_PUBLIC_MAX_AGE} from "./directoryPerfStore";
import {useNetwork} from "./network";
type Team=NonNullable<Awaited<ReturnType<ReturnType<typeof teamDetailsQuery>["request"]>>["data"]>;
type State={scope:string;data:Team|null;loading:boolean;failed:boolean;savedAt:number|null};
export function useDirectoryTeamDetail(women:boolean,id:string|undefined,refresh:number,focused:boolean){
  const {offline,revision,directoryRevision}=useNetwork();
  const scope=JSON.stringify([directoryRevision,women,id]);
  const [state,setState]=useState<State|null>(null);
  useEffect(()=>{
    if(!id||!focused)return;
    let live=true;
    setState(previous=>previous?.scope===scope?{...previous,loading:true,failed:false}:{scope,data:null,loading:true,failed:false,savedAt:null});
    void readViewedDirectory(teamDetailsQuery(women,id),offline,entry=>{
      if(live)setState({scope,data:entry.data,savedAt:entry.fetchedAt,loading:false,failed:false});
    }).then(result=>{
      if(live)setState({scope,data:result.data,savedAt:result.savedAt,loading:false,failed:!!result.error});
    });
    return ()=>{live=false;};
  },[id,women,scope,offline,revision,refresh,focused]);
  const savedAt=state?.scope===scope?state.savedAt:null;
  useEffect(()=>{
    if(savedAt===null)return;
    const timer=setTimeout(()=>setState(current=>current?.scope===scope&&current.savedAt===savedAt
      ?{...current,data:null,savedAt:null,failed:true}:current),Math.max(0,savedAt+DETAIL_PUBLIC_MAX_AGE-Date.now()));
    return ()=>clearTimeout(timer);
  },[scope,savedAt]);
  if(state?.scope!==scope)return {data:null,savedAt:null,loading:!!id,failed:!id};
  return {...state,data:visibleDirectoryDetail(id,state.data,state.failed)};
}
