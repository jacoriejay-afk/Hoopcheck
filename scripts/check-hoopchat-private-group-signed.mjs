// Manually run only against a disposable Supabase fixture. No production credentials.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

const env = process.env;
const ref = env.HOOPCHECK_APPROVED_ISOLATED_GROUP_PROJECT_REF;
const deniedRefs = new Set(["ucbdceaieyenljcwlhnj", "vcprqpjkyubzzcjatdpx"]);
const rpc = (name) => "/rest/v1/rpc/" + name;
const groupRpc = (name) => "hoopchat_private_group_" + name;
const key = env.HOOPCHECK_ISOLATED_PUBLISHABLE_KEY;
const fixtureDomain = /@(?:example\.com|example\.test|[a-z0-9.-]+\.invalid)$/i;
const check = (condition, step) => assert.ok(condition, step);

async function flow() {
  check(/^[a-z]{20}$/.test(ref ?? "") && !deniedRefs.has(ref), "Use an approved disposable project, not production or the existing shared test project");
  check(env.HOOPCHECK_GROUP_TEST_DISPOSABLE_ACK === ref, "Set the disposable acknowledgment to the approved fixture project ref");
  const origin = "https://" + ref + ".supabase.co";
  check(typeof key === "string" && key.startsWith("sb_publishable_"), "Use the isolated publishable key only");

  async function request(path, token, body) {
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(12_000),
      headers: {apikey:key, ...(token ? {authorization:"Bearer " + token} : {}), "content-type":"application/json"},
      ...(body === undefined ? {} : {body:JSON.stringify(body)})
    });
    return {status:response.status, ok:response.ok, data:await response.json().catch(() => null)};
  }
  async function identity(token, label) {
    check(typeof token === "string" && token.split(".").length === 3, label + ": supply a signed test access token");
    const {ok,data} = await request("/auth/v1/user", token);
    check(ok && data?.id && fixtureDomain.test(data.email ?? ""), label + ": Supabase Auth must confirm a reserved-domain fixture user");
    // This is a fixture check after the server verified the token, not local authorization.
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    check(claims.sub === data.id && claims.role === "authenticated", label + ": expected an authenticated user token");
    return {id:data.id, token, aal:claims.aal};
  }
  async function run(step, token, name, body, expect) {
    const {ok,status,data} = await request(rpc(name), token, body);
    if (expect === "denied") return check(!ok && [401,403].includes(status) && data?.code === "42501", step + ": expected a permission denial");
    check(ok && expect(data), step + ": response did not match the fixture contract");
  }

  const [owner, lowMfa, member, outsider] = await Promise.all([
    identity(env.HOOPCHECK_GROUP_TEST_OWNER_AAL2_TOKEN, "Owner"),
    identity(env.HOOPCHECK_GROUP_TEST_OWNER_AAL1_TOKEN, "Owner before MFA"),
    identity(env.HOOPCHECK_GROUP_TEST_MEMBER_TOKEN, "Invitee"),
    identity(env.HOOPCHECK_GROUP_TEST_OUTSIDER_TOKEN, "Outsider"),
  ]);
  check(owner.id === lowMfa.id && owner.aal === "aal2" && lowMfa.aal === "aal1", "Fixture owner needs active ordinary and MFA-confirmed sessions");
  check(new Set([owner.id,member.id,outsider.id]).size === 3, "Use three distinct fixture users");
  const name = "Pro Hooper";
  const group = randomUUID(), old = randomUUID(), recent = randomUUID(), report = randomUUID();
  const eq = value => actual => actual === value;
  const groupArgs = {p_group_id:group};
  const list = "hoopchat_private_groups";
  await run("Anonymous enumeration", null, list, {}, "denied");
  await run("Owner without second factor", lowMfa.token, list, {}, "denied");
  await run("MFA owner can open group list", owner.token, list, {}, d => Array.isArray(d?.groups) && Array.isArray(d?.invitations));
  await run("Owner creates private group", owner.token, groupRpc("create"), {p_name:name,...groupArgs}, eq(group));
  await run("Owner creates pre-join message", owner.token, groupRpc("send"), {...groupArgs,p_message_id:old,p_body:"Pro Hooper"}, eq(true));
  await run("Owner invites accepted contact", owner.token, groupRpc("invite"), {...groupArgs,p_user_id:member.id}, eq(true));
  await run("Uninvited account cannot read", outsider.token, groupRpc("messages"), groupArgs, "denied");
  await run("Invitee cannot read before consenting", member.token, groupRpc("messages"), groupArgs, "denied");
  await run("Invitee sees precise invitation", member.token, list, {}, d => d?.invitations?.some(i=>i.group_id===group));
  await run("Invitee consents", member.token, groupRpc("respond"), {...groupArgs,p_accept:true}, eq(true));
  await run("Invitee cannot read older history", member.token, groupRpc("messages"), groupArgs, d=>Array.isArray(d?.messages)&&d.messages.length===0);
  for (const step of ["Send after joining", "Retry same send without duplicate"]) await run(step, owner.token, groupRpc("send"), {...groupArgs,p_message_id:recent,p_body:"Club Insider"}, eq(true));
  await run("Invitee sees exactly one new message", member.token, groupRpc("messages"), groupArgs, d=>d?.messages?.length===1&&d.messages[0].id===recent);
  const reportArgs = {p_group:group,p_message:recent,p_report:report,p_reason:"Disposable permission check"};
  await run("Outsider cannot report private content", outsider.token, "hoopchat_report_private_group_message", {...reportArgs,p_report:randomUUID()}, "denied");
  for (const step of ["Current member can file a report", "Reporting retry returns the same receipt"]) await run(step, member.token, "hoopchat_report_private_group_message", reportArgs, eq(report));
  await run("Owner removes member", owner.token, groupRpc("manage"), {...groupArgs,p_user_id:member.id,p_action:"remove"}, eq(true));
  await run("Removed member cannot read", member.token, groupRpc("messages"), groupArgs, "denied");
  await run("Removed member cannot send", member.token, groupRpc("send"), {...groupArgs,p_message_id:randomUUID(),p_body:"Pro Hooper"}, "denied");
  await run("Removed member cannot report", member.token, "hoopchat_report_private_group_message", {...reportArgs,p_report:randomUUID()}, "denied");
  console.log("Signed private-group access, reporting, and removal checks passed on the disposable fixture.");
}

try {
  await flow();
} catch (error) {
  // Assertion messages are static, never include a credential, payload, case, identity, or provider response.
  console.error(error?.code === "ERR_ASSERTION" ? error.message : "Signed fixture did not complete. Check test registration and network, then retry on a disposable restore.");
  process.exitCode = 1;
}
