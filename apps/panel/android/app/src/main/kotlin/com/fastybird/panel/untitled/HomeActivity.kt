package com.fastybird.smartpanel

import android.app.Activity
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings

/**
 * Android can put HOME in a task distinct from the ordinary launcher task.
 * Start the same explicit MAIN/LAUNCHER intent every time, without copying
 * extras, data or flags from the caller into Flutter navigation.
 */
class HomeActivity : Activity() {
	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		try {
			if (packageName == PANEL_PACKAGE) {
				startActivity(
					Intent.makeMainActivity(ComponentName(this, MainActivity::class.java))
						.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
				)
			}
		} finally {
			finish()
		}
	}

	companion object {
		const val PANEL_PACKAGE = "com.fastybird.smartpanel"

		// Making the component eligible never sets the default. Android's
		// picker is also the way back, including before pairing completes.
		fun openSettings(activity: Activity, offer: Boolean): Boolean {
			if (activity.packageName != PANEL_PACKAGE) return false
			val manager = activity.packageManager
			val component = ComponentName(activity, HomeActivity::class.java)
			var newlyEnabled = false
			try {
				val settings = Intent(Settings.ACTION_HOME_SETTINGS)
				if (offer && manager.getComponentEnabledSetting(component) != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
					if (!canOffer(activity, settings)) return false
					manager.setComponentEnabledSetting(
						component, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP
					)
					newlyEnabled = true
				}
				// Keep Android's UI in its own task, including on repeated Home presses.
				activity.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
				return true
			} catch (_: RuntimeException) {
				// OEM firmware can omit the picker or disallow the transition.
				if (newlyEnabled) {
					runCatching {
						manager.setComponentEnabledSetting(
							component, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, PackageManager.DONT_KILL_APP
						)
					}
				}
				return false
			}
		}

		@Suppress("DEPRECATION")
		private fun canOffer(activity: Activity, settings: Intent): Boolean {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
				activity.getSystemService(RoleManager::class.java)?.isRoleAvailable(RoleManager.ROLE_HOME) != true
			) return false

			val manager = activity.packageManager
			if (settings.resolveActivity(manager) == null) return false

			// Don't become the sole launcher on a restricted device.
			val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
			return manager.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY).any {
				val other = it.activityInfo
				other.exported && other.packageName != PANEL_PACKAGE &&
					(other.permission == null || activity.checkSelfPermission(other.permission) == PackageManager.PERMISSION_GRANTED)
			}
		}
	}
}
