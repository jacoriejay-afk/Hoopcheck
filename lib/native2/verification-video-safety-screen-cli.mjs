#!/usr/bin/env node
/** CANDIDATE - NOT APPROVED.
 * Safety-screening entrypoint for the verification safety scanner image.
 * The worker invokes this image exactly as the safety sandbox defines it
 * (see lib/native2/verification-video-safety.mjs):
 *   /app/screen-verification-video <sha256> <size>
 * with the video bytes on stdin, no network, a read-only root filesystem,
 * a 128 MiB tmpfs at /tmp, UID 65532:65532, 1024 MiB of memory and a
 * 120-second timeout. The scanner must print exactly one JSON object on
 * stdout - {"sha256","malware":"clear","content":"clear","complete":true} -
 * and nothing else. Any failure must exit non-zero with no clearance JSON,
 * so the worker fails closed to reconciliation.
 *
 * Real screening, no simulated clearance:
 *  - Malware: ClamAV (clamscan) against the signatures baked into the image
 *    at build time (freshclam snapshot; see the scanner Dockerfile).
 *  - Disallowed explicit content: the bundled NSFWJS MobileNetV2 model
 *    (nsfwjs@4.4.0, model files shipped inside the npm package) classifies
 *    up to 5 frames extracted with ffmpeg. A frame is explicit when its
 *    Porn or Hentai probability is >= 0.5.
 *
 * Known limits (owner decisions, see the preparation summary):
 *  - No CSAM/perceptual-hash database matching exists in this image; that
 *    requires an externally provisioned hash service the project does not
 *    have. NSFWJS is a heuristic explicit-content classifier, not a policy
 *    decision; screened videos still go to human review (pending_review).
 *  - ClamAV signatures are a build-time snapshot; they go stale until the
 *    image is rebuilt and re-approved by digest.
 */
process.env.TF_CPP_MIN_LOG_LEVEL = "2";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, readdirSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const MAX = 50 * 1024 * 1024;
const SHA = /^[a-f0-9]{64}$/;
const SIZE = /^[1-9][0-9]*$/;
const FRAMES = 5;
const EXPLICIT_THRESHOLD = 0.5;
const fail = () => {
  try { process.stderr.write("Verification safety screening unavailable\n"); } catch {}
  process.exit(1);
};

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function readStdin(expectedSize) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    process.stdin.on("data", (chunk) => {
      total += chunk.length;
      if (total > expectedSize) reject(new Error("oversize"));
      else chunks.push(chunk);
    });
    process.stdin.on("end", () => resolve(Buffer.concat(chunks, total)));
    process.stdin.on("error", reject);
  });
}

async function main() {
  const [expectedSha, sizeText] = process.argv.slice(2);
  if (!SHA.test(expectedSha ?? "") || !SIZE.test(sizeText ?? "")) fail();
  const size = Number(sizeText);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX) fail();
  const dir = mkdtempSync(join(tmpdir(), "screen-"));
  try {
    const bytes = await readStdin(size);
    if (!Buffer.isBuffer(bytes) || bytes.length !== size || sha256(bytes) !== expectedSha) fail();
    const input = join(dir, "input");
    writeFileSync(input, bytes);
    let clamStatus;
    try {
      execFileSync("clamscan", ["--no-summary", input], {timeout: 60000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]});
      clamStatus = 0;
    } catch (error) {
      clamStatus = typeof error?.status === "number" ? error.status : -1;
    }
    if (clamStatus !== 0) fail();
    execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", input, "-vf", "fps=1,scale=224:224", "-frames:v", String(FRAMES), join(dir, "frame-%d.jpg")], {timeout: 60000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]});
    const frames = readdirSync(dir).filter((name) => /^frame-\d+\.jpg$/.test(name)).sort();
    if (frames.length < 1) fail();
    const tf = await import("@tensorflow/tfjs-node");
    const nsfwjs = await import("nsfwjs");
    const originalInfo = console.info;
    const originalLog = console.log;
    console.info = () => {};
    console.log = () => {};
    let model;
    try {
      model = await nsfwjs.load();
    } finally {
      console.info = originalInfo;
      console.log = originalLog;
    }
    try {
      for (const name of frames) {
        const image = tf.node.decodeImage(readFileSync(join(dir, name)), 3);
        try {
          const predictions = await model.classify(image);
          for (const prediction of predictions ?? []) {
            if ((prediction.className === "Porn" || prediction.className === "Hentai") && typeof prediction.probability === "number" && prediction.probability >= EXPLICIT_THRESHOLD) fail();
          }
        } finally {
          image.dispose();
        }
      }
    } finally {
      try { model.dispose?.(); } catch {}
    }
    process.stdout.write(JSON.stringify({sha256: expectedSha, malware: "clear", content: "clear", complete: true}) + "\n");
  } catch {
    fail();
  } finally {
    try { rmSync(dir, {recursive: true, force: true}); } catch {}
  }
}

main().catch(fail);
