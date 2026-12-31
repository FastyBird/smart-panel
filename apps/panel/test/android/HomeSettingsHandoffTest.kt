package com.fastybird.smartpanel

/** Run on the JVM with HomeSettingsHandoff.kt. */
fun main() {
	fun request() = HomeSettingsHandoff(5, "system.settings", "HomePicker", "HomeTarget")

	fun forwarding() = HomeSettingsHandoff(
		5, "system.settings", "HomePicker", "HomeTarget", setOf("DefaultApp", "DefaultTarget")
	)

	with(forwarding()) {
		// Neither observation sees the intermediate Home activity.
		observeTop(5, "panel", "MainActivity")
		onTransition()
		observeTop(5, "system.settings", "DefaultApp")
		check(confirmed)
	}
	with(forwarding()) {
		observeTop(5, "system.settings", "DefaultTarget")
		check(!confirmed)
		onTransition()
		check(confirmed)
	}
	with(forwarding()) {
		onTransition()
		observeTop(5, "other.app", "DefaultApp")
		observeTop(7, "system.settings", "DefaultApp")
		observeTop(5, "system.settings", "Bluetooth")
		check(!confirmed)
	}
	with(request()) {
		onTransition()
		observeTop(5, "system.settings", "DefaultApp")
		check(!confirmed)
	}

	with(request()) {
		// A call, a different Settings page or a picker in another task can all interrupt the panel.
		onTransition()
		check(!confirmed)
		observeTop(5, "phone", "IncomingCall")
		observeTop(5, "other.app", "HomePicker")
		observeTop(5, "system.settings", "Bluetooth")
		observeTop(7, "system.settings", "HomePicker")
		onTransition()
		check(!confirmed)
	}
	with(request()) {
		// The system can forward the Home entry before the panel loses the top position.
		observeTop(5, "system.settings", "HomePicker")
		observeTop(5, "system.settings", "DefaultApp")
		check(!confirmed)
		onTransition()
		check(confirmed)
	}
	with(request()) {
		// A late task update can report the target of an activity alias.
		onTransition()
		check(!confirmed)
		observeTop(5, "system.settings", "HomeTarget")
		check(confirmed)
	}
	with(HomeSettingsHandoff(5, "system.settings", "HomePicker", null)) {
		onTransition()
		check(!confirmed)
		observeTop(5, "system.settings", "HomePicker")
		check(confirmed)
	}
}
