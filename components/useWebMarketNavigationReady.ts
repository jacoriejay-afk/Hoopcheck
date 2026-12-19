"use client";

import {useEffect,useState} from "react";
import {PLAYER_MARKET_NAVIGATION_ACCEPTED} from "../lib/player-market-release";
import {webMarketAvailable} from "../lib/player-market-web-transport";

/** Match the Market route's own transport gate, including isolated origin checks.
 * Server rendering never advertises a route based on a browser-only origin. */
export function useWebMarketNavigationReady(){
 const [ready,setReady]=useState(false);
 useEffect(()=>setReady(PLAYER_MARKET_NAVIGATION_ACCEPTED&&webMarketAvailable()),[]);
 return ready;
}
