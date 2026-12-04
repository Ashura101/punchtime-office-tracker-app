package com.punchtime.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper

/**
 * Handles widget / notification taps in the background, so the app never opens.
 * Shows a short full-tile confirmation, then settles into the new state.
 */
class PunchActionReceiver : BroadcastReceiver() {
  companion object {
    const val PUNCH_IN = "com.punchtime.PUNCH_IN"
    const val PUNCH_OUT = "com.punchtime.PUNCH_OUT"
    const val END_BREAK = "com.punchtime.END_BREAK"
    const val START_BREAK = "com.punchtime.START_BREAK"
    const val REFRESH = "com.punchtime.REFRESH"
    private const val FLASH_MS = 1600L
  }

  override fun onReceive(ctx: Context, intent: Intent) {
    Reminders.kindOf(intent.action)?.let {
      Reminders.fire(ctx, it)
      return
    }
    if (intent.action == LiveCountdown.DISMISSED) {
      LiveCountdown.onDismissed(ctx)
      return
    }
    val flash: String? = when (intent.action) {
      PUNCH_IN -> if (PunchStore.punchIn(ctx)) "Punched in" else null
      PUNCH_OUT -> if (PunchStore.punchOut(ctx)) "Punched out" else null
      END_BREAK -> if (PunchStore.endBreak(ctx)) "Back to work" else null
      START_BREAK -> if (PunchStore.startBreak(ctx)) "On break" else null
      else -> null // REFRESH, TIME_SET, TIMEZONE_CHANGED, BOOT, app updated
    }
    if (flash == null) {
      WidgetUpdater.updateAll(ctx)
      return
    }
    val pending = goAsync()
    WidgetUpdater.updateAll(ctx, flash)
    Handler(Looper.getMainLooper()).postDelayed({
      try { WidgetUpdater.updateAll(ctx) } finally { pending.finish() }
    }, FLASH_MS)
  }
}
