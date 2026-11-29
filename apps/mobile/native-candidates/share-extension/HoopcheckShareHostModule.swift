import ExpoModulesCore
import Foundation
import UIKit

// Candidate only. Do not register this module or add an App Group entitlement
// until the approved target and host security integration are reviewed.
public class HoopcheckShareHostModule: Module {
    private func bridge() -> ShareHostBridge {
        ShareHostBridge(
            enabled: { Bundle.main.object(forInfoDictionaryKey: "HoopcheckShareHostEnabled") as? Bool == true },
            protectedDataAvailable: { UIApplication.shared.isProtectedDataAvailable },
            resolveDirectory: {
                guard let group = Bundle.main.object(forInfoDictionaryKey: "HoopcheckShareAppGroup") as? String,
                      group.hasPrefix("group."), group.count > 6 else { return nil }
                return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
            }
        )
    }
    public func definition() -> ModuleDefinition {
        Name("HoopcheckShareHost")
        AsyncFunction("takePending") { () -> [String: Any]? in
            guard let receipt = self.bridge().takePending() else { return nil }
            return ["path": receipt.path, "createdAt": receipt.createdAt]
        }.runOnQueue(.main)
        AsyncFunction("discardPending") { () -> Bool in
            self.bridge().discardPending()
        }.runOnQueue(.main)
    }
}
