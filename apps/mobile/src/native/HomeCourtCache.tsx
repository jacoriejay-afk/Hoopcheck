import {createContext,useContext,useMemo,type ReactNode} from "react";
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
export function HomeCourtCacheProvider({owner,children}:{owner:string|null;children:ReactNode}){
  const cache=useMemo(()=>createHomeCourtCache(owner),[owner]);
  return <Context.Provider value={cache}>{children}</Context.Provider>;
}
export function useHomeCourtCache(){return useContext(Context);}
