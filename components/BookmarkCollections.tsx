"use client";
import { supabase } from "../lib/supabase";
import { useEffect, useRef, useState } from "react";
import { changeBookmarkCollection, collectionName, readBookmarkCollectionItems, readBookmarkCollections, type BookmarkCollection, type BookmarkEntry, type CollectionCommand } from "../lib/hoopfeed/bookmark-collections";

type Props = { owner: string; postId?: string; onClose: () => void; onPost: (id: string) => void };
export default function BookmarkCollections({ owner, postId, onClose, onPost }: Props) {
  const [groups, setGroups] = useState<BookmarkCollection[]>([]);
  const [entry, setEntry] = useState<BookmarkCollection | null>(null);
  const [items, setItems] = useState<BookmarkEntry[]>([]);
  const [nextGroup, setNextGroup] = useState<string | null>(null);
  const [nextItem, setNextItem] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const heading=useRef<HTMLHeadingElement>(null);

  useEffect(()=>{
    const previous=document.activeElement;
    heading.current?.focus();
    return ()=>{if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});};
  },[]);


  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => {
      controller.abort();
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
        setMessage("Request could not be confirmed. Refresh before retrying.");
      }
    }, 12000);
    setBusy(true);
    setMessage("");
    try { await work(controller.signal); }
    catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Could not load collections.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  async function loadGroups(signal: AbortSignal, cursor: string | null = null) {
    const page = await readBookmarkCollections(supabase, owner, cursor, signal);
    if (signal.aborted) return;
    setGroups(previous => cursor ? [...previous, ...page.rows] : page.rows);
    setNextGroup(page.next);
  }

  async function loadItems(collection: BookmarkCollection, signal: AbortSignal, cursor: string | null = null) {
    const page = await readBookmarkCollectionItems(supabase, owner, collection.id, cursor, signal);
    if (signal.aborted) return;
    setEntry(collection);
    setItems(previous => cursor ? [...previous, ...page.rows] : page.rows);
    setNextItem(page.next);
    if (!cursor) setName(collection.name);
  }

  useEffect(() => {
    void run(signal => loadGroups(signal));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || session?.user.id && session.user.id !== owner) {
        pending.current?.abort();
        pending.current = null;
        onClose();
      }
    });
    return () => { pending.current?.abort(); pending.current = null; subscription.unsubscribe(); };
    // The parent keys the panel by owner and post.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, postId]);

  function change(command: CollectionCommand) {
    void run(async signal => {
      const result = await changeBookmarkCollection(supabase, owner, command, signal);
      if (signal.aborted) return;
      if (command.action === "add") { setMessage("Saved to collection."); return; }
      if (command.action === "remove" && entry) { await loadItems(entry, signal); return; }
      setConfirmDelete(false);
      setEntry(command.action === "rename" ? result : null);
      setName(command.action === "rename" ? result?.name ?? "" : "");
      await loadGroups(signal);
    });
  }

  function back() { setEntry(null); setName(""); setItems([]); setConfirmDelete(false); }
  return <section className="card" aria-label="Private saved collections">
    <h2 ref={heading} tabIndex={-1}>{entry?.name ?? "Private saved collections"}</h2>
    <button type="button" className="btn" onClick={onClose}>Close</button>
    {entry && <button type="button" className="btn" disabled={busy} onClick={back}>All collections</button>}
    <label>Collection name <input value={name} onChange={event => setName(event.target.value)} maxLength={120} disabled={busy} /></label>
    <button type="button" className="btn" disabled={busy || !collectionName(name)} onClick={() => change(entry ? {action:"rename",id:entry.id,name} : {action:"create",name})}>{entry ? "Rename collection" : "Create collection"}</button>
    {entry ? <>
      <button type="button" className="btn" disabled={busy} onClick={() => confirmDelete ? change({action:"delete",id:entry.id}) : setConfirmDelete(true)}>{confirmDelete ? "Confirm delete collection" : "Delete collection"}</button>
      {confirmDelete && <button type="button" className="btn" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel deletion</button>}
      <ul>{items.map(item => <li key={item.id}>
        {item.visible ? <button type="button" className="btn" disabled={busy} onClick={() => onPost(item.id)}>{item.title}</button> : <span>Post unavailable</span>}
        <button type="button" className="btn" disabled={busy} onClick={() => change({action:"remove",id:entry.id,postId:item.id})}>Remove from collection</button>
      </li>)}</ul>
      {nextItem && <button type="button" className="btn" disabled={busy} onClick={() => void run(signal => loadItems(entry, signal, nextItem))}>Load more posts</button>}
      {!busy && !items.length && <p>This collection is empty.</p>}
    </> : <>
      <ul>{groups.map(group => <li key={group.id}><button type="button" className="btn" disabled={busy} onClick={() => postId ? change({action:"add",id:group.id,postId}) : void run(signal => loadItems(group, signal))}>{postId ? "Save to " + group.name : group.name}</button></li>)}</ul>
      {nextGroup && <button type="button" className="btn" disabled={busy} onClick={() => void run(signal => loadGroups(signal, nextGroup))}>Load more collections</button>}
      {!busy && !groups.length && <p>Create a collection to group saved posts.</p>}
    </>}
    <button type="button" className="btn" disabled={busy} onClick={() => void run(signal => entry ? loadItems(entry, signal) : loadGroups(signal))}>Refresh</button>
    <p role="status">{busy ? "Loading…" : message}</p>
  </section>;
}
