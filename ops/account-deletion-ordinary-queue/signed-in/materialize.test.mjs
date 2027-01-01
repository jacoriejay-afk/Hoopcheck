import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { assemble } from "./materialize.mjs";
test("offline assembly preserves reviewed bytes and refuses unsafe destinations", () => {
  const temp = mkdtempSync(join(tmpdir(), "hc-signed-queue-"));
  const root = process.cwd(), out = join(temp, "overlay");
  try {
    assert.throws(() => assemble(root, out, "https://hoopcheck.online"));
    assert.throws(() => assemble(root, join(root, "app", "signed-queue"), "https://hoopcheck-synthetic-check.vercel.app"));
    const manifest = assemble(root, out, "https://hoopcheck-synthetic-check.vercel.app");
    assert.equal(manifest.deploymentAuthorized, false);
    assert.equal(manifest.installationAuthorized, false);
    assert.match(manifest.sourceSha, /^[a-f0-9]{40}$/);
    for (const [path, digest] of Object.entries(manifest.files)) {
      assert.equal(createHash("sha256").update(readFileSync(join(out, path))).digest("hex"), digest);
    }
    assert.match(readFileSync(join(out, "edge/ordinary-queue-signed-qualification/pins.mjs"), "utf8"), new RegExp(manifest.sourceSha));
    assert.throws(() => assemble(root, out, manifest.browserOrigin));
    assert.throws(() => assemble(root, resolve(root, "../unused"), "http://example.vercel.app"));
  } finally { rmSync(temp, {recursive: true, force: true}); }
});
