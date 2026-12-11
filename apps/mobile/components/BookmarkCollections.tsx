import { ScrollView, Text, TextInput, View } from "react-native";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { useEffect, useRef, useState } from "react";
import { changeBookmarkCollection, collectionName, readBookmarkCollectionItems, readBookmarkCollections, type BookmarkCollection, type BookmarkEntry, type CollectionCommand } from "../../../lib/hoopfeed/bookmark-collections";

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
  const theme = useEntryTheme();
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:10}}>
    <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{entry?.name ?? "Private saved collections"}</Text>
    <Button secondary onPress={onClose}>Close</Button>
    {entry && <Button secondary disabled={busy} onPress={back}>All collections</Button>}
    <TextInput accessibilityLabel="Collection name" value={name} onChangeText={setName} maxLength={120} editable={!busy} style={{color:theme.foreground,minHeight:44,borderColor:theme.border,borderWidth:1,padding:10}} />
    <Button disabled={busy || !collectionName(name)} onPress={() => change(entry ? {action:"rename",id:entry.id,name} : {action:"create",name})}>{entry ? "Rename collection" : "Create collection"}</Button>
    {entry ? <>
      <Button secondary disabled={busy} onPress={() => confirmDelete ? change({action:"delete",id:entry.id}) : setConfirmDelete(true)}>{confirmDelete ? "Confirm delete collection" : "Delete collection"}</Button>
      {confirmDelete && <Button secondary disabled={busy} onPress={() => setConfirmDelete(false)}>Cancel deletion</Button>}
      {items.map(item => <View key={item.id} style={{gap:4}}>
        {item.visible ? <Button secondary disabled={busy} onPress={() => onPost(item.id)}>{item.title}</Button> : <Text style={{color:theme.muted}}>Post unavailable</Text>}
        <Button secondary disabled={busy} onPress={() => change({action:"remove",id:entry.id,postId:item.id})}>Remove from collection</Button>
      </View>)}
      {nextItem && <Button secondary disabled={busy} onPress={() => void run(signal => loadItems(entry, signal, nextItem))}>Load more posts</Button>}
      {!busy && !items.length && <Text style={{color:theme.muted}}>This collection is empty.</Text>}
    </> : <>
      {groups.map(group => <Button key={group.id} secondary disabled={busy} onPress={() => postId ? change({action:"add",id:group.id,postId}) : void run(signal => loadItems(group, signal))}>{postId ? "Save to " + group.name : group.name}</Button>)}
      {nextGroup && <Button secondary disabled={busy} onPress={() => void run(signal => loadGroups(signal, nextGroup))}>Load more collections</Button>}
      {!busy && !groups.length && <Text style={{color:theme.muted}}>Create a collection to group saved posts.</Text>}
    </>}
    <Button secondary disabled={busy} onPress={() => void run(signal => entry ? loadItems(entry, signal) : loadGroups(signal))}>Refresh</Button>
    <Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{busy ? "Loading…" : message}</Text>
  </ScrollView>;
}
