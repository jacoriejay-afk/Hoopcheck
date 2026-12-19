/** Review-only decision layer. It does not resolve a claim, authorize an RPC,
 * create evidence, or update any existing affiliation/verification field.
 * All actor, scope, entry and clock values must be resolved inside the server
 * transaction; client payloads go only through parseClubRosterIntent. */
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id=v=>typeof v==="string"&&uuid.test(v);
const division=v=>v==="men"||v==="women";
const exact=(r,keys)=>!!r&&typeof r==="object"&&!Array.isArray(r)&&
 Object.keys(r).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(r,k));
const time=v=>Number.isSafeInteger(v)&&v>0;
const eligible=a=>id(a?.id)&&a.activeSession===true&&a.mfaSatisfied===true&&a.adult===true&&
 a.moderationNormal===true&&a.frozen===false&&a.deletionPending===false;

export function parseClubRosterIntent(raw) {
 if(!exact(raw,["action","directory","teamId","entryId","requestId"])||
  !id(raw.teamId)||!id(raw.entryId)||!id(raw.requestId)||!division(raw.directory)||
  !["player_request","staff_confirm","staff_end","player_withdraw"].includes(raw.action))return null;
 return {action:raw.action,directory:raw.directory,teamId:raw.teamId,entryId:raw.entryId,requestId:raw.requestId};
}
const sameScope=(intent,scope)=>scope?.teamId===intent.teamId&&scope.directory===intent.directory;
const activeScope=(intent,scope)=>sameScope(intent,scope)&&id(scope.claimId)&&scope.teamActive===true&&
 scope.claimApproved===true&&scope.directoryAccepted===true;
const scopedStaff=(actor,scope,authority)=>eligible(actor)&&["manager","coach","club_admin"].includes(actor.role)&&
 authority?.actorId===actor.id&&authority.claimId===scope.claimId&&authority.teamId===scope.teamId&&
 authority.directory===scope.directory&&authority.canManageRoster===true&&authority.revoked===false;

/** A roster record is a private, consented operational status, not verified career evidence. */
export function clubRosterTransition(raw,{actor,scope,authority,entry,player,blockedEitherWay,now}={}) {
 const intent=parseClubRosterIntent(raw);
 if(!intent||!eligible(actor)||!time(now))return null;
 const {action,entryId,teamId,directory,requestId}=intent;
 const base={entryId,teamId,directory,requestId,actorId:actor.id,at:now};
 if(action==="player_request"){
  if(actor.role!=="player"||entry!==null||!activeScope(intent,scope))return null;
  return {...base,kind:"player_requested",playerId:actor.id,claimId:scope.claimId,state:"requested"};
 }
 if(!id(entry?.playerId)||entry.id!==entryId||entry.teamId!==teamId||entry.directory!==directory||
  !id(entry.claimId)||!time(entry.requestedAt)||entry.requestedAt>now)return null;
 if(action==="player_withdraw"){
  if(actor.role!=="player"||entry.playerId!==actor.id||!["requested","current"].includes(entry.state))return null;
  return {...base,kind:"player_withdrew",playerId:actor.id,claimId:entry.claimId,state:"withdrawn"};
 }
 if(!activeScope(intent,scope)||entry.claimId!==scope.claimId||
  !scopedStaff(actor,scope,authority)||entry.playerId===actor.id)return null;
 if(action==="staff_end"){
  if(entry.state!=="current")return null;
  return {...base,kind:"staff_ended",playerId:entry.playerId,claimId:entry.claimId,state:"ended"};
 }
 if(action!=="staff_confirm"||entry.state!=="requested"||entry.playerConsent!==true||
  !time(entry.requestExpiresAt)||entry.requestExpiresAt<=now||entry.playerId!==player?.id||
  !eligible(player)||player.role!=="player"||blockedEitherWay!==false)return null;
 return {...base,kind:"staff_confirmed",playerId:entry.playerId,claimId:entry.claimId,state:"current"};
}
