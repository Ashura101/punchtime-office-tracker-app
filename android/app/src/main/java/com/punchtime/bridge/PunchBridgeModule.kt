package com.punchtime.bridge

import android.app.Activity
import android.app.AlarmManager
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.punchtime.R
import com.punchtime.widget.PunchTileService
import org.json.JSONObject
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.punchtime.widget.LiveCountdown
import com.punchtime.widget.PunchStore
import com.punchtime.widget.WidgetUpdater
import kotlin.concurrent.thread

class PunchBridgeModule(ctx: ReactApplicationContext) : NativePunchBridgeSpec(ctx), ActivityEventListener {
  override fun getName() = NAME

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getItem(key: String): String? = PunchStore.get(reactApplicationContext, key)

  override fun setItem(key: String, value: String) = PunchStore.set(reactApplicationContext, key, value)

  override fun reloadWidgets() = WidgetUpdater.updateAll(reactApplicationContext)

  // ---- Files (Backup & export) ---------------------------------------------

  /** One picker at a time: the promise waiting for onActivityResult. */
  private var pending: Promise? = null
  private var pendingContent: String? = null
  /** Kept alive until the print dialog has taken the document. */
  private var printView: WebView? = null

  private fun begin(promise: Promise): Activity? {
    val act = reactApplicationContext.currentActivity
    if (act == null) {
      promise.reject("no_activity", "PunchTime isn't in the foreground.")
      return null
    }
    // A picker that never reported back (e.g. activity recreated): settle it as cancelled.
    pending?.resolve(null)
    pending = promise
    return act
  }

  override fun saveFile(fileName: String, mimeType: String, content: String, promise: Promise) {
    val act = begin(promise) ?: return
    pendingContent = content
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(mimeType)
      .putExtra(Intent.EXTRA_TITLE, fileName)
    act.startActivityForResult(intent, REQ_SAVE)
  }

  override fun openTextFile(promise: Promise) {
    val act = begin(promise) ?: return
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      // JSON files often show up as octet-stream or text/plain, so allow any file.
      .setType("*/*")
    act.startActivityForResult(intent, REQ_OPEN)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQ_SAVE && requestCode != REQ_OPEN) return
    val promise = pending ?: return
    pending = null
    val content = pendingContent
    pendingContent = null
    val uri: Uri? = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      promise.resolve(if (requestCode == REQ_SAVE) false else null)
      return
    }
    val resolver = reactApplicationContext.contentResolver
    thread(name = "punch-file") {
      try {
        if (requestCode == REQ_SAVE) {
          resolver.openOutputStream(uri, "wt")!!.use { it.write((content ?: "").toByteArray()) }
          promise.resolve(true)
        } else {
          val text = resolver.openInputStream(uri)!!.use { input ->
            val bytes = input.readBytes()
            if (bytes.size > MAX_READ) throw IllegalStateException("That file is too large to be a PunchTime backup.")
            String(bytes, Charsets.UTF_8)
          }
          promise.resolve(text)
        }
      } catch (e: Exception) {
        promise.reject("file_error", e.message ?: "Couldn't access that file.", e)
      }
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  override fun exportPdf(fileName: String, html: String, promise: Promise) {
    val act = reactApplicationContext.currentActivity
    if (act == null) {
      promise.reject("no_activity", "PunchTime isn't in the foreground.")
      return
    }
    Handler(Looper.getMainLooper()).post {
      try {
        val web = WebView(act)
        printView = web
        web.webViewClient = object : WebViewClient() {
          private var printed = false
          override fun onPageFinished(view: WebView, url: String?) {
            if (printed) return
            printed = true
            val job = fileName.removeSuffix(".pdf")
            val pm = act.getSystemService(Context.PRINT_SERVICE) as PrintManager
            pm.print(
              job,
              view.createPrintDocumentAdapter(job),
              PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build(),
            )
            promise.resolve(true)
          }
        }
        web.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
      } catch (e: Exception) {
        promise.reject("pdf_error", e.message ?: "Couldn't create the PDF.", e)
      }
    }
  }

  // ---- System status (Settings → Reminders / Quick Settings) ------------------

  override fun systemStatus(): String {
    val ctx = reactApplicationContext
    val am = ctx.getSystemService(AlarmManager::class.java)
    return JSONObject()
      .put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled())
      .put("exactAlarms", Build.VERSION.SDK_INT < 31 || am?.canScheduleExactAlarms() == true)
      .put("canAddTile", Build.VERSION.SDK_INT >= 33)
      .put("tileAdded", tileEnabled() && PunchTileService.isAdded(ctx))
      .apply { LiveCountdown.promotionAllowed(ctx)?.let { put("liveUpdates", it) } }
      .toString()
  }

  override fun openSystemSettings(kind: String) {
    val ctx = reactApplicationContext
    val intent = when {
      kind == "exactAlarms" && Build.VERSION.SDK_INT >= 31 ->
        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${ctx.packageName}"))
      kind == "liveUpdates" && LiveCountdown.promotionAllowed(ctx) != null ->
        Intent(Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
      Build.VERSION.SDK_INT >= 26 ->
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
      else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
    }
    try {
      (ctx.currentActivity ?: ctx).startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: Exception) {
      ctx.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }
  }

  override fun requestNotifications(promise: Promise) {
    promise.resolve(NotificationManagerCompat.from(reactApplicationContext).areNotificationsEnabled())
  }

  private fun tileComponent() = ComponentName(reactApplicationContext, PunchTileService::class.java)

  private fun tileEnabled() =
    reactApplicationContext.packageManager.getComponentEnabledSetting(tileComponent()) !=
      PackageManager.COMPONENT_ENABLED_STATE_DISABLED

  override fun setTileEnabled(enabled: Boolean, promise: Promise) {
    val pm = reactApplicationContext.packageManager
    pm.setComponentEnabledSetting(
      tileComponent(),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_DEFAULT else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
    if (!enabled) {
      // A disabled tile service is dropped from the panel by the system.
      PunchTileService.setAdded(reactApplicationContext, false)
      promise.resolve(false)
      return
    }
    requestAddTile(promise)
  }

  override fun requestAddTile(promise: Promise) {
    if (Build.VERSION.SDK_INT < 33) {
      promise.resolve(false)
      return
    }
    val ctx = reactApplicationContext
    val sbm = ctx.getSystemService(StatusBarManager::class.java)
    if (sbm == null) {
      promise.resolve(false)
      return
    }
    sbm.requestAddTileService(
      ComponentName(ctx, PunchTileService::class.java),
      "PunchTime",
      Icon.createWithResource(ctx, R.drawable.ic_punch),
      ctx.mainExecutor,
    ) { result ->
      val added = result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED ||
        result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED
      if (added) PunchTileService.setAdded(ctx, true)
      promise.resolve(added)
    }
  }

  companion object {
    const val NAME = "NativePunchBridge"
    private const val REQ_SAVE = 0x5071
    private const val REQ_OPEN = 0x5072
    private const val MAX_READ = 20 * 1024 * 1024
  }
}

class PunchBridgePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    if (name == PunchBridgeModule.NAME) PunchBridgeModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(
      PunchBridgeModule.NAME to ReactModuleInfo(
        PunchBridgeModule.NAME,
        PunchBridgeModule.NAME,
        false, // canOverrideExistingModule
        false, // needsEagerInit
        false, // isCxxModule
        true, // isTurboModule
      ),
    )
  }
}
