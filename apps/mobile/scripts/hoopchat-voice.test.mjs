import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";

// The voice flag is read at module load, so the enabled-path contract is
// exercised in a child process with the flags set, mirroring a flagged build.
test("voice session (flags on): permission, duration limits, cancel", () => {
  const script = `
    const { createVoiceSession } = await import("./src/native/hoopChatVoice.ts");
    let mode = "ok";
    const io = {
      requestPermission: async () => mode !== "denied",
      start: async () => {},
      stop: async () => mode === "long"
        ? { uri: "file:///tmp/v.m4a", mime: "audio/m4a", sizeBytes: 10, durationMs: 300001 }
        : { uri: "file:///tmp/v.m4a", mime: "audio/m4a", sizeBytes: 4096, durationMs: 2500 },
      discard: async () => { globalThis.__discarded = true; },
    };
    const s = createVoiceSession(io);
    await s.startRecording();
    const done = await s.finishRecording();
    if (done.kind !== "voice" || done.durationMs !== 2500) throw Error("bad descriptor");
    mode = "denied";
    await s.startRecording().then(() => { throw Error("denied start allowed"); }, () => {});
    mode = "long";
    await s.startRecording();
    await s.finishRecording().then(() => { throw Error("over-long voice allowed"); }, () => {});
    mode = "ok";
    await s.startRecording();
    await s.cancelRecording();
    if (!globalThis.__discarded) throw Error("cancel did not discard");
    console.log("voice-child-ok");
  `;
  const out = execFileSync(process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", script],
    {
      cwd: new URL("..", import.meta.url).pathname,
      env: {
        ...process.env,
        EXPO_PUBLIC_HOOPCHAT_VOICE_ENABLED: "true",
        EXPO_PUBLIC_HOOPCHAT_ATTACHMENTS_ENABLED: "true",
      },
      encoding: "utf8",
    });
  assert.match(out, /voice-child-ok/);
});
