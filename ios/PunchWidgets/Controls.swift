import AppIntents
import SwiftUI
import WidgetKit

/// iOS 18 Control: one button for Control Center, the Lock Screen's bottom buttons and
/// the Action button. Tapping runs TogglePunchIntent in the background.
@available(iOS 18.0, *)
struct PunchControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "com.punchtime.PunchControl", provider: PunchControlProvider()) { value in
      ControlWidgetButton(action: TogglePunchIntent()) {
        Label(value.title, systemImage: value.symbol)
        Text(value.subtitle)
      }
    }
    .displayName("Punch in or out")
    .description("Punch in, punch out or end your break with one tap.")
  }
}

@available(iOS 18.0, *)
struct PunchControlValue {
  var title: String
  var subtitle: String
  var symbol: String

  static func from(_ s: SharedStore.Snap) -> PunchControlValue {
    let fmt = DateFormatter()
    fmt.timeStyle = .short
    switch s.phase {
    case .noSetup: return .init(title: "PunchTime", subtitle: "Open to set up", symbol: "clock")
    case .idle: return .init(title: "Punch in", subtitle: "Not punched in", symbol: "arrow.right.to.line")
    case .leave: return .init(title: "Punch in", subtitle: "On leave today", symbol: "arrow.right.to.line")
    case .working:
      return .init(title: "Punch out", subtitle: s.expectedOut.map { "Out \(fmt.string(from: $0))" } ?? "Working",
                   symbol: "rectangle.portrait.and.arrow.right")
    case .onBreak: return .init(title: "End break", subtitle: "On break", symbol: "play.fill")
    case .done: return .init(title: "Punched out", subtitle: "Done for today", symbol: "checkmark.circle")
    }
  }
}

@available(iOS 18.0, *)
struct PunchControlProvider: ControlValueProvider {
  var previewValue: PunchControlValue {
    .init(title: "Punch in", subtitle: "Not punched in", symbol: "arrow.right.to.line")
  }

  func currentValue() async throws -> PunchControlValue {
    .from(SharedStore.snapshot())
  }
}
