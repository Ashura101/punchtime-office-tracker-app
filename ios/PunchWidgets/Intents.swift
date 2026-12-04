import AppIntents
import WidgetKit

/// Widget, Control and Live Activity buttons. They're LiveActivityIntents and are compiled into
/// both the app and the extension, so iOS runs perform() in the app's process, in the background:
/// the app doesn't open, and the punch can start, update or end the Live Activity.
struct PunchInIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Punch In"
  static var description = IntentDescription("Record your punch-in time now.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.punchIn()
    SharedStore.didChange()
    await LiveCountdown.sync()
    return .result()
  }
}

struct PunchOutIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Punch Out"
  static var description = IntentDescription("Record your punch-out time now.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.punchOut()
    SharedStore.didChange()
    await LiveCountdown.sync()
    return .result()
  }
}

struct EndBreakIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "End Break"
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.endBreak()
    SharedStore.didChange()
    await LiveCountdown.sync()
    return .result()
  }
}

struct StartBreakIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Start Break"
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.startBreak()
    SharedStore.didChange()
    await LiveCountdown.sync()
    return .result()
  }
}

/// The one-button action used by the Control: does whatever comes next.
struct TogglePunchIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Punch In or Out"
  static var description = IntentDescription("Punch in, punch out, or end your break.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    switch SharedStore.snapshot().phase {
    case .idle, .leave: SharedStore.punchIn()
    case .working: SharedStore.punchOut()
    case .onBreak: SharedStore.endBreak()
    case .done, .noSetup: break // nothing to do; the app handles resuming
    }
    SharedStore.didChange()
    await LiveCountdown.sync()
    return .result()
  }
}
