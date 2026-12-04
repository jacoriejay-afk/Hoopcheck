// Settle the caller when a native operation ignores cancellation. This cannot
// undo a remote write; callers must reconcile uncertain writes, never auto-retry.
export function awaitAbortable<T>(task:()=>PromiseLike<T>,signal:AbortSignal,message:string):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error(message));return;}
  const cancel=()=>{signal.removeEventListener("abort",cancel);reject(Error(message));};
  signal.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(()=>{
   if(signal.aborted)throw Error(message);
   return task();
  }).then(value=>{
   if(signal.aborted)reject(Error(message));else resolve(value);
  },reject).finally(()=>signal.removeEventListener("abort",cancel));
 });
}
