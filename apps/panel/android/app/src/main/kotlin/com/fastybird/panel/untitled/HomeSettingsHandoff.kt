package com.fastybird.smartpanel

internal data class HomeSettingsTarget(val packageName: String, val name: String, val aliasTarget: String? = null)

/** Prefer the Home entry's own controller. Never guess between competing system pickers. */
internal fun selectRolePicker(homePackage: String, candidates: List<HomeSettingsTarget>): HomeSettingsTarget? {
	val local = candidates.filter { it.packageName == homePackage }
	return local.ifEmpty { candidates }.singleOrNull()
}

/** Both signals belong to a single launch attempt. Android may forward the picker
 * to another screen before the panel receives its lifecycle callback. */
internal class HomeSettingsHandoff(
	private val taskId: Int,
	private val destinations: List<HomeSettingsTarget>,
) {
	private var sawPicker = false
	private var leftPanel = false

	val confirmed: Boolean get() = sawPicker && leftPanel

	fun onTransition() {
		leftPanel = true
	}

	fun observeTop(task: Int, pkg: String, name: String) {
		if (task != taskId) return
		if (destinations.any { it.packageName == pkg && (it.name == name || it.aliasTarget == name) }) {
			sawPicker = true
		}
	}
}
