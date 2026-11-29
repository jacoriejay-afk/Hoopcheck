import Foundation

// No user content, tokens, network calls or private identifiers are persisted.
// The only accepted inputs are exact, public HoopCheck directory URLs.
enum PublicShareRoute: String, Codable, CaseIterable {
    case teams = "/teams"
    case womens = "/womens"
    case leagues = "/leagues"
    init?(url: URL) {
        guard let c = URLComponents(url: url, resolvingAgainstBaseURL: false),
              c.scheme == "https", c.host == "hoopcheck.online",
              c.user == nil, c.password == nil, c.port == nil,
              c.percentEncodedQuery == nil, c.percentEncodedFragment == nil,
              let route = Self(rawValue: c.percentEncodedPath),
              url.absoluteString == "https://hoopcheck.online" + route.rawValue
        else { return nil }
        self = route
    }
    var title: String {
        switch self {
        case .teams: return "Men's teams"
        case .womens: return "Women's teams"
        case .leagues: return "Leagues"
        }
    }
}
struct ShareHandoff: Codable, Equatable {
    let route: PublicShareRoute
    let created: Date
    static let lifetime: TimeInterval = 600
    var createdAtMilliseconds: Double { created.timeIntervalSince1970 * 1000 }
    func valid(at now: Date) -> Bool {
        let age = now.timeIntervalSince(created)
        return age.isFinite && age >= 0 && age < Self.lifetime
    }
}
enum ShareHandoffStore {
    static let filename = "hoopcheck-public-link-v1.json"
    private static let claimPrefix = "hoopcheck-public-link-claimed-"
    // A claimed file is never replayed. Give in-flight readers a full extra
    // lifetime before removing crash leftovers, and touch only our own files.
    private static func pruneAbandonedClaims(in directory: URL, now: Date) {
        let fm = FileManager.default
        let keys: [URLResourceKey] = [.isRegularFileKey, .isSymbolicLinkKey, .contentModificationDateKey]
        guard let files = try? fm.contentsOfDirectory(at: directory, includingPropertiesForKeys: keys) else { return }
        for file in files {
            let name = file.lastPathComponent
            guard name.hasPrefix(claimPrefix), name.hasSuffix(".json"),
                  UUID(uuidString: String(name.dropFirst(claimPrefix.count).dropLast(5))) != nil,
                  let values = try? file.resourceValues(forKeys: Set(keys)),
                  values.isRegularFile == true, values.isSymbolicLink == false,
                  let modified = values.contentModificationDate,
                  now.timeIntervalSince(modified) > 2 * ShareHandoff.lifetime else { continue }
            try? fm.removeItem(at: file)
        }
    }
    static func write(_ route: PublicShareRoute, to directory: URL, now: Date = Date()) throws {
        pruneAbandonedClaims(in: directory, now: now)
        let item = ShareHandoff(route: route, created: now)
        let data = try JSONEncoder().encode(item)
        // Atomic replacement; exactly one pending public destination. No queue.
        #if os(iOS)
        try data.write(to: directory.appendingPathComponent(filename), options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: directory.appendingPathComponent(filename), options: .atomic)
        #endif
    }
    static func take(from directory: URL, now: Date = Date()) -> PublicShareRoute? {
        takeReceipt(from: directory, now: now)?.route
    }
    // Preserve the original timestamp for host confirmation; never extend expiry.
    static func takeReceipt(from directory: URL, now: Date = Date()) -> ShareHandoff? {
        pruneAbandonedClaims(in: directory, now: now)
        let source = directory.appendingPathComponent(filename)
        guard let sourceValues = try? source.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey]),
              sourceValues.isRegularFile == true, sourceValues.isSymbolicLink == false else { return nil }
        // Claim the item by an atomic move; never read then delete a newer share.
        let claim = directory.appendingPathComponent(claimPrefix + UUID().uuidString + ".json")
        do { try FileManager.default.moveItem(at: source, to: claim) } catch { return nil }
        defer {
            // Never recursively remove a directory if an unexpected item was claimed.
            if let values = try? claim.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey]),
               values.isRegularFile == true || values.isSymbolicLink == true {
                try? FileManager.default.removeItem(at: claim)
            }
        }
        guard let values = try? claim.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .isSymbolicLinkKey]),
              values.isRegularFile == true, values.isSymbolicLink == false,
              let size = values.fileSize, size > 0, size <= 512,
              let data = try? Data(contentsOf: claim), data.count <= 512,
              let item = try? JSONDecoder().decode(ShareHandoff.self, from: data), item.valid(at: now)
        else { return nil }
        return item
    }
    static func discard(in directory: URL, now: Date = Date()) {
        pruneAbandonedClaims(in: directory, now: now)
        _ = discardPending(in: directory)
    }
    // The host must distinguish an absent receipt from a failed cleanup.
    static func discardPending(in directory: URL) -> Bool {
        let file = directory.appendingPathComponent(filename)
        do {
            let values = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            guard values.isRegularFile == true, values.isSymbolicLink == false else { return false }
            try FileManager.default.removeItem(at: file)
            return true
        } catch let error as NSError {
            return error.domain == NSCocoaErrorDomain &&
                (error.code == NSFileNoSuchFileError || error.code == NSFileReadNoSuchFileError)
        }
    }
}
