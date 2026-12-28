// Native2 asset relations are SELECT-only for the protected production worker.
// Never widen grants or delete these relations. A nonempty/unknown owner scope
// needs its own reviewed provider and relational erasure path.
import type {SupabaseClient} from "@supabase/supabase-js";
import {deletionSteps,type DeletionLease} from "./account-deletion-orchestrator.ts";

const relations = ["native2_highlight_assets", "native2_verification_video_assets"] as const;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function assertNative2AssetsAbsent(
  admin: Pick<SupabaseClient,"from">, lease: DeletionLease, phase: 7 | 9,
  assertCurrent: () => Promise<void>,
): Promise<void> {
  if (!lease || !uuid.test(lease.ownerId) || !uuid.test(lease.requestId) ||
      !uuid.test(lease.fence) || !Array.isArray(lease.completed) ||
      (phase !== 7 && phase !== 9) || lease.completed.length !== phase ||
      !lease.completed.every((step,i) => deletionSteps[i] === step))
    throw Error("Native2 asset absence lease unavailable.");
  for (const relation of relations) {
    await assertCurrent();
    const result = await admin.from(relation).select("owner_id", {count: "exact", head: true}).eq("owner_id", lease.ownerId);
    await assertCurrent();
    if (!result || result.error || typeof result.count !== "number" ||
        !Number.isSafeInteger(result.count) || result.count !== 0)
      throw Error("Native2 asset absence not confirmed.");
  }
}
