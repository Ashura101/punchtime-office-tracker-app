package com.punchtime.bridge

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.punchtime.widget.PunchStore
import com.punchtime.widget.WidgetUpdater

class PunchBridgeModule(ctx: ReactApplicationContext) : NativePunchBridgeSpec(ctx) {
  override fun getName() = NAME

  override fun getItem(key: String): String? = PunchStore.get(reactApplicationContext, key)

  override fun setItem(key: String, value: String) = PunchStore.set(reactApplicationContext, key, value)

  override fun reloadWidgets() = WidgetUpdater.updateAll(reactApplicationContext)

  companion object {
    const val NAME = "NativePunchBridge"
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
