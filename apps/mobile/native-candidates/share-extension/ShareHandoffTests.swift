import Foundation

@main struct ShareHandoffTests {
    static func main() throws {
        let accepted = ["https://hoopcheck.online/teams", "https://hoopcheck.online/womens", "https://hoopcheck.online/leagues"]
        for raw in accepted { precondition(PublicShareRoute(url: URL(string: raw)!) != nil) }
        for raw in ["http://hoopcheck.online/teams", "https://hoopcheck.online.evil.example/teams", "https://evil.example/teams", "https://hoopcheck.online@evil.example/teams", "https://x@hoopcheck.online/teams", "https://hoopcheck.online:443/teams", "https://hoopcheck.online/teams?token=a", "https://hoopcheck.online/teams#x", "https://hoopcheck.online/%74eams", "https://hoopcheck.online/teams/", "https://hoopcheck.online/account", "https://hoopcheck.online/feed", "file:///teams", "hoopcheck://teams"] {
            precondition(PublicShareRoute(url: URL(string: raw)!) == nil, raw)
        }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        try ShareHandoffStore.write(.teams, to: folder, now: now)
        precondition(ShareHandoffStore.take(from: folder, now: now) == .teams)
        precondition(ShareHandoffStore.take(from: folder, now: now) == nil)
        try ShareHandoffStore.write(.teams, to: folder, now: now)
        try ShareHandoffStore.write(.leagues, to: folder, now: now)
        precondition(ShareHandoffStore.take(from: folder, now: now) == .leagues)
        try ShareHandoffStore.write(.womens, to: folder, now: now)
        precondition(ShareHandoffStore.take(from: folder, now: now.addingTimeInterval(601)) == nil)
        try ShareHandoffStore.write(.womens, to: folder, now: now.addingTimeInterval(1))
        precondition(ShareHandoffStore.take(from: folder, now: now) == nil)
        try Data(repeating: 65, count: 513).write(to: folder.appendingPathComponent(ShareHandoffStore.filename))
        precondition(ShareHandoffStore.take(from: folder, now: now) == nil)
        try Data("{\"route\":\"/account\",\"created\":0}".utf8).write(to: folder.appendingPathComponent(ShareHandoffStore.filename))
        precondition(ShareHandoffStore.take(from: folder, now: now) == nil)
        try ShareHandoffStore.write(.teams, to: folder, now: now)
        ShareHandoffStore.discard(in: folder)
        precondition(ShareHandoffStore.take(from: folder, now: now) == nil)
        // Simulate a process crash after the pending file was atomically claimed.
        let fm = FileManager.default
        let stale = folder.appendingPathComponent("hoopcheck-public-link-claimed-" + UUID().uuidString + ".json")
        let fresh = folder.appendingPathComponent("hoopcheck-public-link-claimed-" + UUID().uuidString + ".json")
        let unrelated = folder.appendingPathComponent("hoopcheck-public-link-claimed-not-a-uuid.json")
        let nested = folder.appendingPathComponent("hoopcheck-public-link-claimed-" + UUID().uuidString + ".json")
        let target = folder.appendingPathComponent("unrelated.json")
        let link = folder.appendingPathComponent("hoopcheck-public-link-claimed-" + UUID().uuidString + ".json")
        for file in [stale, fresh, unrelated, target] { try Data("fixture".utf8).write(to: file) }
        try fm.createDirectory(at: nested, withIntermediateDirectories: false)
        try fm.createSymbolicLink(at: link, withDestinationURL: target)
        for file in [stale, unrelated, nested, target] {
            try fm.setAttributes([.modificationDate: now.addingTimeInterval(-1201)], ofItemAtPath: file.path)
        }
        try fm.setAttributes([.modificationDate: now.addingTimeInterval(-1200)], ofItemAtPath: fresh.path)
        try ShareHandoffStore.write(.teams, to: folder, now: now)
        precondition(!fm.fileExists(atPath: stale.path))
        for file in [fresh, unrelated, nested, target, link] { precondition(fm.fileExists(atPath: file.path)) }
        precondition(ShareHandoffStore.take(from: folder, now: now) == .teams)
        precondition(fm.fileExists(atPath: fresh.path))
        ShareHandoffStore.discard(in: folder, now: now.addingTimeInterval(1))
        precondition(!fm.fileExists(atPath: fresh.path))
        for file in [unrelated, nested, target, link] { precondition(fm.fileExists(atPath: file.path)) }
        precondition(ShareHandoffStore.take(from: folder, now: now) == nil)
        print("Abandoned claim cleanup, fresh claim preservation, and unrelated file safety passed.")
        // The native host receives the original timestamp, not the time of consumption.
        try ShareHandoffStore.write(.womens, to: folder, now: now)
        let receipt = ShareHandoffStore.takeReceipt(from: folder, now: now.addingTimeInterval(599))
        precondition(receipt?.route == .womens)
        precondition(receipt?.createdAtMilliseconds == now.timeIntervalSince1970 * 1000)
        precondition(ShareHandoffStore.takeReceipt(from: folder, now: now) == nil)
        try ShareHandoffStore.write(.teams, to: folder, now: now)
        precondition(ShareHandoffStore.takeReceipt(from: folder, now: now.addingTimeInterval(600)) == nil)
        try ShareHandoffStore.write(.teams, to: folder, now: now.addingTimeInterval(1))
        precondition(ShareHandoffStore.takeReceipt(from: folder, now: now) == nil)
        print("Original timestamp, one-time receipt and exact expiry passed.")
        print("Public share URL, bounded handoff, one-time consumption, expiry and discard passed.")
    }
}
