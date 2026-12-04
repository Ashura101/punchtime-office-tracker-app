# PunchTime: project notes for Claude

PunchTime is a single-purpose office time tracker (React Native, iOS + Android). The user sets weekly hours once and punches in from the app or from a widget, without opening the app. The app shows the exact punch-out time, a live countdown, breaks, leave, history and an overtime balance. Widgets are the main feature: home screen and lock screen, with a lot of styling.

The owner builds this for personal use on a **Samsung Galaxy S25 (SM-S931B, Android 16 / One UI 8)**. Android is the platform that gets tested on a real device. iOS builds and runs in the simulator but hasn't been tested on a real device.

## Commands

```sh
npm test                      # jest: time-math + store tests (src/domain/time.test.ts, __tests__/)
npx tsc --noEmit              # typecheck
npx eslint src --quiet        # lint
python3 scripts/gen_widget_layouts.py   # regenerate shadow layout variants after editing widget_pill.xml / widget_combo.xml
python3 scripts/generate_icons.py       # regenerate app icons + iOS splash (needs Pillow)

# Android release APK (arm64 only: the full ABI build is slow and needs a lot of disk)
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a -q
# → android/app/build/outputs/apk/release/app-release.apk, signed with the release key (see Release signing)
#   add -PdebugSigned to sign with the debug key instead

npm version patch|minor|major   # bump version: package.json is the source, Android reads it, scripts/sync_version.js updates iOS

# iOS
cd ios && bundle exec pod install && cd .. && npm run ios
cd ios && APP_BUNDLE_ID=com.you.punchtime ruby scripts/add_widget_target.rb   # re-wire widget target (idempotent)

# iOS on the owner's iPhone (signed with the free Personal Team 352QN25L2J; installs expire after 7 days)
xcodebuild -workspace ios/PunchTime.xcworkspace -scheme PunchTime -configuration Release -destination 'id=<udid>' -derivedDataPath ios/build/device -allowProvisioningUpdates build
xcrun devicectl device install app --device <id> ios/build/device/Build/Products/Release-iphoneos/PunchTime.app
xcrun devicectl device process launch --terminate-existing --device <id> com.punchtime.app   # ids: xcrun devicectl list devices
```

Before declaring a change done, run all four checks: tests, tsc, eslint, and a Kotlin compile/assemble.

### Testing on the phone (adb over Wi-Fi)
- adb: `~/Library/Android/sdk/platform-tools/adb`. The Mac is already paired with the phone. The connection port changes every time Wireless debugging is re-enabled, so ask the user for the "IP address & Port" from the Wireless debugging screen, then run `adb connect <ip:port>`. The phone's IP was 192.168.29.207.
- Install: `adb install -r android/app/build/outputs/apk/release/app-release.apk`.
- Screenshot: `adb exec-out screencap -p > file.png`. To capture the lock screen: `input keyevent 223` (sleep), then `224` (wake), then screencap. Afterwards the user has to unlock the phone.
- Drive the app:
  - `adb shell monkey -p com.punchtime -c android.intent.category.LAUNCHER 1`
  - On a 1080×2340 screen, the Settings tab is at (900, 2220).
  - Widget style and colour options are segmented controls in Settings. Scroll with `input swipe`.
- If you switch the widget style or colours for a test, **set them back to what the user had and tell them**.
- `PunchActionReceiver` is not exported, so you can't trigger refreshes with `am broadcast`. Open the app instead: it refreshes widgets when it comes to the foreground.
- Inspect widgets: `adb shell dumpsys appwidget` lists hosts, ids and option bundles. Inspect the wallpaper: `adb shell dumpsys wallpaper`.
- The release build isn't debuggable, so `run-as` can't read the app's data. The Wallpaper colours section in Settings shows the colour-source diagnostics.

### Release signing and versions
- **Release key:**
  - The keystore is `~/.android-keys/punchtime-release.jks` (alias `punchtime`). It lives outside the repo.
  - Its passwords are in `~/.gradle/gradle.properties` as `PUNCHTIME_STORE_FILE`, `PUNCHTIME_STORE_PASSWORD`, `PUNCHTIME_KEY_ALIAS` and `PUNCHTIME_KEY_PASSWORD`. CI reads the same names from environment variables.
  - **Never commit the keystore or its passwords.** Losing the keystore means installs can never be updated again.
  - SHA-256: `AB:91:74:37:…:38:9D:F5`.
- **Fallback:** if those properties are missing, release builds fall back to the debug key and print a warning.
- **Switching keys:** a phone that has a debug-signed install can't take a release-signed APK as an update. Moving to the new key means:
  1. Install a `-PdebugSigned` build of the same version.
  2. Back up.
  3. Uninstall.
  4. Install the release build.
  5. Restore.
- **Version numbers:**
  - `package.json` `version` (x.y.z) is the source.
  - `versionCode` = x*10000 + y*100 + z.
  - iOS `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` are synced by `scripts/sync_version.js`, which `npm version` runs.
- **CI** (`.github/workflows/`):
  - `ci.yml` runs tests, tsc and eslint on every push and PR.
  - `release.yml` runs on a `v*` tag. It builds a release-signed APK and attaches it to a GitHub Release.
  - It needs these repository secrets: `PUNCHTIME_KEYSTORE_BASE64`, `PUNCHTIME_STORE_PASSWORD`, `PUNCHTIME_KEY_PASSWORD`.

### Gotchas
- **Disk space on the Mac is tight.** A full-ABI release build once filled the disk. Always pass `-PreactNativeArchitectures=arm64-v8a`.
- To check what's inside a release APK, unzip `assets/index.android.bundle`. Hermes stores non-ASCII strings as **UTF-16LE**, so search for both encodings. When grepping `.dex` files use `grep -a`; without it, grep treats them as binary and silently matches nothing.
- If Metro is already running on 8081, don't start another one.

## Stack
- React Native **0.88.1** with the New Architecture and Hermes. React 19.3, TypeScript.
- State: zustand. Navigation: react-navigation v7 (native-stack + bottom-tabs).
- Animation: react-native-reanimated 4.8 + react-native-worklets 0.14. The `react-native-worklets/plugin` Babel plugin **must stay last**.
- Other libraries: react-native-svg, @react-native-community/datetimepicker, date-fns.
- Android: minSdk 24, target 36, compile 37. Gradle 9.4.1, NDK 27.1.12297006. Package `com.punchtime`.
- Android dependency: `org.lsposed.hiddenapibypass:hiddenapibypass:6.2`, used only for Samsung wallpaper colours (see below).
- iOS 17+ (the widgets need App Intents). Bundle ids: `com.punchtime.app` and `com.punchtime.app.PunchWidgets`. App Group: `group.com.punchtime.shared`.

## Architecture

### The source of truth is the native shared store
Widgets can punch in while the app isn't running, so state lives in a native key-value store that the app, the widgets and the iOS widget extension all read:
- iOS: App Group `UserDefaults(suiteName: "group.com.punchtime.shared")`.
- Android: `SharedPreferences("punchtime_shared")`.

| Key | Content | Written by |
| --- | --- | --- |
| `state` | `SharedState` (`src/domain/types.ts`): today's `DayRecord`, `weekday[0..6]` targets, widget theme, style, opacity and frosted tint | app + widgets |
| `archive` | `DayRecord[]` that widgets rolled over at midnight. The app drains it into history on hydrate. | widgets |
| `history` | `Record<date, DayRecord>` | app only |
| `config` | `{ settings, schedule }` | app only |
| `wallpaperInfo` | `{ lock?, home? }` colour-source diagnostics | Android widgets |

The JS side talks to the store through the TurboModule **`NativePunchBridge`** (`src/native/NativePunchBridge.ts`), which has `getItem`, `setItem` and `reloadWidgets`. It also has three file helpers for Settings → Backup & export:
- `saveFile`: Android `ACTION_CREATE_DOCUMENT`, iOS Files export sheet.
- `openTextFile`: Android `ACTION_OPEN_DOCUMENT`, iOS document picker.
- `exportPdf`: on Android, a WebView feeds the print dialog (Save as PDF). On iOS, `UIPrintPageRenderer` renders the PDF, which is then exported.
- Codegen: `PunchTimeSpec`, Android package `com.punchtime.bridge`.
- iOS: `RCTPunchBridge.mm` calls the Swift `PunchWidgetReloader`, looked up at runtime with `NSClassFromString` to avoid Swift-header import problems.
- `src/native/sharedStore.ts` falls back to an in-memory store in tests.

The store (`src/store/useAppStore.ts`):
- `hydrate()` runs at launch and whenever AppState becomes active. It drains `archive` and rolls a stale `today` into history.
- `persist()` writes state, history and config, then calls `reloadWidgets()`.

### Backup and export (`src/domain/backup.ts`, `src/screens/Data.tsx`)
- `android:allowBackup="false"`, so **history exists only on the phone**. A backup is a JSON file the user saves wherever they like. Its shape is `{app:'PunchTime', kind:'backup', version, exportedAt, settings, schedule, history, today}`.
- `parseBackup` checks the whole file before anything changes, and rejects files from a newer `BACKUP_VERSION`. **Bump `BACKUP_VERSION` and handle migration whenever `DayRecord`, `Settings` or `WeekSchedule` change in a way an older file wouldn't satisfy.**
- Restore *merges*:
  - Days in the backup win.
  - Days that exist only on the phone are kept.
  - Schedule and settings are replaced.
- Timesheets cover this month, last month or all time:
  - CSV: 24h times and h:mm durations, plus decimal hours and minute columns for spreadsheet maths.
  - PDF: built from printable HTML.
- `settings.lastBackupAt` drives the "No backup yet" nudges in Settings.

### Time rules (`src/domain/time.ts`, pure and unit-tested)
Native code (Kotlin `PunchStore.kt`, Swift `SharedStore.swift`) mirrors **only** what a widget punch needs. Keep the three implementations in sync.

- Each `DayRecord` keeps a snapshot of its targets at creation, so editing the schedule later doesn't rewrite history:
  - `requiredSpanSec`: shift span minus leave. Scheduled breaks fall inside the span.
  - `scheduledBreakSec`.
  - When early punch-out is off, also `shiftStart` (epoch) and `earlyOvertime`.
- `countFrom` = the punch-in, or `max(punchIn, shiftStart)` when early arrival doesn't count.
- `dueOut` = countFrom + requiredSpan + max(0, actual breaks − scheduled breaks). **Overtime is measured from dueOut.**
- `expectedOut` = dueOut, but never earlier than `shiftStart + requiredSpan` when `shiftStart` is set. This is the time the user sees.
- Example: shift 09:15–18:30, punch in at 09:30 → out at 18:45. Punch in at 09:00 → 18:15 by default, or 18:30 when "Arriving early lets me leave early" is off.
- Leave:
  - Short leave defaults to 120 min.
  - Half day defaults to half the shift span.
  - Full leave means nothing is required.
  - Leave lowers the punch-out floor as well.
- Off day: required span is 0, so punching in goes straight to overtime.
- `weekdayTargets()` writes `{span, breaks, start?, earlyOT?}` per weekday, so a native widget punch-in can create today's record with the same rules.

### Android widgets (`android/app/src/main/java/com/punchtime/widget/`)
- Built with RemoteViews, not Glance. The countdown is a `Chronometer` that ticks by itself, so there's no polling.
- Four providers:
  - **Remaining**, **Punch** and **Mini combo**: 2×1 pills.
  - **Combo**: a 2×2 card.
  - Each has **one fixed layout** (no switching by size), because LockStar and the One UI lock screen don't report sizes the way the launcher does.
- Taps go to `PunchActionReceiver` (a broadcast with `goAsync`), so the app never opens. A 1.6 s "✓ Punched in" flash confirms the tap.
- Refreshes: `scheduleRefresh` sets a non-waking `AlarmManager.RTC` alarm for expectedOut, every 30 min while working, and at midnight. `updatePeriodMillis=0`. The battery cost is close to zero.
- **Styling** (`WidgetUpdater.kt`):
  - Every widget is painted from a `Look`, which combines a `Pal` (colours) and a `Style`.
  - Backgrounds are white mask drawables (`tint_*`) in ImageViews, tinted at runtime with `setColorFilter` and `setImageAlpha`. RemoteViews can't tint view backgrounds.
  - Styles:
    - **Solid**
    - **Glass**: surface colour at a user-set opacity.
    - **Frosted**: milky fill in the text colour, optionally tinted with the wallpaper. The neutral button is a denser frosted disc with an icon in the opposite tone.
    - **Outline**: a ring in the wallpaper tint, or the text colour.
    - **Minimal**: monochrome text only.
  - Outline/ring drawables **must include `<solid android:color="#00000000"/>`**. Without it, GradientDrawable fills the shape solid as soon as a colour filter is set.
  - Minimal, Frosted and Outline use the `*_min_{light,dark}.xml` layouts, which add text shadows. RemoteViews can't set shadows at runtime. **These layouts are generated: edit the base layouts, then run `scripts/gen_widget_layouts.py`.**
  - The pill's text block has `layout_weight=1`, so any spare minWidth goes into the text and the action button stays at the right end.
  - **Narrow slots** (2 cells of a 5-column OnePlus grid is ~118dp; the pill wants ~150dp):
    - The countdown Chronometer auto-sizes in XML. It re-measures on every tick.
    - Static TextViews don't re-measure, so XML auto-size left them clipped. `WidgetUpdater.fitText` instead shrinks the title and static value from `OPTION_APPWIDGET_MIN_WIDTH`, and drops AM/PM if the title still won't fit at 8sp.
    - Lock-screen widgets are skipped, since their hosts don't report sizes reliably.
    - Without this, the text wraps and its second line is cut off.
- **"Wallpaper" colours**, one palette per screen:
  - **Telling lock from home:** One UI's lock screen reports `appWidgetCategory=1` (home), so the category is useless there. Samsung's launcher adds `hsMode` and `semHostType` to widget options and the lock screen doesn't. `screenOf()` uses this.
  - **Where the colours come from** (first that works):
    1. Samsung `WallpaperManager.semGetWallpaperColors(which)` (lock = 2/6, home = 1/5) gives seed colours plus the text colour Samsung picked for that screen: `LOCKSCREEN_CLOCK` for lock, `HOMESCREEN_BODY` for home. It's a non-SDK API, so `HiddenApiBypass.addHiddenApiExemptions` is applied to **only** Samsung's two wallpaper classes, inside this app's process.
    2. Standard `getWallpaperColors`. It returns null for Samsung's layered/live wallpapers, which the owner uses.
    3. System palette (`system_accent*`). On the owner's phone this is a preset blue, not taken from the wallpaper.
  - **Diagnostics:** what was used is stored in `wallpaperInfo` and shown in Settings.
  - **Refresh:** a wallpaper change shows up on the next widget refresh or when the app is opened. Watching for wallpaper changes would need a process that's always running, which goes against the battery goal.
- Lock screen: Android 16 QPR2 / One UI 8 has native lock-screen widgets, hosted by `com.android.systemui`. On other Samsung setups, use Good Lock → LockStar.

### Reminders, Quick Settings tile, shortcuts (Phase 2)
All three live in native code and are driven by the shared state, so they also work after a widget punch with the app closed. The JS side only edits `settings.reminders`, which is mirrored into `SharedState.reminders`. `WeekdayTarget.begin` holds the scheduled start of each workday.
- **Reminders**: "Time to punch out" at expectedOut; "Forgot to punch in?" at begin + `forgotInMin` on workdays with no punch; "Still punched in?" at expectedOut + 3h, capped at 23:45.
  - **Android** (`widget/Reminders.kt`):
    - `schedule()` runs from `WidgetUpdater.updateAll`.
    - Each alarm only means "check now": `fire()` re-reads the state and posts only if the reminder still applies. For example, no punch-out reminder fires during a break.
    - Notifications have Punch in / Punch out action buttons, which go to `PunchActionReceiver`.
    - Alarms are exact if "Alarms & reminders" is allowed (`SCHEDULE_EXACT_ALARM`), otherwise allow-while-idle.
    - Reminders that no longer apply are removed from the shade.
    - `MY_PACKAGE_REPLACED`, boot and time changes reschedule them.
  - **iOS** (`PunchWidgets/Reminders.swift`, compiled into both the app and the extension):
    - Uses `UNCalendarNotificationTrigger`. iOS can't re-check the state when a notification fires, so `reschedule()` runs on every change via `SharedStore.didChange()` and on every widget timeline reload.
    - "Forgot to punch in?" is queued 7 days ahead.
- **Permission**: App.tsx asks once after onboarding (`settings.notifAsked`). On Android 13+ the request goes through `PermissionsAndroid`; on iOS through the bridge. Settings warns when notifications are off and links to the system page.
- **Exact timing** (Android): without "Alarms & reminders", One UI gave allow-while-idle alarms a window of up to 33 minutes. The fallback is therefore `setWindow(…, 10 min)`. The app shows a one-time "Get reminders on time" dialog (`settings.exactAsked`), and shows it again when a reminder is switched on. It opens the system page; the user grants the permission there.
- **Android Quick Settings tile** (`widget/PunchTileService.kt`):
  - Tap actions: Punch in / Punch out / End break. In the done or no-setup state, a tap opens the app.
  - It works on the lock screen.
  - `updateAll` calls `requestListeningState`.
  - Settings → Quick punch has a "Show in Quick Settings" switch.
    - Off disables the `PunchTileService` component, and the system drops the tile from the panel.
    - On re-enables it and calls `StatusBarManager.requestAddTileService` (13+).
    - Whether the tile is in the panel is tracked in prefs (`punchtime_internal/tileAdded`) from `onTileAdded`, `onTileRemoved` and `onStartListening`. An "already added" result also counts.
  - App shortcut icons must be untinted drawables (`shortcut_*.xml`). A tinted `Icon` throws "Icons with tints are not supported".
  - `WidgetUpdater.updateAll` wraps the reminders, tile and shortcuts calls in `sideEffect {}`, so none of them can crash widget rendering.
- **iOS Control** (`PunchWidgets/Controls.swift`, iOS 18+):
  - A `ControlWidgetButton` that runs `TogglePunchIntent`.
  - It's available in Control Center, as a Lock Screen button, and on the Action button.
  - `SharedStore.didChange()` reloads the control.
- **App shortcuts**:
  - **Android** (`widget/Shortcuts.kt`):
    - Dynamic shortcuts match the current state.
    - `setDynamicShortcuts` is only called when the set changes, because it's rate-limited for background callers.
    - Shortcuts open the invisible `ShortcutActivity`, which acts, shows a toast and finishes.
  - **iOS**:
    - `QuickActions` in `PunchWidgetReloader.swift` are updated on every app persist and handled in `SceneDelegate`.
    - The punch happens before React reads the store.
    - iOS always opens the app for a quick action.
- New native `startBreak` in both `PunchStore.kt` and `SharedStore.swift`.
- iOS project files: `ruby ios/scripts/add_widget_target.rb` adds new Swift files to the right targets. It's idempotent. Edit the list near its end when adding files.

### Live countdown (Phase 3)
Driven by the shared state like the reminders, so widget, tile and shortcut punches start and stop it. `settings.liveCountdown` is mirrored into `SharedState.liveCountdown`. It defaults to on for Android and off for iOS, because iOS ends a Live Activity after 8 hours and a full shift is longer.
- **Android** (`widget/LiveCountdown.kt`):
  - One ongoing notification while working or on a break, refreshed from `WidgetUpdater.updateAll` (in `sideEffect {}`).
  - It asks to be promoted to a Live Update (status bar chip, Now Bar) with the `Notification.EXTRA_REQUEST_PROMOTED_ONGOING` extra, plus `POST_PROMOTED_NOTIFICATIONS` in the manifest. androidx.core 1.18's `NotificationCompat` has no setter for it, nor for the chip text. The chip text goes on through `Notification.Builder.recoverBuilder(...).setShortCriticalText` (API 36).
  - The time is a Chronometer: it counts down to expectedOut. The existing refresh alarm at expectedOut switches it to "Overtime", counting up.
  - Buttons: Start break (new `PunchActionReceiver.START_BREAK`), End break, Punch out.
  - If the user swipes it away, it stays hidden until the next punch-in (`punchtime_internal/liveDismissedFor`).
  - Settings shows whether Live Updates are allowed (`systemStatus().liveUpdates`, Android 16 QPR1+) and links to the system page.
- **iOS** (`PunchWidgets/LiveCountdown.swift` in both targets, `LiveActivityView.swift` in the extension):
  - The punch intents are `LiveActivityIntent`s, and `Intents.swift` is compiled into the app too. iOS therefore runs them in the app's process in the background, the only place allowed to start or end an activity. They `await LiveCountdown.sync()`.
  - `sync()` also runs from `PunchWidgetReloader.reloadAll` and quick actions. It returns early inside the extension.
  - It won't restart an activity the user dismissed for the same punch-in. It does start a new one when the app is opened after iOS ended the old one at 8 hours.
  - `NSSupportsLiveActivities` is set in the app's Info.plist.


- WidgetKit + App Intents (`openAppWhenRun = false`).
- The countdown uses live `Text(date, style: .timer)` and `ProgressView(timerInterval:)`. Timelines reload only at midnight, plus an entry at expectedOut.
- iOS styles lock-screen widgets itself, so the style and Wallpaper colour options are Android-only. Settings hides them on iOS, and `wallpaper` falls back to system there.

## Source map
```
src/domain/      types.ts (all shared types), time.ts (+ tests), format.ts
src/store/       useAppStore.ts (zustand), defaults.ts (Mon–Fri 09:15–18:30, short 120m)
src/native/      NativePunchBridge.ts (TurboModule spec), sharedStore.ts (keys, JSON helpers, WallpaperInfo)
src/domain/      backup.ts (+ tests): backup files, CSV/PDF timesheets
src/screens/     Onboarding, Today (ring + punch), History, DayEdit, Settings (+ ScheduleScreen), Data (backup & export)
src/components/  ui.tsx (Button/Card/Segmented/Stepper/…), Dialog.tsx (themed popups), SettingsCards.tsx (Reminders, Quick punch), Ring.tsx (Reanimated), ScheduleEditor, Icons
android/app/src/main/java/com/punchtime/
  widget/        PunchStore.kt, WidgetUpdater.kt (providers + rendering), PunchActionReceiver.kt,
                 Reminders.kt, PunchTileService.kt, Shortcuts.kt (+ ShortcutActivity)
  bridge/        PunchBridgeModule.kt (+ package)
ios/PunchTime/   RCTPunchBridge.mm, PunchWidgetReloader.swift, entitlements, LaunchScreen
ios/PunchWidgets/ SharedStore.swift, Intents.swift, Provider.swift, Views.swift, Controls.swift (iOS 18), Reminders.swift
scripts/         generate_icons.py, gen_widget_layouts.py, sync_version.js
.github/workflows/ ci.yml (checks), release.yml (signed APK on v* tags)
```

## Working conventions with this user
- **Commit or push only when asked.** The user asks for it explicitly each time. Work goes straight onto `main` (remote: `github.com/Ashura101/punchtime-office-tracker-app`).
- When the user asks a question and says "don't make changes", answer only.
- **Never use `Alert.alert`.** Popups use the themed `showDialog({ title, message, buttons })` from `src/components/Dialog.tsx`. Its `<DialogHost />` is mounted in `App.tsx`. Any screen with `presentation: 'modal'` must mount its own `<DialogHost />` too: on iOS the root one can't present over a native modal, and the stuck modal then blocks all touches. Button styles: `cancel` is secondary, `destructive` is red, `default` is primary.
- **Never use em dashes in text the app shows**: screens, widgets, notifications, exported files. Use commas, colons, full stops or "·".
- After Android changes the user usually wants a new release APK, installed on the phone over adb when it's connected.
- `test-media/` holds the user's screenshots and is gitignored. Read images from it when the user mentions them. To compare widget renders, crop the same region from each screenshot and lay the crops side by side.
- When using adb, don't run anything destructive on the phone, and don't change global device settings (e.g. `hidden_api_policy`) without asking.
