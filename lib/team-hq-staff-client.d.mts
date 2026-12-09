export type StaffOperation =
 | {action:"list_clubs"}
 | {action:"list_staff";clubId:string;directory:"men"}
 | {action:"invite";clubId:string;directory:"men";email:string}
 | {action:"accept";invitationId:string}
 | {action:"revoke";clubId:string;directory:"men";userId:string};
export type Club={clubId:string;directory:"men"};
export type StaffData={staff:{userId:string;acceptedAt:string}[];invitations:{invitationId:string;email:string;expiresAt:string}[]};
export function validStaffRequest(x:unknown):boolean;
export function validStaffResponse(action:string,x:unknown):boolean;
export function requestStaff(input:{enabled:boolean;ownerId:string;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(op:StaffOperation,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;operation:StaffOperation;signal?:AbortSignal}):Promise<unknown>;
