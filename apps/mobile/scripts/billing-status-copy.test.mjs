import assert from "node:assert/strict";
import test from "node:test";
import { billingNoticeText } from "../../../lib/mobile-copy/billing-status-copy.ts";

const locales = "en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ");
const keys = [
  "checkoutCancelled", "checkoutVerifying", "checkoutRefresh", "purchaseCancelled", "paymentPending", "restorePartial",
  "restoreUnavailable", "restoreEmpty", "preparePrice", "waitingForVerification", "appleSync", "appleRestored",
];

test("localized checkout and restoration states keep region-specific counts and provider text", () => {
  for (const locale of locales) {
    for (const key of keys) {
      const count = key === "appleRestored" ? 1234 : undefined;
      const text = billingNoticeText(locale, { key, count });
      assert.ok(text.trim(), `${locale}:${key}`);
      if (locale !== "en") assert.notEqual(text, billingNoticeText("en", { key, count }));
      if (count !== undefined) {
        const numberLocale = locale === "ar" ? "ar-u-nu-arab" : locale;
        assert.ok(text.includes(new Intl.NumberFormat(numberLocale).format(count)));
        assert.ok(!text.includes("{count}"));
      }
    }
    assert.equal(billingNoticeText(locale, "Store review status"), "Store review status");
  }
});
