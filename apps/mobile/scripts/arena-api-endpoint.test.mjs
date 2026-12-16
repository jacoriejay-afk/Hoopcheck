import test from "node:test";
import assert from "node:assert/strict";
import { arenaApiEndpoint } from "../src/native/arenaApiEndpoint.ts";

test("all native Arena operations use the configured isolated API origin", () => {
  const saved = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
  try {
    process.env.EXPO_PUBLIC_HOOPCHECK_API_URL = " https://private-preview.example.test ";
    for (const route of [
      "arena-checkin", "arena-club-status", "arena-personal-checkin",
      "arena-personal-privacy", "arena-self-checkin", "arena-self-privacy",
    ]) {
      assert.equal(arenaApiEndpoint(route), "https://private-preview.example.test/api/native2/" + route);
    }
    delete process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
    assert.equal(arenaApiEndpoint("arena-checkin"), "https://hoopcheck.online/api/native2/arena-checkin");
  } finally {
    if (saved === undefined) delete process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
    else process.env.EXPO_PUBLIC_HOOPCHECK_API_URL = saved;
  }
});

test("a malformed Arena origin is rejected instead of falling back to production", () => {
  for (const origin of [
    "http://preview.example.test", "https://preview.example.test:8443", "https://user:pass@preview.example.test",
    "https://preview.example.test/path", "https://preview.example.test/?param=1", "https://preview.example.test/#hash",
  ]) assert.throws(() => arenaApiEndpoint("arena-checkin", origin), /configuration is invalid/);
});
