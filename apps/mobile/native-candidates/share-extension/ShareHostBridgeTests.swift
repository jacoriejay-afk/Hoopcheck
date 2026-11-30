import Foundation

@main struct ShareHostBridgeTests {
    static func main() throws {
        let fm = FileManager.default
        let directory = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: directory) }
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        var enabled = false, unlocked = true, configured = true
        let bridge = ShareHostBridge(enabled: { enabled }, protectedDataAvailable: { unlocked },
                                     resolveDirectory: { configured ? directory : nil })
        try ShareHandoffStore.write(.teams, to: directory, now: now)
        precondition(bridge.takePending(now: now) == nil)
        enabled = true; unlocked = false
        precondition(bridge.takePending(now: now) == nil)
        precondition(!bridge.discardPending())
        unlocked = true; configured = false
        precondition(bridge.takePending(now: now) == nil)
        precondition(!bridge.discardPending())
        configured = true
        let receipt = bridge.takePending(now: now.addingTimeInterval(10))
        precondition(receipt == ShareHostReceipt(path: "/teams", createdAt: now.timeIntervalSince1970 * 1000))
        precondition(bridge.takePending(now: now) == nil)
        try ShareHandoffStore.write(.womens, to: directory, now: now)
        precondition(bridge.takePending(now: now.addingTimeInterval(600)) == nil)
        try ShareHandoffStore.write(.leagues, to: directory, now: now)
        enabled = false
        precondition(bridge.discardPending())
        precondition(bridge.discardPending())
        enabled = true
        precondition(bridge.takePending(now: now) == nil)
        let pending = directory.appendingPathComponent(ShareHandoffStore.filename)
        let target = directory.appendingPathComponent("unrelated.json")
        try Data("unrelated".utf8).write(to: target)
        try fm.createSymbolicLink(at: pending, withDestinationURL: target)
        precondition(!bridge.discardPending())
        precondition(bridge.takePending(now: now) == nil)
        precondition(fm.fileExists(atPath: target.path))
        try fm.removeItem(at: pending)
        try fm.createDirectory(at: pending, withIntermediateDirectories: false)
        let nested = pending.appendingPathComponent("unrelated.txt")
        try Data("preserve".utf8).write(to: nested)
        precondition(!bridge.discardPending())
        precondition(bridge.takePending(now: now) == nil)
        precondition(fm.fileExists(atPath: nested.path))
        print("Share host bridge: configuration, protected storage, timestamp, one-time receipt, expiry, disabled cleanup and symlink rejection passed.")
    }
}
