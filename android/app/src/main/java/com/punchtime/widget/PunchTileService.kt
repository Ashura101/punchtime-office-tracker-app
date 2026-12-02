package com.punchtime.widget

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.punchtime.R
import com.punchtime.widget.PunchStore.Phase

/**
 * Quick Settings tile: one tap punches in / out (or ends a break) straight from the
 * notification shade, including on the lock screen, without opening the app.
 */
class PunchTileService : TileService() {
  companion object {
    private const val PREFS = "punchtime_internal"
    private const val KEY_ADDED = "tileAdded"

    /** Whether the tile is in the Quick Settings panel (tracked from the tile's own callbacks). */
    fun isAdded(ctx: Context) =
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ADDED, false)

    fun setAdded(ctx: Context, added: Boolean) =
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ADDED, added).apply()

    /** Ask the system to re-query the tile (it calls onStartListening when visible). */
    fun refresh(ctx: Context) {
      try {
        requestListeningState(ctx, ComponentName(ctx, PunchTileService::class.java))
      } catch (_: Exception) {
        // Tile not added, or the system refused: nothing to refresh.
      }
    }
  }

  override fun onStartListening() {
    setAdded(this, true) // only called for a tile that is in the panel
    render()
  }

  override fun onTileAdded() {
    setAdded(this, true)
    render()
  }

  override fun onTileRemoved() = setAdded(this, false)

  override fun onClick() {
    val s = PunchStore.snapshot(this)
    val done = when (s.phase) {
      Phase.IDLE, Phase.LEAVE -> PunchStore.punchIn(this)
      Phase.WORKING -> PunchStore.punchOut(this)
      Phase.BREAK -> PunchStore.endBreak(this)
      Phase.DONE, Phase.NO_SETUP -> {
        openApp()
        false
      }
    }
    if (done) WidgetUpdater.updateAll(this)
    render()
  }

  @SuppressLint("StartActivityAndCollapseDeprecated")
  private fun openApp() {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    if (Build.VERSION.SDK_INT >= 34) {
      startActivityAndCollapse(
        PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
      )
    } else {
      @Suppress("DEPRECATION")
      startActivityAndCollapse(launch.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }

  private fun render() {
    val tile = qsTile ?: return
    val s = PunchStore.snapshot(this)
    val (label, sub, icon, active) = when (s.phase) {
      Phase.NO_SETUP -> Quad("PunchTime", "Open to set up", R.drawable.ic_clock, false)
      Phase.IDLE -> Quad("Punch in", "Not punched in", R.drawable.ic_punch, false)
      Phase.LEAVE -> Quad("Punch in", "On leave today", R.drawable.ic_punch, false)
      Phase.WORKING -> Quad("Punch out", "Out ${WidgetUpdater.clock(this, s.expectedOut)}", R.drawable.ic_punch_out, true)
      Phase.BREAK -> Quad("End break", "On break", R.drawable.ic_play, true)
      Phase.DONE -> Quad("Punched out", "Worked ${WidgetUpdater.dur(s.worked)}", R.drawable.ic_check, false)
    }
    tile.label = label
    if (Build.VERSION.SDK_INT >= 29) tile.subtitle = sub
    tile.icon = Icon.createWithResource(this, icon)
    tile.state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
    tile.updateTile()
  }

  private data class Quad(val label: String, val sub: String, val icon: Int, val active: Boolean)
}
