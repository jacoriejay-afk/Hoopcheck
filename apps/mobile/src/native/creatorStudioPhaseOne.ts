import type { ReelSubmission } from "./reelSubmissionReceipts";

export const studioOrange = "#FF5A1F";
export const heldReelStatus = "Waiting — publication not confirmed.";
export function studioQueueReply(row: ReelSubmission): {label: string; reason?: string} {
  if (row.state === "eligible") return {label: "Ready to submit"};
  if (row.state === "withdrawn") return {label: "Withdrawn"};
  if (row.progress === "rejected") return {
    label: "Rejected",
    reason: "This video was not approved. A specific reason wasn’t provided here. You can withdraw this submission or create an edited source video.",
  };
  if (row.progress === "revoked") return {label: "Approval revoked"};
  if (row.progress === "unavailable") return {label: "Source unavailable"};
  // Workflow progress and catalog eligibility are not publication receipts.
  // Do not claim either disabled processing or successful publication here.
  return {label: heldReelStatus};
}
