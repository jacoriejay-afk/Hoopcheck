import {createHash, randomBytes} from "node:crypto";
import {createConnection} from "node:net";
import {readFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {createClient} from "@supabase/supabase-js";

const REPOSITORY = "jacoriejay-afk/Hoopcheck";
const REPOSITORY_ID = "1398296057";
const OWNER_ID = "336123767";
const PROJECT_REF = "oibsppyngtbfaitlxlvl";
const PROJECT_URL = `https://${PROJECT_REF}.supabase.co`;
const EXPECTED_HEAD = "test/hoopchat-private-group-http-once-20270101";
const MANUAL_LABEL = "bug";
const BUCKET = "hoopchat-group-private";
const FIXTURE_MIME = "image/jpeg";
const FIXTURE_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0xff, 0xd9]);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const runId = process.env.GITHUB_RUN_ID ?? "";
const attempt = process.env.GITHUB_RUN_ATTEMPT ?? "";
const eventPath = process.env.GITHUB_EVENT_PATH ?? "";
let failureStage = "invocation guard";

function requireValue(condition) {
  if (!condition) throw new Error("Qualification guard failed.");
}

function deterministicUuid(suffix) {
  const hex = [...createHash("sha256").update(`${REPOSITORY}:${runId}:${suffix}`).digest("hex").slice(0, 32)];
  hex[12] = "4";
  hex[16] = ((Number.parseInt(hex[16], 16) & 3) | 8).toString(16);
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function jwtPayload(token) {
  const parts = token.split(".");
  requireValue(parts.length === 3);
  const decode = (part) => {
    const raw = Buffer.from(part, "base64url");
    requireValue(raw.toString("base64url") === part);
    return JSON.parse(raw.toString("utf8"));
  };
  return {header: decode(parts[0]), claims: decode(parts[1])};
}

function validateInvocation(serviceKey) {
  requireValue(process.env.GITHUB_ACTIONS === "true");
  requireValue(process.env.RUNNER_ENVIRONMENT === "github-hosted");
  requireValue(process.env.RUNNER_OS === "Linux");
  requireValue(process.env.GITHUB_REPOSITORY === REPOSITORY);
  requireValue(process.env.GITHUB_REPOSITORY_ID === REPOSITORY_ID);
  requireValue(process.env.GITHUB_ACTOR_ID === OWNER_ID);
  requireValue(process.env.GITHUB_EVENT_NAME === "pull_request");
  requireValue(attempt === "1" && /^[0-9]{1,24}$/.test(runId));
  requireValue(process.env.HOOPCHAT_GROUP_MEDIA_EXPECTED_PROJECT_REF === PROJECT_REF);
  requireValue(process.env.NEXT_PUBLIC_SUPABASE_URL === PROJECT_URL);
  requireValue(typeof process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY === "string" && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.length > 16);
  const refMatch = /^refs\/pull\/([1-9][0-9]*)\/merge$/.exec(process.env.GITHUB_REF ?? "");
  requireValue(refMatch);
  const event = JSON.parse(readFileSync(eventPath, "utf8"));
  requireValue(event.action === "labeled");
  requireValue(event.label?.name === MANUAL_LABEL);
  requireValue(event.repository?.full_name === REPOSITORY);
  requireValue(event.pull_request?.base?.ref === "main");
  requireValue(event.pull_request?.base?.repo?.full_name === REPOSITORY);
  requireValue(event.pull_request?.head?.ref === EXPECTED_HEAD);
  requireValue(event.pull_request?.head?.repo?.full_name === REPOSITORY);
  requireValue(String(event.pull_request?.number) === refMatch[1]);
  requireValue(/^[0-9a-f]{40}$/i.test(event.pull_request?.head?.sha ?? ""));
  requireValue(serviceKey.length > 100);
  const {header, claims} = jwtPayload(serviceKey);
  requireValue(header.alg === "HS256");
  requireValue(claims.iss === "supabase" && claims.role === "service_role" && claims.ref === PROJECT_REF);
  requireValue(Number.isSafeInteger(claims.exp) && claims.exp * 1000 > Date.now());
  return event;
}

function authClient(url, key) {
  return createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}});
}

async function createFixtureUser(admin, publishableKey, runId, role, createdUsers) {
  const email = `hc-media-route-${runId}-${role}@example.invalid`;
  const password = randomBytes(32).toString("base64url");
  const created = await admin.auth.admin.createUser({email, password, email_confirm: true});
  const userId = created.data.user?.id ?? "";
  if (UUID.test(userId)) createdUsers.push(userId);
  requireValue(!created.error && UUID.test(userId));
  try {
    const username = `hc${userId.replaceAll("-", "").slice(0, 20)}`;
    const profile = await admin.from("profiles").upsert({
      id: userId,
      username,
      display_name: `Route test ${role}`,
      is_adult: true,
      moderation_status: "normal",
      account_type: "fan",
      profile_visibility: "private",
    }, {onConflict: "id"});
    requireValue(!profile.error);
    const client = authClient(PROJECT_URL, publishableKey);
    const signedIn = await client.auth.signInWithPassword({email, password});
    requireValue(!signedIn.error && signedIn.data.session?.user.id === userId && Boolean(signedIn.data.session.access_token));
    const verified = await client.auth.getUser(signedIn.data.session.access_token);
    requireValue(!verified.error && verified.data.user?.id === userId && Boolean(verified.data.user.email_confirmed_at) && !verified.data.user.is_anonymous);
    return {id: userId, client, token: signedIn.data.session.access_token};
  } catch {
    throw new Error("Synthetic account setup failed.");
  }
}

async function waitForLocalServer(server, port) {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("Local route server exited before readiness.");
    const connected = await new Promise((resolve) => {
      const socket = createConnection({host: "127.0.0.1", port});
      socket.setTimeout(1500);
      socket.once("connect", () => { socket.destroy(); resolve(true); });
      socket.once("error", () => resolve(false));
      socket.once("timeout", () => { socket.destroy(); resolve(false); });
    });
    if (connected) { ready = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  requireValue(ready);
}

async function stopServer(server) {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  const stopped = await Promise.race([exited.then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 5000))]);
  if (!stopped && server.exitCode === null) {
    server.kill("SIGKILL");
    await exited;
  }
}

async function main() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const event = validateInvocation(serviceKey);
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const admin = authClient(PROJECT_URL, serviceKey);
  const groupId = deterministicUuid("group");
  const messageId = deterministicUuid("message");
  const mediaId = deterministicUuid("media");
  const groupName = `Route qualification ${runId}`;
  const createdUsers = [];
  let storagePath = null;
  failureStage = "Test-only staged-schema preflight";
  let ready = false;
  for (let poll = 0; poll < 300; poll++) {
    const readiness = await admin.rpc("hoopchat_test_private_group_route_ready", {p_run_id: runId});
    if (!readiness.error && readiness.data === true) {
      ready = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  requireValue(ready);
  let server = null;
  let qualificationPassed = false;
  let cleanupPassed = true;
  const port = 43172;
  const endpoint = `http://127.0.0.1:${port}/api/hoopchat/private-group-media`;

  try {
    failureStage = "synthetic participant setup";
    const owner = await createFixtureUser(admin, publishableKey, runId, "owner", createdUsers);
    const outsider = await createFixtureUser(admin, publishableKey, runId, "outsider", createdUsers);

    failureStage = "private group fixture setup";
    const group = await owner.client.rpc("hoopchat_private_group_create", {p_name: groupName, p_group_id: groupId});
    requireValue(!group.error && group.data === groupId);
    const message = await owner.client.rpc("hoopchat_private_group_send", {
      p_group_id: groupId,
      p_message_id: messageId,
      p_body: "Temporary signed-route qualification fixture",
      p_reply_to_id: null,
    });
    requireValue(!message.error && message.data === true);

    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
      cwd: process.cwd(),
      env: {...process.env, HOOPCHAT_PRIVATE_GROUP_MEDIA_ENABLED: "true", NEXT_TELEMETRY_DISABLED: "1"},
      stdio: "ignore",
    });
    await waitForLocalServer(server, port);

    const uploadUrl = new URL(endpoint);
    uploadUrl.searchParams.set("group", groupId);
    uploadUrl.searchParams.set("message", messageId);
    uploadUrl.searchParams.set("id", mediaId);
    storagePath = `${owner.id}/${mediaId}.jpg`;
    failureStage = "signed HTTP upload";
    const upload = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${owner.token}`,
        "Content-Type": FIXTURE_MIME,
        "X-HoopCheck-Media-Bytes": String(FIXTURE_BYTES.byteLength),
      },
      body: FIXTURE_BYTES,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    requireValue(upload.status === 201);
    const uploaded = await upload.json();
    requireValue(uploaded.id === mediaId && uploaded.group === groupId && uploaded.message === messageId && uploaded.state === "available");

    const readUrl = new URL(endpoint);
    readUrl.searchParams.set("group", groupId);
    readUrl.searchParams.set("id", mediaId);
    failureStage = "owner signed playback";
    const ownerRead = await fetch(readUrl, {
      headers: {Authorization: `Bearer ${owner.token}`},
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    requireValue(ownerRead.status === 200 && ownerRead.headers.get("cache-control") === "private, no-store, max-age=0");
    const readback = Buffer.from(await ownerRead.arrayBuffer());
    requireValue(readback.equals(FIXTURE_BYTES));

    failureStage = "anonymous denial";
    const anonymousRead = await fetch(readUrl, {cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000)});
    requireValue(anonymousRead.status === 401);
    failureStage = "outsider denial";
    const outsiderRead = await fetch(readUrl, {
      headers: {Authorization: `Bearer ${outsider.token}`},
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    requireValue(outsiderRead.status === 404);
    qualificationPassed = true;
  } finally {
    failureStage = "exact fixture cleanup";
    try {
      if (server) await stopServer(server);
    } catch {
      cleanupPassed = false;
    }
    if (storagePath) {
      try {
        const removed = await admin.storage.from(BUCKET).remove([storagePath]);
        if (removed.error) cleanupPassed = false;
        const listed = await admin.storage.from(BUCKET).list(storagePath.split("/")[0], {
          limit: 100,
          search: mediaId,
        });
        if (listed.error || listed.data?.some((entry) => entry.name === `${mediaId}.jpg`)) cleanupPassed = false;
      } catch {
        cleanupPassed = false;
      }
    }
    if (cleanupPassed) {
      try {
        const removedFixture = await admin.rpc("hoopchat_test_private_group_route_cleanup", {
          p_run_id: runId,
          p_group_id: groupId,
          p_message_id: messageId,
          p_media_id: mediaId,
        });
        if (removedFixture.error || removedFixture.data !== true) cleanupPassed = false;
      } catch {
        cleanupPassed = false;
      }
    }
    if (cleanupPassed && createdUsers.length) {
      try {
        const removedProfiles = await admin.from("profiles").delete().in("id", createdUsers);
        if (removedProfiles.error) cleanupPassed = false;
      } catch {
        cleanupPassed = false;
      }
    }
    for (const id of createdUsers.reverse()) {
      if (!cleanupPassed) break;
      try {
        const removed = await admin.auth.admin.deleteUser(id);
        if (removed.error) cleanupPassed = false;
      } catch {
        cleanupPassed = false;
      }
    }
  }

  failureStage = "qualification and cleanup assertion";
  requireValue(qualificationPassed && cleanupPassed);
  console.log("Test-only signed HTTP route passed. Owner byte readback passed. Anonymous and outsider denial passed.");
  console.log("Temporary Storage object and both synthetic Auth accounts were removed and checked.");
  console.log(`Temporary group/message rows require the workflow’s post-run exact SQL cleanup for run ${runId}.`);
  requireValue(event.pull_request.head.ref === EXPECTED_HEAD);
}

main().catch(() => {
  console.error(`Test-only signed HTTP route qualification or exact runner cleanup failed at ${failureStage}. Sensitive values were not printed.`);
  process.exitCode = 1;
});
