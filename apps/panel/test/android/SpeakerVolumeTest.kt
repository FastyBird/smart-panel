package com.fastybird.smartpanel

/** Run on the JVM with SpeakerVolume.kt. No Android runtime or audio device is needed. */
private class MusicStream {
	val control = SpeakerVolume()
	val writes = mutableListOf<Int>()
	var index = 7
	var muted = false
	var muteAtZero = true
	var ignoreWrites = false

	fun set(percent: Int, requireActive: Boolean = true, maximum: Int = 15) = control.set(
		percent,
		requireActive,
		maximum,
		isMuted = { muted },
		readVolume = { index },
		writeVolume = {
			writes.add(it)
			if (!ignoreWrites) {
				index = it
				muted = muteAtZero && it == 0
			}
		},
	)
}

fun main() {
	with(MusicStream()) {
		check(set(0) && muted)
		check(set(0) && muted)
		check(set(1) && !muted)
		check(set(80))
		check(writes == listOf(0, 0, 1, 12))

		// An unrelated mute can also read back as zero. The earlier zero was consumed.
		muted = true
		index = 0
		check(!set(0) && !set(50))
		check(writes.size == 4)
	}
	with(MusicStream()) {
		check(set(0))
		control.forgetZero() // explicit mute, pause or engine detach
		check(!set(50))
		check(writes == listOf(0))
		muted = false // explicit enable
		check(set(50) && index == 7)
	}
	with(MusicStream()) {
		muteAtZero = false
		check(set(0) && !muted)
		muted = true // only the subsequent external mute set the flag
		check(!set(50))
		check(writes == listOf(0))
	}
	with(MusicStream()) {
		check(set(0))
		index = 4 // the observed stream no longer matches our write
		check(!set(50))
		check(writes == listOf(0))
	}
	with(MusicStream()) {
		check(set(1, requireActive = false) && index == 1)
		ignoreWrites = true
		check(!set(25, requireActive = false))
	}
	with(MusicStream()) {
		check(set(0, requireActive = false))
		check(!set(50))
		check(writes == listOf(0))
	}
	with(MusicStream()) {
		check(!set(0, maximum = 0) && writes.isEmpty())
		ignoreWrites = true
		check(!set(0))
		muted = true
		index = 0
		check(!set(50))
		check(writes == listOf(0))
	}
}
