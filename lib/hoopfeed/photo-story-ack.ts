/** Call only after the approved post has been durably inserted. The streak
 * write is an idempotent best-effort side effect, not the publication receipt.
 */
export function schedulePublicationActivity(
 schedule:(task:()=>Promise<void>)=>void,
 recordActivity:()=>Promise<void>,
 warn:()=>void,
){
 try {
  schedule(async()=>{
   try { await recordActivity(); }
   catch { warn(); }
  });
 } catch {
  // Failure to schedule optional accounting must not turn a saved post
  // into a falsely failed publish response.
  warn();
 }
}
export function acknowledgePhotoStory(
 expiresAt:string,
 schedule:(task:()=>Promise<void>)=>void,
 recordActivity:()=>Promise<void>,
 warn:()=>void,
){
 schedulePublicationActivity(schedule,recordActivity,warn);
 return {allowed:true as const,story_expires_at:expiresAt};
}
