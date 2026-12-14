import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateVerificationVideo } from "../lib/native2/verification-video-validation.mjs";

test("rejects invalid bytes, MIME and mismatched declarations before probing", () => {
  const fake = Buffer.from("not a real video");
  for (const [bytes, type, size] of [[fake,"video/mp4",fake.length],[fake,"image/png",fake.length],[fake,"video/mp4",1],[Buffer.alloc(50*1024*1024+1),"video/mp4",50*1024*1024+1]]) {
    assert.throws(() => validateVerificationVideo(bytes,type,size), /validation failed/);
  }
});

test("real FFmpeg fixture: verifies bytes and rejects corrupt and mislabeled files", () => {
  const dir = mkdtempSync(join(tmpdir(), "hoopcheck-verify-test-"));
  try {
    for (const [ext,type] of [["mp4","video/mp4"],["mov","video/quicktime"]]) {
      const file = join(dir, `fixture.${ext}`);
      execFileSync("ffmpeg", ["-nostdin","-v","error","-f","lavfi","-i","color=c=black:s=64x64:r=10:d=1","-c:v","libx264","-pix_fmt","yuv420p","-threads","1","-movflags","+faststart",file]);
      const bytes = readFileSync(file);
      const result = validateVerificationVideo(bytes,type,bytes.length);
      assert.equal(result.sha256,createHash("sha256").update(bytes).digest("hex"));
      assert.equal(result.width,64); assert.equal(result.height,64); assert.equal(result.durationSeconds,1);
      assert.throws(() => validateVerificationVideo(bytes,type === "video/mp4" ? "video/quicktime" : "video/mp4",bytes.length), /validation failed/);
      const truncated = bytes.subarray(0,Math.floor(bytes.length/2));
      assert.throws(() => validateVerificationVideo(truncated,type,truncated.length), /validation failed/);
    }
    const audio = join(dir,"audio.mp4");
    execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","anullsrc=r=44100:cl=mono","-t","1","-c:a","aac",audio]);
    const bytes = readFileSync(audio);
    assert.throws(() => validateVerificationVideo(bytes,"video/mp4",bytes.length), /validation failed/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
