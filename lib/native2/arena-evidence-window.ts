// Read-only advisory filter; the transactional review RPC remains authoritative.
const hour=3600000;
const date=(value:unknown)=>typeof value==="string"?Date.parse(value):NaN;
export function arenaEvidenceInWindow(observed:unknown,checkedIn:unknown,game:{scheduled_at:unknown;started_at:unknown;ends_at:unknown}|null,now:number):boolean{
 if(!game||!Number.isFinite(now))return false;
 const at=date(observed),check=date(checkedIn),start=date(game.scheduled_at??game.started_at);
 const end=game.ends_at===null?Infinity:date(game.ends_at);
 return Number.isFinite(at)&&Number.isFinite(check)&&Number.isFinite(start)&&
  at>=check-hour&&at<=check+4*hour&&at>=start-hour&&at<=start+4*hour&&at<=end&&at<=now;
}
