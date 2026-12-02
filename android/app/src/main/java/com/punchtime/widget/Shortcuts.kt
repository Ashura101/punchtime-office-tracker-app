package com.punchtime.widget

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import com.punchtime.R
import com.punchtime.widget.PunchStore.Phase

/**
 * Long-press app icon shortcuts that match the current state (Punch in, or Punch out +
 * Start break, ...). They open ShortcutActivity, which acts and closes at once.
 */
object Shortcuts {
  const val PUNCH_IN = "punch_in"
  const val PUNCH_OUT = "punch_out"
  const val START_BREAK = "start_break"
  const val END_BREAK = "end_break"
  private const val PREF_KEY = "shortcutSet"

  private fun idsFor(phase: Phase): List<String> = when (phase) {
    Phase.IDLE, Phase.LEAVE -> listOf(PUNCH_IN)
    Phase.WORKING -> listOf(PUNCH_OUT, START_BREAK)
    Phase.BREAK -> listOf(END_BREAK, PUNCH_OUT)
    Phase.DONE -> listOf(PUNCH_IN) // resume after an accidental punch-out
    Phase.NO_SETUP -> emptyList()
  }

  fun update(ctx: Context, s: PunchStore.Snap) {
    if (Build.VERSION.SDK_INT < 25) return
    val ids = idsFor(s.phase)
    // setDynamicShortcuts is rate-limited for background callers (widget taps), so only
    // call it when the set actually changes.
    val key = ids.joinToString(",")
    val prefs = ctx.getSharedPreferences("punchtime_internal", Context.MODE_PRIVATE)
    if (prefs.getString(PREF_KEY, null) == key) return
    val sm = ctx.getSystemService(ShortcutManager::class.java) ?: return
    val list = ids.mapIndexed { i, id -> build(ctx, id, s.phase, i) }
    try {
      if (sm.setDynamicShortcuts(list)) prefs.edit().putString(PREF_KEY, key).apply()
    } catch (_: Exception) {
      // Rate limited: try again on the next update.
    }
  }

  private fun build(ctx: Context, id: String, phase: Phase, rank: Int): ShortcutInfo {
    val (short, long, icon) = when (id) {
      PUNCH_IN -> Triple(if (phase == Phase.DONE) "Resume" else "Punch in", if (phase == Phase.DONE) "Resume work" else "Punch in now", R.drawable.shortcut_punch)
      PUNCH_OUT -> Triple("Punch out", "Punch out now", R.drawable.shortcut_punch_out)
      START_BREAK -> Triple("Start break", "Start a break", R.drawable.shortcut_pause)
      else -> Triple("End break", "End your break", R.drawable.shortcut_play)
    }
    return ShortcutInfo.Builder(ctx, id)
      .setShortLabel(short)
      .setLongLabel(long)
      .setIcon(Icon.createWithResource(ctx, icon))
      .setRank(rank)
      .setIntent(Intent(ctx, ShortcutActivity::class.java).setAction(id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      .build()
  }
}

/** Invisible activity behind the app shortcuts: performs the action, shows a toast, closes. */
class ShortcutActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val ok = when (intent?.action) {
      Shortcuts.PUNCH_IN -> PunchStore.punchIn(this)
      Shortcuts.PUNCH_OUT -> PunchStore.punchOut(this)
      Shortcuts.START_BREAK -> PunchStore.startBreak(this)
      Shortcuts.END_BREAK -> PunchStore.endBreak(this)
      else -> false
    }
    val s = PunchStore.snapshot(this)
    val msg = if (!ok) "Nothing to do: already ${phaseText(s.phase)}" else when (intent?.action) {
      Shortcuts.PUNCH_IN -> "Punched in. Out at ${WidgetUpdater.clock(this, s.expectedOut)}"
      Shortcuts.PUNCH_OUT -> "Punched out. Worked ${WidgetUpdater.dur(s.worked)}"
      Shortcuts.START_BREAK -> "Break started"
      else -> "Back to work. Out at ${WidgetUpdater.clock(this, s.expectedOut)}"
    }
    if (ok) WidgetUpdater.updateAll(this)
    Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    finish()
  }

  private fun phaseText(p: Phase) = when (p) {
    Phase.WORKING -> "punched in"
    Phase.BREAK -> "on a break"
    Phase.DONE -> "punched out"
    else -> "not punched in"
  }
}
