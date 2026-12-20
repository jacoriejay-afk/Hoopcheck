import type {MarketOperation} from "./player-market-client";
export type MarketVerifiedCaller={authenticated:true;role:string};
export type MarketApiResult={status:number;body:{ok:true;data:unknown}|{ok:false;error:string}};
export function executeMarketRequest(input:{
 enabled:boolean;
 scoutBoardEnabled?:boolean;
 token:string;
 payload:unknown;
 authenticate:(token:string)=>Promise<MarketVerifiedCaller|null>;
 confirmScoutRead?:(token:string)=>Promise<boolean>;
 execute:(token:string,operation:MarketOperation)=>Promise<{data:unknown;error?:unknown}>;
}):Promise<MarketApiResult>;

