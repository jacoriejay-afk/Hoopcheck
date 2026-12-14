import { validScopedMembershipReceipt } from "./scoped-group-membership.mjs";
import { validSubmissionText } from "./scoped-group-submission.mjs";

export const maxScopedVideoBytes = 50 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const bucket = "fan-group-scoped-videos";
const tokenValid = token => typeof token === "string" && token.length > 0 && token.length <= 8192 && !/\s/.test(token);
const unconfirmed = () => Error("Video upload could not be confirmed. Reconcile this attempt before retrying.");

async function requestVideoSource({ membership, requestId, caption, byteCount, sha256, origin, getSession, signal, request = fetch }, method) {
  if (!membership?.member || !validScopedMembershipReceipt(membership, membership, membership.userId) ||
      !uuid.test(requestId) || !validSubmissionText(caption) || /[\u0000-\u001f\u007f-\u009f]/.test(caption) ||
      !Number.isSafeInteger(byteCount) || byteCount < 12 || byteCount > maxScopedVideoBytes ||
      !/^[a-f0-9]{64}$/.test(sha256) || signal.aborted) throw Error("Choose a supported MP4 and add a caption.");

  const target = new URL(origin);
  if (target.protocol !== "https:" || target.username || target.password || target.search || target.hash || target.pathname !== "/") throw unconfirmed();
  target.pathname = "/api/fan-groups/scoped-video-source";
  const { directory, clubId, groupId, userId } = membership;
  const before = await getSession();
  if (signal.aborted || before?.userId !== userId || !tokenValid(before.token)) throw unconfirmed();
  const response = await request(target.toString(), {
    method, headers: { Authorization: "Bearer " + before.token, "Content-Type": "application/json" },
    body: JSON.stringify({ directory, clubId, groupId, requestId, caption, byteCount, sha256 }),
    signal, redirect: "error", cache: "no-store",
  });
  if (response.status !== (method === "POST" ? 201 : 200) || response.redirected || response.url !== target.toString()) throw unconfirmed();
  const receipt = await response.json();
  if (receipt?.ok !== true || receipt.userId !== userId || receipt.directory !== directory || receipt.clubId !== clubId ||
      receipt.groupId !== groupId || receipt.requestId !== requestId) throw unconfirmed();
  return { receipt, before };
}

export async function discardScopedGroupVideo(input) {
  const { receipt, before } = await requestVideoSource(input, "DELETE");
  const current = await input.getSession();
  if (receipt.status !== "discarded" || input.signal.aborted || current?.userId !== before.userId || current.token !== before.token)
    throw unconfirmed();
}

export async function submitScopedGroupVideo({ bytes, upload, ...input }) {
  if (!(bytes instanceof ArrayBuffer)) throw unconfirmed();
  const { receipt, before } = await requestVideoSource({ ...input, byteCount: bytes.byteLength }, "POST");
  const { directory, groupId, userId } = input.membership;
  const { getSession, sha256, signal } = input;
  if (receipt.byteCount !== bytes.byteLength ||
      receipt.sha256 !== sha256 || receipt.status !== "upload_authorized" || receipt.published !== false ||
      receipt.bucket !== bucket || !uuid.test(receipt.submissionId ?? "") || !uuid.test(receipt.mediaId ?? "") ||
      !tokenValid(receipt.token)) throw unconfirmed();
  const path = [directory, groupId, userId, receipt.submissionId, receipt.mediaId + ".mp4"].join("/");
  const current = await getSession();
  if (signal.aborted || current?.userId !== userId || current.token !== before.token || receipt.path !== path) throw unconfirmed();
  const result = await upload(bucket, path, receipt.token, bytes, signal);
  const after = await getSession();
  if (signal.aborted || after?.userId !== userId || after.token !== before.token || result?.path !== path) throw unconfirmed();
  return receipt.submissionId;
}
