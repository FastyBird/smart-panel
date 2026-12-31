package com.fastybird.smartpanel

/** Both signals belong to a single launch attempt. Android may forward the picker
 * to another screen before the panel receives its lifecycle callback. */
internal class HomeSettingsHandoff(
	private val taskId: Int,
	private val packageName: String,
	private val activityName: String,
	private val aliasTarget: String?,
) {
	private var sawPicker = false
	private var leftPanel = false

	val confirmed: Boolean get() = sawPicker && leftPanel

	fun onTransition() {
		leftPanel = true
	}

	fun observeTop(task: Int, pkg: String, name: String) {
		if (task == taskId && pkg == packageName && (name == activityName || name == aliasTarget)) {
			sawPicker = true
		}
	}
}
