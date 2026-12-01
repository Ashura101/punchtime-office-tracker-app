package com.punchtime.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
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
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) =
    WidgetUpdater.updateAll(ctx)
}

class PunchWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) =
    WidgetUpdater.updateAll(ctx)
}

class ComboWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) =
    WidgetUpdater.updateAll(ctx)
}

/** Always the 2x1 pill: title + countdown + an icon button that changes with state. */
class MiniComboWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = WidgetUpdater.updateAll(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) =
    WidgetUpdater.updateAll(ctx)
}

object WidgetUpdater {
  private data class Pal(
    val bg: Int, val text: Int, val dim: Int,
    val accent: Int, val success: Int, val warning: Int, val danger: Int,
    val pillSecondary: Int,
    val pillSurface: Int, val circleSecondary: Int,
  )

  private val LIGHT = Pal(
    R.drawable.widget_bg_light, 0xFF101318.toInt(), 0xFF69707D.toInt(),
    0xFF2F6BFF.toInt(), 0xFF17A66A.toInt(), 0xFFE08A00.toInt(), 0xFFE5484D.toInt(),
    R.drawable.pill_secondary_light,
    R.drawable.pill_surface_light, R.drawable.circle_secondary_light,
  )
  private val DARK = Pal(
    R.drawable.widget_bg_dark, 0xFFF2F4F7.toInt(), 0xFF8B93A1.toInt(),
    0xFF5B8CFF.toInt(), 0xFF2BC48A.toInt(), 0xFFF5A524.toInt(), 0xFFFF6369.toInt(),
    R.drawable.pill_secondary_dark,
    R.drawable.pill_surface_dark, R.drawable.circle_secondary_dark,
  )

  private fun pal(ctx: Context, pref: String): Pal {
    val sysDark = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES
    val dark = pref == "dark" || (pref == "system" && sysDark)
    return if (dark) DARK else LIGHT
  }

  // ── Public API ─────────────────────────────────────────────────────────
  /** Re-render every widget. `flash` briefly shows a full-tile confirmation on the tap-able widgets. */
  fun updateAll(ctx: Context, flash: String? = null) {
    val snap = PunchStore.snapshot(ctx)
    val p = pal(ctx, snap.widgetTheme)
    val mgr = AppWidgetManager.getInstance(ctx)
    /**
     * We pick the layout per widget instance ourselves instead of using a
     * size→layout map: some hosts (e.g. Samsung LockStar) don't report sizes the way
     * the launcher does, and the map then falls back to the big card.
     */
    fun push(cls: Class<*>, defaultCompact: Boolean, build: (compact: Boolean) -> RemoteViews) {
      for (id in mgr.getAppWidgetIds(ComponentName(ctx, cls))) {
        mgr.updateAppWidget(id, build(isCompact(mgr, id, defaultCompact)))
      }
    }
    push(RemainingWidget::class.java, defaultCompact = true) { compact ->
      if (compact) remainingPill(ctx, snap, p) else remaining(ctx, snap, p)
    }
    push(PunchWidget::class.java, defaultCompact = true) { compact ->
      if (compact) punchPill(ctx, snap, p, flash) else punch(ctx, snap, p, flash)
    }
    push(ComboWidget::class.java, defaultCompact = false) { compact ->
      if (compact) miniComboPill(ctx, snap, p, flash) else combo(ctx, snap, p, flash)
    }
    push(MiniComboWidget::class.java, defaultCompact = true) { _ ->
      miniComboPill(ctx, snap, p, flash) // always the pill, whatever the host reports
    }
    scheduleRefresh(ctx, snap)
  }

  /** Pill below ~100dp tall (portrait height = MAX_HEIGHT); host reports nothing → widget default. */
  private fun isCompact(mgr: AppWidgetManager, id: Int, default: Boolean): Boolean {
    val o = mgr.getAppWidgetOptions(id)
    val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
      .takeIf { it > 0 } ?: o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
    return if (h <= 0) default else h < 100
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
   * Fills the shared "status" block (label / chronometer-or-big / sub / progress)
   * used by Remaining and Combo.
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
        val ot = (s.punchOut ?: now) - (s.expectedOut ?: now)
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

  private fun flashOverlay(rv: RemoteViews, flash: String?, s: Snap, ctx: Context) {
    if (flash == null) {
      rv.setViewVisibility(R.id.flash, View.GONE)
      return
    }
    rv.setViewVisibility(R.id.flash, View.VISIBLE)
    rv.setTextViewText(R.id.flash_text, flash)
    rv.setTextViewText(
      R.id.flash_sub,
      if (s.phase == Phase.DONE) clock(ctx, s.punchOut) else "Out ${clock(ctx, s.expectedOut)}",
    )
  }

  // ── Widgets ────────────────────────────────────────────────────────────
  private fun remaining(ctx: Context, s: Snap, p: Pal): RemoteViews {
    val rv = RemoteViews(ctx.packageName, R.layout.widget_remaining)
    rv.setInt(R.id.root, "setBackgroundResource", p.bg)
    status(ctx, rv, s, p)
    rv.setOnClickPendingIntent(R.id.root, openApp(ctx))
    return rv
  }

  private fun punch(ctx: Context, s: Snap, p: Pal, flash: String?): RemoteViews {
    val rv = RemoteViews(ctx.packageName, R.layout.widget_punch)
    rv.setInt(R.id.root, "setBackgroundResource", p.bg)
    val idle = s.phase == Phase.IDLE || s.phase == Phase.LEAVE || s.phase == Phase.NO_SETUP
    rv.setViewVisibility(R.id.idle_box, if (idle) View.VISIBLE else View.GONE)
    rv.setViewVisibility(R.id.in_box, if (idle) View.GONE else View.VISIBLE)

    if (idle) {
      rv.setTextColor(R.id.idle_title, p.text)
      rv.setTextColor(R.id.idle_sub, p.dim)
      if (s.phase == Phase.NO_SETUP) {
        rv.setTextViewText(R.id.idle_title, "Set up")
        rv.setTextViewText(R.id.idle_sub, "Open PunchTime")
        rv.setOnClickPendingIntent(R.id.root, openApp(ctx))
      } else {
        rv.setTextViewText(R.id.idle_title, "Punch in")
        rv.setTextViewText(
          R.id.idle_sub,
          if (s.requiredSpan > 0) "${dur(s.requiredSpan)} shift" else "Day off",
        )
        rv.setOnClickPendingIntent(R.id.root, action(ctx, PunchActionReceiver.PUNCH_IN))
      }
    } else {
      rv.setTextColor(R.id.in_line1, p.text)
      rv.setTextColor(R.id.in_line2, p.dim)
      rv.setOnClickPendingIntent(R.id.root, openApp(ctx))
      when (s.phase) {
        Phase.DONE -> {
          val ot = (s.punchOut ?: 0) - (s.expectedOut ?: 0)
          rv.setTextViewText(R.id.in_line1, "Worked ${dur(s.worked)}")
          rv.setTextViewText(R.id.in_line2, if (ot >= 0) "${dur(ot, true)} overtime" else "${dur(-ot)} short")
          rv.setTextViewText(R.id.in_action, "Resume")
          rv.setInt(R.id.in_action, "setBackgroundResource", p.pillSecondary)
          rv.setTextColor(R.id.in_action, p.text)
          rv.setOnClickPendingIntent(R.id.in_action, action(ctx, PunchActionReceiver.PUNCH_IN))
        }
        Phase.BREAK -> {
          rv.setTextViewText(R.id.in_line1, "On break")
          rv.setTextColor(R.id.in_line1, p.warning)
          rv.setTextViewText(R.id.in_line2, "Out ${clock(ctx, s.expectedOut)}")
          rv.setTextViewText(R.id.in_action, "End break")
          rv.setInt(R.id.in_action, "setBackgroundResource", R.drawable.pill_accent)
          rv.setTextColor(R.id.in_action, 0xFFFFFFFF.toInt())
          rv.setOnClickPendingIntent(R.id.in_action, action(ctx, PunchActionReceiver.END_BREAK))
        }
        else -> {
          rv.setTextViewText(R.id.in_line1, "In ${clock(ctx, s.punchIn)}")
          rv.setTextViewText(R.id.in_line2, "Out ${clock(ctx, s.expectedOut)}")
          rv.setTextViewText(R.id.in_action, "Punch out")
          rv.setInt(R.id.in_action, "setBackgroundResource", p.pillSecondary)
          rv.setTextColor(R.id.in_action, p.text)
          rv.setOnClickPendingIntent(R.id.in_action, action(ctx, PunchActionReceiver.PUNCH_OUT))
        }
      }
    }
    flashOverlay(rv, flash, s, ctx)
    return rv
  }

  private fun combo(ctx: Context, s: Snap, p: Pal, flash: String?): RemoteViews {
    val rv = RemoteViews(ctx.packageName, R.layout.widget_combo)
    rv.setInt(R.id.root, "setBackgroundResource", p.bg)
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
      rv.setTextViewText(R.id.action, label)
      rv.setInt(R.id.action, "setBackgroundResource", if (primary) R.drawable.pill_accent else p.pillSecondary)
      rv.setTextColor(R.id.action, if (primary) 0xFFFFFFFF.toInt() else p.text)
      rv.setOnClickPendingIntent(R.id.action, action(ctx, act))
    }
    flashOverlay(rv, flash, s, ctx)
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
    var leadBg: Int? = null // drawable, 0 = icon only
    var leadIcon: Int? = null
    var leadTint: Int = 0xFFFFFFFF.toInt()
    var actionBg: Int? = null
    var actionIcon: Int? = null
    var actionIntent: PendingIntent? = null
    var click: PendingIntent? = null
    var bg: Int? = null
  }

  private fun renderPill(ctx: Context, p: Pal, spec: Pill): RemoteViews {
    val rv = RemoteViews(ctx.packageName, R.layout.widget_pill)
    rv.setInt(R.id.pill, "setBackgroundResource", spec.bg ?: p.pillSurface)

    if (spec.leadIcon != null) {
      rv.setViewVisibility(R.id.lead, View.VISIBLE)
      rv.setInt(R.id.lead, "setBackgroundResource", spec.leadBg ?: 0)
      rv.setImageViewResource(R.id.lead_img, spec.leadIcon!!)
      rv.setInt(R.id.lead_img, "setColorFilter", spec.leadTint)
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

    if (spec.actionIcon != null && spec.actionIntent != null) {
      rv.setViewVisibility(R.id.action, View.VISIBLE)
      rv.setInt(R.id.action, "setBackgroundResource", spec.actionBg ?: p.circleSecondary)
      rv.setImageViewResource(R.id.action_img, spec.actionIcon!!)
      rv.setInt(R.id.action_img, "setColorFilter", if (spec.actionBg == null) p.text else 0xFFFFFFFF.toInt())
      rv.setOnClickPendingIntent(R.id.action, spec.actionIntent)
    } else {
      rv.setViewVisibility(R.id.action, View.GONE)
    }
    rv.setOnClickPendingIntent(R.id.pill, spec.click ?: openApp(ctx))
    return rv
  }

  /** Confirmation pill shown for ~1.6s after a widget tap. */
  private fun flashPill(ctx: Context, p: Pal, s: Snap, flash: String) = renderPill(ctx, p, Pill().apply {
    bg = R.drawable.pill_accent
    leadIcon = R.drawable.ic_check
    leadBg = 0
    value = flash
    valueColor = 0xFFFFFFFF.toInt()
    title = if (s.phase == Phase.DONE) clock(ctx, s.punchOut) else "Out ${clock(ctx, s.expectedOut)}"
    titleColor = 0xFFD9E4FF.toInt()
  })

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
        val ot = (s.punchOut ?: now) - (s.expectedOut ?: now)
        title = "Done · ${dur(ot, true)}"; titleColor = if (ot >= 0) p.success else p.danger
        value = dur(s.worked)
      }
    }
  }

  private fun remainingPill(ctx: Context, s: Snap, p: Pal) = renderPill(ctx, p, Pill().apply {
    status(ctx, s, p)
    leadIcon = R.drawable.ic_clock
    leadBg = 0
    leadTint = when (s.phase) {
      Phase.BREAK -> p.warning
      Phase.DONE -> p.success
      else -> p.accent
    }
  })

  private fun miniComboPill(ctx: Context, s: Snap, p: Pal, flash: String?): RemoteViews {
    if (flash != null) return flashPill(ctx, p, s, flash)
    return renderPill(ctx, p, Pill().apply {
      status(ctx, s, p)
      when (s.phase) {
        Phase.IDLE, Phase.LEAVE -> {
          actionBg = R.drawable.circle_accent; actionIcon = R.drawable.ic_punch
          actionIntent = action(ctx, PunchActionReceiver.PUNCH_IN)
        }
        Phase.WORKING -> {
          val overtime = (s.expectedOut ?: Long.MAX_VALUE) <= PunchStore.nowSec()
          actionBg = if (overtime) R.drawable.circle_success else null // neutral until you're done
          actionIcon = R.drawable.ic_punch_out
          actionIntent = action(ctx, PunchActionReceiver.PUNCH_OUT)
        }
        Phase.BREAK -> {
          actionBg = R.drawable.circle_warning; actionIcon = R.drawable.ic_play
          actionIntent = action(ctx, PunchActionReceiver.END_BREAK)
        }
        else -> Unit // done / not set up: tap opens the app
      }
    })
  }

  private fun punchPill(ctx: Context, s: Snap, p: Pal, flash: String?): RemoteViews {
    if (flash != null) return flashPill(ctx, p, s, flash)
    return renderPill(ctx, p, Pill().apply {
      when (s.phase) {
        Phase.NO_SETUP -> {
          leadBg = R.drawable.circle_accent; leadIcon = R.drawable.ic_clock
          title = "Open PunchTime"; value = "Set up"
        }
        Phase.IDLE, Phase.LEAVE -> {
          leadBg = R.drawable.circle_accent; leadIcon = R.drawable.ic_punch
          title = if (s.phase == Phase.LEAVE) "On leave" else if (s.requiredSpan > 0) "${dur(s.requiredSpan)} shift" else "Day off"
          value = "Punch in"
          click = action(ctx, PunchActionReceiver.PUNCH_IN) // whole pill punches in
        }
        Phase.WORKING -> {
          leadBg = R.drawable.circle_success; leadIcon = R.drawable.ic_check
          title = "In ${clock(ctx, s.punchIn)}"
          value = "Out ${clock(ctx, s.expectedOut)}"
          actionIcon = R.drawable.ic_punch_out
          actionIntent = action(ctx, PunchActionReceiver.PUNCH_OUT)
        }
        Phase.BREAK -> {
          leadBg = R.drawable.circle_warning; leadIcon = R.drawable.ic_pause
          title = "On break"; titleColor = p.warning
          chronoTarget = s.breakStart; chronoDown = false
          actionBg = R.drawable.circle_warning; actionIcon = R.drawable.ic_play
          actionIntent = action(ctx, PunchActionReceiver.END_BREAK)
        }
        Phase.DONE -> {
          val ot = (s.punchOut ?: 0) - (s.expectedOut ?: 0)
          leadBg = R.drawable.circle_success; leadIcon = R.drawable.ic_check
          title = if (ot >= 0) "${dur(ot, true)} overtime" else "${dur(-ot)} short"
          titleColor = if (ot >= 0) p.success else p.danger
          value = "Worked ${dur(s.worked)}"
        }
      }
    })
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
