import ActivityKit
import Foundation

/// The live countdown's data. Compiled into the app (which starts, updates and ends the
/// activity) and the widget extension (which draws it, see LiveActivityView.swift).
struct PunchActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var onBreak: Bool
    var expectedOut: Date
    var breakStart: Date?
  }

  /// Identifies one punch-in, so an activity the user swiped away isn't started again for it.
  var punchIn: Date
}

/// Starts, updates and ends the Live Activity from the shared state (mirror of Android's
/// LiveCountdown.kt). Only the app process may do this: the punch intents are
/// LiveActivityIntents, so iOS runs them in the app even when tapped on a widget or control.
///
/// iOS ends a Live Activity after 8 hours. If the app is opened later in the same shift,
/// the next sync starts a fresh one.
enum LiveCountdown {
  @MainActor
  static func sync() async {
    guard Bundle.main.bundleURL.pathExtension != "appex" else { return }
    let enabled = SharedStore.state()?["liveCountdown"] as? Bool ?? false
    let s = SharedStore.snapshot()
    let all = Activity<PunchActivityAttributes>.activities
    let working = s.phase == .working || s.phase == .onBreak
    guard enabled, working, let pin = s.punchIn, let out = s.expectedOut else {
      for a in all { await a.end(nil, dismissalPolicy: .immediate) }
      return
    }

    let state = PunchActivityAttributes.ContentState(
      onBreak: s.phase == .onBreak, expectedOut: out, breakStart: s.breakStart)
    let content = ActivityContent(state: state, staleDate: nil)
    let mine = all.filter { $0.attributes.punchIn == pin }
    // No await between reading the list and request(), so two syncs can't both start one.
    if let live = mine.first(where: { $0.activityState == .active || $0.activityState == .stale }) {
      if live.content.state != state { await live.update(content) }
    } else if !mine.contains(where: { $0.activityState == .dismissed }),
              ActivityAuthorizationInfo().areActivitiesEnabled {
      _ = try? Activity.request(attributes: PunchActivityAttributes(punchIn: pin), content: content, pushType: nil)
    }
    // Activities from an earlier punch-in, or ones iOS ended after 8 hours.
    for a in all where a.attributes.punchIn != pin || a.activityState == .ended {
      await a.end(nil, dismissalPolicy: .immediate)
    }
  }

  static var enabledInSettings: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }
}
