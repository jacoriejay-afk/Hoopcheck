import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {MarketJob} from "../../../lib/player-market/player-market-client";
import {subscribeMarketClubIdentity,type MarketClubSnapshot,type MarketClubIdentity} from "../../../lib/player-market/market-club-identity";
const empty:Readonly<Record<string,MarketClubIdentity>>=Object.freeze({});
export function useMarketClubIdentity(client:SupabaseClient,ownerId:string,rows:readonly MarketJob[],enabled:boolean,project:string|undefined){
 const [snapshot,setSnapshot]=useState<MarketClubSnapshot|null>(null);
 useEffect(()=>subscribeMarketClubIdentity(client,ownerId,rows,enabled,project,setSnapshot),[client,ownerId,rows,enabled,project]);
 return enabled&&snapshot?.owner===ownerId&&snapshot.rows===rows?snapshot.values:empty;
}
