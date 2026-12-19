import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {MarketPlayer} from "../../../lib/player-market/player-market-client";
import {subscribeMarketPlayerIdentity,type MarketIdentity,type MarketIdentitySnapshot} from "../../../lib/player-market/use-market-player-identity";
const empty:Readonly<Record<string,MarketIdentity>>=Object.freeze({});
export function useMarketPlayerIdentity(client:SupabaseClient,ownerId:string,rows:readonly MarketPlayer[],enabled:boolean,projectUrl:string|undefined){
 const [snapshot,setSnapshot]=useState<MarketIdentitySnapshot|null>(null);
 useEffect(()=>subscribeMarketPlayerIdentity(client,ownerId,rows,enabled,projectUrl,setSnapshot),[client,ownerId,rows,enabled,projectUrl]);
 return enabled&&snapshot?.owner===ownerId&&snapshot.rows===rows?snapshot.values:empty;
}
