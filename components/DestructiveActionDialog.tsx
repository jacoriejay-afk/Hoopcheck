"use client";

import { useEffect, useId, useRef } from "react";
import "./destructive-action-dialog.css";

export function DestructiveActionDialog({title,body,actionLabel,cancelLabel,busyLabel,busy=false,onCancel,onConfirm}:{
  title:string;body:string;actionLabel:string;cancelLabel:string;busyLabel:string;busy?:boolean;
  onCancel:()=>void;onConfirm:()=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null), cancel=useRef<HTMLButtonElement>(null);
  const titleId=useId(), descriptionId=useId();
  useEffect(()=>{
    const element=dialog.current;
    const opener=document.activeElement;
    element?.showModal();
    cancel.current?.focus();
    return ()=>{element?.close();if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();};
  },[]);
  return <dialog dir="auto" className="hc-destructive-dialog" ref={dialog}
    aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={busy}
    onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}
    onClick={event=>{event.stopPropagation();if(event.target===event.currentTarget&&!busy)onCancel();}}>
    <div className="hc-destructive-body">
      <div className="hc-destructive-icon" aria-hidden="true">!</div>
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{body}</p>
      <div className="hc-destructive-actions">
        <button type="button" className="btn" ref={cancel} disabled={busy} onClick={onCancel}>{cancelLabel}</button>
        <button type="button" className="btn hc-destructive-confirm" disabled={busy} onClick={onConfirm}>{busy?busyLabel:actionLabel}</button>
      </div>
    </div>
  </dialog>;
}
