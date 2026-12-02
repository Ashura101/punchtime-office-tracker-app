import WidgetKit

struct PunchEntry: TimelineEntry {
  let date: Date
  let snap: SharedStore.Snap
  /// True right after a punch-in from the widget → shows the confirmation state.
  var justPunched: Bool = false
}

/// How long the "Punched in ✓" confirmation stays on the widget.
let confirmWindow: TimeInterval = 4

struct PunchProvider: TimelineProvider {
  func placeholder(in context: Context) -> PunchEntry {
    let now = Date()
    return PunchEntry(
      date: now,
      snap: .init(
        phase: .working,
        punchIn: now.addingTimeInterval(-3 * 3600),
        expectedOut: now.addingTimeInterval(6 * 3600 + 15 * 60),
        requiredSpan: 9.25 * 3600
      )
    )
  }

  func getSnapshot(in context: Context, completion: @escaping (PunchEntry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : PunchEntry(date: Date(), snap: SharedStore.snapshot()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<PunchEntry>) -> Void) {
    let now = Date()
    let snap = SharedStore.snapshot()
    var entries: [PunchEntry] = []
    // Runs at least at midnight: keeps the reminder queue (e.g. "Forgot to punch in?") current.
    Reminders.reschedule()

    // Fresh punch-in → brief confirmation, then the normal state.
    if snap.phase == .working, let pin = snap.punchIn, now.timeIntervalSince(pin) < confirmWindow {
      entries.append(PunchEntry(date: now, snap: snap, justPunched: true))
      entries.append(PunchEntry(date: pin.addingTimeInterval(confirmWindow), snap: snap))
    } else {
      entries.append(PunchEntry(date: now, snap: snap))
    }
    // Flip labels to "Overtime" exactly at punch-out time (the timer text keeps ticking on its own).
    if (snap.phase == .working || snap.phase == .onBreak), let out = snap.expectedOut, out > now {
      entries.append(PunchEntry(date: out, snap: snap))
    }

    // Timer text and the progress ring are rendered live by the system, so the only
    // reload we need is at midnight (new day). Punches reload explicitly via
    // WidgetCenter, so the extension runs only a handful of times a day.
    let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86_400)).addingTimeInterval(5)
    completion(Timeline(entries: entries, policy: .after(midnight)))
  }
}
