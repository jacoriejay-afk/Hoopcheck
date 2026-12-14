export function exportWorkerOrigin(url: unknown, expectedRef: unknown): string | null;
export function validExportInventoryResult(value: unknown): value is {
  status: "prepared" | "disabled" | "idle" | "review_required";
  discovered_count: number;
};
