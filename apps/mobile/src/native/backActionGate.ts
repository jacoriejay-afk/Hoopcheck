/** Ignore repeated taps while the native stack is completing a back transition. */
export function createBackActionGate() {
  let lastAccepted:number|null=null;
  return {
    run(action:()=>void,now:number) {
      if(!Number.isFinite(now))return false;
      if(lastAccepted!==null&&now>=lastAccepted&&now-lastAccepted<400)return false;
      lastAccepted=now;
      try{action();}catch(error){lastAccepted=null;throw error;}
      return true;
    },
  };
}
