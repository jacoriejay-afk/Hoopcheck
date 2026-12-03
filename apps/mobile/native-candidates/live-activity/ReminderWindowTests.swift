import Foundation
@main struct ReminderWindowTests {
    @MainActor static func main() async {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        for minutes in [15, 30, 60] {
            let window = ReminderWindow(minutes: minutes, now: now)!
            precondition(window.deadline.timeIntervalSince(now) == Double(minutes * 60))
            precondition(window.isValid(at: now))
            precondition(window.isValid(at: window.deadline.addingTimeInterval(-1)))
            precondition(!window.isValid(at: window.deadline))
            precondition(!window.isValid(at: now.addingTimeInterval(-1)))
        }
        for invalid in [Int.min, -1, 0, 1, 14, 16, 59, 61, Int.max] {
            precondition(ReminderWindow(minutes: invalid, now: now) == nil)
        }
        precondition(ReminderWindow(minutes: 15, now: Date(timeIntervalSince1970: .infinity)) == nil)
        let gate = ReminderLifecycleGate()
        precondition(gate.beginWork())
        precondition(!gate.beginWork())
        var cleanupOrder: [Int] = []
        let first = Task { @MainActor in
            await gate.beginCleanup()
            precondition(!gate.beginWork())
            cleanupOrder.append(1)
            gate.finish()
        }
        first.cancel()
        while !gate.cleanupPending { await Task.yield() }
        let second = Task { @MainActor in
            await gate.beginCleanup()
            precondition(!gate.beginWork())
            cleanupOrder.append(2)
            gate.finish()
        }
        // The cancelled cleanup must still hold the reservation before work resumes.
        gate.finish()
        precondition(!gate.beginWork())
        await first.value
        await second.value
        precondition(cleanupOrder == [1, 2])
        precondition(gate.beginWork())
        gate.finish()
        await gate.beginCleanup()
        precondition(!gate.beginWork())
        gate.finish()
        print("Cancellation-safe cleanup, priority and gate reuse passed.")
        print("Personal reminder window duration and expiry tests passed.")
    }
}
