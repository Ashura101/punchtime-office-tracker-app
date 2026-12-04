package com.punchtime.widget

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.punchtime.R
import com.punchtime.widget.PunchStore.Phase

/**
 * The live countdown: one ongoing notification while punched in, refreshed on every
 * WidgetUpdater.updateAll, so widget, tile and shortcut punches drive it too.
 *
 * On Android 16 QPR1+ it asks to be promoted to a Live Update (status bar chip, Now Bar,
 * top of the lock screen). The time is a Chronometer, so it ticks by itself with no
 * polling. The switch to overtime happens on the refresh alarm WidgetUpdater already sets
 * for the punch-out time.
 *
 * If the user swipes it away, it stays hidden until the next punch-in.
 */
object LiveCountdown {
  private const val CHANNEL = "live_countdown"
  private const val NOTIF_ID = 201
  const val DISMISSED = "com.punchtime.LIVE_DISMISSED"
  private const val INTERNAL = "punchtime_internal"
  private const val KEY_DISMISSED_FOR = "liveDismissedFor"

  private fun enabled(ctx: Context): Boolean =
    PunchStore.state(ctx)?.optBoolean("liveCountdown", true) ?: true

  fun update(ctx: Context, s: PunchStore.Snap) {
    val nm = NotificationManagerCompat.from(ctx)
    val active = s.phase == Phase.WORKING || s.phase == Phase.BREAK
    if (!active || !enabled(ctx) || !nm.areNotificationsEnabled() || dismissedFor(ctx) == s.punchIn) {
      nm.cancel(NOTIF_ID)
      return
    }
    ensureChannel(ctx)
    val now = PunchStore.nowSec()
    val out = s.expectedOut
    var chip: String? = null
    val b = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(R.drawable.ic_clock)
      .setContentIntent(WidgetUpdater.openApp(ctx))
      .setDeleteIntent(dismissIntent(ctx))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      // What Notification.Builder.setRequestPromotedOngoing(true) does (API 36.1). NotificationCompat
      // has no setter for it yet; older Android ignores the extra.
      .addExtras(Bundle().apply { putBoolean(Notification.EXTRA_REQUEST_PROMOTED_ONGOING, true) })

    when {
      s.phase == Phase.BREAK -> {
        val since = s.breakStart ?: now
        chip = "Break"
        b.setContentTitle("On break")
          .setContentText("Since ${WidgetUpdater.clock(ctx, since)}. Your punch-out time moves later if the break runs over.")
          .setWhen(since * 1000)
          .addAction(R.drawable.ic_play, "End break", WidgetUpdater.action(ctx, PunchActionReceiver.END_BREAK))
          .addAction(R.drawable.ic_punch_out, "Punch out", WidgetUpdater.action(ctx, PunchActionReceiver.PUNCH_OUT))
      }
      out != null && now < out -> {
        b.setContentTitle("Punch out at ${WidgetUpdater.clock(ctx, out)}")
          .setContentText("In since ${WidgetUpdater.clock(ctx, s.punchIn)}")
          .setWhen(out * 1000)
          .setChronometerCountDown(true)
          .addAction(R.drawable.ic_pause, "Start break", WidgetUpdater.action(ctx, PunchActionReceiver.START_BREAK))
          .addAction(R.drawable.ic_punch_out, "Punch out", WidgetUpdater.action(ctx, PunchActionReceiver.PUNCH_OUT))
      }
      else -> {
        // Past the punch-out time (or an off day with nothing required): count overtime up.
        val since = out ?: s.punchIn ?: now
        chip = "OT"
        b.setContentTitle("Overtime")
          .setContentText(
            if (out != null) "You were due out at ${WidgetUpdater.clock(ctx, out)}." else "Everything today counts as overtime.",
          )
          .setWhen(since * 1000)
          .addAction(R.drawable.ic_punch_out, "Punch out", WidgetUpdater.action(ctx, PunchActionReceiver.PUNCH_OUT))
      }
    }
    try {
      nm.notify(NOTIF_ID, withChipText(ctx, b.build(), chip))
    } catch (_: SecurityException) {
      // Permission revoked between the check and notify.
    }
  }

  /**
   * Short text for the status bar chip instead of the time (Notification.Builder.setShortCriticalText,
   * API 36). NotificationCompat has no setter for it, so it's added to the built notification.
   */
  private fun withChipText(ctx: Context, n: Notification, text: String?): Notification {
    if (text == null || Build.VERSION.SDK_INT < 36) return n
    return Notification.Builder.recoverBuilder(ctx, n).setShortCriticalText(text).build()
  }

  /** The user swiped it away: keep it hidden for this punch-in. */
  fun onDismissed(ctx: Context) {
    val s = PunchStore.snapshot(ctx)
    val pin = s.punchIn ?: return
    ctx.getSharedPreferences(INTERNAL, Context.MODE_PRIVATE).edit().putLong(KEY_DISMISSED_FOR, pin).apply()
  }

  private fun dismissedFor(ctx: Context): Long? =
    ctx.getSharedPreferences(INTERNAL, Context.MODE_PRIVATE).getLong(KEY_DISMISSED_FOR, -1L).takeIf { it >= 0 }

  /** Android 16 QPR1+: whether the user lets PunchTime post Live Updates; null before that. */
  fun promotionAllowed(ctx: Context): Boolean? {
    if (Build.VERSION.SDK_INT < 36 || Build.VERSION.SDK_INT_FULL < Build.VERSION_CODES_FULL.BAKLAVA_1) return null
    return ctx.getSystemService(NotificationManager::class.java)?.canPostPromotedNotifications()
  }

  private fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
    if (nm.getNotificationChannel(CHANNEL) != null) return
    // DEFAULT, not LOW: Live Updates need a channel that shows in the status bar. Silent anyway.
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL, "Live countdown", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Counts down to your punch-out time while you're punched in"
        setSound(null, null)
        enableVibration(false)
        setShowBadge(false)
      },
    )
  }

  private fun dismissIntent(ctx: Context): PendingIntent =
    PendingIntent.getBroadcast(
      ctx, NOTIF_ID,
      Intent(ctx, PunchActionReceiver::class.java).setAction(DISMISSED),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}
