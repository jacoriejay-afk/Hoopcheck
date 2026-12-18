import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { approvedCommentAttachmentIds, privateCommentAttachmentImage } from "./comment-attachment";

type AttachmentFetch = (path: "presence" | "read", commentIds: readonly string[], signal: AbortSignal) => Promise<{response: Response; url: string; stillCurrent: () => Promise<boolean>}>;

export function useCommentAttachments(scope: string, ids: readonly string[], active: boolean, request: AttachmentFetch) {
  const requested = ids.join(",");
  const key = active && scope && requested ? scope + ":" + requested : "";
  const [known,setKnown] = useState<{key: string; ids: string[]}>({key:"",ids:[]});
  const [lastKey,setLastKey] = useState(key);
  const [opened,setOpened] = useState<{key: string; id: string; uri?: string; failed?: true} | null>(null);
  if (lastKey!==key) {
    setLastKey(key);
    setKnown({key:"",ids:[]});
    setOpened(null);
  }
  const transport = useRef(request);
  const current = useRef(key);
  useLayoutEffect(()=>{transport.current=request;current.current=key;},[request,key]);
  const selected = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const candidates = [...new Set(requested.split(","))];
    void (async () => {
      const approved: string[] = [];
      for (let offset=0;offset<candidates.length;offset+=100) {
        if (controller.signal.aborted || current.current!==key) return;
        const batch = candidates.slice(offset,offset+100);
        const {response,url,stillCurrent}=await transport.current("presence",batch,controller.signal);
        if (response.ok && !response.redirected && response.url===url) {
          const exact = approvedCommentAttachmentIds(await response.json(),batch);
          if (!await stillCurrent()) return;
          approved.push(...exact);
        }
      }
      if (!controller.signal.aborted && current.current===key) setKnown({key,ids:approved});
    })().catch(()=>{}).finally(()=>clearTimeout(timer));
    return ()=>{clearTimeout(timer);controller.abort();selected.current?.abort();};
  },[key,requested]);

  const visible = !!key && known.key===key ? known.ids : [];
  const selectedView = opened?.key===key ? opened : null;
  function close() { selected.current?.abort(); selected.current=null; setOpened(null); }
  function open(commentId: string) {
    if (!key || current.current!==key || !visible.includes(commentId)) return;
    close();
    const controller = new AbortController();
    selected.current = controller;
    setOpened({key,id:commentId});
    const timer=setTimeout(()=>controller.abort(),12000);
    void (async () => {
      const {response,url,stillCurrent}=await transport.current("read",[commentId],controller.signal);
      const uri=await privateCommentAttachmentImage(response,url,controller.signal);
      if(!await stillCurrent()) throw new Error("Attachment unavailable");
      if(current.current===key && selected.current===controller && !controller.signal.aborted) setOpened({key,id:commentId,uri});
    })().catch(()=>{
      if(current.current===key && selected.current===controller) setOpened({key,id:commentId,failed:true});
    }).finally(()=>clearTimeout(timer));
  }
  return {visible,opened:selectedView,open,close};
}
