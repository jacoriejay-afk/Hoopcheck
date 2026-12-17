export type CheckTotal = Readonly<{count:number;mine:boolean}>;
type CheckView = CheckTotal & Readonly<{pending:boolean;verified:boolean;pulse:number;notice:string}>;
type CheckAttempt = Readonly<{id:string;version:number;previous:CheckView}>;

/** One store per authorized feed scope. Write epochs prevent stale page reads from replacing a tap. */
export function createFeedCheckStore() {
  const rows = new Map<string,CheckView>();
  const versions = new Map<string,number>();
  const subscriptions = new Map<string,Set<()=>void>>();
  let revision=0;
  function put(id:string,row:CheckView) {
    const before=rows.get(id);
    if(before && before.count===row.count && before.mine===row.mine && before.pending===row.pending && before.verified===row.verified && before.pulse===row.pulse && before.notice===row.notice)return;
    rows.set(id,row);
    subscriptions.get(id)?.forEach(listener=>listener());
  }
  return {
    get: (id:string) => rows.get(id),
    revision: () => revision,
    subscribe(id:string,listener:()=>void) {
      const listeners=subscriptions.get(id)??new Set();
      listeners.add(listener); subscriptions.set(id,listeners);
      return ()=>{ listeners.delete(listener); if(!listeners.size)subscriptions.delete(id); };
    },
    seed(id:string,total:CheckTotal,readRevision:number) {
      const previous=rows.get(id);
      if(previous?.pending||(versions.get(id)??0)>readRevision)return;
      put(id,{...total,pending:false,verified:true,pulse:previous?.pulse??0,notice:""});
    },
    clearNotice(id:string,expected:CheckView) {
      if(rows.get(id)===expected)put(id,{...expected,notice:""});
    },
    start(id:string,intent:"toggle"|"add" = "toggle"):CheckAttempt|undefined {
      const previous=rows.get(id);
      if(!previous?.verified||previous.pending||(intent==="add"&&previous.mine))return;
      const version=++revision; versions.set(id,version);
      put(id,{...previous,mine:!previous.mine,count:Math.max(0,previous.count+(previous.mine?-1:1)),pending:true,notice:""});
      return {id,version,previous};
    },
    settle(attempt:CheckAttempt,total?:CheckTotal,notice="") {
      const {id,version,previous}=attempt;
      if(versions.get(id)!==version||!rows.get(id)?.pending)return;
      versions.set(id,++revision);
      put(id,{...(total??previous),pulse:previous.pulse+(total?.mine&&!previous.mine?1:0),pending:false,verified:total!==undefined,notice});
    },
  };
}
export type FeedCheckStore = ReturnType<typeof createFeedCheckStore>;
