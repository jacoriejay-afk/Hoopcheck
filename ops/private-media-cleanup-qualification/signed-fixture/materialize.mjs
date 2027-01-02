// Offline only. Emits reviewed SQL to stdout. Never connects to a database.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const pins = {
  "permit-review-only.sql": "c67a7ef865c36b3d6793b5ac3110170056f3915bbaf37fdf642e25d3be5ba518",
  "uninstall-review-only.sql": "UNc6dd27bf57d372ab9543cc9bdf5ec2af39348e1df6881ebd1c3b7896929ab097",
};
const fail = () => { throw new Error("Invalid reviewed fixture materialization"); };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const uuidKeys = ["run","fence","owner","peer","session","conversation","dmMessage","dmLink",
  "dmOrphan","group","groupMessage","groupLink","groupOrphan"];
const [mode, file] = process.argv.slice(2);
if (!["install","prepare","uninstall"].includes(mode) || (mode !== "install" && !file) ||
    (mode === "install" && file)) fail();
let binding;
if (file) {
  binding = JSON.parse(await readFile(file,"utf8"));
  if (!binding || Object.keys(binding).length !== 16 ||
    !uuidKeys.every(k=>typeof binding[k]==="string" && uuid.test(binding[k])) ||
    new Set(uuidKeys.map(k=>binding[k])).size !== uuidKeys.length ||
    typeof binding.revision !== "string" || !/^[a-f0-9]{40}$/.test(binding.revision) ||
    typeof binding.githubRun !== "string" || !/^[1-9][0-9]{0,19}$/.test(binding.githubRun) ||
    binding.scope !== "private-media-four-v1") fail();
}
if (mode === "prepare") {
  // All values are constrained to UUIDs, hex, digits or the fixed scope above.
  const json = JSON.stringify(binding);
  process.stdout.write("BEGIN;\nSET LOCAL lock_timeout='3s';\nSET LOCAL statement_timeout='30s';\n"+
    "SELECT hc_fixture_private.prepare('"+json+"'::jsonb);\nCOMMIT;\n");
} else {
  const name = mode === "install" ? "permit-review-only.sql" : "uninstall-review-only.sql";
  let sql = await readFile(new URL(name,import.meta.url),"utf8");
  if (createHash("sha256").update(sql).digest("hex") !== pins[name] || !/ROLLBACK;\s*$/.test(sql)) fail();
  if (mode === "uninstall") {
    sql = sql.replace("SELECT set_config('hc_fixture.run', :'run_id', true) AS ignored \\gset",
      "SELECT set_config('hc_fixture.run', '"+binding.run+"', true) AS ignored;")
      .replace("SELECT set_config('hc_fixture.revision', :'revision', true) AS ignored \\gset",
      "SELECT set_config('hc_fixture.revision', '"+binding.revision+"', true) AS ignored;");
    if (sql.includes("\\gset")) fail();
  }
  process.stdout.write(sql.replace(/ROLLBACK;\s*$/,"COMMIT;\n"));
}
