// Offline only. Emits reviewed SQL to stdout. Never connects to a database.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const pins = {
  "archive-retired-review-only.sql": "2eb2e84185fba31c1befe6c48199872f9cda8f4f72f699f22a3e37e20013e7aa",
  "permit-review-only.sql": "19b74fee4b4cc5ca79f08abbb1dee9c590a2b50efdde6b338faedbc873959fee",
  "uninstall-review-only.sql": "fda98b636e0244ce5d660880989a3852251d9cc3f32f3be55e3973a73d513077",
};
const fail = () => { throw new Error("Invalid reviewed fixture materialization"); };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const uuidKeys = ["run","fence","owner","peer","session","conversation","dmMessage","dmLink",
  "dmOrphan","group","groupMessage","groupLink","groupOrphan"];
const [mode, file, coordinator, ...extra] = process.argv.slice(2);
const operatorModes=["reserve","bind-provision","bind-recovery"];
if (!["install","prepare","uninstall","archive",...operatorModes].includes(mode) || extra.length ||
    (mode !== "install" && !file) || (mode === "install" && file) ||
    (mode.startsWith("bind-") ? !/^[1-9][0-9]{0,19}$/.test(coordinator) : coordinator !== undefined)) fail();
let binding;
if (file) {
  binding = JSON.parse(await readFile(file,"utf8"));
  if (mode === "uninstall" || mode === "archive" || operatorModes.includes(mode)) {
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
  const name = mode === "install" ? "permit-review-only.sql" : mode === "archive" ? "archive-retired-review-only.sql" : "uninstall-review-only.sql";
  let sql = await readFile(new URL(name,import.meta.url),"utf8");
  if (createHash("sha256").update(sql).digest("hex") !== pins[name] || !/ROLLBACK;\s*$/.test(sql)) fail();
  if (mode === "archive") {
    for (const [setting,variable,value] of [
      ["run","run_id",binding.run],["fence","fence",binding.fence],
      ["revision","revision",binding.revision],["github_run","github_run",binding.githubRun],
    ]) {
      const from="SELECT set_config('hc_archive."+setting+"', :'"+variable+"', true) AS ignored \\gset";
      const to="SELECT set_config('hc_archive."+setting+"', '"+value+"', true) AS ignored;";
      if (!sql.includes(from)) fail();
      sql=sql.replace(from,to);
    }
    if (sql.includes("\\gset")) fail();
  }
  if (mode === "uninstall") {
    sql = sql.replace("SELECT set_config('hc_fixture.run', :'run_id', true) AS ignored \\gset",
      "SELECT set_config('hc_fixture.run', '"+binding.run+"', true) AS ignored;")
      .replace("SELECT set_config('hc_fixture.revision', :'revision', true) AS ignored \\gset",
      "SELECT set_config('hc_fixture.revision', '"+binding.revision+"', true) AS ignored;");
    if (sql.includes("\\gset")) fail();
  }
  process.stdout.write(sql.replace(/ROLLBACK;\s*$/,"COMMIT;\n"));
}
