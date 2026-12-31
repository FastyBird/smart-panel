package com.fastybird.smartpanel

/** Run on the JVM with HomeSettingsHandoff.kt. */
fun main() {
	val home = HomeSettingsTarget("system.settings", "HomePicker", "HomeTarget")
	fun request() = HomeSettingsHandoff(5, listOf(home))

	fun forwarding() = HomeSettingsHandoff(
		5, listOf(home, HomeSettingsTarget("system.settings", "DefaultApp", "DefaultTarget"))
	)

	val controller = HomeSettingsTarget("system.roles", "DefaultApp", "RolesTarget")
	val local = HomeSettingsTarget(home.packageName, "DefaultApp", "DefaultTarget")
	check(selectRolePicker(home.packageName, emptyList()) == null)
	check(selectRolePicker(home.packageName, listOf(controller)) == controller)
	check(selectRolePicker(home.packageName, listOf(controller, local)) == local)
	check(selectRolePicker(home.packageName, listOf(local, local.copy(name = "Other"))) == null)
	check(selectRolePicker(home.packageName, listOf(controller, controller.copy(packageName = "other.roles"))) == null)

	val alternative = HomeSettingsTarget("vendor.settings", "HomeOptions", "HomeDestination")
	for (target in listOf(controller, alternative)) {
		for (name in listOfNotNull(target.name, target.aliasTarget)) {
			with(HomeSettingsHandoff(5, listOf(home, controller, alternative))) {
				// The entry finished before any observation. A matching class in
				// another package or a matching component in another task is insufficient.
				onTransition()
				observeTop(5, home.packageName, name)
				observeTop(7, target.packageName, name)
				observeTop(5, target.packageName, "Bluetooth")
				check(!confirmed)
				observeTop(5, target.packageName, name)
				check(confirmed)
			}
		}
	}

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
	with(HomeSettingsHandoff(5, listOf(HomeSettingsTarget("system.settings", "HomePicker")))) {
		onTransition()
		check(!confirmed)
		observeTop(5, "system.settings", "HomePicker")
		check(confirmed)
	}
}
