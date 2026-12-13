export type StaffOperation =
 | ({action:"roster_list"} & Club)
 | ({action:"roster_create";title:string;season:string;description:string} & Club)
 | ({action:"roster_close";openingId:string} & Club)
 | ({action:"roster_set_expiry";openingId:string;expiresAt:string} & Club)
 | ({action:"reply_submit";reviewId:string;body:string} & Club)
 | {action:"roster_clubs"}
 | {action:"list_clubs"}
 | {action:"list_staff";clubId:string;directory:"men"|"women"}
 | {action:"invite";clubId:string;directory:"men"|"women";email:string}
 | {action:"accept";invitationId:string}
 | {action:"revoke";clubId:string;directory:"men"|"women";userId:string};
export type Club={clubId:string;directory:"men"|"women"};
export type StaffData={staff:{userId:string;acceptedAt:string}[];invitations:{invitationId:string;email:string;expiresAt:string}[]};
export function validStaffRequest(x:unknown,scoped?:boolean):boolean;
export function validStaffResponse(action:string,x:unknown,scoped?:boolean):boolean;
export function requestStaff(input:{enabled:boolean;ownerId:string;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(op:StaffOperation,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;operation:StaffOperation;signal?:AbortSignal;scoped?:boolean}):Promise<unknown>;
export function staffClubKey(x:unknown):string;
export function rosterExpiryFromDate(value:unknown):string|null;

export type Opening=Club & {id:string;title:string;description:string|null;season:string|null;status:"open"|"closed";createdAt:string;expiresAt:string|null};

export function requestStaffConfirmed(input:Parameters<typeof requestStaff>[0]):Promise<{receipt:unknown;readback:unknown}>;

export function acceptedStaffClubAccess(receipt:unknown,readback:unknown):{clubs:Club[];selected:string;rosterOnly:true};
