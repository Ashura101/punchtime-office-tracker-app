import AppIntents
import WidgetKit

/// Runs inside the widget extension: tapping punches in without opening the app.
struct PunchInIntent: AppIntent {
  static var title: LocalizedStringResource = "Punch In"
  static var description = IntentDescription("Record your punch-in time now.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.punchIn()
    SharedStore.didChange()
    return .result()
  }
}

struct PunchOutIntent: AppIntent {
  static var title: LocalizedStringResource = "Punch Out"
  static var description = IntentDescription("Record your punch-out time now.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.punchOut()
    SharedStore.didChange()
    return .result()
  }
}

struct EndBreakIntent: AppIntent {
  static var title: LocalizedStringResource = "End Break"
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.endBreak()
    SharedStore.didChange()
    return .result()
  }
}

struct StartBreakIntent: AppIntent {
  static var title: LocalizedStringResource = "Start Break"
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.startBreak()
    SharedStore.didChange()
    return .result()
  }
}

/// The one-button action used by the Control: does whatever comes next.
struct TogglePunchIntent: AppIntent {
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
    return .result()
  }
}
