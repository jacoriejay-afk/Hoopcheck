import {Platform} from "react-native";
import * as SecureStore from "../lib/scopedSecureStore";
import {sessionIdOf} from "../../../../lib/auth/mfa-core";
import {supabase} from "../lib/supabase";
import {decodeHomeTeamSnapshot,encodeHomeTeamSnapshot,sameHomeSnapshotIdentity,type HomeSnapshotIdentity,type SavedHomeTeam} from "./homeTeamSnapshot";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import type {HomeData} from "../../components/HomeCourtside";

const TTL_MS=30_000;
type Cache={
  read:(uid:string,scope:string,token:string,now:number)=>HomeData|null;
  write:(uid:string,scope:string,token:string,data:HomeData,now:number)=>void;
};
const Context=createContext<Cache>({read:()=>null,write:()=>{}});

// This one-entry store is external to React. Readers use it only after
// authenticating the current account, exact token and entitlement scope.
export function createHomeCourtCache(owner:string|null):Cache {
  let entry:{scope:string;token:string;at:number;data:HomeData}|null=null;
  return {
    read(uid,scope,token,now){
      if(!owner||owner!==uid)return null;
      if(!entry||entry.scope!==scope||entry.token!==token||now-entry.at<0||now-entry.at>=TTL_MS){entry=null;return null;}
      return entry.data;
    },
    write(uid,scope,token,data,now){
      if(owner&&owner===uid&&scope===data.scope)entry={scope,token,at:now,data};
    },
  };
}
const teamKey="hoopcheck.home.team-labels.v1";
const secureOptions={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
const TeamContext=createContext<{teams:SavedHomeTeam[]|null;remember:(uid:string,token:string,teams:unknown)=>void}>({teams:null,remember:()=>{}});
// One secure record, serialized so a queued write cannot resurrect a signed-out owner's data.
let tail:Promise<unknown>=Promise.resolve();
function queueTeamStorage<T>(work:()=>Promise<T>) {
  const op=tail.then(work);
  tail=op.catch(()=>console.warn("[home-cache] Secure team snapshot unavailable"));
  return op;
}
function useTeamCache(owner:string|null) {
  const stamp=useRef<HomeSnapshotIdentity|null>(null);
  const [identity,setIdentity]=useState<HomeSnapshotIdentity|null>(null);
  const [record,setRecord]=useState<{identity:HomeSnapshotIdentity;teams:SavedHomeTeam[]}|null>(null);
  useEffect(()=>{
    if(Platform.OS==="web"||!owner)return;
    let active=true;
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      const sessionId=session?.access_token?sessionIdOf(session.access_token):null;
      const next=event!=="SIGNED_OUT"&&session?.user.id===owner&&sessionId?{owner,session:sessionId}:null;
      if(event==="SIGNED_OUT"){
        stamp.current=null;
        setIdentity(null);
        setRecord(null);
        void queueTeamStorage(()=>SecureStore.deleteItemAsync(teamKey,secureOptions)).catch(()=>{ /* Logged by queue. */ });
        return;
      }
      if(sameHomeSnapshotIdentity(stamp.current,next))return;
      stamp.current=next;
      setIdentity(next);
      setRecord(null);
      if(!next)return;
      void queueTeamStorage(()=>SecureStore.getItemAsync(teamKey,secureOptions)).then(raw=>{
        if(!active||!sameHomeSnapshotIdentity(stamp.current,next))return;
        const teams=decodeHomeTeamSnapshot(raw,next);
        if(teams)setRecord(current=>current&&sameHomeSnapshotIdentity(current.identity,next)?current:{identity:next,teams});
      }).catch(()=>{ /* Logged by queue. */ });
    });
    return ()=>{active=false;stamp.current=null;data.subscription.unsubscribe();};
  },[owner]);
  const remember=useCallback((uid:string,token:string,teams:unknown)=>{
    const current=stamp.current;
    const session=sessionIdOf(token);
    if(!current||owner!==uid||current.owner!==uid||current.session!==session)return;
    const raw=encodeHomeTeamSnapshot(current,teams);
    if(!raw)return;
    const labels=decodeHomeTeamSnapshot(raw,current);
    if(labels)setRecord({identity:current,teams:labels});
    void queueTeamStorage(async()=>{
      if(sameHomeSnapshotIdentity(stamp.current,current))await SecureStore.setItemAsync(teamKey,raw,secureOptions);
    }).catch(()=>{ /* Logged by queue. */ });
  },[owner]);
  return useMemo(()=>({
    teams:owner&&identity?.owner===owner&&record&&sameHomeSnapshotIdentity(identity,record.identity)?record.teams:null,
    remember,
  }),[owner,identity,record,remember]);
}
export function useSavedHomeTeams(){return useContext(TeamContext);}

export function HomeCourtCacheProvider({owner,children}:{owner:string|null;children:ReactNode}){
  const cache=useMemo(()=>createHomeCourtCache(owner),[owner]);
  const teams=useTeamCache(owner);
  return <Context.Provider value={cache}><TeamContext.Provider value={teams}>{children}</TeamContext.Provider></Context.Provider>;
}
export function useHomeCourtCache(){return useContext(Context);}
