import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canOpenVerification, verificationWebsite, checkVerificationStatus, parseVerificationStatus, verificationStatusEndpoint } from "../src/native/verificationEntry.ts";
test("verification entry accepts only existing eligible roles and fixed HTTPS destination", () => {
  assert.equal(canOpenVerification("player"), true);
  assert.equal(canOpenVerification("coach"), true);
  for (const role of [null, undefined, "fan", "agent", "manager", "admin", "PLAYER", {}]) assert.equal(canOpenVerification(role), false);
  assert.equal(verificationWebsite, "https://hoopcheck.online/verification");
  const url = new URL(verificationWebsite);
  assert.equal(url.search, ""); assert.equal(url.hash, "");
});
test("native verification opens existing browser workflow without forwarding secrets or approving badges", () => {
  const screen = readFileSync(new URL("../app/account/verification.tsx", import.meta.url), "utf8");
  assert.match(screen, /const origin=process\.env\.EXPO_PUBLIC_HOOPCHECK_API_URL/);
  assert.match(screen, /prepareSessionBoundIdentity\(supabase, owner, controller\.signal/);
  assert.match(screen, /canOpenVerification\(account\.user\.accountType\)/);
  const browser = screen.slice(screen.indexOf("async function verifyInApp()"), screen.lastIndexOf("useEffect(() => { if (active"));
  assert.doesNotMatch(browser, /access_token|client_secret|\.from\(|\.rpc\(|fetch\(/);
  assert.match(screen, /checkSessionBoundVerification\(supabase, owner, controller\.signal, \(token, signal\) => checkVerificationStatus\(token, signal, firstPartyJsonFetch, origin\)\)/);
  assert.doesNotMatch(screen, /client_secret|\.from\(|\.rpc\(|fetch\(/);
  const profile = readFileSync(new URL("../app/players/[id].tsx", import.meta.url), "utf8");
  assert.match(profile, /player\.id === viewerId && accountType === "player" && account\?\.user\.id === viewerId/);
  const account = readFileSync(new URL("../app/account.tsx", import.meta.url), "utf8");
  assert.match(account, /title="Verification Center"/);
});

test("status check is explicit GET on fixed HTTPS endpoint; no new verification session", async () => {
  const controller = new AbortController();
  let calls = 0;
  const result = await checkVerificationStatus("fixture-token", controller.signal, async (url, options) => {
    calls++;
    assert.equal(url, verificationStatusEndpoint);
    assert.equal(url, "https://hoopcheck.online/api/verification/identity");
    assert.equal(options.method, "GET"); assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.equal(options.headers.Authorization, "Bearer fixture-token");
    assert.equal(options.signal, controller.signal);
    assert.equal(options.body, undefined);
    return {ok:true,redirected:false,url:verificationStatusEndpoint,json:async()=>({status:"processing",verified:false})};
  });
  assert.equal(result,"processing"); assert.equal(calls,1);
});
test("identity status rejects unrecognized, inconsistent and unsuccessful replies", async () => {
  for (const v of [null, {}, {status:"verified",verified:false}, {status:"processing",verified:true}, {status:"constructor",verified:false}, {status:"verified"}]) assert.throws(()=>parseVerificationStatus(v));
  assert.equal(parseVerificationStatus({status:"verified",verified:true}),"verified");
  for (const status of [401,403,503]) await assert.rejects(checkVerificationStatus("fixture",new AbortController().signal,async()=>new Response("{}",{status})));
  const ctrl=new AbortController();ctrl.abort();
  await assert.rejects(checkVerificationStatus("fixture",ctrl.signal,async()=>{throw Error("unexpected request")}));
});
test("late status replies cannot be accepted after cancellation", async () => {
  const ctrl=new AbortController();
  await assert.rejects(checkVerificationStatus("fixture",ctrl.signal,async()=>{ctrl.abort();return new Response(JSON.stringify({status:"verified",verified:true}));}));
});

test("identity status fences session-bound results and cancels obsolete requests", () => {
  const screen = readFileSync(new URL("../app/account/verification.tsx", import.meta.url), "utf8");
  assert.match(screen, /scope\.current !== current \|\| controller\.signal\.aborted \|\| pendingCheck\.current !== controller/);
  assert.match(screen, /onAuthStateChange\(\(event, session\)/);
  assert.match(screen, /event !== "TOKEN_REFRESHED".*event !== "SIGNED_OUT"/);
  assert.match(screen, /scope\.current\+\+;\s*pendingCheck\.current\?\.abort\(\);\s*pendingCheck\.current = null;\s*setStatus\(null\)/);
});

test("verification status rejects redirected or wrong-origin successful responses", async()=>{
 const signal=new AbortController().signal;
 const valid={ok:true,redirected:false,url:verificationStatusEndpoint,json:async()=>({status:"verified",verified:true})};
 for(const response of [{...valid,redirected:true},{...valid,url:"https://other.example/api/verification/identity"},{...valid,url:""}]) await assert.rejects(checkVerificationStatus("fixture",signal,async()=>response));
 let calls=0;
 for(const token of ["bad token","x".repeat(16385)]) await assert.rejects(checkVerificationStatus(token,signal,async()=>{calls++;return valid;}));
 assert.equal(calls,0);
});

test("Account exposes existing basketball destinations without bypassing activation gates", () => {
  const account = readFileSync(new URL("../app/account.tsx", import.meta.url), "utf8");
  assert.equal((account.match(/title="Verification Center"/g) ?? []).length, 1);
  assert.match(account, /\(account\.user\.accountType === "player" \|\| account\.user\.accountType === "coach"\) \? <AccountRow[^\n]*title="Verification Center"[^\n]*router\.push\("\/account\/verification"\)/);
  assert.match(account, /title="HoopGroups"[^\n]*EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED[^\n]*router\.push\("\/hoopgroups"\)/);
  assert.match(account, /NATIVE2_ENABLED\.travelMode \? <AccountRow[^\n]*router\.push\("\/account\/travel-mode"\)/);
  // Defect 16 one-door rule: the Profile HoopCam row is removed by design —
  // the dock centre button is the HoopCam door, so the gated row must NOT
  // exist on the Account screen.
  assert.doesNotMatch(account, /privateCaptureAllowed\("highlight",accountType,Platform\.OS,nativeCameraEnabled,undefined,account\?\.hasPaidMembership===true\) && highlightRendererAvailable\(\) \? <AccountRow[^\n]*pathname:"\/account\/highlight-camera",params:\{capture:"1"\}/);
  assert.match(account, /testID="account-open-settings"[^\n]*router\.push\("\/settings"\)/);
  assert.equal((account.match(/router\.push\("\/settings"\)/g) ?? []).length, 1);
});

test("browser verification recovers from network errors and never displays a different account's response",()=>{
 const page=readFileSync(new URL("../../../app/verification/page.tsx",import.meta.url),"utf8");
 assert.match(page,/finally\{\s*if\(active\)setLoading\(false\)/);
 assert.match(page,/if\(loadError\)return[\s\S]*Retry verification/);
 assert.match(page,/const identityController=new AbortController\(\)/);
 assert.match(page,/const cancelIdentity=\(\)=>identityController\.abort\(\)/);
 assert.match(page,/setTimeout\(cancelIdentity,15000\)/);
 assert.match(page,/signal:identityController\.signal,redirect:"error"/);
 assert.match(page,/controller\.signal\.addEventListener\("abort",cancelIdentity,\{once:true\}\)/);
 assert.match(page,/finally\{clearTimeout\(identityDeadline\);controller\.signal\.removeEventListener\("abort",cancelIdentity\);\}/);
 assert.match(page,/player_verification_requests"\)\.select\("status"\)[^\n]*\.abortSignal\(controller\.signal\)/);
 assert.match(page,/after\?\.user\.id!==user\.id\|\|after\.access_token!==token/);
 assert.match(page,/session\.user\.id!==loadedOwner/);
 assert.match(page,/beforeSubmit\?\.user\.id!==loadedOwner\|\|beforeSubmit\.access_token!==token/);
 assert.match(page,/\.setHeader\("Authorization","Bearer "\+token\)/);
 assert.match(page,/const sameSession=async\(\)=>\{[\s\S]*?current\.data\.session\?\.user\.id===user\.id&&current\.data\.session\.access_token===token/);
 assert.match(page,/if\(!await sameSession\(\)\)\{setLoadError\("Account changed\. Reload verification before retrying\."\);return;\}/);
 assert.match(page,/const saved=await readStatus\(\);\s*if\(saved\.error\|\|!await sameSession\(\)\)/);
 assert.match(page,/if\(saved\.data\?\.status==="pending"\|\|saved\.data\?\.status==="approved"\)/);
 assert.match(page,/if\(identityLock\.current\|\|submitLock\.current\)return;/);
 assert.match(page,/if\(submitLock\.current\|\|identityLock\.current\|\|status==="pending"\|\|status==="approved"\)return;/);
 assert.match(page,/finally\{identityLock\.current=false;setIdentityLoading\(false\);\}/);
 assert.match(page,/finally\{submitLock\.current=false;setSubmitting\(false\);\}/);
 assert.match(page,/aria-expanded=\{formOpen\}/);
 assert.match(page,/style=\{\{display:formOpen\?"grid":"none",gap:12\}\}/);
 assert.match(page,/<\/form>\}\s*<\/section>[\s\S]*?\{message&&<p role="status">/);
});

test("independent verification browser returns to verification after sign-in",()=>{
 const page=readFileSync(new URL("../../../app/verification/page.tsx",import.meta.url),"utf8");
 assert.match(page,/if\(!initialSession\)\{[\s\S]*?window\.location\.href="\/login\?returnTo=%2Fverification";return;/);
 assert.match(page,/new URLSearchParams\(window.location.search\).get\("identity"\)==="complete"\)\{setReturnedWithoutSession\(true\);return;/);
 assert.match(page,/Returning does not confirm verification/);
 assert.match(page,/supabase\.auth\.getUser\(initialSession\.access_token\)/);
 assert.match(page,/user\.id!==initialSession\.user\.id/);
 assert.match(page,/session\.access_token!==initialSession\.access_token/);
 assert.doesNotMatch(page,/window\.location\.href="\/login";/);
});

test("team review receipts are bound to the current account, team and auth generation",()=>{
 const screen=readFileSync(new URL("../app/teams/[id].tsx",import.meta.url),"utf8");
 assert.match(screen,/JSON\.stringify\(\[owner, account\?\.tier, account\?\.user\.accountType, id, revision, refreshId, authRevision, tab\]\)/);
 assert.match(screen,/!offline && focused && owner && receipt\?\.scope === reviewScope/);
 assert.match(screen,/authGeneration\.current\+\+;\s*setReceipt\(null\)/);
 assert.match(screen,/\.setHeader\("Authorization","Bearer "\+token\)\.abortSignal\(controller\.signal\)/);
 assert.match(screen,/after\.data\.session\.access_token!==token\|\|!current\(\)/);
 assert.match(screen,/reviewsError \? <Text accessibilityRole="alert"/);
 assert.match(screen,/if \(!id \|\| !owner \|\| offline \|\| !focused \|\| tab !== "Reviews"\) return;/);
 assert.match(screen,/currentReceipt && currentReceipt\.canWrite \?/);
 assert.match(screen,/controller\.abort\(\);clearTimeout\(deadline\)/);
});


test("identity status settles if fetch or JSON ignores abort", {timeout: 2000}, async () => {
 for (const stage of ["fetch", "json"]) {
  const ctrl = new AbortController();
  let entered, release, parsed = 0;
  const started = new Promise(resolve => {entered = resolve;});
  const stall = () => {entered();return new Promise(resolve => {release = resolve;});};
  const response = {ok:true,redirected:false,url:verificationStatusEndpoint,json:()=>{parsed++;return stage==="json"?stall():Promise.resolve({status:'verified',verified:true});}};
  const fetcher = async () => stage==="fetch"?stall():response;
  const result = checkVerificationStatus('fixture-token',ctrl.signal,fetcher);
  await started;ctrl.abort();
  await assert.rejects(result, /canceled/);
  release(stage==="fetch"?response:{status:'verified',verified:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(parsed,stage==="fetch"?0:1);
 }
});

test("verification requests a same-origin app ticket and accepts only the exact Stripe hosted origin", async () => {
 const { requestHostedIdentityTicket } = await import("../src/native/verificationEntry.ts");
 const signal = new AbortController().signal;
 const body = {status:"requires_input",url:"https://verify.stripe.com/v/opaque-fixture"};
 const ticket = await requestHostedIdentityTicket("fixture",signal,async (url,options)=>{
  assert.equal(url,verificationStatusEndpoint);
  assert.equal(options.method,"POST");
  assert.equal(options.headers["X-HoopCheck-Identity-Flow"],"app-hosted");
  assert.equal(options.headers.Authorization,"Bearer fixture");
  assert.equal(options.redirect,"error");
  assert.equal(options.cache,"no-store");
  assert.equal(options.body,undefined);
  return {ok:true,redirected:false,url,json:async()=>body};
 },"https://hoopcheck.online");
 assert.deepEqual(ticket,body);
 for(const reply of [
  {...body,url:"https://verify.stripe.com.evil.invalid/v/fixture"},
  {...body,url:"https://verify.stripe.com@evil.invalid/v/fixture"},
  {...body,url:"https://verify.stripe.com:8443/v/fixture"},
  {...body,url:"https://verify.stripe.com/"},
  {...body,url:"http://verify.stripe.com/v/fixture"},
  {...body,client_secret:"never accepted"},
  {status:"processing",url:body.url},
 ]) await assert.rejects(requestHostedIdentityTicket("fixture",signal,async()=>({ok:true,redirected:false,url:verificationStatusEndpoint,json:async()=>reply}),"https://hoopcheck.online"));
 for(const response of [{redirected:true,url:verificationStatusEndpoint},{redirected:false,url:"https://wrong.invalid"}]){
  await assert.rejects(requestHostedIdentityTicket("fixture",signal,async()=>({...response,ok:true,json:async()=>body}),"https://hoopcheck.online"));
 }
});

test("app-hosted verification checks account continuity, reads status on return, and never approves from browser results", () => {
 const screen=readFileSync(new URL("../app/account/verification.tsx",import.meta.url),"utf8");
 const session=readFileSync(new URL("../src/native/verificationSession.ts",import.meta.url),"utf8").split("export async function prepareSessionBoundIdentity")[1];
 assert.match(screen,/EXPO_PUBLIC_HOOPCHECK_HOSTED_IDENTITY_ENABLED === "true"/);
 assert.match(screen,/prepareSessionBoundIdentity[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?openBrowserAsync\(ticket.url\)/);
 assert.match(screen,/AppState.addEventListener\("change"/);
 assert.match(screen,/pendingBrowser.current/);
 assert.match(screen,/void refreshStatus\(\)/);
 assert.match(session,/sameVerifiedSession\(before, after\)/);
 assert.doesNotMatch(session,/for\s*\(/);
 const launch=screen.slice(screen.indexOf("async function verifyInApp()"),screen.indexOf("useEffect(() => { if (active && !locked.current)"));
 assert.doesNotMatch(launch,/setStatus|console\.|AsyncStorage|Authorization/);
 const pkg=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
 assert.equal(pkg.dependencies["@stripe/stripe-identity-react-native"],undefined);
 assert.ok(pkg.dependencies["expo-web-browser"]);
});

test("native Verification Center stays in app when unavailable and opens only a signed Stripe ticket",()=>{
 const screen=readFileSync(new URL("../app/account/verification.tsx",import.meta.url),"utf8");
 assert.match(screen,/Platform\.OS !== "web" && process\.env\.EXPO_PUBLIC_HOOPCHECK_HOSTED_IDENTITY_ENABLED === "true"/);
 assert.match(screen,/const professionalInApp = professionalVerificationEnabled && Platform\.OS !== "web"/);
 assert.match(screen,/<NativeProfessionalVerification/);
 assert.match(screen,/Check identity verification status/);
 assert.match(screen,/hostedIdentityStartMessage\(failure\)/);
 assert.match(screen,/router\.push\("\/account\/support"\)/);
 assert.doesNotMatch(screen,/website|Linking\.openURL|verificationTarget|function openVerification/i);
 assert.equal((screen.match(/WebBrowser\.openBrowserAsync\(/g)??[]).length,1);
 assert.match(screen,/WebBrowser\.openBrowserAsync\(ticket\.url\)/);
});

test("start failure stays inside Verification Center and does not expose response data",async()=>{
 const {requestHostedIdentityTicket,hostedIdentityStartMessage}=await import("../src/native/verificationEntry.ts");
 const signal=new AbortController().signal;
 const statuses={401:/Sign in again in the app/,403:/could not be confirmed/,409:/Check your status here/,503:/temporarily unavailable in the app/};
 for(const [key,message] of Object.entries(statuses)){
  await assert.rejects(requestHostedIdentityTicket("fixture",signal,async()=>({ok:false,redirected:false,url:verificationStatusEndpoint,status:Number(key),json:()=>assert.fail("Do not read provider error body")}),"https://hoopcheck.online"),
   error=>message.test(hostedIdentityStartMessage(error)));
 }
 await assert.rejects(requestHostedIdentityTicket("fixture",signal,async()=>({ok:false,redirected:true,url:verificationStatusEndpoint,status:403,json:()=>assert.fail("Do not read redirected response")}),"https://hoopcheck.online"),
  error=>!/could not be confirmed/i.test(hostedIdentityStartMessage(error)));
});
