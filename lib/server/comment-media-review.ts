import { createHash } from "node:crypto";
import sharp, { type Metadata } from "sharp";

export type CommentMediaKind = "photo" | "gif" | "sticker";
type FrameDecision = "clear" | "flagged" | "unavailable";
export type ReviewCommentFrame = (frame: File, signal: AbortSignal) => Promise<FrameDecision>;
type ReviewResult =
  | { status: "approved"; bytes: Buffer; contentType: "image/jpeg" | "image/png" | "image/gif"; width: number; height: number; frames: number }
  | { status: "invalid" | "rejected" | "unavailable" };

const byteLimit = 2 * 1024 * 1024;
const pixelLimit = 9 * 1024 * 1024;
const gifLimit = 16;
const gifSideLimit = 512;
const decodeOptions = { failOn: "warning", limitInputPixels: pixelLimit } as const;

function formatOf(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpeg";
  if (data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (["GIF87a", "GIF89a"].includes(data.toString("ascii", 0, 6))) return "gif";
  return null;
}

function readShape(metadata: Metadata) {
  const width = metadata.width ?? 0;
  const height = metadata.pageHeight ?? metadata.height ?? 0;
  const frames = metadata.pages ?? 1;
  if (![width, height, frames].every(n => Number.isSafeInteger(n) && n > 0)) return null;
  return { width, height, frames };
}

function withinGifBudget(shape: NonNullable<ReturnType<typeof readShape>>, metadata: Metadata) {
  const delays = metadata.delay;
  return shape.frames <= gifLimit && shape.width <= gifSideLimit && shape.height <= gifSideLimit
    && (shape.frames === 1 || (delays?.length === shape.frames && delays.every(ms => Number.isInteger(ms) && ms >= 20 && ms <= 2000)
      && delays.reduce((sum, ms) => sum + ms, 0) <= 8_000));
}

/** Run the same configured safety provider on one canonical frame at a time. */
export function createCommentFrameReviewer(key: string | undefined, request: typeof fetch = fetch): ReviewCommentFrame {
  return async (frame, signal) => {
    if (!key || signal.aborted || !["image/png", "image/jpeg"].includes(frame.type) || frame.size < 1 || frame.size > byteLimit) return "unavailable";
    try {
      const image = Buffer.from(await frame.arrayBuffer());
      const response = await request("https://api.openai.com/v1/moderations", {
        method: "POST",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "omni-moderation-latest",
          input: [{ type: "image_url", image_url: { url: "data:" + frame.type + ";base64," + image.toString("base64") } }],
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok || response.redirected) return "unavailable";
      const data: { results?: Array<{ flagged?: unknown }> } = await response.json();
      if (data?.results?.length !== 1 || typeof data.results[0]?.flagged !== "boolean") return "unavailable";
      return data.results[0].flagged ? "flagged" : "clear";
    } catch {
      return "unavailable";
    }
  };
}

/** No upload, storage, or publication occurs here. Only bytes explicitly cleared for every frame are returned. */
export async function reviewCommentMedia(kind: CommentMediaKind, input: Uint8Array, review: ReviewCommentFrame): Promise<ReviewResult> {
  if (!["photo", "gif", "sticker"].includes(kind) || input.byteLength < 12 || input.byteLength > byteLimit) return { status: "invalid" };
  const source = Buffer.from(input);
  const format = formatOf(source);
  if (!format || (kind === "gif" ? format !== "gif" : format === "gif" || (kind === "sticker" && format === "jpeg"))) {
    return { status: "invalid" };
  }
  let bytes: Buffer;
  let shape: NonNullable<ReturnType<typeof readShape>>;
  const contentType = kind === "gif" ? "image/gif" : kind === "sticker" ? "image/png" : "image/jpeg";
  try {
    const metadata = await sharp(source, decodeOptions).metadata();
    const original = readShape(metadata);
    if (metadata.format !== format || !original || original.width * original.height > pixelLimit
      || (kind !== "gif" && original.frames !== 1) || (kind === "sticker" && !metadata.hasAlpha)) {
      return { status: "invalid" };
    }
    if (kind === "gif") {
      if (!withinGifBudget(original, metadata)) return { status: "invalid" };
      bytes = await sharp(source, { ...decodeOptions, animated: true }).gif({ effort: 3 }).toBuffer();
    } else {
      const edge = kind === "sticker" ? 512 : 1440;
      const copy = sharp(source, decodeOptions).autoOrient().resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true });
      bytes = await (kind === "sticker" ? copy.png() : copy.flatten({ background: "#fff" }).jpeg({ quality: 82 })).toBuffer();
    }
    const output = await sharp(bytes, decodeOptions).metadata();
    const measured = readShape(output);
    if (bytes.byteLength > byteLimit || !measured || (kind === "gif" && !withinGifBudget(measured, output))) return { status: "invalid" };
    shape = measured;
  } catch {
    return { status: "invalid" };
  }

  // Review final, re-encoded pixels, never a user-supplied preview. Identical decoded frames can share a verdict.
  const signal = AbortSignal.timeout(25_000);
  const checked = new Set<string>();
  try {
    for (let page = 0; page < shape.frames; page++) {
      signal.throwIfAborted();
      const pixels = kind === "gif"
        ? await sharp(bytes, { ...decodeOptions, page, pages: 1 }).png().toBuffer()
        : bytes;
      const key = createHash("sha256").update(pixels).digest("hex");
      if (checked.has(key)) continue;
      const type = kind === "gif" ? "image/png" : contentType;
      const frame = new File([new Uint8Array(pixels)], type === "image/png" ? "frame.png" : "photo.jpg", { type });
      const decision = await review(frame, signal);
      signal.throwIfAborted();
      if (decision === "flagged") return { status: "rejected" };
      if (decision !== "clear") return { status: "unavailable" };
      checked.add(key);
    }
  } catch {
    return { status: "unavailable" };
  }
  return { status: "approved", bytes, contentType, ...shape };
}
