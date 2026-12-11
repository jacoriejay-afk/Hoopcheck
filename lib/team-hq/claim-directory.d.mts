export function claimDirectory(type:unknown,directory:unknown,accepted:boolean):"men"|"women"|null|undefined;
export function claimKey(type:unknown,id:unknown,directory:unknown,accepted:boolean):string|null;
export function claimProfilePath(type:unknown,id:unknown,directory:unknown,accepted:boolean):string|null;
export function mayApproveClaim(claim:{status:unknown;entity_type:unknown;entity_id:unknown;team_directory?:unknown}|null,accepted:boolean):boolean;

export function mayUseClaimedLogoEditor(teamTable:unknown):boolean;
