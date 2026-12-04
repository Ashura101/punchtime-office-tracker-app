import Foundation
import UIKit
import UserNotifications
import WidgetKit

/// Called from RCTPunchBridge.mm (WidgetCenter has no Objective-C API).
@objc(PunchWidgetReloader)
public final class PunchWidgetReloader: NSObject {
  /// After every app persist: widgets, controls, reminders, quick actions and the Live Activity.
  @objc public static func reloadAll() {
    SharedStore.didChange()
    DispatchQueue.main.async { QuickActions.update() }
    Task { await LiveCountdown.sync() }
  }

  /// Live Activities are allowed for PunchTime (Settings > PunchTime > Live Activities).
  @objc public static func liveActivitiesEnabled() -> Bool { LiveCountdown.enabledInSettings }

  @objc public static func requestNotifications(_ done: @escaping (Bool) -> Void) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
      if granted { Reminders.reschedule() }
      done(granted)
    }
  }

  /// Synchronous on purpose (JS asks for it while rendering Settings); the answer is quick.
  @objc public static func notificationsEnabled() -> Bool {
    let sem = DispatchSemaphore(value: 0)
    var enabled = false
    UNUserNotificationCenter.current().getNotificationSettings { s in
      enabled = s.authorizationStatus == .authorized || s.authorizationStatus == .provisional
      sem.signal()
    }
    _ = sem.wait(timeout: .now() + 1)
    return enabled
  }
}

/// Long-press app icon actions. They open the app (iOS always does), after the punch is made.
enum QuickActions {
  static let punchIn = "com.punchtime.punchIn"
  static let punchOut = "com.punchtime.punchOut"
  static let startBreak = "com.punchtime.startBreak"
  static let endBreak = "com.punchtime.endBreak"

  static func update() {
    func item(_ type: String, _ title: String, _ symbol: String) -> UIApplicationShortcutItem {
      UIApplicationShortcutItem(type: type, localizedTitle: title, localizedSubtitle: nil,
                                icon: UIApplicationShortcutIcon(systemImageName: symbol), userInfo: nil)
    }
    let s = SharedStore.snapshot()
    switch s.phase {
    case .idle, .leave: UIApplication.shared.shortcutItems = [item(punchIn, "Punch in", "arrow.right.to.line")]
    case .working:
      UIApplication.shared.shortcutItems = [
        item(punchOut, "Punch out", "rectangle.portrait.and.arrow.right"),
        item(startBreak, "Start break", "pause.fill"),
      ]
    case .onBreak:
      UIApplication.shared.shortcutItems = [
        item(endBreak, "End break", "play.fill"),
        item(punchOut, "Punch out", "rectangle.portrait.and.arrow.right"),
      ]
    case .done: UIApplication.shared.shortcutItems = [item(punchIn, "Resume", "arrow.uturn.right")]
    case .noSetup: UIApplication.shared.shortcutItems = []
    }
  }

  /// @return true if the shortcut was ours.
  @discardableResult
  static func perform(_ item: UIApplicationShortcutItem) -> Bool {
    switch item.type {
    case punchIn: SharedStore.punchIn()
    case punchOut: SharedStore.punchOut()
    case startBreak: SharedStore.startBreak()
    case endBreak: SharedStore.endBreak()
    default: return false
    }
    SharedStore.didChange()
    update()
    Task { await LiveCountdown.sync() }
    return true
  }
}
