// Explicit protected recovery only. No qualification or upload is performed.
import { readFile } from "node:fs/promises";
import { createSignedFixture } from "./transport.mjs";
try {
  if (process.argv[2] !== "--approved-test-recovery" || !process.argv[3] || process.argv.length !== 4)
    throw new Error();
  const binding = JSON.parse(await readFile(process.argv[3],"utf8"));
  const fixture = createSignedFixture({ binding,
    projectOrigin: "https://oibsppyngtbfaitlxlvl.supabase.co",
    serviceKey: process.env.HC_EXISTING_TEST_SERVICE_ROLE_KEY });
  await fixture.rollback();
  process.stdout.write("Synthetic fixture retired after independent absence checks.\n");
} catch {
  process.stderr.write("Synthetic fixture recovery held. Preserve the journal for protected review.\n");
  process.exitCode=1;
}
