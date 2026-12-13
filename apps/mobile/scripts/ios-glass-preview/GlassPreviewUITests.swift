import XCTest

@MainActor
final class GlassPreviewUITests: XCTestCase {
  private func shot(_ name: String, _ app: XCUIApplication) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  func testNativeAppearanceAndWelcome() throws {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "online.hoopcheck.app")
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    let skip = app.buttons["Skip"]
    if skip.waitForExistence(timeout: 25) { skip.tap() }
    let appearance = app.buttons["welcome-appearance"]
    XCTAssertTrue(appearance.waitForExistence(timeout: 70), "Real Expo entry screen must load")
    shot("01-HoopCheck-iOS-Welcome", app)
    appearance.tap()
    let native = app.descendants(matching: .any).matching(identifier: "appearance-native-glass").firstMatch
    XCTAssertTrue(native.waitForExistence(timeout: 25), "Run on an iOS runtime that really offers native Liquid Glass")
    let tint = app.descendants(matching: .any).matching(identifier: "appearance-glass-tinted").firstMatch
    XCTAssertTrue(tint.exists)
    tint.tap()
    XCTAssertTrue(app.staticTexts["appearance-active-tinted"].waitForExistence(timeout: 12), "Tinted appearance must commit before taking a screenshot")
    shot("02-HoopCheck-iOS-Tinted-Glass", app)
    let clear = app.descendants(matching: .any).matching(identifier: "appearance-glass-clear").firstMatch
    XCTAssertTrue(clear.exists)
    clear.tap()
    XCTAssertTrue(app.staticTexts["appearance-active-clear"].waitForExistence(timeout: 12))
    shot("03-HoopCheck-iOS-Clear-Glass", app)
    let solid = app.descendants(matching: .any).matching(identifier: "appearance-glass-solid").firstMatch
    XCTAssertTrue(solid.exists)
    solid.tap()
    XCTAssertTrue(app.staticTexts["appearance-active-solid"].waitForExistence(timeout: 12))
    shot("04-HoopCheck-iOS-Solid-Fallback", app)
  }
}
