export class MarketBodyError extends Error{readonly status:number;constructor(status?:number);}
export function readMarketRequest(request:Request,signal:AbortSignal):Promise<unknown>;
export function createMarketServerFetch(projectUrl:string,requestSignal:AbortSignal,fetcher?:typeof fetch):typeof fetch;
