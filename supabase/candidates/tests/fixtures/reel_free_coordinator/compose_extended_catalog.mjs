// Source-only composer, never connects to a DB or provider. The output is
// still the original rollback-only private coordinator, with an extra exact
// production dependency check before every existing catalog_ok() decision.
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
const digest=s=>createHash("sha256").update(s).digest("hex");
const BASE="f62019454289390e83b9150c2452d07500fd361a813189f9675d83fe0dd5aaf2";
const GUARD="df5e5bd8ecdaed11a3963529ddb59190d90637048cacd88894d12226ecfe0850";
const anchor="CREATE FUNCTION hoopcheck_mux_free_private.catalog_ok() RETURNS boolean\nLANGUAGE sql STABLE SET search_path='' AS $f$\n SELECT\n";
export function composeExtendedCatalog(base,guard){
 if(typeof base!=="string"||typeof guard!=="string"||digest(base)!==BASE||digest(guard)!==GUARD||
  !/ROLLBACK;\s*$/.test(base)||base.split(anchor).length!==2)throw Error("Unreviewed Reel coordinator source");
 return base.replace(anchor,()=>guard.trimEnd()+"\n\n"+anchor+" hoopcheck_mux_free_private.extended_catalog_ok() AND\n");
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [base,guard]=await Promise.all([readFile(new URL("./coordinator.sql",import.meta.url),"utf8"),readFile(new URL("./extended_catalog_guard.sql",import.meta.url),"utf8")]);
 process.stdout.write(composeExtendedCatalog(base,guard));
}
