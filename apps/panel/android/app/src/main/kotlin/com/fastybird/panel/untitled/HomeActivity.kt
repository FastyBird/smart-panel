package com.fastybird.smartpanel

import android.app.Activity
import android.app.ActivityManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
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
	}

	/** One foreground request per Flutter activity, including recovery launches. */
	class SettingsLauncher(private val activity: Activity) {
		private val handler = Handler(Looper.getMainLooper())
		private val timeout = Runnable { finish(false) }
		private var pending: ((Boolean) -> Unit)? = null

		fun open(offer: Boolean, reply: (Boolean) -> Unit) {
			if (pending != null || activity.packageName != PANEL_PACKAGE ||
				!activity.hasWindowFocus() || activity.isFinishing || activity.isDestroyed
			) return reply(false)

			val manager = activity.packageManager
			val component = ComponentName(activity, HomeActivity::class.java)
			var rollback: Int? = null
			pending = { opened ->
				if (!opened) rollback?.let { previous ->
					runCatching {
						manager.setComponentEnabledSetting(component, previous, PackageManager.DONT_KILL_APP)
					}
				}
				reply(opened)
			}
			try {
				// Pinning and managed lock task can silently ignore a new task.
				val tasks = activity.getSystemService(ActivityManager::class.java)
				if (tasks?.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE) return finish(false)

				val settings = Intent(Settings.ACTION_HOME_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
				if (settings.resolveActivity(manager) == null) return finish(false)
				if (offer) {
					val previous = manager.getComponentEnabledSetting(component)
					if (previous != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
						if (!canOffer(activity)) return finish(false)
						manager.setComponentEnabledSetting(
							component, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP
						)
						rollback = previous
					}
				}
				// MainActivity confirms a pause or a multi-window activity handoff.
				// Keep the deadline for devices that silently block the launch.
				handler.postDelayed(timeout, 3000L)
				activity.startActivity(settings)
			} catch (_: RuntimeException) {
				finish(false)
			}
		}

		fun finish(opened: Boolean) {
			val reply = pending ?: return
			pending = null
			handler.removeCallbacks(timeout)
			reply(opened)
		}

		@Suppress("DEPRECATION")
		private fun canOffer(activity: Activity): Boolean {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
				activity.getSystemService(RoleManager::class.java)?.isRoleAvailable(RoleManager.ROLE_HOME) != true
			) return false

			val manager = activity.packageManager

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
