import "./test-signup-membership-offer.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("Team setup and Partners retain their destination for existing website email sign-in",()=>{
  const login=read("app/login/page.tsx");
  assert.match(login,/query\.get\("returnTo"\)/);
  assert.match(login,/const destination = returnTo \|\| "\/dashboard"/);
  for (const [file, path] of [["app/onboarding/teams/page.tsx","/onboarding/teams"],["app/partners/page.tsx","/partners"]]){
    const link=read(file).match(/"(?<href>\/login\?[^"]+)"/)?.groups.href;
    assert.ok(link,file);
    const url=new URL(link,"https://hoopcheck.online");
    assert.equal(url.origin,"https://hoopcheck.online");
    assert.equal(url.searchParams.get("returnTo"),path);
    assert.equal(url.searchParams.has("next"),false);
  }
});
