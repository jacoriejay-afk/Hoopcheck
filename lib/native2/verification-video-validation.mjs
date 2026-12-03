import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_SECONDS = 120;
const MAX_DIMENSION = 4096;
const FORMATS = "mov,mp4,m4a,3gp,3g2,mj2";
const DEMUX = ["-protocol_whitelist", "file,pipe", "-format_whitelist", FORMATS, "-enable_drefs", "0", "-use_absolute_path", "0"];
const invalid = () => new Error("Verification video validation failed");

// Worker-only preflight. Run on an isolated, network-disabled, resource-limited
// media worker with patched FFmpeg, never in the web request process. A passing
// result is NOT evidence approval, moderation clearance or a storage grant.
export function validateVerificationVideo(bytes, declaredType, declaredSize) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 16 || bytes.length > MAX_BYTES ||
      !Number.isSafeInteger(declaredSize) || declaredSize !== bytes.length ||
      !["video/mp4", "video/quicktime"].includes(declaredType) ||
      bytes.toString("ascii", 4, 8) !== "ftyp") throw invalid();
  const snapshot = Buffer.from(bytes);
  const dir = mkdtempSync(join(tmpdir(), "hoopcheck-verify-"));
  try {
    const file = join(dir, "input");
    writeFileSync(file, snapshot, { mode: 0o600, flag: "wx" });
    const run = (command, args) => execFileSync(command, args, {
      cwd: dir, encoding: "utf8", timeout: 45000, maxBuffer: 256 * 1024,
      killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"],
    });
    const info = JSON.parse(run("ffprobe", ["-v", "error", "-max_alloc", "67108864", ...DEMUX,
      "-show_format", "-show_streams", "-of", "json", file]));
    const format = info.format;
    const streams = info.streams;
    const duration = Number(format?.duration);
    if (!format || format.format_name !== FORMATS || Number(format.size) !== snapshot.length ||
        !Number.isFinite(duration) || duration <= 0 || duration > MAX_SECONDS || !Array.isArray(streams) ||
        streams.length < 1 || streams.length > 2 || streams.some(s => !["video", "audio"].includes(s.codec_type))) throw invalid();
    const videos = streams.filter(s => s.codec_type === "video");
    if (videos.length !== 1) throw invalid();
    const video = videos[0];
    const brand = format.tags?.major_brand;
    const dimensions = [video.width, video.height];
    if (typeof brand !== "string" || (declaredType === "video/quicktime" ? brand !== "qt  " : brand === "qt  ") ||
        video.disposition?.attached_pic !== 0 || !["h264", "hevc"].includes(video.codec_name) ||
        dimensions.some(n => !Number.isInteger(n) || n <= 0 || n > MAX_DIMENSION) ||
        streams.some(s => !Number.isFinite(Number(s.duration)) || Number(s.duration) <= 0 || Number(s.duration) > MAX_SECONDS) ||
        streams.some(s => s.codec_type === "audio" && s.codec_name !== "aac")) throw invalid();
    const progress = run("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-max_alloc", "67108864", "-threads", "1", ...DEMUX,
      "-i", file, "-map", "0:v:0", "-map", "0:a?", "-threads", "1", "-progress", "pipe:1", "-nostats", "-f", "null", "-"]);
    const frameCounts = [...progress.matchAll(/^frame=(\d+)\s*$/gm)];
    if (!frameCounts.length || Number(frameCounts.at(-1)[1]) < 1 || !/^progress=end$/m.test(progress)) throw invalid();
    return { sha256: createHash("sha256").update(snapshot).digest("hex"), size: snapshot.length,
      contentType: declaredType, durationSeconds: duration, width: video.width, height: video.height };
  } catch { throw invalid(); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}
