import XCTest

@MainActor
final class GlassPreviewUITests: XCTestCase {
  private func element(_ identifier: String, label: String? = nil, in app: XCUIApplication) -> XCUIElement {
    let predicate: NSPredicate
    if let label {
      predicate = NSPredicate(format: "identifier == %@ OR label == %@", identifier, label)
    } else {
      predicate = NSPredicate(format: "identifier == %@", identifier)
    }
    return app.descendants(matching: .any).matching(predicate).firstMatch
  }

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
    let appearance = element("welcome-appearance", label: "Appearance", in: app)
    let deadline = Date().addingTimeInterval(80)
    var didSkip = false
    while Date() < deadline && !appearance.isHittable {
      if !didSkip && skip.isHittable {
        skip.tap()
        didSkip = true
      } else {
        _ = RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.5))
      }
    }
    guard appearance.isHittable else {
      shot("diagnostic-startup", app)
      print("HoopCheck startup accessibility tree:\n\(app.debugDescription)")
      XCTFail("Welcome Appearance control did not become visible")
      return
    }
    let welcome = element("guest-welcome-glass", in: app)
    XCTAssertTrue(welcome.waitForExistence(timeout: 12), "The signed-out Welcome screen must render the new glass pane")
    shot("01-HoopCheck-iOS-Welcome", app)
    appearance.tap()
    let native = element("appearance-native-glass", label: "Native Liquid Glass supported", in: app)
    guard native.waitForExistence(timeout: 25) else {
      shot("diagnostic-appearance", app)
      print("HoopCheck appearance accessibility tree:\n\(app.debugDescription)")
      XCTFail("This iOS runtime must offer native Liquid Glass")
      return
    }
    let tint = element("appearance-glass-tinted", in: app)
    XCTAssertTrue(tint.exists)
    tint.tap()
    XCTAssertTrue(element("appearance-active-tinted", in: app).waitForExistence(timeout: 12), "Tinted appearance must commit before taking a screenshot")
    shot("02-HoopCheck-iOS-Tinted-Glass", app)
    let clear = element("appearance-glass-clear", in: app)
    XCTAssertTrue(clear.exists)
    clear.tap()
    XCTAssertTrue(element("appearance-active-clear", in: app).waitForExistence(timeout: 12))
    shot("03-HoopCheck-iOS-Clear-Glass", app)
    let solid = element("appearance-glass-solid", in: app)
    XCTAssertTrue(solid.exists)
    solid.tap()
    XCTAssertTrue(element("appearance-active-solid", in: app).waitForExistence(timeout: 12))
    shot("04-HoopCheck-iOS-Solid-Fallback", app)
  }
}
