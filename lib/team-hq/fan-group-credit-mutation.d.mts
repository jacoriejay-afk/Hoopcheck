type FanGroupCreditScope={p_directory:"men"|"women";p_club:string;p_group:string;p_post:string};
export type FanGroupCreditArgs=FanGroupCreditScope&(
 {p_action:"invite";p_recipient_capability:string}|
 {p_action:"accept"|"decline"|"revoke";p_target:null;p_expected_invite:string}
);
export function parseFanGroupCreditMutation(value:unknown):FanGroupCreditArgs|null;
export function executeFanGroupCreditMutation(options:{enabled:boolean;token:string;payload:unknown;signal:AbortSignal;
 authorize:(token:string)=>Promise<boolean>;rpc:(args:FanGroupCreditArgs,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>}
):Promise<{status:number;body:{ok:true;state:"pending"|"accepted"|"declined"|"revoked"}|{ok:false;error:string}}>;

export function parseFanGroupPendingQuery(url:string):Pick<FanGroupCreditArgs,"p_directory"|"p_club"|"p_group"|"p_post">|null;
export function confirmedFanGroupPending(value:unknown,now?:number):{ok:true;invite:null|{inviteToken:string;kind:"collaboration";authorLabel:string;expiresAt:string}}|null;
