import XCTest
@testable import HoopcheckStoreKitCore
final class ProductPolicyTests: XCTestCase {
  func testMonthlyProductsArePaidOnlyAtVerifiedUSPrices() throws {
    for (id, price) in [("hoopcheck.pro.monthly", "4.99"), ("hoopcheck.premium.monthly", "9.99")] {
      try MembershipProductRule.validate(id: id, months: 1, currency: "USD", price: Decimal(string: price)!, trialDays: nil, freeTrial: false)
      XCTAssertThrowsError(try MembershipProductRule.validate(id: id, months: 1, currency: "USD", price: Decimal(string: price)!, trialDays: 7, freeTrial: true))
    }
  }
  func testUSCatalogRejectsStaleAmountsAndWrongCurrency() throws {
    for (id, months, stale, verified) in [("hoopcheck.pro.6month", 6, "26.95", "26.99"), ("hoopcheck.premium.6month", 6, "53.95", "53.99"), ("hoopcheck.premium.annual", 12, "101.90", "101.99")] {
      XCTAssertThrowsError(try MembershipProductRule.validate(id: id, months: months, currency: "USD", price: Decimal(string: stale)!, trialDays: nil, freeTrial: false))
      let exact = try XCTUnwrap(Decimal(string: verified))
      try MembershipProductRule.validate(id: id, months: months, currency: "USD", price: exact, trialDays: nil, freeTrial: false)
      XCTAssertThrowsError(try MembershipProductRule.validate(id: id, months: months, currency: "EUR", price: exact, trialDays: nil, freeTrial: false))
    }
  }
  func testPaidProductsCannotAcquireAnIntroductoryOffer() throws {
    for id in ["hoopcheck.pro.6month", "hoopcheck.premium.annual"] {
      let rule = MembershipProductRule.catalog[id]!
      try MembershipProductRule.validate(id: id, months: rule.months, currency: "USD", price: rule.usd, trialDays: nil, freeTrial: false)
      XCTAssertThrowsError(try MembershipProductRule.validate(id: id, months: rule.months, currency: "USD", price: rule.usd, trialDays: 7, freeTrial: true))
    }
  }
  func testUnknownFanProductsAndChangedTermsFailClosed() {
    XCTAssertThrowsError(try MembershipProductRule.validate(id: "hoopcheck.fan.monthly", months: 1, currency: "USD", price: 1, trialDays: 7, freeTrial: true))
    XCTAssertThrowsError(try MembershipProductRule.validate(id: "hoopcheck.premium.annual", months: 6, currency: "USD", price: Decimal(string: "101.90")!, trialDays: nil, freeTrial: false))
    XCTAssertThrowsError(try MembershipProductRule.validate(id: "hoopcheck.pro.annual", months: 12, currency: "USD", price: 1, trialDays: nil, freeTrial: false))
  }
  func testLocalizedPricesDoNotBecomeHardcodedUSDCharges() throws {
    try MembershipProductRule.validate(id: "hoopcheck.pro.annual", months: 12, currency: "USD", price: Decimal(string: "59.99")!, trialDays: nil, freeTrial: false, referenceUSD: false)
    try MembershipProductRule.validate(id: "hoopcheck.pro.annual", months: 12, currency: "EUR", price: Decimal(string: "59.99")!, trialDays: nil, freeTrial: false, referenceUSD: false)
  }
}
