/**
 * Free-tier provider request allocator for scheduled syncs.
 *
 * GitHub schedules four invocations an hour (:07, :22, :37, :52 UTC).
 * Every invocation still fetches exactly ONE provider date. Rotating one
 * slot every three Baku hours gives future fixtures time to populate,
 * while 86 of 96 daily calls remain dedicated to today's game scores.
 *
 * Slots at 00:07, 03:07, ... 18:07 Baku request days +1..+7.
 * The 00:22 and 02:07 slots cover games that carry over past Baku midnight.
 * The 21:07 slot rechecks yesterday for late or corrected final results.
 * GitHub may delay/drop schedules: these are best-effort, never a claim
 * of guaranteed real-time provider updates.
 */
export type FixtureSyncDay = { date: string; dayOffset: number };

export function selectFixtureSyncDay(now: Date = new Date()): FixtureSyncDay {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid sync time");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const value = (key: string) => Number(parts.find(part => part.type === key)?.value);
  const year = value("year"), month = value("month"), day = value("day");
  const hour = value("hour"), minute = value("minute");
  if (![year, month, day, hour, minute].every(Number.isSafeInteger)
      || month < 1 || month > 12 || day < 1 || day > 31
      || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error("Invalid Baku date");
  }
  const slot = hour * 4 + Math.floor(minute / 15); // 0..95
  const rotation = slot % 12 === 0 ? slot / 12 : -1;
  const dayOffset = slot === 1 || slot === 8 || rotation === 7 ? -1
    : rotation < 0 ? 0 : rotation + 1;
  const date = new Date(Date.UTC(year, month - 1, day + dayOffset)).toISOString().slice(0, 10);
  return { date, dayOffset };
}


/** A manual recovery may revisit one of the previous seven Baku calendar days. */
export function selectReconciliationDay(value: string, now: Date = new Date()): FixtureSyncDay | null {
  if (!Number.isFinite(now.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const requested = Date.parse(value + "T00:00:00.000Z");
  if (!Number.isFinite(requested) || new Date(requested).toISOString().slice(0, 10) !== value) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Baku",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const get = (name:string) => Number(parts.find(part=>part.type===name)?.value);
  const offset = (requested - Date.UTC(get("year"),get("month")-1,get("day"))) / 86400000;
  return Number.isInteger(offset) && offset >= -7 && offset <= -1 ? {date:value,dayOffset:offset} : null;
}


/** Existing scheduler stays on for reminders; only eight slots fetch fixtures. */
export function selectScheduleTick(now: Date = new Date()): FixtureSyncDay | null {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid sync time");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone:"Asia/Baku", year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23",
  }).formatToParts(now);
  const get=(key:string)=>Number(parts.find(part=>part.type===key)?.value);
  const hour=get("hour"), minute=get("minute");
  // Best effort: a delayed GitHub run outside its window must not add a provider request.
  if(hour % 3 !== 0 || minute >= 20)return null;
  const dayOffset=hour/3;
  return {date:new Date(Date.UTC(get("year"),get("month")-1,get("day")+dayOffset)).toISOString().slice(0,10),dayOffset};
}

/** Exclude score columns from the upsert, not null values that would erase history. */
export function fixtureFields<T extends {home_score:unknown; away_score:unknown; score_updated_at:unknown; period_label:unknown}>(row:T) {
  const {home_score,away_score,score_updated_at,period_label,...fixture}=row;
  void home_score;void away_score;void score_updated_at;void period_label;
  return fixture;
}

/** One date per hourly fixture-only tick. Recheck today and tomorrow twice
 * daily; rotate the other 28 dates over successive days. No catch-up bursts. */
export function selectScheduleOnlyDay(now:Date=new Date()):FixtureSyncDay {
 if(!Number.isFinite(now.getTime()))throw Error("Invalid sync time");
 const baku=now.getTime()+4*3600000, day=Math.floor(baku/86400000),hour=Math.floor(baku/3600000)%24;
 const offset=hour===0||hour===12?0:hour===1||hour===13?1:
   2+((day*20+hour-(hour<12?2:4))%28+28)%28;
 return {date:new Date((day+offset)*86400000).toISOString().slice(0,10),dayOffset:offset};

}

/** Explicit operator recovery is limited to the same 30 Baku calendar dates. */
export function selectUpcomingScheduleDay(value:string,now:Date=new Date()):FixtureSyncDay|null {
 if(!Number.isFinite(now.getTime())||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const stamp=Date.parse(value+"T00:00:00.000Z");
 if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==value)return null;
 const offset=stamp/86400000-Math.floor((now.getTime()+4*3600000)/86400000);
 return Number.isInteger(offset)&&offset>=0&&offset<=29?{date:value,dayOffset:offset}:null;
}
