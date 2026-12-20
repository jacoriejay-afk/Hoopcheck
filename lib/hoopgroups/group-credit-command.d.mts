export const groupCreditCommandsAccepted: false;
export type GroupChannelScope = Readonly<{spaceId:string;channelId:string}>;
export type GroupPostScope = GroupChannelScope & Readonly<{postId:string}>;
export type FanPostScope = Readonly<{directory:"men"|"women";clubId:string;groupId:string;postId:string}>;
type InviteFields<K extends string> = Readonly<{action:"invite";targetId:string;kind:K}>;
type DecideFields<A extends string> = Readonly<{action:A;inviteToken:string}>;
type CommandArgs = Readonly<{owner:string;signal:AbortSignal;active:()=>boolean}> & (
 | {surface:"group";view:GroupPostScope;command:GroupPostScope & InviteFields<"collaboration"|"tag">}
 | {surface:"group";view:GroupChannelScope;command:GroupChannelScope & DecideFields<"accept"|"decline">}
 | {surface:"fan";view:FanPostScope;command:FanPostScope & (InviteFields<"collaboration">|DecideFields<"accept"|"decline"|"revoke">)}
);
type Session = Readonly<{userId:string;accessToken:string}>|null;
type RequestTransport = (url:string,init:{
 method:"POST";headers:Record<string,string>;body:string;signal:AbortSignal;cache:"no-store";redirect:"error";credentials:"omit";
}) => Promise<Pick<Response,"ok"|"redirected"|"url"|"json">>;
export function createGroupCreditCommandClient(options:{
 accepted?:boolean;request?:RequestTransport;readSession:()=>Promise<Session>|Session;
}): (options:CommandArgs)=>Promise<{state:"pending"|"accepted"|"declined"|"revoked"}>;
export type PendingCredit = Readonly<{inviteToken:string;kind:"collaboration"|"tag";authorLabel:string;expiresAt:string}>;
type InboxTransport = (url:string,init:{
 method:"GET";headers:Record<string,string>;signal:AbortSignal;cache:"no-store";redirect:"error";credentials:"omit";
}) => Promise<Pick<Response,"ok"|"redirected"|"url"|"json">>;
export function createGroupCreditInboxClient(options:{
 accepted?:boolean; request?:InboxTransport; readSession:()=>Promise<Session>|Session;
}): (options:Readonly<{owner:string;signal:AbortSignal;active:()=>boolean}> &
 ({surface:"group";view:GroupChannelScope}|{surface:"fan";view:FanPostScope}))=>Promise<readonly PendingCredit[]>;
