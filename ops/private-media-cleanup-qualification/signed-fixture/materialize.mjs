// Offline only. Emits reviewed SQL to stdout. Never connects to a database.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const pins = {
  "permit-review-only.sql": "0c5c33037468392c255c629b23f89c96173670db3e2545d1565426fa7b058d5f",
  "uninstall-review-only.sql": "87d3749ce931640d55beaac3cc1c43ac2f40288c066b6a9ca2c0b4583a1f129c",
};
const fail = () => { throw new Error("Invalid reviewed fixture materialization"); };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const uuidKeys = ["run","fence","owner","peer","session","conversation","dmMessage","dmLink",
  "dmOrphan","group","groupMessage","groupLink","groupOrphan"];
const [mode, file, coordinator, ...extra] = process.argv.slice(2);
const operatorModes=["reserve","bind-provision","bind-recovery"];
if (!["install","prepare","uninstall",...operatorModes].includes(mode) || extra.length ||
    (mode !== "install" && !file) || (mode === "install" && file) ||
    (mode.startsWith("bind-") ? !/^[1-9][0-9]{0,19}$/.test(coordinator) : coordinator !== undefined)) fail();
let binding;
if (file) {
  binding = JSON.parse(await readFile(file,"utf8"));
  if (mode === "uninstall" || operatorModes.includes(mode)) {
    if (!binding || Object.keys(binding).length !== 4 || !uuid.test(binding.run) ||
      !uuid.test(binding.fence) || binding.run === binding.fence ||
      !/^[a-f0-9]{40}$/.test(binding.revision) || !/^[1-9][0-9]{0,19}$/.test(binding.githubRun)) fail();
  } else if (!binding || Object.keys(binding).length !== 16 ||
    !uuidKeys.every(k=>typeof binding[k]==="string" && uuid.test(binding[k])) ||
    new Set(uuidKeys.map(k=>binding[k])).size !== uuidKeys.length ||
    typeof binding.revision !== "string" || !/^[a-f0-9]{40}$/.test(binding.revision) ||
    typeof binding.githubRun !== "string" || !/^[1-9][0-9]{0,19}$/.test(binding.githubRun) ||
    binding.scope !== "private-media-four-v1") fail();
}
if (operatorModes.includes(mode)) {
  const {run,fence,revision,githubRun}=binding;
  const guard="DO $guard$ BEGIN IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033' THEN RAISE EXCEPTION 'Exact isolated Test operator required'; END IF; END $guard$;\n";
  const call=mode==="reserve"
    ? `SELECT hc_fixture_private.account_control('reserve','${run}','${fence}','${revision}','${githubRun}');`
    : `SELECT hc_fixture_private.bind_coordinator('${run}','${fence}','${revision}','${githubRun}','${coordinator}','${mode.slice(5)}');`;
  process.stdout.write("BEGIN;\nSET LOCAL lock_timeout='3s';\nSET LOCAL statement_timeout='30s';\n"+guard+call+"\nCOMMIT;\n");
} else if (mode === "prepare") {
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
