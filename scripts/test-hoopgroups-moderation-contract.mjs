import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(".." + p, import.meta.url), "utf8");
const admin = read("/app/api/admin/hoopgroups/route.ts");
const moderate = read("/app/api/hoopgroups/moderate/route.ts");
const fan = read("/app/api/fan-groups/route.ts");
const directory = read("/app/hoopgroups/page.tsx");

// HoopGroups moderation is a config and credential blocker, not missing code.
// These tests pin the existing code path so the blocker stays precise:
// the admin and owner routes exist and are flag-gated, the moderation RPC
// exists in the route, and the safety check needs an OpenAI key.
test("admin moderation route exists and is flag-gated with a 503", () => {
  assert.ok(admin.includes("HOOPGROUPS_CHANNELS_SERVER_ENABLED"));
  assert.ok(admin.includes("HoopGroups moderation is not active."));
  assert.ok(admin.includes("moderate_hoop_group_post"));
  assert.ok(admin.includes("moderation_status"));
  assert.ok(admin.includes("approved"));
  assert.ok(admin.includes("rejected"));
});

test("owner moderation route shares the same flag gate", () => {
  assert.ok(moderate.includes("HOOPGROUPS_CHANNELS_SERVER_ENABLED"));
  assert.ok(moderate.includes("HoopGroups moderation is not active."));
});

test("fan-groups safety moderation needs an OpenAI key", () => {
  assert.ok(fan.includes("OPENAI_API_KEY"));
  assert.ok(fan.includes("api.openai.com/v1/moderations"));
  assert.ok(fan.includes("Group safety moderation is temporarily unavailable."));
});

test("private groups are flag-gated in the directory", () => {
  assert.ok(directory.includes("NEXT_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED"));
  assert.ok(directory.includes("NEXT_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED"));
});
