import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "./run-scoped-group-media-cleanup.mjs";
import { createScopedGroupVideoProvider } from "../lib/server/scoped-group-video-worker.mjs";

const mediaId = "11111111-1111-4111-8111-111111111111";
const scope = {
  mediaId, directory: "women", groupId: "22222222-2222-4222-8222-222222222222",
  authorId: "33333333-3333-4333-8333-333333333333", submissionId: "44444444-4444-4444-8444-444444444444",
};
const video = { ...scope, mime: "video/mp4", videoState: "flagged", uploadId: "upload_123", assetId: "asset_123" };
const origin = "https://abcdefghijklmnopqrst.supabase.co";
const env = {
  HOOPCHECK_SCOPED_MEDIA_CLEANUP_ACCEPTED: "true",
  HOOPCHECK_APPROVED_GROUP_MEDIA_CLEANUP_PROJECT_URL: origin,
  HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED: "true",
  HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED: "true",
  HOOPCHECK_SCOPED_VIDEO_WORKER_ENABLED: "true",
  HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED: "true",
  MUX_TOKEN_ID: "fixture", MUX_TOKEN_SECRET: "fixture",
  SUPABASE_URL: origin, SUPABASE_SERVICE_ROLE_KEY: "local-fixture",
};

function fixture(work = video, { remove = true, stale = false, denied = false } = {}) {
  const calls = [];
  let present = true, reads = 0;
  const isVideo = work?.mime === "video/mp4";
  const bucket = isVideo ? "fan-group-scoped-videos" : "fan-group-scoped-media";
  const path = [scope.directory, scope.groupId, scope.authorId, scope.submissionId, mediaId + (isVideo ? ".mp4" : ".png")].join("/");
  const client = {
    async rpc(name, args) {
      assert.equal(args.p_media, mediaId);
      if (name === "fan_group_scoped_media_cleanup_work") return { data: stale && ++reads > 2 ? null : work };
      assert.equal(name, "fan_group_scoped_media_cleanup_confirm");
      assert.deepEqual(args.p_work, work);
      calls.push("confirm");
      return { data: true };
    },
    storage: {
      async getBucket(id) {
        assert.equal(id, bucket);
        return { data: { id, public: false } };
      },
      from(id) {
        assert.equal(id, bucket);
        return {
          async info(name) {
            assert.equal(name, path);
            calls.push("info");
            if (denied) return { error: { status: 403, statusCode: "AccessDenied" } };
            return present ? { data: { name, bucketId: bucket } } : { error: { status: 404, statusCode: "NoSuchKey" } };
          },
          async remove(paths) {
            assert.deepEqual(paths, [path]);
            calls.push("remove");
            present = !remove;
            return { data: [] };
          },
        };
      },
    },
  };
  return { calls, input: { env, mediaId, createClient: () => client, provider: { async remove(...args) {
    assert.deepEqual(args, [mediaId, "upload_123", "asset_123"]);
    calls.push("mux");
    return true;
  } } } };
}

test("group cleanup respects gates and never acknowledges an absent or ambiguous queue ticket", async () => {
  const f = fixture();
  assert.equal(await run({ ...f.input, env: {} }), "held");
  await assert.rejects(run({ ...f.input, env: { ...env, SUPABASE_URL: "https://another.example" } }));
  assert.equal(await run(fixture(null).input), "held");
  const ambiguous = fixture({ ...video, videoState: "creating", uploadId: null, assetId: null });
  assert.equal(await run(ambiguous.input), "provider_reconciliation_required");
  assert.deepEqual(ambiguous.calls, ["info","remove","info"]);
  assert.deepEqual(f.calls, []);
});

test("cleanup verifies exact absence, confirms media after Mux, and safely rechecks a lost receipt", async () => {
  const f = fixture();
  assert.equal(await run(f.input), "confirmed");
  assert.equal(await run(f.input), "confirmed");
  assert.deepEqual(f.calls, ["info","remove","info","mux","confirm","info","info","mux","confirm"]);
  const photo = fixture({ ...video, mime: "image/png", videoState: null, uploadId: null, assetId: null });
  assert.equal(await run(photo.input), "confirmed");
  assert.deepEqual(photo.calls, ["info","remove","info","confirm"]);
});

test("cleanup stops at an outdated proof, wrong object or unverified absence", async () => {
  for (const options of [{ stale: true }, { remove: false }, { denied: true }]) {
    const f = fixture(video, options);
    await assert.rejects(run(f.input));
    assert.ok(!f.calls.includes("mux") && !f.calls.includes("confirm"));
  }
});

test("Mux removes only a proven asset and accepts the verified absence on a retry", async () => {
  const calls = [];
  let deleted = false, sameAsset = false;
  const mux = createScopedGroupVideoProvider({ env, fetcher: async (url, init) => {
    calls.push([new URL(url).pathname, init.method]);
    if (url.endsWith("/uploads/upload_123")) return Response.json({ data: {
      id: "upload_123", status: "asset_created", asset_id: "asset_123",
      new_asset_settings: { passthrough: `hc-group-video:${mediaId}`, playback_policies: ["signed"] },
    } });
    assert.ok(url.endsWith("/assets/asset_123"));
    if (init.method === "DELETE") { deleted = true; return new Response(null, { status: 204 }); }
    if (deleted) return new Response(null, { status: 404 });
    return Response.json({ data: { id: "asset_123", passthrough: `hc-group-video:${sameAsset ? mediaId : scope.submissionId}` } });
  } });
  await assert.rejects(mux.remove(mediaId, "upload_123", null));
  assert.ok(calls.every(([, method]) => method === "GET"));
  sameAsset = true;
  assert.equal(await mux.remove(mediaId, "upload_123", null), true);
  assert.equal(await mux.remove(mediaId, "upload_123", "asset_123"), true);
  assert.equal(calls.filter(([, method]) => method === "DELETE").length, 1);
});

test("both composers use their platform's gated public configuration", () => {
  const web = readFileSync(new URL("../components/ScopedFanGroupVideoComposer.tsx", import.meta.url), "utf8");
  const native = readFileSync(new URL("../apps/mobile/components/ScopedFanGroupVideoComposer.tsx", import.meta.url), "utf8");
  assert.match(web, /process\.env\.NEXT_PUBLIC_FAN_GROUP_SCOPED_VIDEO_ACCEPTED === "true"/);
  assert.match(native, /process\.env\.EXPO_PUBLIC_FAN_GROUP_SCOPED_VIDEO_ACCEPTED === "true"/);
  for (const source of [web, native]) {
    assert.match(source, /await awaitAbortable\(\(\) => discardScopedGroupVideo\(/);
    assert.match(source, /setTimeout\(\(\) => controller\.abort\(\), 12000\)/);
  }
});
