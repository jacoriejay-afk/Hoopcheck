import Foundation

// The host receives only a public route and its original expiry timestamp.
struct ShareHostReceipt: Codable, Equatable {
    let path: String
    let createdAt: Double
}

// Source candidate for the native transport. No account identity, path, or
// entitlement is accepted from JavaScript. The registered app resolves its
// own approved App Group. The verified host supplies the lifecycle gates.
struct ShareHostBridge {
    let enabled: () -> Bool
    let protectedDataAvailable: () -> Bool
    let resolveDirectory: () -> URL?

    func takePending(now: Date = Date()) -> ShareHostReceipt? {
        guard enabled(), protectedDataAvailable(), let directory = resolveDirectory(),
              let receipt = ShareHandoffStore.takeReceipt(from: directory, now: now) else { return nil }
        return ShareHostReceipt(path: receipt.route.rawValue, createdAt: receipt.createdAtMilliseconds)
    }

    // Cleanup deliberately remains available when the feature is disabled.
    // Missing entitlement or locked storage is NOT successful cleanup.
    func discardPending() -> Bool {
        guard protectedDataAvailable(), let directory = resolveDirectory() else { return false }
        return ShareHandoffStore.discardPending(in: directory)
    }
}
