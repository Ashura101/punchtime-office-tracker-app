<p align="center">
  <img src="assets/icon-512.png" width="96" alt="PunchTime icon" />
</p>

<h1 align="center">PunchTime</h1>

<p align="center">
  An office time tracker for iOS and Android. Set your hours once, punch in from a widget without opening the app, and always know your exact punch-out time.
</p>

---

## Features

- **Exact punch-out time.** It's calculated from your actual punch-in. Example: a 09:15–18:30 shift with a 09:30 punch-in gives an 18:45 punch-out, with a live countdown.
- **Per-day schedules.** Set start and end times for one weekday and apply them to any others, with optional scheduled breaks.
- **Tracked breaks.** A break that runs past its scheduled length pushes your punch-out later.
- **Leave.**
  - Short leave: 2 h by default.
  - Half day: half the shift by default.
  - Full day.
  - All of these can be adjusted.
- **Arriving-early rules.**
  - Choose whether arriving early lets you leave early.
  - If it doesn't, choose whether the early minutes count as overtime.
- **History and overtime.** A month calendar, worked totals, and a running overtime balance. Past days can be edited.
- **Widgets that punch you in without opening the app.**
  - **Home and lock screen**, with a confirmation animation after each tap.
  - **The four widgets:**
    - **Remaining:** countdown pill.
    - **Punch:** punch in/out pill.
    - **Mini combo:** countdown with a button that changes with your state.
    - **Combo:** 2×2 card.
  - **Five styles (Android):** Solid, Glass (adjustable opacity), Frosted, Outline and Minimal.
  - **Colours:** System, Light, Dark, or **Wallpaper**.
    - In Wallpaper mode, each screen's widgets take their colours and text contrast from that screen's own wallpaper.
    - This includes Samsung's layered wallpapers.
  - **Battery:** close to zero. The countdown ticks on its own and the widget refreshes only at your punch-out time, every 30 min while you're working, and at midnight.
- **Reminders.**
  - "Time to punch out", with a Punch out button.
  - "Forgot to punch in?"
  - "Still punched in?"
  - They work even if the app hasn't been opened all day.
- **Punch without the app.**
  - Android: a Quick Settings tile, which also works on the lock screen, plus long-press app shortcuts.
  - iOS 18: a Control for Control Center, the Lock Screen buttons and the Action button, plus home-screen quick actions.
- **Backup and export.**
  - Save a backup file anywhere and restore it on a new phone.
  - Export a timesheet as CSV or PDF for this month, last month or all time.
- **Light and dark themes** for the app.

## Getting started

Requirements: Node ≥ 22.11, Xcode 26+ (iOS 17+), Android SDK with JDK 17, CocoaPods.

```sh
npm install
cd ios && bundle exec pod install && cd ..

npm run ios        # or
npm run android
```

### Release APK (Android)

```sh
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# → android/app/build/outputs/apk/release/app-release.apk
```

The release build is signed with the key set in `~/.gradle/gradle.properties`:

```properties
PUNCHTIME_STORE_FILE=/path/to/punchtime-release.jks
PUNCHTIME_STORE_PASSWORD=...
PUNCHTIME_KEY_ALIAS=punchtime
PUNCHTIME_KEY_PASSWORD=...
```

- **Making a key:**
  ```sh
  keytool -genkeypair -storetype PKCS12 -keystore punchtime-release.jks -alias punchtime -keyalg RSA -keysize 2048 -validity 10000
  ```
- **No key set:** the build falls back to the debug key.
- **Back up the key:** an install can only be updated by an APK signed with the same key.

### Versions and releases

```sh
npm version minor        # 1.1.0 → 1.2.0 in package.json, iOS project and Android versionCode
git push --follow-tags   # the v1.2.0 tag triggers .github/workflows/release.yml
```

The release workflow builds a signed APK and attaches it to a GitHub Release. It needs three repository secrets:
- `PUNCHTIME_KEYSTORE_BASE64`: the keystore, base64-encoded.
- `PUNCHTIME_STORE_PASSWORD`.
- `PUNCHTIME_KEY_PASSWORD`.

### iOS on a real device

1. Open `ios/PunchTime.xcworkspace` and select your Team for **both** the `PunchTime` and `PunchWidgetsExtension` targets.
2. If the bundle ID `com.punchtime.app` is taken in your account, re-run the widget wiring with your own:
   `cd ios && APP_BUNDLE_ID=com.you.punchtime ruby scripts/add_widget_target.rb`
3. If you change the App Group ID (`group.com.punchtime.shared`), update it in three places:
   - both `.entitlements` files
   - `RCTPunchBridge.mm`
   - `PunchWidgets/SharedStore.swift`

### Adding the widgets

- **Android home screen:** long-press → Widgets → PunchTime.
- **Android lock screen:** long-press the lock screen → Add widgets. This needs Android 16 QPR2+ or One UI 8. On other Samsung phones, use Good Lock → LockStar.
- **iOS:** long-press the Home Screen or Lock Screen → Edit / Customize → Add Widget → PunchTime.

## How it works

| Layer | Where | |
| --- | --- | --- |
| Time maths | `src/domain/time.ts` (+ tests) | Punch-out, overtime, leave and early-arrival rules. Pure TypeScript. |
| App state | `src/store/useAppStore.ts` | zustand. Every change is saved through the native bridge and refreshes the widgets. |
| Native bridge | `src/native/NativePunchBridge.ts` | TurboModule: `getItem` / `setItem` / `reloadWidgets` |
| Shared store | iOS App Group · Android SharedPreferences | The **source of truth**, shared by the app and the widgets. |
| Android widgets | `android/.../widget/` | RemoteViews + a self-ticking Chronometer. Taps go to a BroadcastReceiver. |
| iOS widgets | `ios/PunchWidgets/` | WidgetKit + App Intents (`openAppWhenRun = false`) |

A widget tap writes the punch straight to the shared store in the background, so the app never opens. The next time the app comes to the foreground, it reads the store again. Native code only repeats the minimum needed for a punch. All other calculations stay in TypeScript.

## Development

```sh
npm test               # unit tests (time maths, store)
npx tsc --noEmit       # typecheck
npm run lint
python3 scripts/gen_widget_layouts.py   # after editing widget_pill.xml / widget_combo.xml
python3 scripts/generate_icons.py       # regenerate app icons + splash (needs Pillow)
npm version patch                       # bump the app version on both platforms
```

## Tech

React Native 0.88 (New Architecture, Hermes) · TypeScript · zustand · React Navigation 7 · Reanimated 4 · react-native-svg · Kotlin (RemoteViews) · Swift (WidgetKit, App Intents)
