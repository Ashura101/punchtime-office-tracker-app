package com.punchtime.widget

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.punchtime.R
import com.punchtime.widget.PunchStore.Phase
import org.json.JSONObject
import java.util.Calendar

/**
 * Reminder notifications, scheduled from the shared state so they also work when a
 * widget (not the app) changed it. `schedule()` runs on every WidgetUpdater.updateAll.
 *
 * Each alarm only means "check now": `fire()` re-reads the state and posts the
 * notification only if it still applies (e.g. no "time to punch out" while on a break).
 * Alarms are exact when the user allowed "Alarms & reminders" (Android 12+), otherwise
 * they use a 10-minute window, so they can arrive up to 10 minutes late.
 */
object Reminders {
  private const val CHANNEL = "reminders"
  /** How late "Still punched in?" comes after the punch-out time. */
  private const val STILL_IN_AFTER_SEC = 3 * 3600L

  enum class Kind(val notifId: Int, val action: String) {
    LEAVE(101, "com.punchtime.REMIND_LEAVE"),
    FORGOT_IN(102, "com.punchtime.REMIND_FORGOT_IN"),
    STILL_IN(103, "com.punchtime.REMIND_STILL_IN"),
  }

  fun kindOf(action: String?): Kind? = Kind.entries.firstOrNull { it.action == action }

  private data class Prefs(val leave: Boolean, val forgotIn: Boolean, val forgotInMin: Int, val stillIn: Boolean)

  private fun prefs(st: JSONObject?): Prefs {
    val r = st?.optJSONObject("reminders")
    return Prefs(
      leave = r?.optBoolean("leave", true) ?: true,
      forgotIn = r?.optBoolean("forgotIn", true) ?: true,
      forgotInMin = r?.optInt("forgotInMin", 30) ?: 30,
      stillIn = r?.optBoolean("stillIn", true) ?: true,
    )
  }

  /** Today's scheduled start (epoch sec) if today is a workday, else null. */
  private fun shiftBegin(st: JSONObject): Long? {
    val idx = Calendar.getInstance().get(Calendar.DAY_OF_WEEK) - 1
    val w = st.optJSONArray("weekday")?.optJSONObject(idx) ?: return null
    if (!w.has("begin") || w.optLong("span") <= 0) return null
    val begin = w.optLong("begin")
    return Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, (begin / 3600).toInt()); set(Calendar.MINUTE, ((begin % 3600) / 60).toInt())
      set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis / 1000
  }

  /** 23:45 today: "Still punched in?" must come before the midnight rollover. */
  private fun lateCutoff(): Long = Calendar.getInstance().apply {
    set(Calendar.HOUR_OF_DAY, 23); set(Calendar.MINUTE, 45); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
  }.timeInMillis / 1000

  /** When each reminder should go off today (may be in the past), or null if it doesn't apply. */
  private fun due(ctx: Context, s: PunchStore.Snap): Map<Kind, Long?> {
    val st = PunchStore.state(ctx)
    val p = prefs(st)
    val out = s.expectedOut
    return mapOf(
      Kind.LEAVE to if (p.leave && s.phase == Phase.WORKING) out else null,
      Kind.FORGOT_IN to if (p.forgotIn && s.phase == Phase.IDLE && st != null)
        shiftBegin(st)?.plus(p.forgotInMin * 60L) else null,
      Kind.STILL_IN to if (p.stillIn && (s.phase == Phase.WORKING || s.phase == Phase.BREAK) && out != null)
        minOf(out + STILL_IN_AFTER_SEC, lateCutoff()).takeIf { it > out } else null,
    )
  }

  fun schedule(ctx: Context, s: PunchStore.Snap) {
    val am = ctx.getSystemService(AlarmManager::class.java) ?: return
    val nm = NotificationManagerCompat.from(ctx)
    val now = PunchStore.nowSec()
    for ((kind, at) in due(ctx, s)) {
      val pi = alarmIntent(ctx, kind)
      am.cancel(pi)
      // Clear a shown reminder once it no longer applies (e.g. punched in after "Forgot to punch in?").
      if (at == null) nm.cancel(kind.notifId)
      if (at == null || at <= now) continue
      val ms = at * 1000
      if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ms, pi)
      } else {
        // Without exact-alarm permission, setAndAllowWhileIdle gets a huge window (seen +33 min
        // on One UI 8). A 10-minute window is the tightest Android grants inexact alarms.
        am.setWindow(AlarmManager.RTC_WAKEUP, ms, 10 * 60_000L, pi)
      }
    }
  }

  /** Alarm went off: post the reminder if it still applies. */
  fun fire(ctx: Context, kind: Kind) {
    val s = PunchStore.snapshot(ctx)
    val at = due(ctx, s)[kind] ?: return
    // Allow a little slack for early delivery; a late alarm still notifies.
    if (at > PunchStore.nowSec() + 90) {
      schedule(ctx, s)
      return
    }
    post(ctx, kind, s)
  }

  private fun post(ctx: Context, kind: Kind, s: PunchStore.Snap) {
    if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return
    ensureChannel(ctx)
    val b = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(R.drawable.ic_clock)
      .setContentIntent(WidgetUpdater.openApp(ctx))
      .setAutoCancel(true)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
    when (kind) {
      Kind.LEAVE -> b.setContentTitle("Time to punch out")
        .setContentText("Your ${WidgetUpdater.dur(s.requiredSpan)} day is done. Anything after now counts as overtime.")
        .addAction(R.drawable.ic_punch_out, "Punch out", WidgetUpdater.action(ctx, PunchActionReceiver.PUNCH_OUT))
      Kind.FORGOT_IN -> {
        val st = PunchStore.state(ctx)
        val begin = st?.let { shiftBegin(it) }
        b.setContentTitle("Forgot to punch in?")
          .setStyle(NotificationCompat.BigTextStyle().bigText(
            "Your shift started at ${WidgetUpdater.clock(ctx, begin)}. Punch in now, or open PunchTime to set the time you arrived.",
          ))
          .setContentText("Your shift started at ${WidgetUpdater.clock(ctx, begin)}.")
          .addAction(R.drawable.ic_punch, "Punch in now", WidgetUpdater.action(ctx, PunchActionReceiver.PUNCH_IN))
      }
      Kind.STILL_IN -> b.setContentTitle("Still punched in?")
        .setStyle(NotificationCompat.BigTextStyle().bigText(
          "You were due out at ${WidgetUpdater.clock(ctx, s.expectedOut)}. If you've already left, open PunchTime and set your real punch-out time in History.",
        ))
        .setContentText("You were due out at ${WidgetUpdater.clock(ctx, s.expectedOut)}.")
        .addAction(R.drawable.ic_punch_out, "Punch out now", WidgetUpdater.action(ctx, PunchActionReceiver.PUNCH_OUT))
    }
    try {
      NotificationManagerCompat.from(ctx).notify(kind.notifId, b.build())
    } catch (_: SecurityException) {
      // Permission revoked between the check and notify.
    }
  }

  private fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
    if (nm.getNotificationChannel(CHANNEL) != null) return
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Time to punch out, forgot to punch in and still punched in"
      },
    )
  }

  private fun alarmIntent(ctx: Context, kind: Kind): PendingIntent =
    PendingIntent.getBroadcast(
      ctx, kind.notifId,
      Intent(ctx, PunchActionReceiver::class.java).setAction(kind.action),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}
