/** Display dates, never infer game activity or results from time. */
export function fixtureScheduleState(game:{status:string; scheduled_at:string|null},now: number) {
  const status=game.status.toLowerCase();
  const tipoff=game.scheduled_at?Date.parse(game.scheduled_at):NaN;
  const changed=["postponed","suspended","cancelled","canceled","abandoned"].includes(status);
  const label=changed?(status==="postponed"?"Postponed":status==="suspended"?"Suspended":status==="abandoned"?"Abandoned":"Cancelled")
    : !Number.isFinite(tipoff)?"Time to be confirmed":tipoff>=now?"Scheduled":"Scheduled time passed";
  return {tipoff,changed,label,upcoming:Number.isFinite(tipoff)&&tipoff>=now&&(status==="scheduled"||changed)};
}
export const scheduleRefreshMs=300_000;
