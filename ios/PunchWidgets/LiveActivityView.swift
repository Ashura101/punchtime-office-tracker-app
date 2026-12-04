import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// The Live Activity's look: Lock Screen banner and Dynamic Island. The time is a live
/// `.timer` text, so it ticks by itself; after the punch-out time it counts overtime up.
struct PunchLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PunchActivityAttributes.self) { ctx in
      LiveBanner(state: ctx.state, punchIn: ctx.attributes.punchIn)
        .padding(16)
        .activityBackgroundTint(Color(hex: 0x15181E).opacity(0.92))
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { ctx in
      let st = ctx.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          VStack(alignment: .leading, spacing: 2) {
            Text(LiveText.caption(st)).font(.caption).foregroundStyle(.secondary)
            LiveText.timer(st).font(.title2.monospacedDigit().weight(.semibold))
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          LiveButton(onBreak: st.onBreak).padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          LiveProgress(state: st, punchIn: ctx.attributes.punchIn)
        }
      } compactLeading: {
        Image(systemName: st.onBreak ? "cup.and.saucer.fill" : "clock.fill")
          .foregroundStyle(LiveText.tint(st))
      } compactTrailing: {
        LiveText.timer(st).monospacedDigit().frame(maxWidth: 64).foregroundStyle(LiveText.tint(st))
      } minimal: {
        Image(systemName: st.onBreak ? "cup.and.saucer.fill" : "clock.fill")
          .foregroundStyle(LiveText.tint(st))
      }
      .keylineTint(LiveText.tint(st))
    }
  }
}

private enum LiveText {
  static let accent = Color(hex: 0x5B8CFF)
  static let warning = Color(hex: 0xF5A524)

  static func tint(_ s: PunchActivityAttributes.ContentState) -> Color { s.onBreak ? warning : accent }

  static func caption(_ s: PunchActivityAttributes.ContentState) -> String {
    let f = DateFormatter()
    f.timeStyle = .short
    f.dateStyle = .none
    if s.onBreak, let b = s.breakStart { return "On break since \(f.string(from: b))" }
    return "Punch out at \(f.string(from: s.expectedOut))"
  }

  /// Counts down to the punch-out time, then up (overtime). On a break: time on the break.
  static func timer(_ s: PunchActivityAttributes.ContentState) -> Text {
    if s.onBreak, let b = s.breakStart { return Text(b, style: .timer) }
    return Text(s.expectedOut, style: .timer)
  }
}

private struct LiveBanner: View {
  let state: PunchActivityAttributes.ContentState
  let punchIn: Date

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .center) {
        VStack(alignment: .leading, spacing: 2) {
          Text(LiveText.caption(state)).font(.subheadline).foregroundStyle(Color(hex: 0x8B93A1))
          LiveText.timer(state)
            .font(.system(size: 34, weight: .bold).monospacedDigit())
            .foregroundStyle(.white)
        }
        Spacer(minLength: 8)
        LiveButton(onBreak: state.onBreak)
      }
      LiveProgress(state: state, punchIn: punchIn)
    }
  }
}

private struct LiveProgress: View {
  let state: PunchActivityAttributes.ContentState
  let punchIn: Date

  var body: some View {
    // Fills from punch-in to punch-out on its own; full once overtime starts.
    ProgressView(timerInterval: punchIn...max(state.expectedOut, punchIn.addingTimeInterval(1)), countsDown: false) {
      EmptyView()
    } currentValueLabel: {
      EmptyView()
    }
    .tint(LiveText.tint(state))
  }
}

/// Runs in the app process (LiveActivityIntent), so the punch also updates or ends this activity.
private struct LiveButton: View {
  let onBreak: Bool

  var body: some View {
    Group {
      if onBreak {
        Button(intent: EndBreakIntent()) { label("End break", "play.fill") }
      } else {
        Button(intent: PunchOutIntent()) { label("Punch out", "rectangle.portrait.and.arrow.right") }
      }
    }
    .buttonStyle(.plain)
  }

  private func label(_ title: String, _ symbol: String) -> some View {
    Label(title, systemImage: symbol)
      .font(.subheadline.weight(.semibold))
      .foregroundStyle(.white)
      .padding(.horizontal, 14)
      .padding(.vertical, 9)
      .background(Capsule().fill(onBreak ? LiveText.warning : LiveText.accent))
  }
}
