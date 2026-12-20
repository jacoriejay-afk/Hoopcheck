// Per-account storage only. A future account coordinator must stop the old
// client, quarantine owner-bound data, and verify the new session before use.
// The caller must supply the native SecureStore adapter, never AsyncStorage.
type SlotKind = "auth" | "verifier" | "user";
type SecureBackend = {
 getItem: (key: string) => Promise<string | null>;
 setItem: (key: string, value: string) => Promise<void>;
 removeItem: (key: string) => Promise<void>;
};
type SlotState = {epoch: number; retiring: boolean; tail: Promise<unknown>};
const kinds = ["auth","verifier","user"] as const;
export function createNativeAccountSlotVault({backend,projectRef}:{backend: SecureBackend;projectRef: string}) {
 const project=/^[a-z0-9]{20}$/;
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
 if(!project.test(projectRef)||!backend) throw Error("Invalid secure slot configuration");
 const slots=new Map<string,SlotState>();
 function observe(owner:string):SlotState {
  if(typeof owner!=="string"||!uuid.test(owner)) throw Error("Invalid secure slot owner");
  let state=slots.get(owner);
  if(!state){state={epoch:0,retiring:false,tail:Promise.resolve()};slots.set(owner,state);}
  return state;
 }
 function serialize<T>(state:SlotState,task:()=>Promise<T>):Promise<T> {
  const next=state.tail.then(task);
  state.tail=next.catch(()=>{});
  return next;
 }
 function key(owner:string,kind:SlotKind){
  if(!kinds.includes(kind)) throw Error("Invalid secure slot key");
  return "hc.authslot.v1."+projectRef+"."+owner+"."+kind;
 }
 return {
  open(owner:string){
   const state=observe(owner);
   if(state.retiring) throw Error("Secure slot unavailable");
   const epoch=state.epoch;
   function run<T>(kind:SlotKind,task:(target:string)=>Promise<T>){
    const target=key(owner,kind);
    return serialize(state,()=>{
     if(state.epoch!==epoch||state.retiring) throw Error("Secure slot unavailable");
     return task(target);
    });
   }
   return Object.freeze({
    get:(kind:SlotKind)=>run(kind,target=>backend.getItem(target)),
    set:(kind:SlotKind,value:string)=>run(kind,target=>{
     if(typeof value!=="string") throw Error("Invalid secure slot value");
     return backend.setItem(target,value);
    }),
    remove:(kind:SlotKind)=>run(kind,target=>backend.removeItem(target)),
   });
  },
  forget(owner:string){
   const state=observe(owner);
   state.retiring=true;
   state.epoch++;
   const epoch=state.epoch;
   return serialize(state,async()=>{
    for(const kind of kinds) await backend.removeItem(key(owner,kind));
    if(state.epoch===epoch)state.retiring=false;
   });
  },
 };
}
