// Offline assembly only. Never deploys, installs SQL, or contacts Test.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const pins = Object.freeze({
  "qualification-core.mjs": "54fd8b0228db318daf99384b01137c157dc7eb10",
  "signed-in/handler.mjs": "0058925871e9c8c64255fa427bf6a2deb6d70423",
  "signed-in/edge.ts.template": "a1191d8a734516e6166c38f17f8cdf37b976554e",
  "signed-in/operator-panel.tsx.template": "986fdc22d5e335febfa976cb8e9e0095cdcddd12",
  "signed-in/public-contract.mjs": "df80afebc2fd8bf17b5109653656f3c0515b9834",
  "signed-in/operator-role-review-only.sql": "59f78628b83f1a57b89bbc5aa18d788ea325ced9",
  "signed-in/permit-review-only.sql": "bf07a0c94c3eeb33d7e17e8c61761afaa2db04bd"
});
const base = "ops/account-deletion-ordinary-queue/";
const hash = (algorithm, bytes) => createHash(algorithm).update(bytes).digest("hex");
function git(root, ...args) {
  return execFileSync("git", ["-C", root, ...args], { maxBuffer: 8 * 1024 * 1024 });
}
function validOrigin(value) {
  try {
    const u = new URL(value);
    return u.origin === value && u.protocol === "https:" && /^[a-z0-9-]+\.vercel\.app$/.test(u.hostname);
  } catch { return false; }
}
export function assemble(root, destination, origin) {
  root = realpathSync(resolve(root));
  destination = resolve(realpathSync(dirname(resolve(destination))), basename(resolve(destination)));
  const rel = relative(root, destination);
  if (!rel || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel)))
    throw Error("Output must be outside the checkout");
  if (!validOrigin(origin)) throw Error("An independently reviewed HTTPS Vercel origin is required");
  const sha = git(root, "rev-parse", "--verify", "HEAD^{commit}").toString().trim();
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error("Exact source revision required");
  const source = {};
  for (const [path, expected] of Object.entries(pins)) {
    const bytes = git(root, "show", sha + ":" + base + path);
    const blob = hash("sha1", Buffer.concat([Buffer.from("blob " + bytes.length + "\0"), bytes]));
    if (blob !== expected) throw Error("Reviewed source changed: " + path);
    source[path] = bytes;
  }
  const pin = Buffer.from("export const pins = Object.freeze(" + JSON.stringify({browserOrigin: origin, sourceSha: sha}) + ");\n");
  const files = {
    "web-overlay/app/admin/signed-queue/page.tsx": source["signed-in/operator-panel.tsx.template"],
    "web-overlay/app/admin/signed-queue/public-contract.mjs": source["signed-in/public-contract.mjs"],
    "web-overlay/app/admin/signed-queue/pins.mjs": pin,
    "edge/ordinary-queue-signed-qualification/index.ts": source["signed-in/edge.ts.template"],
    "edge/ordinary-queue-signed-qualification/handler.mjs": source["signed-in/handler.mjs"],
    "edge/ordinary-queue-signed-qualification/public-contract.mjs": source["signed-in/public-contract.mjs"],
    "edge/ordinary-queue-signed-qualification/pins.mjs": pin,
    "edge/qualification-core.mjs": source["qualification-core.mjs"],
    "review/operator-role-review-only.sql": source["signed-in/operator-role-review-only.sql"],
    "review/permit-review-only.sql": source["signed-in/permit-review-only.sql"]
  };
  const manifest = { kind: "offline-review-only", sourceSha: sha, browserOrigin: origin,
    deploymentAuthorized: false, installationAuthorized: false,
    files: Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, hash("sha256", bytes)])) };
  files["manifest.json"] = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
  mkdirSync(destination); // Refuse to overwrite any existing directory.
  try {
    for (const [path, bytes] of Object.entries(files)) {
      const target = resolve(destination, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes, { flag: "wx", mode: 0o600 });
    }
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
  return manifest;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw Error("Usage: node materialize.mjs NEW_OUTPUT_DIRECTORY REVIEWED_ORIGIN");
  assemble(git(process.cwd(), "rev-parse", "--show-toplevel").toString().trim(), process.argv[2], process.argv[3]);
}
