// Offline review artifact builder only. This module has no database/network adapter.
import { createHash } from 'node:crypto';
import { pairFingerprint, planDuplicatePairs } from './directory-duplicate-pair-plan.mjs';

const canonicalUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const key = value => typeof value === 'string' ? value.normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'') : '';
const countryKey = value => ['turkey','turkiye'].includes(key(value)) ? 'turkiye' : key(value);
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const u = value => typeof value === 'string' && canonicalUUID.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const text = value => typeof value === 'string' && value.trim().length >= 3 && value.length <= 300;

function orderedAliases(value) {
  if (!Array.isArray(value) || value.some(alias => !alias || !u(alias.canonicalId) || !u(alias.pairedId) || alias.canonicalId===alias.pairedId ||
      !text(alias.label) || !key(alias.country) || !['mens','womens'].includes(alias.side))) throw Error('Invalid offline alias overlay.');
  const entries = value.map(({label,country,side,canonicalId,pairedId})=>({label,country,side,canonicalId,pairedId}));
  const scope = ({label,country,side})=>JSON.stringify([key(label),countryKey(country),side]);
  if (new Set(entries.map(scope)).size!==entries.length) throw Error('Ambiguous offline alias overlay.');
  return entries.sort((a,b)=>scope(a).localeCompare(scope(b),'en'));
}

export function buildReviewedAliasOverlay(registry, inventory, previous=[], {completeLane=false}={}) {
  if (registry?.v !== 1 || registry?.status !== 'review_only' || registry.writes_authorized !== false
      || !Array.isArray(registry.clubs) || !Array.isArray(registry.approved_pairs) || !Array.isArray(inventory)) throw Error('Invalid club identity inputs.');
  const before = orderedAliases(previous);
  const decisions = registry.approved_pairs;
  if (!decisions.length) return {before_sha256:sha(before),after_sha256:sha(before),forward:before,rollback:before,writeAuthorized:false};
  if (!completeLane || inventory.some(row=>!u(row?.id)) || new Set(inventory.map(row=>row.id)).size!==inventory.length) throw Error('One complete, current canonical identity inventory is required.');
  const inventoryById = new Map(inventory.map(row=>[row.id,row]));
  const used = new Set();
  const requested = [];
  for (const decision of decisions) {
    const clubs = registry.clubs.filter(item=>item.key===decision?.clubKey);
    if (clubs.length!==1 || decision.approvedAliasOverlay!==true || !text(decision.approvalRef) || !text(decision.referenceReviewRef)
        || !text(decision.squadSeasonRef) || !text(decision.reviewerId) || !text(decision.evidenceRef) || !text(decision.survivorReason)
        || !u(decision.keepId) || !u(decision.retireId) || decision.keepId===decision.retireId
        || used.has(decision.keepId) || used.has(decision.retireId)) throw Error('Exact disjoint UUID pairs with scoped approval, squad and reference reviews are required.');
    used.add(decision.keepId); used.add(decision.retireId);
    const [club] = clubs;
    const pair=[decision.keepId,decision.retireId];
    if (!Array.isArray(club.candidate_ids) || !pair.every(id=>club.candidate_ids.includes(id))) throw Error('Approved pair is not recorded in the reviewed club crosswalk.');
    if (!Array.isArray(decision.labels) || !decision.labels.length || decision.labels.some(label=>!text(label) || !club.labels.some(known=>label===known))) throw Error('Alias labels must be explicitly approved and recorded; no inferred matches.');
    const rows=pair.map(id=>inventoryById.get(id));
    if (rows.some(row=>!row || row.basketball_type!==club.side || countryKey(row.country)!==countryKey(club.country))) throw Error('Current side/country does not match reviewed identity.');
    if (club.candidate_ids.some(id=>!pair.includes(id) && !inventoryById.has(id))) throw Error('Unaccounted historical candidate.');
    const alternate = club.candidate_ids.filter(id=>!pair.includes(id));
    if (alternate.length && (!Array.isArray(decision.excludedCandidates) || alternate.some(id=>!decision.excludedCandidates.some(item=>item?.id===id && text(item.evidenceRef))))) throw Error('Every unpaired recorded ID needs separately reviewed evidence.');
    // Pair planner detects stale exact snapshots, provider conflicts and inactive keep IDs.
    // Translation spellings are only normalized for the lane/alias collision check.
    const [keep, retire] = rows;
    if (decision.snapshotFingerprint !== pairFingerprint(keep,retire)) throw Error('Club pair review is stale.');
    const normalizedPair = rows.map(row=>({...row,country:countryKey(row.country)}));
    const check = planDuplicatePairs(normalizedPair, [{...decision,snapshotFingerprint:pairFingerprint(...normalizedPair)}], {complete:true});
    if (check.referenceReviewCount!==1) throw Error('Club pair failed identity, provider or squad constraints.');
    for (const label of decision.labels) {
      if (inventory.some(row=>!pair.includes(row.id) && row.basketball_type===club.side && countryKey(row.country)===countryKey(club.country) && key(row.name)===key(label))) throw Error('Alias collides with another existing club, including inactive/history-only rows.');
      requested.push({label,country:club.country,side:club.side,canonicalId:keep.id,pairedId:retire.id});
    }
  }
  const after = orderedAliases([...before,...requested]);
  return {before_sha256:sha(before),after_sha256:sha(after),forward:after,rollback:before,writeAuthorized:false};
}
