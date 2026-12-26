/** Public directory render state only. Authorization remains in useCachedRead
 * and the existing live route readers. Do not retain results across scopes. */
export function directoryBrowseDelay(cleanTerm:string,searchDelay:number){
 return cleanTerm.trim()?searchDelay:0;
}
export function visibleScopedDirectoryRows<T>(scope:string,loadedScope:string|null,rows:T[]):T[]{
 return loadedScope===scope?rows:[];
}
export function searchLoadingPresentation(input:{
 requestKey:string;settledKey:string|null;failureKey:string|null;loading:boolean;hasMatchingResult:boolean
}):"initial"|"refresh"|"error"|"settled"{
 if(input.failureKey===input.requestKey)return "error";
 if(input.loading||input.settledKey!==input.requestKey)return input.hasMatchingResult?"refresh":"initial";
 return "settled";
}
