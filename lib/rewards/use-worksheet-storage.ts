import { useRef, useState } from "react";
import { decodeProgress, encodeProgress, type BundleRole, type Worksheet } from "./role-bundles";

export type WorksheetStorage = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

export function useWorksheetStorage(storage: WorksheetStorage, owner: string, role: BundleRole,
  premium: boolean, sheet: Worksheet, restore: (sheet: Worksheet) => void) {
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<"load" | "remove" | null>(null);
  const busy = useRef(false);
  const key = "hoopcheck:role-worksheet:v1:" + owner + ":" + role;
  async function act(action: "save" | "load" | "remove") {
    if (!owner || busy.current) return;
    busy.current = true; setPending(true); setNotice(""); setConfirm(null);
    try {
      if (action === "save") {
        await storage.write(key, encodeProgress(role, sheet, premium));
        setNotice("Progress saved on this device. Option names were excluded.");
      } else if (action === "remove") {
        await storage.remove(key);
        setNotice("Saved progress removed from this device.");
      } else {
        const raw = await storage.read(key);
        if (raw === null) { setNotice("No saved progress on this device."); return; }
        const saved = decodeProgress(raw, role, premium);
        if (!saved) { setNotice("Saved progress could not be read."); return; }
        restore(saved);
        setNotice("Saved progress restored. Option names were not saved.");
      }
    } catch { setNotice("Device storage is unavailable. Export or share a copy instead."); }
    finally { busy.current = false; setPending(false); }
  }
  return { notice, pending, confirm, setConfirm, act };
}
