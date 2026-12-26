/** Only bounded numeric offsets may survive a live, owner-scoped remount. */
export function boundedResumePosition(seconds:number,duration:number):number|null{
 if(!Number.isFinite(seconds)||!Number.isFinite(duration)||seconds<0||duration<=0||seconds>duration||duration>24*60*60)return null;
 return Math.min(seconds,Math.max(0,duration-.05));
}
