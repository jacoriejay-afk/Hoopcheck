import type {MarketTransport} from "./player-market-client";
export function validMarketResponse(action:string,data:unknown):boolean;
export function createMarketTransport(input:{
 enabled:boolean;
 ownerId:string;
 getSession:()=>Promise<{userId:string;token:string}|null>;
 fetcher:typeof fetch;
 platform:"web"|"native";
}):MarketTransport;
