import type {MarketTransport} from "./player-market-client";
export function validMarketResponse(action:string,data:unknown):boolean;
export function createMarketTransport(input:{
 enabled:boolean;
 ownerId:string;
 getSession:()=>Promise<{userId:string;token:string}|null>;
 fetcher:(url:string,init:{method:"POST";headers:Record<string,string>;body:string;redirect:"error";cache:"no-store";signal:AbortSignal})=>Promise<Pick<Response,"ok"|"status"|"url"|"redirected"|"headers"|"text">>;
 platform:"web"|"native";
 qa?:{enabled:boolean;supabaseUrl?:string;apiOrigin?:string};
}):MarketTransport;
