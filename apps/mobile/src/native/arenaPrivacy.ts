export const arenaPrivacyEndpoint="https://hoopcheck.online/api/native2/arena-self-privacy";
export type ArenaPrivacyAction={action:"export";after?:string}|{action:"delete_one";gameId:string;confirm:true}|{action:"delete_all";confirm:true};
export type ArenaExportRecord={gameId:string;recordedAt:string;status:"self_reported"};
export type ArenaExportPage={records:ArenaExportRecord[];hasMore:boolean;nextCursor:string|null};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Attendance privacy unavailable");
 return value as Record<string,unknown>;
}
export function parseArenaExport(value:unknown,after?:string):ArenaExportPage{
 const row=object(value);
 if(row.mode!=="self_reported"||!Array.isArray(row.records)||row.records.length>100||typeof row.hasMore!=="boolean"||(row.hasMore&&row.records.length!==100))throw Error("Invalid attendance export");
 let previous=after??"";
 const records:ArenaExportRecord[]=row.records.map(item=>{
  const r=object(item);
  if(typeof r.gameId!=="string"||!uuid.test(r.gameId)||r.gameId<=previous||typeof r.recordedAt!=="string"||!Number.isFinite(Date.parse(r.recordedAt))||r.status!=="self_reported")throw Error("Invalid attendance export");
  previous=r.gameId;
  return {gameId:r.gameId,recordedAt:r.recordedAt,status:"self_reported"};
 });
 if(row.nextCursor!==(row.hasMore?previous:null))throw Error("Invalid cursor");
 return {records,hasMore:row.hasMore,nextCursor:row.nextCursor as string|null};
}
export function parseArenaDeleted(value:unknown,one:boolean):number{
 const row=object(value),n=row.deleted;
 if(row.mode!=="self_reported"||typeof n!=="number"||!Number.isSafeInteger(n)||n<0||(one&&n>1))throw Error("Invalid deletion receipt");
 return n;
}
export function arenaExportText(page:ArenaExportPage){
 return JSON.stringify({scope:"self_reported_attendance",records:page.records,hasMore:page.hasMore},null,2);
}
