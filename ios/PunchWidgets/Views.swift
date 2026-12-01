import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Theme

struct WPal {
  let bg, text, dim, accent, success, warning, danger, pill: Color

  static func of(_ s: ColorScheme) -> WPal {
    s == .dark
      ? WPal(bg: Color(hex: 0x15181E), text: Color(hex: 0xF2F4F7), dim: Color(hex: 0x8B93A1),
             accent: Color(hex: 0x5B8CFF), success: Color(hex: 0x2BC48A), warning: Color(hex: 0xF5A524),
             danger: Color(hex: 0xFF6369), pill: Color(hex: 0x262B34))
      : WPal(bg: .white, text: Color(hex: 0x101318), dim: Color(hex: 0x69707D),
             accent: Color(hex: 0x2F6BFF), success: Color(hex: 0x17A66A), warning: Color(hex: 0xE08A00),
             danger: Color(hex: 0xE5484D), pill: Color(hex: 0xEEF0F3))
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
  }
}

/// Applies the user's widget theme override (System / Light / Dark) and the container background.
struct Themed<Content: View>: View {
  @Environment(\.colorScheme) private var system
  @Environment(\.widgetFamily) private var family
  let pref: String
  @ViewBuilder let content: (WPal) -> Content

  var body: some View {
    let scheme: ColorScheme = pref == "dark" ? .dark : pref == "light" ? .light : system
    let p = WPal.of(scheme)
    let accessory = family == .accessoryCircular || family == .accessoryRectangular || family == .accessoryInline
    content(p)
      .environment(\.colorScheme, scheme)
      .containerBackground(for: .widget) {
        if accessory { Color.clear } else { p.bg }
      }
  }
}

func dur(_ t: TimeInterval, signed: Bool = false) -> String {
  let s = Int(abs(t))
  let h = s / 3600, m = (s % 3600) / 60
  let body = h > 0 ? "\(h)h \(String(format: "%02d", m))m" : "\(m)m"
  return signed ? (t < 0 ? "−" : "+") + body : body
}

private func rounded(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font {
  .system(size: size, weight: weight, design: .rounded)
}

// MARK: - Shared status block

/// Label + live timer + subtitle, used by Remaining and Combo.
struct StatusBlock: View {
  let entry: PunchEntry
  let p: WPal
  var bigSize: CGFloat = 34

  var body: some View {
    let s = entry.snap
    let now = entry.date
    VStack(alignment: .leading, spacing: 2) {
      switch s.phase {
      case .noSetup:
        label("PunchTime", p.dim)
        Text("Set up").font(rounded(bigSize)).foregroundStyle(p.text)
        sub("Open the app")
      case .idle:
        label("Not punched in", p.dim)
        Text(s.requiredSpan > 0 ? dur(s.requiredSpan) : "Day off")
          .font(rounded(bigSize)).foregroundStyle(p.text).minimumScaleFactor(0.6)
        sub(s.requiredSpan > 0 ? "Shift length" : "No work today")
      case .leave:
        label("Today", p.accent)
        Text("On leave").font(rounded(bigSize - 4)).foregroundStyle(p.text)
        sub("Enjoy your day")
      case .working:
        if let out = s.expectedOut, out > now {
          label("Remaining", p.dim)
          Text(out, style: .timer)
            .font(rounded(bigSize)).monospacedDigit().foregroundStyle(p.text)
            .contentTransition(.numericText())
          sub("Out \(out.formatted(date: .omitted, time: .shortened))")
        } else {
          label("Overtime", p.success)
          HStack(spacing: 0) {
            Text("+")
            Text(s.expectedOut ?? now, style: .timer).monospacedDigit()
          }
          .font(rounded(bigSize)).foregroundStyle(p.success)
          sub("Since \((s.expectedOut ?? now).formatted(date: .omitted, time: .shortened))")
        }
      case .onBreak:
        label("On break", p.warning)
        Text(s.breakStart ?? now, style: .timer)
          .font(rounded(bigSize)).monospacedDigit().foregroundStyle(p.text)
        sub("Out \((s.expectedOut ?? now).formatted(date: .omitted, time: .shortened))")
      case .done:
        label("Done ✓", p.success)
        Text(dur(s.worked)).font(rounded(bigSize)).foregroundStyle(p.text).minimumScaleFactor(0.6)
        let ot = s.overtime
        sub(ot >= 0 ? "\(dur(ot, signed: true)) overtime" : "\(dur(-ot)) short", ot >= 0 ? p.success : p.danger)
      }
    }
    .lineLimit(1)
  }

  private func label(_ t: String, _ c: Color) -> some View {
    Text(t.uppercased()).font(.system(size: 11, weight: .bold)).kerning(0.6).foregroundStyle(c)
  }

  private func sub(_ t: String, _ c: Color? = nil) -> some View {
    Text(t).font(.system(size: 13, weight: .medium)).foregroundStyle(c ?? p.dim)
  }
}

/// Live progress ring (WidgetKit animates it on its own between punchIn and expectedOut).
struct MiniRing: View {
  let snap: SharedStore.Snap
  let color: Color

  var body: some View {
    Group {
      if let pin = snap.punchIn, let out = snap.expectedOut, out > pin,
         snap.phase == .working || snap.phase == .onBreak {
        ProgressView(timerInterval: pin...out, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
          .progressViewStyle(.circular)
      } else {
        ProgressView(value: snap.phase == .done ? 1 : 0).progressViewStyle(.circular)
      }
    }
    .tint(color)
    .frame(width: 26, height: 26)
  }
}

// MARK: - Remaining

struct RemainingView: View {
  @Environment(\.widgetFamily) private var family
  let entry: PunchEntry

  var body: some View {
    Themed(pref: entry.snap.theme) { p in
      switch family {
      case .accessoryCircular: RemainingCircular(entry: entry)
      case .accessoryRectangular: AccessoryStatus(entry: entry)
      case .accessoryInline: RemainingInline(entry: entry)
      default:
        VStack(alignment: .leading) {
          HStack {
            Image(systemName: "clock.fill").foregroundStyle(p.accent)
            Spacer()
            MiniRing(snap: entry.snap, color: entry.snap.phase == .onBreak ? p.warning : p.accent)
          }
          Spacer(minLength: 4)
          StatusBlock(entry: entry, p: p, bigSize: 30)
        }
      }
    }
  }
}

struct RemainingCircular: View {
  let entry: PunchEntry
  var body: some View {
    let s = entry.snap
    ZStack {
      AccessoryWidgetBackground()
      if let pin = s.punchIn, let out = s.expectedOut, out > entry.date, out > pin, s.phase == .working {
        ProgressView(timerInterval: pin...out, countsDown: true) {
          EmptyView()
        } currentValueLabel: {
          Text(out, style: .timer).font(.system(size: 12, weight: .semibold)).monospacedDigit()
            .multilineTextAlignment(.center)
        }
        .progressViewStyle(.circular)
      } else {
        VStack(spacing: 0) {
          Image(systemName: icon(s.phase)).font(.system(size: 16, weight: .semibold))
          Text(short(s)).font(.system(size: 11, weight: .semibold)).minimumScaleFactor(0.6)
        }
        .widgetAccentable()
      }
    }
  }

  private func icon(_ p: SharedStore.Phase) -> String {
    switch p {
    case .done: return "checkmark"
    case .onBreak: return "cup.and.saucer.fill"
    case .working: return "plus"
    case .leave: return "sun.max.fill"
    default: return "clock"
    }
  }

  private func short(_ s: SharedStore.Snap) -> String {
    switch s.phase {
    case .done: return dur(s.overtime, signed: true)
    case .working: return dur(s.overtime)
    case .onBreak: return "Break"
    case .leave: return "Leave"
    case .noSetup: return "Setup"
    case .idle: return "Not in"
    }
  }
}

struct RemainingInline: View {
  let entry: PunchEntry
  var body: some View {
    let s = entry.snap
    switch s.phase {
    case .working:
      if let out = s.expectedOut, out > entry.date {
        Label { Text(out, style: .timer) } icon: { Image(systemName: "timer") }
      } else {
        Label("Overtime — punch out", systemImage: "checkmark.circle")
      }
    case .onBreak:
      Label("On break · out \((s.expectedOut ?? entry.date).formatted(date: .omitted, time: .shortened))", systemImage: "cup.and.saucer")
    case .done:
      Label("Done · \(dur(s.worked))", systemImage: "checkmark.circle")
    default:
      Label("Not punched in", systemImage: "clock")
    }
  }
}

/// Lock-screen rectangular: status + (optionally) a punch button.
struct AccessoryStatus: View {
  let entry: PunchEntry
  var withButton = false

  var body: some View {
    let s = entry.snap
    HStack(spacing: 6) {
      VStack(alignment: .leading, spacing: 0) {
        switch s.phase {
        case .working:
          if let out = s.expectedOut, out > entry.date {
            Text("Remaining").font(.system(size: 12, weight: .semibold)).widgetAccentable()
            Text(out, style: .timer).font(rounded(22)).monospacedDigit()
            Text("Out \(out.formatted(date: .omitted, time: .shortened))").font(.system(size: 12))
          } else {
            Text("Overtime").font(.system(size: 12, weight: .semibold)).widgetAccentable()
            Text(s.expectedOut ?? entry.date, style: .timer).font(rounded(22)).monospacedDigit()
            Text("Punch out anytime").font(.system(size: 12))
          }
        case .onBreak:
          Text("On break").font(.system(size: 12, weight: .semibold)).widgetAccentable()
          Text(s.breakStart ?? entry.date, style: .timer).font(rounded(22)).monospacedDigit()
          Text("Out \((s.expectedOut ?? entry.date).formatted(date: .omitted, time: .shortened))").font(.system(size: 12))
        case .done:
          Text("Done ✓").font(.system(size: 12, weight: .semibold)).widgetAccentable()
          Text(dur(s.worked)).font(rounded(22))
          Text("\(dur(s.overtime, signed: true)) overtime").font(.system(size: 12))
        case .leave:
          Text("On leave").font(rounded(20))
        default:
          Text("Not punched in").font(.system(size: 12, weight: .semibold)).widgetAccentable()
          Text(s.requiredSpan > 0 ? dur(s.requiredSpan) : "Day off").font(rounded(22))
          if s.requiredSpan > 0 {
            Text("Shift length").font(.system(size: 12))
          }
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      .frame(maxWidth: .infinity, alignment: .leading)

      if withButton, let intent = primaryIntent(s.phase) {
        Button(intent: intent.0) {
          Image(systemName: intent.1)
            .font(.system(size: 20, weight: .bold))
            .frame(width: 40, height: 40)
            .background(Circle().fill(.white.opacity(0.2)))
        }
        .buttonStyle(.plain)
        .widgetAccentable()
      }
    }
  }
}

func primaryIntent(_ phase: SharedStore.Phase) -> (any AppIntent, String)? {
  switch phase {
  case .idle, .leave: return (PunchInIntent(), "arrow.right.to.line")
  case .working: return (PunchOutIntent(), "rectangle.portrait.and.arrow.right")
  case .onBreak: return (EndBreakIntent(), "play.fill")
  default: return nil
  }
}

// MARK: - Punch

struct PunchView: View {
  @Environment(\.widgetFamily) private var family
  let entry: PunchEntry

  var body: some View {
    Themed(pref: entry.snap.theme) { p in
      if family == .accessoryCircular {
        PunchCircular(entry: entry)
      } else {
        PunchSmall(entry: entry, p: p)
      }
    }
  }
}

struct PunchSmall: View {
  let entry: PunchEntry
  let p: WPal

  var body: some View {
    let s = entry.snap
    ZStack {
      if entry.justPunched {
        // Confirmation state right after the tap.
        VStack(spacing: 6) {
          Image(systemName: "checkmark")
            .font(.system(size: 30, weight: .heavy))
            .foregroundStyle(.white)
            .frame(width: 64, height: 64)
            .background(Circle().fill(p.success))
          Text("Punched in").font(rounded(17)).foregroundStyle(p.text)
          if let out = s.expectedOut {
            Text("Out \(out.formatted(date: .omitted, time: .shortened))")
              .font(.system(size: 13, weight: .medium)).foregroundStyle(p.dim)
          }
        }
        .transition(.scale(scale: 0.4).combined(with: .opacity))
        .id("confirm")
      } else {
        switch s.phase {
        case .noSetup:
          VStack(spacing: 6) {
            Image(systemName: "gearshape.fill").font(.system(size: 28)).foregroundStyle(p.accent)
            Text("Open PunchTime\nto set up").font(.system(size: 13, weight: .semibold))
              .multilineTextAlignment(.center).foregroundStyle(p.text)
          }
        case .idle, .leave:
          Button(intent: PunchInIntent()) {
            VStack(spacing: 6) {
              Image(systemName: "arrow.right.to.line")
                .font(.system(size: 26, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 64, height: 64)
                .background(Circle().fill(p.accent))
              Text("Punch in").font(rounded(17)).foregroundStyle(p.text)
              Text(s.requiredSpan > 0 ? "\(dur(s.requiredSpan)) shift" : "Day off")
                .font(.system(size: 12, weight: .medium)).foregroundStyle(p.dim)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .invalidatableContent()
          .transition(.opacity)
          .id("idle")
        case .working, .onBreak, .done:
          punchedIn(s)
            .transition(.push(from: .bottom))
            .id("in")
        }
      }
    }
    .animation(.spring(duration: 0.45, bounce: 0.35), value: entry.justPunched)
  }

  @ViewBuilder
  private func punchedIn(_ s: SharedStore.Snap) -> some View {
    VStack(spacing: 4) {
      Image(systemName: s.phase == .onBreak ? "cup.and.saucer.fill" : "checkmark")
        .font(.system(size: 15, weight: .heavy))
        .foregroundStyle(.white)
        .frame(width: 32, height: 32)
        .background(Circle().fill(s.phase == .onBreak ? p.warning : p.success))
      switch s.phase {
      case .done:
        Text("Worked \(dur(s.worked))").font(rounded(15)).foregroundStyle(p.text)
        Text(s.overtime >= 0 ? "\(dur(s.overtime, signed: true)) overtime" : "\(dur(-s.overtime)) short")
          .font(.system(size: 12, weight: .medium)).foregroundStyle(s.overtime >= 0 ? p.success : p.danger)
        pill("Resume", PunchInIntent(), primary: false)
      case .onBreak:
        Text("On break").font(rounded(15)).foregroundStyle(p.warning)
        Text(s.breakStart ?? entry.date, style: .timer).monospacedDigit()
          .font(.system(size: 12, weight: .medium)).foregroundStyle(p.dim).multilineTextAlignment(.center)
        pill("End break", EndBreakIntent(), primary: true)
      default:
        Text("In \((s.punchIn ?? entry.date).formatted(date: .omitted, time: .shortened))")
          .font(rounded(15)).foregroundStyle(p.text)
        Text("Out \((s.expectedOut ?? entry.date).formatted(date: .omitted, time: .shortened))")
          .font(.system(size: 13, weight: .medium)).foregroundStyle(p.dim)
        pill("Punch out", PunchOutIntent(), primary: (s.expectedOut ?? .distantFuture) <= entry.date)
      }
    }
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }

  private func pill(_ title: String, _ intent: some AppIntent, primary: Bool) -> some View {
    Button(intent: intent) {
      Text(title)
        .font(.system(size: 12, weight: .bold))
        .foregroundStyle(primary ? .white : p.text)
        .padding(.horizontal, 14)
        .frame(height: 28)
        .background(Capsule().fill(primary ? p.accent : p.pill))
    }
    .buttonStyle(.plain)
    .padding(.top, 4)
  }
}

struct PunchCircular: View {
  let entry: PunchEntry
  var body: some View {
    let s = entry.snap
    ZStack {
      AccessoryWidgetBackground()
      switch s.phase {
      case .idle, .leave:
        Button(intent: PunchInIntent()) {
          VStack(spacing: 1) {
            Image(systemName: "arrow.right.to.line").font(.system(size: 18, weight: .bold))
            Text("Punch").font(.system(size: 10, weight: .semibold))
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .buttonStyle(.plain)
        .widgetAccentable()
      case .working, .onBreak:
        VStack(spacing: 0) {
          Image(systemName: entry.justPunched ? "checkmark.circle.fill" : "checkmark").font(.system(size: 15, weight: .bold))
            .widgetAccentable()
          Text((s.punchIn ?? entry.date).formatted(date: .omitted, time: .shortened))
            .font(.system(size: 10, weight: .semibold)).minimumScaleFactor(0.6)
        }
      case .done:
        VStack(spacing: 0) {
          Image(systemName: "checkmark.seal").font(.system(size: 15, weight: .bold))
          Text(dur(s.overtime, signed: true)).font(.system(size: 10, weight: .semibold)).minimumScaleFactor(0.6)
        }
      case .noSetup:
        Image(systemName: "gearshape")
      }
    }
  }
}

// MARK: - Combo

struct ComboView: View {
  @Environment(\.widgetFamily) private var family
  let entry: PunchEntry

  var body: some View {
    Themed(pref: entry.snap.theme) { p in
      if family == .accessoryRectangular {
        AccessoryStatus(entry: entry, withButton: true)
      } else {
        ComboSmall(entry: entry, p: p)
      }
    }
  }
}

struct ComboSmall: View {
  let entry: PunchEntry
  let p: WPal

  var body: some View {
    let s = entry.snap
    VStack(alignment: .leading, spacing: 0) {
      if entry.justPunched {
        HStack(spacing: 6) {
          Image(systemName: "checkmark.circle.fill").foregroundStyle(p.success)
          Text("Punched in").font(.system(size: 13, weight: .bold)).foregroundStyle(p.success)
        }
        .transition(.move(edge: .top).combined(with: .opacity))
        .padding(.bottom, 4)
      }
      StatusBlock(entry: entry, p: p, bigSize: 28)
      Spacer(minLength: 6)
      if let (intent, title, primary) = action(s) {
        Button(intent: intent) {
          Text(title)
            .font(.system(size: 14, weight: .bold))
            .foregroundStyle(primary ? .white : p.text)
            .frame(maxWidth: .infinity)
            .frame(height: 34)
            .background(Capsule().fill(primary ? p.accent : p.pill))
        }
        .buttonStyle(.plain)
        .invalidatableContent()
      }
    }
    .animation(.spring(duration: 0.4, bounce: 0.3), value: entry.justPunched)
  }

  private func action(_ s: SharedStore.Snap) -> (any AppIntent, String, Bool)? {
    switch s.phase {
    case .idle, .leave: return (PunchInIntent(), "Punch in", true)
    case .working: return (PunchOutIntent(), "Punch out", (s.expectedOut ?? .distantFuture) <= entry.date)
    case .onBreak: return (EndBreakIntent(), "End break", true)
    default: return nil
    }
  }
}
