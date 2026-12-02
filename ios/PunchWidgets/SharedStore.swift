import Foundation
import WidgetKit

/// Reads/writes the JSON the RN app keeps in the App Group (see `SharedState`
/// in src/domain/types.ts). Native code only punches in/out using the targets
/// the app pre-computed — all other maths lives in TypeScript.
enum SharedStore {
  static let appGroup = "group.com.punchtime.shared"
  static let stateKey = "state"
  static let archiveKey = "archive"

  static var defaults: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }

  static func now() -> Int64 { Int64(Date().timeIntervalSince1970) }

  static func todayKey(_ date: Date = Date()) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.calendar = Calendar(identifier: .gregorian)
    f.timeZone = .current
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
  }

  // MARK: raw JSON

  static func state() -> [String: Any]? {
    guard let raw = defaults.string(forKey: stateKey), let data = raw.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  private static func save(_ st: [String: Any]) {
    var st = st
    st["updatedAt"] = now()
    if let data = try? JSONSerialization.data(withJSONObject: st), let s = String(data: data, encoding: .utf8) {
      defaults.set(s, forKey: stateKey)
    }
  }

  private static func archive(_ rec: [String: Any]) {
    var arr: [Any] = []
    if let raw = defaults.string(forKey: archiveKey), let d = raw.data(using: .utf8),
       let a = (try? JSONSerialization.jsonObject(with: d)) as? [Any] {
      arr = a
    }
    arr.append(rec)
    if let data = try? JSONSerialization.data(withJSONObject: arr), let s = String(data: data, encoding: .utf8) {
      defaults.set(s, forKey: archiveKey)
    }
  }

  static func int(_ v: Any?) -> Int64? {
    if let n = v as? NSNumber { return n.int64Value }
    return nil
  }

  private static func breakTotal(_ breaks: [[String: Any]], until: Int64) -> Int64 {
    breaks.reduce(0) { t, b in
      guard let s = int(b["start"]) else { return t }
      return t + max(0, (int(b["end"]) ?? until) - s)
    }
  }

  /// Mirrors countFrom(): punch-in, or the shift start if early time doesn't count.
  private static func countFrom(_ today: [String: Any]) -> Int64? {
    guard let pin = int(today["punchIn"]) else { return nil }
    if let start = int(today["shiftStart"]), (today["earlyOvertime"] as? Bool) != true {
      return max(pin, start)
    }
    return pin
  }

  /// Mirrors dueOut() in src/domain/time.ts: when the required work is done.
  static func dueOut(_ today: [String: Any], now: Int64) -> Int64? {
    guard let from = countFrom(today) else { return nil }
    let until = int(today["punchOut"]) ?? now
    let breaks = today["breaks"] as? [[String: Any]] ?? []
    let overrun = max(0, breakTotal(breaks, until: until) - (int(today["scheduledBreakSec"]) ?? 0))
    return from + (int(today["requiredSpanSec"]) ?? 0) + overrun
  }

  /// Mirrors expectedOut(): dueOut, floored at shiftStart + span when early punch-out is off.
  static func expectedOut(_ today: [String: Any], now: Int64) -> Int64? {
    guard let due = dueOut(today, now: now) else { return nil }
    guard let start = int(today["shiftStart"]) else { return due }
    return max(due, start + (int(today["requiredSpanSec"]) ?? 0))
  }

  private static func weekdayJSON(_ st: [String: Any]) -> [String: Any]? {
    let idx = Calendar.current.component(.weekday, from: Date()) - 1 // 0 = Sunday
    guard let arr = st["weekday"] as? [[String: Any]], idx < arr.count else { return nil }
    return arr[idx]
  }

  private static func weekdayTarget(_ st: [String: Any]) -> (span: Int64, breaks: Int64) {
    guard let w = weekdayJSON(st) else { return (0, 0) }
    return (int(w["span"]) ?? 0, int(w["breaks"]) ?? 0)
  }

  /// Mirrors dayPolicy(): only present when early punch-out is off.
  private static func applyPolicy(_ st: [String: Any], to rec: inout [String: Any]) {
    guard let w = weekdayJSON(st), let start = int(w["start"]), (int(w["span"]) ?? 0) > 0 else { return }
    let cal = Calendar.current
    guard let at = cal.date(bySettingHour: Int(start / 3600), minute: Int(start % 3600 / 60), second: 0, of: Date())
    else { return }
    rec["shiftStart"] = Int64(at.timeIntervalSince1970)
    rec["earlyOvertime"] = (w["earlyOT"] as? Bool) ?? false
  }

  // MARK: snapshot

  enum Phase { case noSetup, idle, leave, working, onBreak, done }

  struct Snap {
    var phase: Phase
    var punchIn: Date?
    var punchOut: Date?
    var expectedOut: Date?
    var breakStart: Date?
    var requiredSpan: TimeInterval = 0
    var worked: TimeInterval = 0
    var theme: String = "system"
    /// When the required work is done; overtime counts from here.
    var dueOut: Date?

    var overtime: TimeInterval {
      guard let o = dueOut ?? expectedOut else { return 0 }
      return (punchOut ?? Date()).timeIntervalSince(o)
    }
  }

  static func snapshot() -> Snap {
    guard let st = state() else { return Snap(phase: .noSetup) }
    let theme = st["widgetTheme"] as? String ?? "system"
    let n = now()
    let today = (st["today"] as? [String: Any]).flatMap { $0["date"] as? String == todayKey() ? $0 : nil }
    let required = TimeInterval(int(today?["requiredSpanSec"]) ?? weekdayTarget(st).span)
    func d(_ v: Int64?) -> Date? { v.map { Date(timeIntervalSince1970: TimeInterval($0)) } }

    guard let t = today, let pin = int(t["punchIn"]) else {
      let leave = today?["leave"] as? String == "full"
      return Snap(phase: leave ? .leave : .idle, requiredSpan: required, theme: theme)
    }
    let pout = int(t["punchOut"])
    let breaks = t["breaks"] as? [[String: Any]] ?? []
    let open = breaks.last.flatMap { int($0["end"]) == nil ? int($0["start"]) : nil }
    let until = pout ?? n
    let worked = TimeInterval(max(0, until - (countFrom(t) ?? pin) - breakTotal(breaks, until: until)))
    let phase: Phase = pout != nil ? .done : open != nil ? .onBreak : .working
    return Snap(
      phase: phase, punchIn: d(pin), punchOut: d(pout), expectedOut: d(expectedOut(t, now: n)),
      breakStart: d(open), requiredSpan: required, worked: worked, theme: theme,
      dueOut: d(dueOut(t, now: n))
    )
  }

  // MARK: mutations (from App Intents)

  @discardableResult
  static func punchIn() -> Bool {
    guard var st = state() else { return false }
    let key = todayKey()
    var today = st["today"] as? [String: Any]
    if let t = today, t["date"] as? String != key {
      archive(t)
      today = nil
    }
    if today == nil {
      let w = weekdayTarget(st)
      var rec: [String: Any] = ["date": key, "breaks": [], "leave": "none", "requiredSpanSec": w.span, "scheduledBreakSec": w.breaks]
      applyPolicy(st, to: &rec)
      today = rec
    }
    guard var t = today else { return false }
    if int(t["punchIn"]) != nil && int(t["punchOut"]) == nil { return false }
    let n = now()
    if let out = int(t["punchOut"]) {
      // Resume after punch-out: the gap counts as a break.
      var breaks = t["breaks"] as? [[String: Any]] ?? []
      breaks.append(["start": out, "end": n])
      t["breaks"] = breaks
      t.removeValue(forKey: "punchOut")
    } else {
      t["punchIn"] = n
    }
    t["source"] = "widget"
    t["expectedOut"] = expectedOut(t, now: n)
    st["today"] = t
    save(st)
    return true
  }

  @discardableResult
  static func punchOut() -> Bool {
    guard var st = state(), var t = st["today"] as? [String: Any],
          t["date"] as? String == todayKey(), int(t["punchIn"]) != nil, int(t["punchOut"]) == nil
    else { return false }
    let n = now()
    t["breaks"] = (t["breaks"] as? [[String: Any]] ?? []).map { b in
      var b = b
      if int(b["end"]) == nil { b["end"] = n }
      return b
    }
    t["punchOut"] = n
    t["expectedOut"] = expectedOut(t, now: n)
    st["today"] = t
    save(st)
    return true
  }

  @discardableResult
  static func startBreak() -> Bool {
    guard var st = state(), var t = st["today"] as? [String: Any],
          t["date"] as? String == todayKey(), int(t["punchIn"]) != nil, int(t["punchOut"]) == nil
    else { return false }
    var breaks = t["breaks"] as? [[String: Any]] ?? []
    if let last = breaks.last, int(last["end"]) == nil { return false }
    let n = now()
    breaks.append(["start": n])
    t["breaks"] = breaks
    t["expectedOut"] = expectedOut(t, now: n)
    st["today"] = t
    save(st)
    return true
  }

  /// Seconds after midnight of `date`'s scheduled start, if that weekday is a workday.
  static func shiftBegin(_ st: [String: Any], on date: Date) -> Date? {
    let idx = Calendar.current.component(.weekday, from: date) - 1
    guard let arr = st["weekday"] as? [[String: Any]], idx < arr.count,
          let begin = int(arr[idx]["begin"]), (int(arr[idx]["span"]) ?? 0) > 0
    else { return nil }
    return Calendar.current.date(
      bySettingHour: Int(begin / 3600), minute: Int(begin % 3600 / 60), second: 0, of: date)
  }

  /// Runs every side effect of a punch-state change made from Swift (intents, quick actions).
  static func didChange() {
    WidgetCenter.shared.reloadAllTimelines()
    if #available(iOS 18.0, *) {
      ControlCenter.shared.reloadAllControls()
    }
    Reminders.reschedule()
  }

  @discardableResult
  static func endBreak() -> Bool {
    guard var st = state(), var t = st["today"] as? [String: Any] else { return false }
    let n = now()
    var changed = false
    t["breaks"] = (t["breaks"] as? [[String: Any]] ?? []).map { b in
      var b = b
      if int(b["end"]) == nil { b["end"] = n; changed = true }
      return b
    }
    guard changed else { return false }
    t["expectedOut"] = expectedOut(t, now: n)
    st["today"] = t
    save(st)
    return true
  }
}
