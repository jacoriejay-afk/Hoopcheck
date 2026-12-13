package expo.modules.hoopcheckicons

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class HoopcheckIconsModule : Module() {
  private val names = listOf("Classic", "Blackout", "Orange", "Whiteout", "Gold", "Chrome", "ElectricBlue", "Stealth", "Court", "RoyalPurple", "Championship", "Emerald", "RoseGold", "Ice", "USA")
  private fun context(): Context = requireNotNull(appContext.reactContext).applicationContext
  private fun component(context: Context, name: String) = ComponentName(context.packageName, context.packageName + ".HoopcheckIcon" + name)

  @Suppress("DEPRECATION")
  private fun installed(context: Context): List<String> = names.filter { name ->
    try { context.packageManager.getActivityInfo(component(context, name), PackageManager.MATCH_DISABLED_COMPONENTS); true }
    catch (_: PackageManager.NameNotFoundException) { false }
  }

  @Suppress("DEPRECATION")
  private fun enabled(context: Context, name: String): Boolean {
    val pm = context.packageManager
    val alias = component(context, name)
    return when (pm.getComponentEnabledSetting(alias)) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> pm.getActivityInfo(alias, PackageManager.MATCH_DISABLED_COMPONENTS).enabled
      else -> false
    }
  }

  private fun apply(context: Context, available: List<String>, name: String) {
    require(name in available && "Classic" in available)
    val pm = context.packageManager
    val flags = PackageManager.DONT_KILL_APP
    if (Build.VERSION.SDK_INT >= 33) {
      pm.setComponentEnabledSettings(available.map { alias ->
        PackageManager.ComponentEnabledSetting(component(context, alias), if (alias == name) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED, flags)
      })
    } else {
      // Enable the replacement first so interruption cannot leave the launcher empty.
      pm.setComponentEnabledSetting(component(context, name), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, flags)
      available.filter { it != name }.forEach { alias ->
        pm.setComponentEnabledSetting(component(context, alias), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, flags)
      }
    }
    check(available.filter { enabled(context, it) } == listOf(name)) { "Launcher icon state not confirmed" }
  }

  private fun current(context: Context): String {
    val available = installed(context)
    check("Classic" in available) { "Classic launcher alias unavailable" }
    val active = available.filter { enabled(context, it) }
    val chosen = active.firstOrNull() ?: "Classic"
    if (active.size != 1) apply(context, available, chosen)
    return chosen
  }

  override fun definition() = ModuleDefinition {
    Name("HoopcheckIcons")
    AsyncFunction("isSupported") { installed(context()).containsAll(names) }.runOnQueue(Queues.MAIN)
    AsyncFunction("available") { installed(context()) }.runOnQueue(Queues.MAIN)
    AsyncFunction("current") { current(context()) }.runOnQueue(Queues.MAIN)
    AsyncFunction("select") { name: String ->
      val context = context()
      val available = installed(context)
      require(name in available) { "Unknown launcher icon" }
      val previous = current(context)
      try { apply(context, available, name); name }
      catch (error: Exception) {
        // Best-effort recovery, keeping at least one launcher alias enabled.
        runCatching { apply(context, available, previous) }
        throw error
      }
    }.runOnQueue(Queues.MAIN)
  }
}
