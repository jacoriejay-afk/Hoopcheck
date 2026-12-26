// One owner-keyed, signed request refresh lane. Realtime, verified pushes and
// the existing fallback tick may coalesce, but never reuse stale receipts.
type ReadRequests = (isCurrent:()=>boolean)=>Promise<void>;
type Cycle = {signal:AbortSignal;queued:boolean;promise:Promise<void>};
type Scope = {revision:number;pauses:number};

export function createDmRequestRefresh(){
 let current:Cycle|null=null;
 const scopes=new WeakMap<AbortSignal,Scope>();
 function scopeFor(signal:AbortSignal):Scope{
  let scope=scopes.get(signal);
  if(!scope){scope={revision:0,pauses:0};scopes.set(signal,scope);}
  return scope;
 }
 function request(signal:AbortSignal|undefined,read:ReadRequests):Promise<void>{
  if(!signal||signal.aborted)return Promise.resolve();
  const scope=scopeFor(signal);
  if(scope.pauses)return Promise.resolve();
  if(current?.signal===signal){current.queued=true;return current.promise;}
  const cycle:Cycle={signal,queued:false,promise:Promise.resolve()};
  current=cycle;
  cycle.promise=(async()=>{
   do{
    cycle.queued=false;
    const stamp=scope.revision;
    await read(()=>current===cycle&&!signal.aborted&&scope.pauses===0&&scope.revision===stamp);
   }while(current===cycle&&!signal.aborted&&scope.pauses===0&&cycle.queued);
  })().finally(()=>{if(current===cycle)current=null;});
  return cycle.promise;
 }
 // An accept/decline/block receipt must never be overwritten by a request
 // list that started earlier. The caller resumes and refreshes after success.
 function pause(signal:AbortSignal){
  const scope=scopeFor(signal);
  ++scope.pauses;++scope.revision;
  if(current?.signal===signal)current.queued=false;
  let ended=false;
  return ()=>{
   if(ended)return;
   ended=true;--scope.pauses;++scope.revision;
  };
 }
 return {request,pause};
}
