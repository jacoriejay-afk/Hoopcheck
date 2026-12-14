import assert from "node:assert/strict";
import {test} from "node:test";
import {parseAgentStudio, validateAgentDraft, validAgentWebsite} from "../src/native/agentStudio.ts";

const draft = {publicName: "Jordan Ellis", agencyName: "Ellis Hoops Group", headline: "FIBA-licensed agent, Europe", description: "Represents guards and wings across Europe.", country: "Germany", websiteUrl: null, isPublished: false};

test("draft validation mirrors the API field limits", () => {
  assert.equal(validateAgentDraft(draft).publicName, "Jordan Ellis");
  assert.throws(() => validateAgentDraft({...draft, publicName: "x".repeat(81)}), /Invalid professional profile/);
  assert.throws(() => validateAgentDraft({...draft, agencyName: "x".repeat(121)}), /Invalid professional profile/);
  assert.throws(() => validateAgentDraft({...draft, description: "x".repeat(601)}), /Invalid professional profile/);
});

test("publishing requires a public name of at least 2 characters", () => {
  assert.throws(() => validateAgentDraft({...draft, publicName: " J ", isPublished: true}), /public name/);
  assert.equal(validateAgentDraft({...draft, publicName: "Jo", isPublished: true}).isPublished, true);
});

test("website must be a clean HTTPS URL or empty", () => {
  assert.equal(validAgentWebsite(""), null);
  assert.equal(validAgentWebsite(null), null);
  assert.equal(validAgentWebsite("http://example.com"), false);
  assert.equal(validAgentWebsite("https://user:pass@example.com"), false);
  assert.equal(validAgentWebsite("https://example.com"), "https://example.com/");
  assert.throws(() => validateAgentDraft({...draft, websiteUrl: "http://example.com"}), /HTTPS website/);
});

test("studio state parses the API shape and carries review status", () => {
  const state = parseAgentStudio({profile: {account_type: "scout", moderation_status: "normal", identity_checked: true}, showcase: {public_name: "Sam Scout", agency_name: "", headline: "h", description: "d", country: "Spain", website_url: null, is_published: true, review_status: "approved"}});
  assert.equal(state.accountType, "scout");
  assert.equal(state.identityChecked, true);
  assert.equal(state.reviewStatus, "approved");
  assert.equal(state.showcase?.publicName, "Sam Scout");
});

test("studio state rejects non-professional accounts and malformed payloads", () => {
  assert.throws(() => parseAgentStudio({profile: {account_type: "player", moderation_status: "normal"}, showcase: null}), /unavailable/);
  assert.throws(() => parseAgentStudio({profile: {account_type: "agent", moderation_status: "normal"}, showcase: {public_name: 5}}), /unavailable/);
  assert.equal(parseAgentStudio({profile: {account_type: "agent", moderation_status: "normal"}, showcase: null}).showcase, null);
});
