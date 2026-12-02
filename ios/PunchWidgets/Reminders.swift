import Foundation
import UserNotifications

/// Local reminder notifications (mirror of Android's Reminders.kt). iOS can't re-check
/// the state when a notification fires, so everything is rescheduled on every change
/// (app persist, widget/control intents, home-screen quick actions, widget timeline reloads).
enum Reminders {
  private static let leaveID = "punchtime.leave"
  private static let stillInID = "punchtime.stillIn"
  private static let forgotPrefix = "punchtime.forgotIn."
  /// "Forgot to punch in?" is queued this many days ahead, so it still arrives on days
  /// nothing else runs (the app and widgets weren't touched).
  private static let daysAhead = 7

  static func reschedule() {
    let center = UNUserNotificationCenter.current()
    center.getPendingNotificationRequests { pending in
      let ours = pending.map(\.identifier).filter { $0.hasPrefix("punchtime.") }
      center.removePendingNotificationRequests(withIdentifiers: ours)
      schedule(center)
    }
  }

  private static func schedule(_ center: UNUserNotificationCenter) {
    guard let st = SharedStore.state() else { return }
    let r = st["reminders"] as? [String: Any] ?? [:]
    let leaveOn = r["leave"] as? Bool ?? true
    let forgotOn = r["forgotIn"] as? Bool ?? true
    let forgotMin = TimeInterval(SharedStore.int(r["forgotInMin"]) ?? 30)
    let stillOn = r["stillIn"] as? Bool ?? true

    let s = SharedStore.snapshot()
    let now = Date()
    let working = s.phase == .working || s.phase == .onBreak
    let fmt = DateFormatter()
    fmt.timeStyle = .short
    fmt.dateStyle = .none

    // Clear delivered reminders that no longer apply.
    var stale: [String] = []
    if !working { stale += [leaveID, stillInID] }
    if s.phase != .idle { stale.append(forgotPrefix + SharedStore.todayKey()) }
    center.removeDeliveredNotifications(withIdentifiers: stale)

    if leaveOn, s.phase == .working, let out = s.expectedOut, out > now {
      add(center, leaveID, at: out, title: "Time to punch out",
          body: "Your \(duration(s.requiredSpan)) day is done. Anything after now counts as overtime.")
    }

    if stillOn, working, let out = s.expectedOut {
      let cutoff = Calendar.current.date(bySettingHour: 23, minute: 45, second: 0, of: now) ?? out
      let at = min(out.addingTimeInterval(3 * 3600), cutoff)
      if at > now, at > out {
        add(center, stillInID, at: at, title: "Still punched in?",
            body: "You were due out at \(fmt.string(from: out)). If you've already left, open PunchTime and set your real punch-out time in History.")
      }
    }

    if forgotOn {
      for offset in 0..<daysAhead {
        guard let day = Calendar.current.date(byAdding: .day, value: offset, to: now),
              let begin = SharedStore.shiftBegin(st, on: day)
        else { continue }
        // Today only if not punched in (or on leave) yet; later days are unknown, so always.
        if offset == 0 && s.phase != .idle { continue }
        let at = begin.addingTimeInterval(forgotMin * 60)
        guard at > now else { continue }
        add(center, forgotPrefix + SharedStore.todayKey(day), at: at, title: "Forgot to punch in?",
            body: "Your shift started at \(fmt.string(from: begin)). Open PunchTime to punch in or set the time you arrived.")
      }
    }
  }

  private static func add(_ center: UNUserNotificationCenter, _ id: String, at: Date, title: String, body: String) {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: at)
    let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
    center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
  }

  private static func duration(_ sec: TimeInterval) -> String {
    let m = Int(sec) / 60
    return m >= 60 ? "\(m / 60)h \(String(format: "%02d", m % 60))m" : "\(m)m"
  }
}
