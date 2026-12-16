type Scope = {enabled?:unknown; supabaseUrl?:unknown; apiOrigin?:unknown};
export function playerMarketQaOrigin(scope:Scope):string|null;
export function playerMarketQaDeployment(scope:Omit<Scope,"apiOrigin"> & {deployment?:unknown;requestUrl?:unknown}):boolean;
export function playerMarketQaToken(token:unknown,owner:unknown):boolean;
