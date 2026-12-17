/** Do not carry a previous directory entity onto a new route. Public identity
 * can stay mounted only while revalidating that exact entity. */
export function visibleDirectoryDetail<T extends { id: string }>(
  id: string | undefined, record: T | null, failed = false,
): T | null {
  return id && record?.id === id && !failed ? record : null;
}
