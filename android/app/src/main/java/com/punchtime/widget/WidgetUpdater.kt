package com.punchtime.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.WallpaperColors
import android.app.WallpaperManager
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import com.punchtime.R
import com.punchtime.widget.PunchStore.Phase
import com.punchtime.widget.PunchStore.Snap
import java.util.Calendar
import java.util.Date

class RemainingWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, o: android.os.Bundle) =
    WidgetUpdater.updateAll(ctx) // placement (lock vs home) is read from the options
}

class PunchWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, o: android.os.Bundle) =
    WidgetUpdater.updateAll(ctx) // placement (lock vs home) is read from the options
}

class ComboWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, o: android.os.Bundle) =
    WidgetUpdater.updateAll(ctx) // placement (lock vs home) is read from the options
}

/** 2x1 pill: title + countdown + an icon button that changes with state. */
class MiniComboWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, o: android.os.Bundle) =
    WidgetUpdater.updateAll(ctx) // placement (lock vs home) is read from the options
}

object WidgetUpdater {
  private const val WHITE = 0xFFFFFFFF.toInt()

  private data class Pal(
    val surface: Int, val text: Int, val dim: Int,
    val accent: Int, val success: Int, val warning: Int, val danger: Int,
    /** Neutral circles / secondary buttons. */
    val secondary: Int,
    val lightText: Boolean,
    /** Wallpaper colour for rings / frosted fill; null for the fixed themes (they stay neutral). */
    val tint: Int? = null,
  )

  private val LIGHT = Pal(
    WHITE, 0xFF101318.toInt(), 0xFF69707D.toInt(),
    0xFF2F6BFF.toInt(), 0xFF17A66A.toInt(), 0xFFE08A00.toInt(), 0xFFE5484D.toInt(),
    0xFFE6E9EE.toInt(), lightText = false,
  )
  private val DARK = Pal(
    0xFF15181E.toInt(), 0xFFF2F4F7.toInt(), 0xFF8B93A1.toInt(),
    0xFF5B8CFF.toInt(), 0xFF2BC48A.toInt(), 0xFFF5A524.toInt(), 0xFFFF6369.toInt(),
    0xFF262B34.toInt(), lightText = true,
  )

  private enum class Style { SOLID, GLASS, FROSTED, OUTLINE, MINIMAL }

  /** Palette + style: everything that decides how a widget is painted. */
  private class Look(val p: Pal, val style: Style, opacityPct: Int, frostedTint: Boolean) {
    val minimal = style == Style.MINIMAL
    /** Outline rings follow the wallpaper colour when there is one. */
    val ring = p.tint ?: p.text
    /** Frosted fill: neutral by default, wallpaper-tinted when the user opts in. */
    val frost = if (frostedTint) p.tint ?: p.text else p.text
    val glassAlpha = (opacityPct.coerceIn(10, 100) * 255) / 100
    /** Styles with no opaque background: the wallpaper (or milky fill) sits behind the text. */
    private val seeThrough = style == Style.FROSTED || style == Style.OUTLINE
    /** Text/icon colours. Minimal is monochrome so it reads like the system clock. */
    val c: Pal = when {
      minimal -> p.copy(
        dim = withAlpha(p.text, 0xCC),
        accent = p.text, success = p.text, warning = p.text, danger = p.text,
      )
      // A muted secondary line disappears over a busy photo or the milky fill: keep it
      // close to the main text colour (size/weight already set it apart).
      seeThrough || style == Style.GLASS -> p.copy(dim = blend(p.text, p.surface, 0.12f))
      else -> p
    }
    /** Text shadows (generated _min_ layouts) wherever text sits on the wallpaper or frost. */
    private val shadowed = minimal || seeThrough
    val pillLayout = when {
      !shadowed -> R.layout.widget_pill
      p.lightText -> R.layout.widget_pill_min_light
      else -> R.layout.widget_pill_min_dark
    }
    val comboLayout = when {
      !shadowed -> R.layout.widget_combo
      p.lightText -> R.layout.widget_combo_min_light
      else -> R.layout.widget_combo_min_dark
    }
  }

  private fun withAlpha(color: Int, a: Int) = (color and 0x00FFFFFF) or (a shl 24)

  private fun blend(a: Int, b: Int, t: Float): Int {
    fun ch(sh: Int) = (((a shr sh) and 0xFF) * (1 - t) + ((b shr sh) and 0xFF) * t).toInt() shl sh
    return (0xFF shl 24) or ch(16) or ch(8) or ch(0)
  }

  /** Where a widget is placed; with "Wallpaper" colours each screen follows its own wallpaper. */
  private enum class Screen(val key: String) { LOCK("lock"), HOME("home") }

  /**
   * One UI's lock screen reports the "home screen" category, so the standard
   * OPTION_APPWIDGET_HOST_CATEGORY can't be trusted there. Samsung's launcher, however,
   * adds its own keys (hsMode / semHostType) to every widget it hosts; the lock screen doesn't.
   */
  private fun screenOf(o: android.os.Bundle): Screen {
    if (o.getInt(AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY, 0) ==
      android.appwidget.AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD
    ) return Screen.LOCK
    if (Build.MANUFACTURER.equals("samsung", ignoreCase = true)) {
      return if (o.containsKey("hsMode") || o.containsKey("semHostType")) Screen.HOME else Screen.LOCK
    }
    return Screen.HOME
  }

  private fun look(ctx: Context, s: Snap, screen: Screen): Look {
    val sysDark = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES
    val fixed = if (s.widgetTheme == "dark" || (s.widgetTheme != "light" && sysDark)) DARK else LIGHT
    val pal = if (s.widgetTheme == "wallpaper") wallpaperPal(ctx, sysDark, screen) ?: fixed else fixed
    val style = when (s.widgetStyle) {
      "glass" -> Style.GLASS
      "frosted" -> Style.FROSTED
      "outline" -> Style.OUTLINE
      "minimal" -> Style.MINIMAL
      else -> Style.SOLID
    }
    return Look(pal, style, s.widgetOpacity, s.widgetFrostedTint)
  }

  /**
   * Palette for the "Wallpaper" colours option, from the first source that works:
   *  1. Samsung's own wallpaper colours (One UI; covers its layered/live wallpapers,
   *     which report nothing through the standard API), incl. the text colour Samsung
   *     picked for that screen (the lock clock / home labels),
   *  2. the standard wallpaper colours (lock screen falls back to the home wallpaper,
   *     which is what it shows when no separate lock wallpaper is set),
   *  3. the system colour palette (Android 12+; One UI derives it from the wallpaper).
   * No permission is needed. What was used (and why the others failed) is saved per
   * screen under [KEY_WALLPAPER_INFO] so Settings can show it.
   */
  private fun wallpaperPal(ctx: Context, sysDark: Boolean, screen: Screen): Pal? {
    val notes = mutableListOf<String>()
    samsungPal(ctx, notes, screen)?.let { (pal, seed, darkText) ->
      recordWallpaper(ctx, screen, "samsung", notes, seed, darkText)
      return pal
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      val wm = WallpaperManager.getInstance(ctx)
      val flags = if (screen == Screen.LOCK) {
        listOf(WallpaperManager.FLAG_LOCK to "lock", WallpaperManager.FLAG_SYSTEM to "home")
      } else {
        listOf(WallpaperManager.FLAG_SYSTEM to "home")
      }
      for ((flag, name) in flags) {
        val wc = try {
          wm.getWallpaperColors(flag)
        } catch (e: Exception) {
          notes.add("$name: ${e.javaClass.simpleName}${e.message?.let { " ($it)" } ?: ""}")
          continue
        }
        if (wc == null) { notes.add("$name: no colours"); continue }
        val (pal, darkText) = palFromColors(wc)
        recordWallpaper(ctx, screen, name, notes, wc.primaryColor.toArgb(), darkText)
        return pal
      }
    } else {
      notes.add("needs Android 8.1+")
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val pal = systemPal(ctx, sysDark)
      recordWallpaper(ctx, screen, "palette", notes, pal.surface, !pal.lightText)
      return pal
    }
    recordWallpaper(ctx, screen, "none", notes, null, null)
    return null
  }

  const val KEY_WALLPAPER_INFO = "wallpaperInfo"

  /** Stored as {"lock": {...}, "home": {...}} (see WallpaperInfo in src/native/sharedStore.ts). */
  private fun recordWallpaper(
    ctx: Context, screen: Screen, source: String, notes: List<String>, color: Int?, darkText: Boolean?,
  ) {
    val entry = org.json.JSONObject()
      .put("source", source)
      .put("notes", org.json.JSONArray(notes))
    if (color != null) entry.put("color", String.format("#%06X", color and 0xFFFFFF))
    if (darkText != null) entry.put("darkText", darkText)
    val prev = PunchStore.get(ctx, KEY_WALLPAPER_INFO)
    val all = try { org.json.JSONObject(prev ?: "{}") } catch (_: Exception) { org.json.JSONObject() }
    if (all.has("source")) all.remove("source") // old single-screen format
    all.put(screen.key, entry)
    val str = all.toString()
    if (prev != str) PunchStore.set(ctx, KEY_WALLPAPER_INFO, str)
  }

  /**
   * Samsung One UI keeps richer colours for every wallpaper (SemWallpaperColors),
   * including the text colour it picked for the lock-screen clock. Not public SDK, so
   * it's reached by reflection; any failure just falls through to the next source.
   */
  private fun samsungPal(ctx: Context, notes: MutableList<String>, screen: Screen): Triple<Pal, Int, Boolean>? {
    if (!Build.MANUFACTURER.equals("samsung", ignoreCase = true)) return null
    return try {
      allowSamsungWallpaperApi()
      val wm = WallpaperManager.getInstance(ctx)
      val get = WallpaperManager::class.java.getMethod("semGetWallpaperColors", Int::class.javaPrimitiveType)
      // which: 2 = lock, 1 = home; Samsung may combine it with a display bit (4 = main screen).
      // The lock screen shows the home wallpaper when it has none of its own.
      val order = if (screen == Screen.LOCK) intArrayOf(2, 6, 1, 5) else intArrayOf(1, 5)
      var sem: Any? = null
      for (which in order) {
        sem = get.invoke(wm, which)
        if (sem != null) break
      }
      if (sem == null) { notes.add("samsung: no colours"); return null }
      val cls = sem.javaClass
      val seeds = (cls.getMethod("getSeedColors").invoke(sem) as? IntArray)?.filter { it != 0 }.orEmpty()
      if (seeds.isEmpty()) { notes.add("samsung: no seed colours"); return null }

      // Text colour Samsung picked for this screen: the lock clock, or the home-screen labels.
      val darkText = try {
        val key = if (screen == Screen.LOCK) {
          cls.getField("LOCKSCREEN_CLOCK").getLong(null)
        } else {
          cls.getField("HOMESCREEN_BODY").getInt(null).toLong()
        }
        val item = cls.getMethod("get", Long::class.javaPrimitiveType).invoke(sem, key)
          ?: throw IllegalStateException("no item")
        val font = item.javaClass.getMethod("getFontColor").invoke(item) as Int
        font == cls.getField("FONT_COLOR_BLACK").getInt(null)
      } catch (e: Exception) {
        val cause = (e as? java.lang.reflect.InvocationTargetException)?.targetException ?: e
        notes.add("samsung text colour: ${cause.javaClass.simpleName}")
        Color.luminance(seeds[0]) > 0.5f
      }
      Triple(buildPal(seeds[0], seeds, darkText), seeds[0], darkText)
    } catch (e: Throwable) {
      val cause = (e as? java.lang.reflect.InvocationTargetException)?.targetException ?: e
      notes.add("samsung: ${cause.javaClass.simpleName}")
      null
    }
  }

  private var samsungApiAllowed = false

  /**
   * Android hides non-SDK framework methods from apps. Exempt only Samsung's two
   * wallpaper-colour classes, and only inside this app's process (no system-wide change).
   */
  private fun allowSamsungWallpaperApi() {
    if (samsungApiAllowed || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
    samsungApiAllowed = org.lsposed.hiddenapibypass.HiddenApiBypass.addHiddenApiExemptions(
      "Landroid/app/WallpaperManager;->sem",
      "Landroid/app/SemWallpaperColors",
    )
  }

  private fun palFromColors(wc: WallpaperColors): Pair<Pal, Boolean> {
    val primary = wc.primaryColor.toArgb()
    val darkText = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (wc.colorHints and WallpaperColors.HINT_SUPPORTS_DARK_TEXT) != 0
    } else {
      Color.luminance(primary) > 0.5f
    }
    val candidates = listOfNotNull(wc.primaryColor, wc.secondaryColor, wc.tertiaryColor).map { it.toArgb() }
    return buildPal(primary, candidates, darkText) to darkText
  }

  /** Widget palette from a wallpaper's main colour, its other colours, and the text contrast it needs. */
  private fun buildPal(primary: Int, candidates: List<Int>, darkText: Boolean): Pal {
    val base = if (darkText) LIGHT else DARK

    // Surface: the wallpaper colour, pulled towards the base surface until text is readable.
    var t = 0.35f
    var surface = blend(primary, base.surface, t)
    while (t < 1f && (if (darkText) Color.luminance(surface) < 0.55f else Color.luminance(surface) > 0.12f)) {
      t += 0.15f
      surface = blend(primary, base.surface, t.coerceAtMost(1f))
    }

    // Accent: the most colourful wallpaper colour, tuned so a white icon on it stays legible.
    val hsv = FloatArray(3)
    val wallAccent = candidates
      .maxByOrNull { Color.colorToHSV(it, hsv); hsv[1] * hsv[2] }
      ?.let {
        Color.colorToHSV(it, hsv)
        if (hsv[1] < 0.2f) null // greyscale wallpaper: keep the brand blue
        else {
          hsv[1] = hsv[1].coerceIn(0.55f, 0.9f)
          hsv[2] = 0.8f
          var c = Color.HSVToColor(hsv)
          while (Color.luminance(c) > 0.35f && hsv[2] > 0.4f) { hsv[2] -= 0.08f; c = Color.HSVToColor(hsv) }
          c
        }
      }
    val accent = wallAccent ?: base.accent

    return base.copy(
      surface = surface,
      secondary = blend(surface, base.text, 0.12f),
      // Secondary text: the text colour mixed into the surface, so it carries the wallpaper's tint
      // instead of a fixed grey that can clash (e.g. grey on red).
      dim = blend(base.text, surface, 0.38f),
      accent = accent,
      // Greyscale wallpaper → no tint, rings stay white/dark like the clock.
      tint = wallAccent?.let { blend(it, base.text, 0.3f) },
    )
  }

  /** The system (Material You / One UI) colour palette, which follows the wallpaper. */
  @android.annotation.TargetApi(Build.VERSION_CODES.S)
  private fun systemPal(ctx: Context, dark: Boolean): Pal {
    fun c(id: Int) = ctx.getColor(id)
    val base = if (dark) DARK else LIGHT
    // accent2 = the palette's tinted (not grey) tones, so the wallpaper's hue shows.
    return if (dark) base.copy(
      surface = c(android.R.color.system_accent2_800),
      secondary = c(android.R.color.system_accent2_700),
      accent = c(android.R.color.system_accent1_600),
      dim = blend(base.text, c(android.R.color.system_accent2_800), 0.38f),
      tint = c(android.R.color.system_accent1_300),
    ) else base.copy(
      surface = c(android.R.color.system_accent2_100),
      secondary = c(android.R.color.system_accent2_200),
      accent = c(android.R.color.system_accent1_600),
      dim = blend(base.text, c(android.R.color.system_accent2_100), 0.38f),
      tint = c(android.R.color.system_accent1_600),
    )
  }

  // ── Painting (backgrounds are white masks tinted per style) ─────────────
  private fun show(rv: RemoteViews, id: Int, res: Int, color: Int, alpha: Int) {
    rv.setViewVisibility(id, View.VISIBLE)
    rv.setImageViewResource(id, res)
    rv.setInt(id, "setColorFilter", color)
    rv.setInt(id, "setImageAlpha", alpha)
  }

  /** Card / pill background for the chosen style. */
  private fun paintBg(rv: RemoteViews, id: Int, l: Look, fillRes: Int, outlineRes: Int, frostedRes: Int) {
    when (l.style) {
      Style.SOLID -> show(rv, id, fillRes, l.p.surface, 255)
      Style.GLASS -> show(rv, id, fillRes, l.p.surface, l.glassAlpha)
      Style.FROSTED -> show(rv, id, frostedRes, l.frost, 120)
      Style.OUTLINE -> show(rv, id, outlineRes, l.ring, if (l.p.tint != null) 210 else 120)
      Style.MINIMAL -> rv.setViewVisibility(id, View.GONE)
    }
  }

  /**
   * Button / circle background. `fill` = a highlight colour, null = neutral.
   * Minimal (and neutral buttons in Outline) become outlines in the text colour.
   * @return the colour to use for the icon or label on top.
   */
  private fun paintButton(
    rv: RemoteViews, id: Int, l: Look, fill: Int?, fillRes: Int, outlineRes: Int, frostedRes: Int,
  ): Int {
    if (l.minimal) {
      show(rv, id, outlineRes, l.p.text, 170)
      return l.p.text
    }
    if (fill == null && l.style == Style.OUTLINE) {
      show(rv, id, outlineRes, l.ring, if (l.p.tint != null) 230 else 170)
      return l.p.text
    }
    if (fill == null && l.style == Style.FROSTED) {
      // Same frosted material as the pill, a bit denser so it reads as a button, with the
      // icon in the opposite tone (dark on the white frost, light on the dark frost).
      show(rv, id, frostedRes, l.frost, 200)
      return l.p.surface
    }
    if (fill != null) {
      show(rv, id, fillRes, fill, 255)
      return WHITE
    }
    show(rv, id, fillRes, l.p.secondary, if (l.style == Style.GLASS) maxOf(l.glassAlpha, 110) else 255)
    return l.p.text
  }

  // ── Public API ─────────────────────────────────────────────────────────
  /** Re-render every widget. `flash` briefly shows a full-tile confirmation on the tap-able widgets. */
  fun updateAll(ctx: Context, flash: String? = null) {
    val snap = PunchStore.snapshot(ctx)
    val mgr = AppWidgetManager.getInstance(ctx)
    // Fixed themes look the same everywhere; "Wallpaper" gets one palette per screen.
    val perScreen = snap.widgetTheme == "wallpaper"
    val looks = HashMap<Screen, Look>()
    fun lookFor(screen: Screen) = looks.getOrPut(if (perScreen) screen else Screen.HOME) { look(ctx, snap, screen) }
    if (perScreen) Screen.entries.forEach { lookFor(it) } // also refreshes the Settings diagnostics
    /**
     * Each widget has exactly one layout, whatever size the host gives it: three
     * compact pills (centred in their slot) and the 2x2 Combo card. Hosts such as
     * Samsung LockStar don't report sizes like the launcher, so size-based switching
     * isn't reliable there. Instances are grouped by screen so each gets its palette.
     */
    fun push(cls: Class<*>, build: (Look, Int) -> RemoteViews) {
      val ids = mgr.getAppWidgetIds(ComponentName(ctx, cls))
      if (ids.isEmpty()) return
      ids.groupBy {
        val o = mgr.getAppWidgetOptions(it)
        val screen = screenOf(o)
        Pair(if (perScreen) screen else Screen.HOME, slotWidthDp(o, screen))
      }.forEach { (key, group) -> mgr.updateAppWidget(group.toIntArray(), build(lookFor(key.first), key.second)) }
    }
    push(RemainingWidget::class.java) { l, w -> remainingPill(ctx, snap, l, w) }
    push(PunchWidget::class.java) { l, w -> punchPill(ctx, snap, l, flash, w) }
    push(MiniComboWidget::class.java) { l, w -> miniComboPill(ctx, snap, l, flash, w) }
    push(ComboWidget::class.java) { l, _ -> combo(ctx, snap, l, flash) }
    scheduleRefresh(ctx, snap)
    // Everything else that mirrors the punch state.
    // Each is isolated: a failure in one must never break widget rendering.
    sideEffect("reminders") { Reminders.schedule(ctx, snap) }
    sideEffect("live countdown") { LiveCountdown.update(ctx, snap) }
    sideEffect("tile") { PunchTileService.refresh(ctx) }
    sideEffect("shortcuts") { Shortcuts.update(ctx, snap) }
  }

  private inline fun sideEffect(name: String, block: () -> Unit) {
    try {
      block()
    } catch (e: Exception) {
      android.util.Log.w("PunchTime", "updateAll: $name failed", e)
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────────
  fun clock(ctx: Context, epoch: Long?): String =
    if (epoch == null) "--:--"
    else android.text.format.DateFormat.getTimeFormat(ctx).format(Date(epoch * 1000))

  fun dur(sec: Long, signed: Boolean = false): String {
    val s = kotlin.math.abs(sec)
    val h = s / 3600
    val m = (s % 3600) / 60
    val body = if (h > 0) "${h}h ${"%02d".format(m)}m" else "${m}m"
    return if (signed) (if (sec < 0) "−" else "+") + body else body
  }

  private fun chrono(rv: RemoteViews, id: Int, targetEpoch: Long, countDown: Boolean) {
    val base = SystemClock.elapsedRealtime() + (targetEpoch - PunchStore.nowSec()) * 1000
    rv.setChronometer(id, base, null, true)
    rv.setChronometerCountDown(id, countDown)
  }

  fun action(ctx: Context, action: String): PendingIntent =
    PendingIntent.getBroadcast(
      ctx, action.hashCode(),
      Intent(ctx, PunchActionReceiver::class.java).setAction(action),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

  fun openApp(ctx: Context): PendingIntent =
    PendingIntent.getActivity(
      ctx, 0,
      ctx.packageManager.getLaunchIntentForPackage(ctx.packageName),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

  /**
   * Fills the status block (label / chronometer-or-big / sub / progress) of the
   * 2x2 Combo card.
   */
  private fun status(ctx: Context, rv: RemoteViews, s: Snap, p: Pal) {
    val now = PunchStore.nowSec()
    fun static(label: String, big: String, sub: String, labelColor: Int = p.dim) {
      rv.setTextViewText(R.id.label, label)
      rv.setTextColor(R.id.label, labelColor)
      rv.setViewVisibility(R.id.chrono, View.GONE)
      rv.setViewVisibility(R.id.big, View.VISIBLE)
      rv.setTextViewText(R.id.big, big)
      rv.setTextColor(R.id.big, p.text)
      rv.setTextViewText(R.id.sub, sub)
      rv.setTextColor(R.id.sub, p.dim)
    }
    fun live(label: String, target: Long, countDown: Boolean, sub: String, color: Int) {
      rv.setTextViewText(R.id.label, label)
      rv.setTextColor(R.id.label, color)
      rv.setViewVisibility(R.id.big, View.GONE)
      rv.setViewVisibility(R.id.chrono, View.VISIBLE)
      rv.setTextColor(R.id.chrono, if (color == p.dim) p.text else color)
      chrono(rv, R.id.chrono, target, countDown)
      rv.setTextViewText(R.id.sub, sub)
      rv.setTextColor(R.id.sub, p.dim)
    }

    var prog = 0
    when (s.phase) {
      Phase.NO_SETUP -> static("PunchTime", "Set up", "Open the app")
      Phase.IDLE -> static(
        "Not punched in",
        if (s.requiredSpan > 0) dur(s.requiredSpan) else "Day off",
        if (s.requiredSpan > 0) "Shift length" else "No work today",
      )
      Phase.LEAVE -> static("Today", "On leave", "Enjoy your day", p.accent)
      Phase.WORKING -> {
        val out = s.expectedOut ?: now
        if (out > now) live("Remaining", out, true, "Out ${clock(ctx, out)}", p.dim)
        else live("Overtime", out, false, "Since ${clock(ctx, out)}", p.success)
        prog = progress(s, now)
      }
      Phase.BREAK -> {
        live("On break", s.breakStart ?: now, false, "Out ${clock(ctx, s.expectedOut)}", p.warning)
        prog = progress(s, now)
      }
      Phase.DONE -> {
        val ot = s.overtime
        static("Done ✓", dur(s.worked), if (ot >= 0) "${dur(ot, true)} overtime" else "${dur(-ot)} short", p.success)
        prog = 100
      }
    }
    rv.setProgressBar(R.id.progress, 100, prog, false)
    rv.setViewVisibility(
      R.id.progress,
      if (s.phase == Phase.WORKING || s.phase == Phase.BREAK || s.phase == Phase.DONE) View.VISIBLE else View.INVISIBLE,
    )
  }

  private fun progress(s: Snap, now: Long): Int {
    val pin = s.punchIn ?: return 0
    val out = s.expectedOut ?: return 0
    if (out <= pin) return 100
    return (((now - pin).toDouble() / (out - pin)) * 100).toInt().coerceIn(0, 100)
  }

  private fun flashOverlay(rv: RemoteViews, l: Look, flash: String?, s: Snap, ctx: Context) {
    if (flash == null) {
      rv.setViewVisibility(R.id.flash, View.GONE)
      return
    }
    rv.setViewVisibility(R.id.flash, View.VISIBLE)
    show(rv, R.id.flash_bg, R.drawable.tint_card, l.p.accent, 255) // always a solid confirmation
    rv.setTextViewText(R.id.flash_text, flash)
    rv.setTextViewText(
      R.id.flash_sub,
      if (s.phase == Phase.DONE) clock(ctx, s.punchOut) else "Out ${clock(ctx, s.expectedOut)}",
    )
  }

  // ── Widgets ────────────────────────────────────────────────────────────
  private fun combo(ctx: Context, s: Snap, l: Look, flash: String?): RemoteViews {
    val p = l.c
    val rv = RemoteViews(ctx.packageName, l.comboLayout)
    paintBg(rv, R.id.card_bg, l, R.drawable.tint_card, R.drawable.tint_card_outline, R.drawable.tint_card_frosted)
    status(ctx, rv, s, p)
    rv.setOnClickPendingIntent(R.id.root, openApp(ctx))
    val (label, act, primary) = when (s.phase) {
      Phase.IDLE, Phase.LEAVE -> Triple("Punch in", PunchActionReceiver.PUNCH_IN, true)
      Phase.WORKING -> Triple("Punch out", PunchActionReceiver.PUNCH_OUT, (s.expectedOut ?: 0) <= PunchStore.nowSec())
      Phase.BREAK -> Triple("End break", PunchActionReceiver.END_BREAK, true)
      else -> Triple(null, null, false)
    }
    if (label == null || act == null) {
      rv.setViewVisibility(R.id.action, View.GONE)
    } else {
      rv.setViewVisibility(R.id.action, View.VISIBLE)
      rv.setTextViewText(R.id.action_text, label)
      val fg = paintButton(
        rv, R.id.action_bg, l, if (primary) l.p.accent else null,
        R.drawable.tint_pill, R.drawable.tint_pill_outline, R.drawable.tint_pill_frosted,
      )
      rv.setTextColor(R.id.action_text, fg)
      rv.setOnClickPendingIntent(R.id.action, action(ctx, act))
    }
    flashOverlay(rv, l, flash, s, ctx)
    return rv
  }

  // ── 1-row pills ────────────────────────────────────────────────────────
  private class Pill {
    var title: String? = null
    var titleColor: Int? = null
    var value: String? = null
    var chronoTarget: Long? = null
    var chronoDown = false
    var valueColor: Int? = null
    var leadIcon: Int? = null
    /** Lead circle colour; null = no circle, just the icon in [leadTint]. */
    var leadFill: Int? = null
    var leadTint: Int? = null
    var actionIcon: Int? = null
    /** Action circle highlight colour; null = neutral. */
    var actionFill: Int? = null
    var actionIntent: PendingIntent? = null
    var click: PendingIntent? = null
    /** Solid accent confirmation shown right after a tap. */
    var flash = false
  }

  private fun renderPill(ctx: Context, l: Look, spec: Pill, widthDp: Int): RemoteViews {
    val p = l.c
    val rv = RemoteViews(ctx.packageName, l.pillLayout)
    if (spec.flash) show(rv, R.id.pill_bg, R.drawable.tint_pill, l.p.accent, 255)
    else paintBg(rv, R.id.pill_bg, l, R.drawable.tint_pill, R.drawable.tint_pill_outline, R.drawable.tint_pill_frosted)

    val lead = spec.leadIcon
    if (lead != null) {
      rv.setViewVisibility(R.id.lead, View.VISIBLE)
      rv.setImageViewResource(R.id.lead_img, lead)
      val fill = spec.leadFill
      val tint = if (fill != null) {
        paintButton(rv, R.id.lead_bg, l, fill, R.drawable.tint_circle, R.drawable.tint_circle_outline, R.drawable.tint_circle_frosted)
      } else {
        rv.setViewVisibility(R.id.lead_bg, View.GONE)
        spec.leadTint ?: p.text
      }
      rv.setInt(R.id.lead_img, "setColorFilter", tint)
    } else {
      rv.setViewVisibility(R.id.lead, View.GONE)
    }

    if (spec.title != null) {
      rv.setViewVisibility(R.id.title, View.VISIBLE)
      rv.setTextViewText(R.id.title, spec.title)
      rv.setTextColor(R.id.title, spec.titleColor ?: p.dim)
    } else {
      rv.setViewVisibility(R.id.title, View.GONE)
    }

    val valueColor = spec.valueColor ?: p.text
    if (spec.chronoTarget != null) {
      rv.setViewVisibility(R.id.value, View.GONE)
      rv.setViewVisibility(R.id.chrono, View.VISIBLE)
      rv.setTextColor(R.id.chrono, valueColor)
      chrono(rv, R.id.chrono, spec.chronoTarget!!, spec.chronoDown)
    } else {
      rv.setViewVisibility(R.id.chrono, View.GONE)
      rv.setViewVisibility(R.id.value, View.VISIBLE)
      rv.setTextViewText(R.id.value, spec.value ?: "")
      rv.setTextColor(R.id.value, valueColor)
    }

    val icon = spec.actionIcon
    if (icon != null && spec.actionIntent != null) {
      rv.setViewVisibility(R.id.action, View.VISIBLE)
      rv.setImageViewResource(R.id.action_img, icon)
      val fg = paintButton(rv, R.id.action_bg, l, spec.actionFill, R.drawable.tint_circle, R.drawable.tint_circle_outline, R.drawable.tint_circle_frosted)
      rv.setInt(R.id.action_img, "setColorFilter", fg)
      rv.setOnClickPendingIntent(R.id.action, spec.actionIntent)
    } else {
      rv.setViewVisibility(R.id.action, View.GONE)
    }
    rv.setOnClickPendingIntent(R.id.pill, spec.click ?: openApp(ctx))
    fitText(ctx, rv, spec, widthDp)
    return rv
  }

  /**
   * Home screen slot width in dp, or 0 when unknown. OPTION_APPWIDGET_MIN_WIDTH is the
   * portrait width. Lock screen hosts don't report sizes reliably, so they keep full-size text.
   */
  private fun slotWidthDp(o: android.os.Bundle, screen: Screen): Int =
    if (screen == Screen.LOCK) 0 else o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)

  /**
   * Shrinks the title and static value when the slot is narrower than the pill wants
   * (2 cells of a 5-column OnePlus grid is ~118dp; the pill wants ~150dp). Otherwise
   * they wrap and the second line is cut off. The countdown auto-sizes in the layout
   * instead: it re-measures on every tick, which a static TextView doesn't, so
   * auto-size alone left "Out 8:11 PM" clipped to "Out 8:11".
   */
  private fun fitText(ctx: Context, rv: RemoteViews, spec: Pill, widthDp: Int) {
    if (widthDp <= 0) return
    val hasAction = spec.actionIcon != null && spec.actionIntent != null
    // root padding 4+4, row padding 6+6, text margins 8+6, 40dp circles, 3dp slack
    val avail = widthDp - 37f - (if (spec.leadIcon != null) 40 else 0) - (if (hasAction) 40 else 0)
    if (avail <= 0) return
    fun fit(id: Int, text: String?, sp: Float, minSp: Float, bold: Boolean) {
      if (text.isNullOrEmpty()) return
      var t: String = text
      var w = textWidthDp(ctx, t, sp, bold)
      if (w * minSp / sp > avail) {
        // Too long even at the smallest size: drop the AM/PM marker ("Out 8:11 PM" → "Out 8:11").
        val short = t.replace(AM_PM, "")
        if (short != t) {
          t = short
          w = textWidthDp(ctx, t, sp, bold)
          rv.setTextViewText(id, t)
        }
      }
      if (w > avail) {
        rv.setTextViewTextSize(id, android.util.TypedValue.COMPLEX_UNIT_SP, (sp * avail / w).coerceAtLeast(minSp))
      }
    }
    fit(R.id.title, spec.title, 12f, 8f, false)
    if (spec.chronoTarget == null) fit(R.id.value, spec.value, 18f, 11f, true)
  }

  /** An AM/PM marker after a time, with the (narrow) no-break space Android puts before it. */
  private val AM_PM = Regex("[\\s\\u00A0\\u202F]*\\b[AaPp]\\.?[Mm]\\.?(?=[\\s\\u00A0\\u202F]|$)")

  /** Width in dp of [text] at [sp] (with the user's font scale), as the pill draws it. */
  private fun textWidthDp(ctx: Context, text: String, sp: Float, bold: Boolean): Float =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = sp * ctx.resources.configuration.fontScale
      typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }.measureText(text)

  /** Confirmation pill shown for ~1.6s after a widget tap. */
  private fun flashPill(ctx: Context, l: Look, s: Snap, flash: String, w: Int) = renderPill(ctx, l, Pill().apply {
    this.flash = true
    leadIcon = R.drawable.ic_check
    leadTint = WHITE
    value = flash
    valueColor = WHITE
    title = if (s.phase == Phase.DONE) clock(ctx, s.punchOut) else "Out ${clock(ctx, s.expectedOut)}"
    titleColor = 0xFFD9E4FF.toInt()
  }, w)

  /** Title + value/countdown shared by the Remaining and Mini Combo pills. */
  private fun Pill.status(ctx: Context, s: Snap, p: Pal) {
    val now = PunchStore.nowSec()
    when (s.phase) {
      Phase.NO_SETUP -> { title = "PunchTime"; value = "Set up" }
      Phase.IDLE -> {
        title = "Not punched in"
        value = if (s.requiredSpan > 0) "${dur(s.requiredSpan)} shift" else "Day off"
      }
      Phase.LEAVE -> { title = "Today"; value = "On leave" }
      Phase.WORKING -> {
        val out = s.expectedOut ?: now
        if (out > now) {
          title = "Out ${clock(ctx, out)}"; chronoTarget = out; chronoDown = true
        } else {
          title = "Overtime"; titleColor = p.success
          chronoTarget = out; chronoDown = false; valueColor = p.success
        }
      }
      Phase.BREAK -> {
        title = "On break"; titleColor = p.warning
        chronoTarget = s.breakStart ?: now; chronoDown = false
      }
      Phase.DONE -> {
        val ot = s.overtime
        title = "Done · ${dur(ot, true)}"; titleColor = if (ot >= 0) p.success else p.danger
        value = dur(s.worked)
      }
    }
  }

  private fun remainingPill(ctx: Context, s: Snap, l: Look, w: Int) = renderPill(ctx, l, Pill().apply {
    val p = l.c
    status(ctx, s, p)
    leadIcon = R.drawable.ic_clock
    leadTint = when (s.phase) {
      Phase.BREAK -> p.warning
      Phase.DONE -> p.success
      else -> p.accent
    }
  }, w)

  private fun miniComboPill(ctx: Context, s: Snap, l: Look, flash: String?, w: Int): RemoteViews {
    if (flash != null) return flashPill(ctx, l, s, flash, w)
    val p = l.c
    return renderPill(ctx, l, Pill().apply {
      status(ctx, s, p)
      when (s.phase) {
        Phase.IDLE, Phase.LEAVE -> {
          actionFill = p.accent; actionIcon = R.drawable.ic_punch
          actionIntent = action(ctx, PunchActionReceiver.PUNCH_IN)
        }
        Phase.WORKING -> {
          val overtime = (s.expectedOut ?: Long.MAX_VALUE) <= PunchStore.nowSec()
          actionFill = if (overtime) p.success else null // neutral until you're done
          actionIcon = R.drawable.ic_punch_out
          actionIntent = action(ctx, PunchActionReceiver.PUNCH_OUT)
        }
        Phase.BREAK -> {
          actionFill = p.warning; actionIcon = R.drawable.ic_play
          actionIntent = action(ctx, PunchActionReceiver.END_BREAK)
        }
        else -> Unit // done / not set up: tap opens the app
      }
    }, w)
  }

  private fun punchPill(ctx: Context, s: Snap, l: Look, flash: String?, w: Int): RemoteViews {
    if (flash != null) return flashPill(ctx, l, s, flash, w)
    val p = l.c
    return renderPill(ctx, l, Pill().apply {
      when (s.phase) {
        Phase.NO_SETUP -> {
          leadFill = p.accent; leadIcon = R.drawable.ic_clock
          title = "Open PunchTime"; value = "Set up"
        }
        Phase.IDLE, Phase.LEAVE -> {
          leadFill = p.accent; leadIcon = R.drawable.ic_punch
          title = if (s.phase == Phase.LEAVE) "On leave" else if (s.requiredSpan > 0) "${dur(s.requiredSpan)} shift" else "Day off"
          value = "Punch in"
          click = action(ctx, PunchActionReceiver.PUNCH_IN) // whole pill punches in
        }
        Phase.WORKING -> {
          leadFill = p.success; leadIcon = R.drawable.ic_check
          title = "In ${clock(ctx, s.punchIn)}"
          value = "Out ${clock(ctx, s.expectedOut)}"
          actionIcon = R.drawable.ic_punch_out
          actionIntent = action(ctx, PunchActionReceiver.PUNCH_OUT)
        }
        Phase.BREAK -> {
          leadFill = p.warning; leadIcon = R.drawable.ic_pause
          title = "On break"; titleColor = p.warning
          chronoTarget = s.breakStart; chronoDown = false
          actionFill = p.warning; actionIcon = R.drawable.ic_play
          actionIntent = action(ctx, PunchActionReceiver.END_BREAK)
        }
        Phase.DONE -> {
          val ot = s.overtime
          leadFill = p.success; leadIcon = R.drawable.ic_check
          title = if (ot >= 0) "${dur(ot, true)} overtime" else "${dur(-ot)} short"
          titleColor = if (ot >= 0) p.success else p.danger
          value = "Worked ${dur(s.worked)}"
        }
      }
    }, w)
  }

  // ── Refresh scheduling ─────────────────────────────────────────────────
  /**
   * The countdown itself is a Chronometer the launcher ticks on its own, so the app is
   * not involved second-to-second. We only re-render at: punch-out time (flip to
   * "Overtime"), every 30 min while working (progress bar only), and midnight.
   * AlarmManager.RTC is non-waking: if the phone is asleep the alarm simply waits for
   * the next time the screen turns on, so these never wake the device.
   */
  private fun scheduleRefresh(ctx: Context, s: Snap) {
    val am = ctx.getSystemService(AlarmManager::class.java) ?: return
    val now = System.currentTimeMillis()
    val midnight = Calendar.getInstance().apply {
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 5)
    }.timeInMillis
    var next = midnight
    if (s.phase == Phase.WORKING || s.phase == Phase.BREAK) {
      next = minOf(next, now + 30 * 60_000L)
      val out = (s.expectedOut ?: 0) * 1000
      if (out > now) next = minOf(next, out + 1000)
    }
    am.set(AlarmManager.RTC, next, action(ctx, PunchActionReceiver.REFRESH))
  }
}
