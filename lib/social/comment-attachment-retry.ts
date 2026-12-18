import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CommentAttachmentKind } from "./comment-attachment";

type Identity = { owner: string; session: string };
export type AttachmentScope = Identity & { postId: string };
export type AttachmentAttempt<File> = AttachmentScope & {
  id: string; text: string; parentId?: string; kind: CommentAttachmentKind; file: File; expiresAt: number;
};
export const COMMENT_ATTACHMENT_RETRY_MS = 10 * 60_000;
const sameIdentity = (left: Identity | null, right: Identity | null) =>
  left !== null && right !== null && left.owner === right.owner && left.session === right.session;
const key = (scope: AttachmentScope) => JSON.stringify([scope.owner,scope.session,scope.postId]);

// Only in-flight submissions are held. One file per post, at most four in
// memory, for at most ten minutes. No auth token, local URI string, or bytes
// are persisted to application storage. The stored native File is a handle.
export function createAttachmentRetryVault<File>() {
  const records = new Map<string, { value: AttachmentAttempt<File>; timeout: ReturnType<typeof setTimeout> }>();
  const listeners = new Set<() => void>();
  let identity: Identity | null = null;
  let revision = 0;
  const notify = () => { revision++; for (const listener of listeners) listener(); };
  const remove = (id: string) => {
    const current = records.get(id);
    if (!current) return;
    clearTimeout(current.timeout);
    records.delete(id);
    notify();
  };
  return {
    setIdentity(next: Identity | null) {
      if (sameIdentity(identity,next) || (!identity && !next)) return;
      for (const {timeout} of records.values()) clearTimeout(timeout);
      records.clear();
      identity=next;
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    revision: () => revision,
    hasOwnerPost(owner: string, postId: string) {
      if(!identity || identity.owner!==owner)return false;
      const value=records.get(key({...identity,postId}))?.value;
      return !!value&&value.expiresAt>Date.now();
    },
    get(scope: AttachmentScope | null) {
      if(!scope || !sameIdentity(identity,scope))return null;
      const value=records.get(key(scope))?.value;
      return value && value.expiresAt>Date.now()?value:null;
    },
    claim(scope: AttachmentScope, input: Omit<AttachmentAttempt<File>,keyof AttachmentScope | "expiresAt">) {
      if(!sameIdentity(identity,scope))return null;
      const id=key(scope);
      const current=records.get(id)?.value;
      if(current)return current.expiresAt>Date.now()&&current.id===input.id?current:null;
      if(records.size>=4)return null;
      const value={...scope,...input,expiresAt:Date.now()+COMMENT_ATTACHMENT_RETRY_MS};
      const timeout=setTimeout(()=>remove(id),COMMENT_ATTACHMENT_RETRY_MS);
      records.set(id,{value,timeout});
      notify();
      return value;
    },
    finish(scope: AttachmentScope, requestId: string) {
      const id=key(scope);
      if(records.get(id)?.value.id===requestId)remove(id);
    },
  };
}

type RetryVault<File> = ReturnType<typeof createAttachmentRetryVault<File>>;
const serverRevision=()=>0;
export function useAttachmentRetry<File>(vault: RetryVault<File>, owner: string, postId: string, getIdentity: () => Promise<Identity | null>) {
  const [scope,setScope]=useState<AttachmentScope | null>(null);
  const [lookup,setLookup]=useState(0);
  const get=useRef(getIdentity);
  useLayoutEffect(()=>{get.current=getIdentity;},[getIdentity]);
  useSyncExternalStore(vault.subscribe,vault.revision,serverRevision);
  useEffect(()=>{
    let active=true;
    void get.current().then(identity=>{
      if(!active||identity?.owner!==owner)return;
      setScope({...identity,postId});
    }).catch(()=>{});
    return ()=>{active=false;};
  },[owner,postId,vault,lookup]);
  const attempt=scope?.owner===owner&&scope.postId===postId?vault.get(scope):null;
  return {attempt,scope:scope?.owner===owner&&scope.postId===postId?scope:null,recovering:!attempt&&vault.hasOwnerPost(owner,postId),associate:setScope,restore:()=>setLookup(previous=>previous+1)};
}
