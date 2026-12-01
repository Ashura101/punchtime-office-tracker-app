import Foundation
import WidgetKit

/// Called from RCTPunchBridge.mm (WidgetCenter has no Objective-C API).
@objc(PunchWidgetReloader)
public final class PunchWidgetReloader: NSObject {
  @objc public static func reloadAll() {
    WidgetCenter.shared.reloadAllTimelines()
  }
}
