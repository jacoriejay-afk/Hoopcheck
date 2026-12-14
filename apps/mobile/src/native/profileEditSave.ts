export type EditPart = "details" | "appearance";

/** Confirm each owner-bound write separately. Neither endpoint is an atomic transaction with the other. */
export async function saveProfileEditParts(
  writes: { part: EditPart; write: () => Promise<void> }[],
  isCurrent: () => boolean,
) {
  const saved: EditPart[] = [];
  const failed: { part: EditPart; message: string }[] = [];
  for (const { part, write } of writes) {
    if (!isCurrent()) break;
    try {
      await write();
      if (isCurrent()) saved.push(part);
    } catch (error) {
      if (isCurrent()) failed.push({ part, message: error instanceof Error ? error.message : "Save could not be confirmed." });
    }
  }
  return { saved, failed };
}
