import type { ReelSubmission } from "./reelSubmissionReceipts";

export const studioOrange = "#FF5A1F";
export const heldReelStatus = "Waiting — video processing isn't live yet.";
export function studioQueueReply(row: ReelSubmission): {label: string; reason?: string} {
  if (row.state === "eligible") return {label: "Ready to submit"};
  if (row.state === "withdrawn") return {label: "Withdrawn"};
  if (row.progress === "rejected") return {
    label: "Rejected",
    reason: "This video was not approved. A specific reason wasn’t provided here. You can withdraw this submission or create an edited source video.",
  };
  if (row.progress === "revoked") return {label: "Approval revoked"};
  if (row.progress === "unavailable") return {label: "Source unavailable"};
  // The build does not have a verified live processing allowance. Legacy
  // workflow progress and catalog eligibility are not publication receipts.
  return {label: heldReelStatus};
}
