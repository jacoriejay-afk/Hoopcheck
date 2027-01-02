// Offline until a separately reviewed protected adapter is supplied.
// Adapter methods must enforce the fence at the effect boundary, including
// conditional removal of the exact Storage identity and version.
const project = "oibsppyngtbfaitlxlvl";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const buckets = new Set(["hoop-dm-media", "hoopchat-group-private"]);
const fail = () => { throw new Error("Private media qualification held"); };
const check = x => { if (!x) fail(); };
const key = o => JSON.stringify([o.bucket, o.path]);
const identity = o => JSON.stringify([o.bucket, o.path, o.id, o.ownerId, o.version, o.runId, o.fixtureKind]);

function snapshot(objects, owner, runId) {
  check(Array.isArray(objects) && objects.length === 4);
  const seen = new Set();
  return Object.freeze(objects.map(o => {
    check(o && o.runId === runId && buckets.has(o.bucket) && typeof o.id === "string" && uuid.test(o.id) &&
      o.ownerId === owner && (o.fixtureKind === "attached" || o.fixtureKind === "orphan") && typeof o.version === "string" &&
      o.version.length > 0 && o.version.length <= 1024 &&
      typeof o.path === "string" && o.path.length <= 1024 &&
      !/[\\\x00-\x1f\x7f]/.test(o.path) &&
      o.path.split("/").every(s => s && s !== "." && s !== ".."));
    check(!seen.has(key(o))); seen.add(key(o));
    return Object.freeze({bucket:o.bucket, path:o.path, id:o.id,
      ownerId:o.ownerId, version:o.version, runId:o.runId, fixtureKind:o.fixtureKind});
  }));
}

// No environment variables, credentials, network client or dispatch entrypoint
// are provided here. The protected adapter must authenticate its manifest and
// enforce single-use authorization independently of this process.
export async function qualify(adapter) {
  check(adapter && typeof adapter.consumePermit === "function");
  const permit = await adapter.consumePermit();
  check(permit?.project === project && typeof permit.ownerId === "string" && uuid.test(permit.ownerId) &&
    typeof permit.runId === "string" && uuid.test(permit.runId) && typeof permit.fence === "string" && uuid.test(permit.fence) &&
    permit.synthetic === true && permit.exclusive === true &&
    permit.scope === "private-media-cleanup-only" && permit.spendLimit === 0);
  const binding = Object.freeze({project, ownerId:permit.ownerId,
    runId:permit.runId, fence:permit.fence});
  async function guard() {
    const p = await adapter.assertFence(binding);
    check(p?.current === true && p.frozen === true &&
      p.writersDrained === true && p.exclusive === true);
  }
  await guard();
  // Authoritative inventory includes unreferenced uploads. A message-only
  // inventory is insufficient. The adapter must attest completeness.
  const inventory = await adapter.inventory(binding);
  check(inventory?.complete === true && inventory.includesOrphans === true &&
    inventory.runId === binding.runId && inventory.ownerId === binding.ownerId);
  const objects = snapshot(inventory.objects, binding.ownerId, binding.runId);
  check(new Set(objects.map(o => o.bucket + ":" + o.fixtureKind)).size === 4);
  // Validate the entire batch before the first destructive effect.
  for (const object of objects) {
    await guard();
    const current = await adapter.readIdentity(binding, object.bucket, object.path);
    check(current && identity(current) === identity(object));
  }
  const receipts = [];
  for (const object of objects) {
    await guard();
    const current = await adapter.readIdentity(binding, object.bucket, object.path);
    check(current && identity(current) === identity(object));
    await guard();
    const removed = await adapter.removeExact(binding, object);
    check(removed?.removed === true && removed.id === object.id &&
      removed.version === object.version);
    await guard();
    const absent = await adapter.independentAbsence(binding, object);
    check(absent?.absent === true && absent.bucket === object.bucket &&
      absent.path === object.path && absent.id === object.id &&
      absent.version === object.version && absent.independent === true);
    receipts.push({bucket:object.bucket, verified:true});
  }
  await guard();
  const final = await adapter.verifyInventoryAbsent(binding);
  check(final?.absent === true && final.includesOrphans === true &&
    final.runId === binding.runId && final.ownerId === binding.ownerId);
  return Object.freeze({qualified:true, objects:receipts.length});
}
