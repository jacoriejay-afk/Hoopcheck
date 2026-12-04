import Foundation

// Explicit user-selected timer, not a provider score, fixture or predicted tip-off.
struct ReminderWindow: Codable, Hashable {
    let started: Date
    let deadline: Date
    static let allowedMinutes = [15, 30, 60]
    init?(minutes: Int, now: Date = Date()) {
        guard Self.allowedMinutes.contains(minutes), now.timeIntervalSinceReferenceDate.isFinite else { return nil }
        started = now
        deadline = now.addingTimeInterval(TimeInterval(minutes * 60))
    }
    func isValid(at now: Date) -> Bool {
        let seconds = deadline.timeIntervalSince(started)
        return Self.allowedMinutes.contains { seconds == TimeInterval($0 * 60) }
            && now >= started && now < deadline
    }
}

// Cleanup requests outrank new starts and survive cancellation of the caller.
// All access is serialized on the main actor; no polling or detached tasks.
@MainActor final class ReminderLifecycleGate {
    private var busy = false
    private var cleanupWaiters: [CheckedContinuation<Void, Never>] = []
    var cleanupPending: Bool { !cleanupWaiters.isEmpty }

    func beginWork() -> Bool {
        guard !busy else { return false }
        busy = true
        return true
    }

    func beginCleanup() async {
        if !busy {
            busy = true
            return
        }
        await withCheckedContinuation { continuation in
            cleanupWaiters.append(continuation)
        }
    }

    func finish() {
        precondition(busy)
        if cleanupWaiters.isEmpty {
            busy = false
        } else {
            // Keep the gate reserved across the actor scheduling boundary.
            cleanupWaiters.removeFirst().resume()
        }
    }
}
