package com.fastybird.smartpanel

import android.app.Activity
import android.app.ActivityManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.ActivityInfo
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
		private val timeout = Runnable { checkHandoff(deadline = true) }
		private var pending: ((Boolean) -> Unit)? = null
		private var handoff: HomeSettingsHandoff? = null

		@Suppress("DEPRECATION")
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

				// Keep the picker in our task so we can identify it without inspecting other apps' tasks.
				val settings = Intent(Settings.ACTION_HOME_SETTINGS)
				val flags = PackageManager.MATCH_DEFAULT_ONLY or PackageManager.MATCH_SYSTEM_ONLY
				val picker = manager.resolveActivity(settings, flags)?.activityInfo ?: return finish(false)
				// An ambiguous intent can resolve to Android's generic disambiguation UI.
				val handlesHome = manager.queryIntentActivities(settings, flags).any {
					it.activityInfo.packageName == picker.packageName && it.activityInfo.name == picker.name
				}
				if (!picker.exported || !handlesHome) return finish(false)
				settings.component = ComponentName(picker.packageName, picker.name)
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
				handoff = HomeSettingsHandoff(
					activity.taskId, picker.packageName, picker.name, picker.targetActivity,
					forwardedTargets(manager, picker, flags)
				)
				handler.postDelayed(timeout, 3000L)
				activity.startActivity(settings)
				checkHandoff()
			} catch (_: RuntimeException) {
				finish(false)
			}
		}

		// Android's no-history Home entry can finish before our first lifecycle callback.
		// Identify the lasting role picker in the same system package. This is a
		// metadata query only. Always launch the public ACTION_HOME_SETTINGS entry.
		@Suppress("DEPRECATION")
		private fun forwardedTargets(manager: PackageManager, picker: ActivityInfo, flags: Int): Set<String> {
			if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || picker.flags and ActivityInfo.FLAG_NO_HISTORY == 0) {
				return emptySet()
			}
			val role = Intent("android.intent.action.MANAGE_DEFAULT_APP").setPackage(picker.packageName)
			val target = runCatching {
				manager.queryIntentActivities(role, flags).singleOrNull()?.activityInfo
			}.getOrNull() ?: return emptySet()
			if (target.packageName != picker.packageName || !target.exported ||
				target.permission != "android.permission.MANAGE_ROLE_HOLDERS"
			) return emptySet()
			return setOfNotNull(target.name, target.targetActivity)
		}

		fun onTransition() {
			handoff?.onTransition()
			checkHandoff()
		}

		fun cancel() = finish(false)

		@Suppress("DEPRECATION")
		private fun checkHandoff(deadline: Boolean = false) {
			val request = handoff ?: return
			if (activity.isFinishing || activity.isChangingConfigurations || activity.isDestroyed) return cancel()

			val tasks = runCatching { activity.getSystemService(ActivityManager::class.java)?.appTasks }.getOrNull()
			for (task in tasks.orEmpty()) {
				// A task can disappear between enumeration and getTaskInfo().
				val info = runCatching { task.taskInfo }.getOrNull() ?: continue
				val top = info.topActivity ?: continue
				val id = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) info.taskId else info.id
				request.observeTop(id, top.packageName, top.className)
			}
			if (request.confirmed || deadline) finish(request.confirmed)
		}

		private fun finish(opened: Boolean) {
			val reply = pending ?: return
			pending = null
			handoff = null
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
