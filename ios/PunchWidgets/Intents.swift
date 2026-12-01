import AppIntents
import WidgetKit

/// Runs inside the widget extension: tapping punches in without opening the app.
struct PunchInIntent: AppIntent {
  static var title: LocalizedStringResource = "Punch In"
  static var description = IntentDescription("Record your punch-in time now.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.punchIn()
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}

struct PunchOutIntent: AppIntent {
  static var title: LocalizedStringResource = "Punch Out"
  static var description = IntentDescription("Record your punch-out time now.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.punchOut()
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}

struct EndBreakIntent: AppIntent {
  static var title: LocalizedStringResource = "End Break"
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult {
    SharedStore.endBreak()
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}
