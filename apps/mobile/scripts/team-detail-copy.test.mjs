import assert from "node:assert/strict";
import test from "node:test";
import { teamDetailText } from "../../../lib/mobile-copy/team-detail-copy.ts";
import { formatNativeNumber } from "../src/native/languageFormat.ts";

test("team details and ratings use the 19 app languages and locale-specific numbers", () => {
  const english = teamDetailText("en");
  for (const language of "en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ")) {
    const copy = teamDetailText(language);
    const rating = formatNativeNumber(language, 3.5, { maximumFractionDigits: 1 });
    const max = formatNativeNumber(language, 5);
    assert.ok(copy.disclaimer.trim() && copy.missingRating.trim());
    assert.ok(copy.stars(rating, max).includes(rating));
    assert.ok(copy.stars(rating, max).includes(max));
    if (language !== "en") {
      assert.notEqual(copy.disclaimer, english.disclaimer);
      assert.notEqual(copy.missingRating, english.missingRating);
      assert.notEqual(copy.stars(rating, max), english.stars(rating, max));
    }
  }
  assert.equal(teamDetailText("fr").stars("3,5", "5"), "3,5 étoiles sur 5");
});

test("follow and share controls have nonempty localized labels and recovery messages", async () => {
  const { profileActionText } = await import("../../../lib/mobile-copy/profile-actions-copy.ts");
  for (const language of "en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ")) {
    for (const key of ["checking", "load", "following", "follow", "manage", "unavailable", "share", "choose", "shareFailed"]) {
      assert.ok(profileActionText(language, key).trim(), `${language}:${key}`);
    }
  }
  assert.equal(profileActionText("en", "share"), "Share profile");
  assert.notEqual(profileActionText("ar", "unavailable"), profileActionText("en", "unavailable"));
});
