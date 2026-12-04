import SwiftUI
import WidgetKit

@main
struct PunchWidgetsBundle: WidgetBundle {
  var body: some Widget {
    RemainingWidget()
    PunchWidget()
    ComboWidget()
    PunchLiveActivity()
    if #available(iOS 18.0, *) {
      PunchControl()
    }
  }
}

struct RemainingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "RemainingWidget", provider: PunchProvider()) { RemainingView(entry: $0) }
      .configurationDisplayName("Remaining time")
      .description("Live countdown to your punch-out time.")
      .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

struct PunchWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "PunchWidget", provider: PunchProvider()) { PunchView(entry: $0) }
      .configurationDisplayName("Punch in")
      .description("One tap to punch in. The app doesn't open.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
  }
}

struct ComboWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ComboWidget", provider: PunchProvider()) { ComboView(entry: $0) }
      .configurationDisplayName("Remaining + Punch")
      .description("Countdown with a punch in/out button.")
      .supportedFamilies([.systemSmall, .accessoryRectangular])
  }
}
