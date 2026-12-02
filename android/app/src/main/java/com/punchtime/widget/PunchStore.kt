package com.punchtime.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Shared store used by the RN app (via PunchBridgeModule), the widgets and the
 * broadcast receiver. Layout of the "state" key is `SharedState` in
 * src/domain/types.ts. Native code only does the minimum: punch in / punch out
 * using the per-weekday targets the app pre-computed.
 */
object PunchStore {
  private const val PREFS = "punchtime_shared"
  const val KEY_STATE = "state"
  const val KEY_ARCHIVE = "archive"

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun get(ctx: Context, key: String): String? = prefs(ctx).getString(key, null)

  fun set(ctx: Context, key: String, value: String) {
    prefs(ctx).edit().putString(key, value).commit()
  }

  fun nowSec(): Long = System.currentTimeMillis() / 1000

  fun todayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

  fun state(ctx: Context): JSONObject? =
    try { get(ctx, KEY_STATE)?.let { JSONObject(it) } } catch (_: Exception) { null }

  private fun save(ctx: Context, st: JSONObject) {
    st.put("updatedAt", nowSec())
    set(ctx, KEY_STATE, st.toString())
  }

  private fun archive(ctx: Context, rec: JSONObject) {
    val arr = try { JSONArray(get(ctx, KEY_ARCHIVE) ?: "[]") } catch (_: Exception) { JSONArray() }
    arr.put(rec)
    set(ctx, KEY_ARCHIVE, arr.toString())
  }

  private fun JSONObject.long(k: String): Long? = if (has(k) && !isNull(k)) optLong(k) else null

  private fun breakTotal(breaks: JSONArray?, until: Long): Long {
    if (breaks == null) return 0
    var t = 0L
    for (i in 0 until breaks.length()) {
      val b = breaks.getJSONObject(i)
      val s = b.long("start") ?: continue
      t += maxOf(0L, (b.long("end") ?: until) - s)
    }
    return t
  }

  /** Mirrors dueOut() in src/domain/time.ts: when the required work is done. */
  fun dueOut(today: JSONObject, now: Long): Long? {
    val pin = today.long("punchIn") ?: return null
    val start = today.long("shiftStart")
    val from = if (start != null && !today.optBoolean("earlyOvertime")) maxOf(pin, start) else pin
    val until = today.long("punchOut") ?: now
    val overrun = maxOf(0L, breakTotal(today.optJSONArray("breaks"), until) - today.optLong("scheduledBreakSec"))
    return from + today.optLong("requiredSpanSec") + overrun
  }

  /** Mirrors expectedOut(): dueOut, floored at shiftStart + span when early punch-out is off. */
  fun expectedOut(today: JSONObject, now: Long): Long? {
    val due = dueOut(today, now) ?: return null
    val start = today.long("shiftStart") ?: return due
    return maxOf(due, start + today.optLong("requiredSpanSec"))
  }

  // ── Snapshot for rendering ────────────────────────────────────────────
  enum class Phase { NO_SETUP, IDLE, LEAVE, WORKING, BREAK, DONE }

  data class Snap(
    val phase: Phase,
    val punchIn: Long? = null,
    val punchOut: Long? = null,
    val expectedOut: Long? = null,
    val breakStart: Long? = null,
    val requiredSpan: Long = 0,
    val worked: Long = 0,
    /** punchOut (or now) − dueOut: overtime including counted early time. */
    val overtime: Long = 0,
    val widgetTheme: String = "system",
    val widgetStyle: String = "solid",
    val widgetOpacity: Int = 60,
    val widgetFrostedTint: Boolean = false,
  )

  fun snapshot(ctx: Context): Snap {
    val st = state(ctx) ?: return Snap(Phase.NO_SETUP)
    val theme = st.optString("widgetTheme", "system")
    val style = st.optString("widgetStyle", "solid")
    val opacity = st.optInt("widgetOpacity", 60)
    val frostedTint = st.optBoolean("widgetFrostedTint", false)
    val now = nowSec()
    val t = st.optJSONObject("today")?.takeIf { it.optString("date") == todayKey() }
    val required = t?.optLong("requiredSpanSec") ?: weekdayTarget(st).first
    if (t == null || t.long("punchIn") == null) {
      val leave = t?.optString("leave") == "full"
      return Snap(
        if (leave) Phase.LEAVE else Phase.IDLE, requiredSpan = required,
        widgetTheme = theme, widgetStyle = style, widgetOpacity = opacity, widgetFrostedTint = frostedTint,
      )
    }
    val pin = t.long("punchIn")!!
    val pout = t.long("punchOut")
    val breaks = t.optJSONArray("breaks")
    var openBreak: Long? = null
    if (breaks != null && breaks.length() > 0) {
      val last = breaks.getJSONObject(breaks.length() - 1)
      if (last.long("end") == null) openBreak = last.long("start")
    }
    val until = pout ?: now
    val start = t.long("shiftStart")
    val from = if (start != null && !t.optBoolean("earlyOvertime")) maxOf(pin, start) else pin
    val worked = maxOf(0L, until - from - breakTotal(breaks, until))
    val phase = when {
      pout != null -> Phase.DONE
      openBreak != null -> Phase.BREAK
      else -> Phase.WORKING
    }
    return Snap(
      phase, pin, pout, expectedOut(t, now), openBreak, required, worked,
      overtime = until - (dueOut(t, now) ?: until),
      widgetTheme = theme, widgetStyle = style, widgetOpacity = opacity, widgetFrostedTint = frostedTint,
    )
  }

  private fun weekdayJson(st: JSONObject): JSONObject? {
    val idx = Calendar.getInstance().get(Calendar.DAY_OF_WEEK) - 1 // 0 = Sunday
    return st.optJSONArray("weekday")?.optJSONObject(idx)
  }

  /** (span, scheduledBreaks) for today's weekday. */
  private fun weekdayTarget(st: JSONObject): Pair<Long, Long> {
    val w = weekdayJson(st) ?: return 0L to 0L
    return w.optLong("span") to w.optLong("breaks")
  }

  /** Mirrors dayPolicy(): only present when early punch-out is off. */
  private fun applyPolicy(st: JSONObject, rec: JSONObject) {
    val w = weekdayJson(st) ?: return
    val start = w.long("start") ?: return
    if (w.optLong("span") <= 0) return
    // Wall-clock time today (same as epochAt() in JS, correct across DST changes).
    val at = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, (start / 3600).toInt()); set(Calendar.MINUTE, ((start % 3600) / 60).toInt())
      set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis / 1000
    rec.put("shiftStart", at)
    rec.put("earlyOvertime", w.optBoolean("earlyOT"))
  }

  // ── Mutations (called from widgets) ───────────────────────────────────
  /** @return true if a punch-in happened. */
  fun punchIn(ctx: Context): Boolean {
    val st = state(ctx) ?: return false
    val key = todayKey()
    var today = st.optJSONObject("today")
    if (today != null && today.optString("date") != key) {
      archive(ctx, today)
      today = null
    }
    if (today == null) {
      val (span, brk) = weekdayTarget(st)
      today = JSONObject()
        .put("date", key)
        .put("breaks", JSONArray())
        .put("leave", "none")
        .put("requiredSpanSec", span)
        .put("scheduledBreakSec", brk)
      applyPolicy(st, today)
    }
    if (today.long("punchIn") != null && today.long("punchOut") == null) return false
    val now = nowSec()
    if (today.long("punchOut") != null) {
      // Resume after an accidental punch-out: the gap becomes a break.
      today.getJSONArray("breaks").put(JSONObject().put("start", today.getLong("punchOut")).put("end", now))
      today.remove("punchOut")
    } else {
      today.put("punchIn", now)
    }
    today.put("source", "widget")
    today.put("expectedOut", expectedOut(today, now))
    st.put("today", today)
    save(ctx, st)
    return true
  }

  fun punchOut(ctx: Context): Boolean {
    val st = state(ctx) ?: return false
    val today = st.optJSONObject("today") ?: return false
    if (today.optString("date") != todayKey() || today.long("punchIn") == null || today.long("punchOut") != null) return false
    val now = nowSec()
    val breaks = today.optJSONArray("breaks") ?: JSONArray().also { today.put("breaks", it) }
    for (i in 0 until breaks.length()) {
      val b = breaks.getJSONObject(i)
      if (b.long("end") == null) b.put("end", now)
    }
    today.put("punchOut", now)
    today.put("expectedOut", expectedOut(today, now))
    st.put("today", today)
    save(ctx, st)
    return true
  }

  fun startBreak(ctx: Context): Boolean {
    val st = state(ctx) ?: return false
    val today = st.optJSONObject("today") ?: return false
    if (today.optString("date") != todayKey() || today.long("punchIn") == null || today.long("punchOut") != null) return false
    val breaks = today.optJSONArray("breaks") ?: JSONArray().also { today.put("breaks", it) }
    if (breaks.length() > 0 && breaks.getJSONObject(breaks.length() - 1).long("end") == null) return false
    val now = nowSec()
    breaks.put(JSONObject().put("start", now))
    today.put("expectedOut", expectedOut(today, now))
    st.put("today", today)
    save(ctx, st)
    return true
  }

  fun endBreak(ctx: Context): Boolean {
    val st = state(ctx) ?: return false
    val today = st.optJSONObject("today") ?: return false
    val breaks = today.optJSONArray("breaks") ?: return false
    val now = nowSec()
    var changed = false
    for (i in 0 until breaks.length()) {
      val b = breaks.getJSONObject(i)
      if (b.long("end") == null) { b.put("end", now); changed = true }
    }
    if (!changed) return false
    today.put("expectedOut", expectedOut(today, now))
    save(ctx, st)
    return true
  }
}
