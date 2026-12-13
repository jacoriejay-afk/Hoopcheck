import ExpoModulesCore
import UIKit

public class HoopcheckIconsModule: Module {
  private func installedIcons() -> [String] {
    let names = Set(["Blackout","Orange","Whiteout","Gold","Chrome","ElectricBlue","Stealth","Court","RoyalPurple","Championship","Emerald","RoseGold","Ice","USA"])
    let registered = ["CFBundleIcons", "CFBundleIcons~ipad"].flatMap { key -> [String] in
      guard let icons = Bundle.main.object(forInfoDictionaryKey: key) as? [String: Any],
            let alternates = icons["CFBundleAlternateIcons"] as? [String: Any] else { return [] }
      return Array(alternates.keys)
    }
    return ["Classic"] + names.intersection(Set(registered)).sorted()
  }

  public func definition() -> ModuleDefinition {
    Name("HoopcheckIcons")

    AsyncFunction("isSupported") { () -> Bool in
      return UIApplication.shared.supportsAlternateIcons
    }.runOnQueue(.main)

    AsyncFunction("available") { () -> [String] in
      return self.installedIcons()
    }.runOnQueue(.main)

    AsyncFunction("current") { () -> String in
      return UIApplication.shared.alternateIconName ?? "Classic"
    }.runOnQueue(.main)

    AsyncFunction("select") { (name: String, promise: Promise) in
      guard self.installedIcons().contains(name), UIApplication.shared.supportsAlternateIcons else {
        promise.reject("ICON_UNAVAILABLE", "This icon is unavailable on this device.")
        return
      }
      UIApplication.shared.setAlternateIconName(name == "Classic" ? nil : name) { error in
        if error != nil {
          promise.reject("ICON_FAILED", "The icon could not be changed. Please try again.")
        } else {
          promise.resolve(name)
        }
      }
    }.runOnQueue(.main)
  }
}
