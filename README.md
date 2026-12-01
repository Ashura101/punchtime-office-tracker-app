# PunchTime

Office time tracker for iOS and Android: set your hours once, punch in (from the app or a widget), and get your exact punch-out time and a live countdown.

## Run

```sh
npm install
cd ios && bundle exec pod install && cd ..
npm run ios      # or: npm run android
```

## How it fits together

| Layer | Where | Notes |
| --- | --- | --- |
| Time math | `src/domain/time.ts` (+ tests) | expectedOut = punchIn + shift − leave + break overrun |
| App state | `src/store/useAppStore.ts` | zustand; persists through the native bridge on every change |
| Native bridge | `src/native/NativePunchBridge.ts` → `ios/PunchTime/RCTPunchBridge.mm`, `android/.../bridge/PunchBridgeModule.kt` | TurboModule: getItem / setItem / reloadWidgets |
| Shared store | iOS App Group `group.com.punchtime.shared` · Android SharedPreferences `punchtime_shared` | the **source of truth**, read by the app and the widgets |
| iOS widgets | `ios/PunchWidgets/` (WidgetKit + App Intents, iOS 17+) | Remaining / Punch / Combo, for home screen and lock screen |
| Android widgets | `android/.../widget/` (RemoteViews + Chronometer) | the same three widgets, home screen + lock screen (Android 16 QPR2+ / One UI LockStar) |

Widget taps run in the background: an `AppIntent` on iOS, a `BroadcastReceiver` on Android. They write the punch to the shared store, so **the app doesn't open**. The next time the app comes to the foreground, it re-reads the store.

## Real-device setup (iOS)

1. Open `ios/PunchTime.xcworkspace`. Pick your Team for **both** the `PunchTime` and `PunchWidgetsExtension` targets.
2. If `com.punchtime.app` is taken in your account, re-run with your own ID:
   `cd ios && APP_BUNDLE_ID=com.you.punchtime ruby scripts/add_widget_target.rb`
3. If you change the App Group ID, update it in three places:
   - both `.entitlements` files
   - `RCTPunchBridge.mm`
   - `PunchWidgets/SharedStore.swift`

`ios/scripts/add_widget_target.rb` is idempotent. It recreates the widget target wiring if the Xcode project is ever regenerated.
