package com.fastybird.smartpanel

/** Android can report both an explicit mute and a zero music index as muted at volume zero. */
internal class SpeakerVolume {
	private var mutedByZero = false

	fun forgetZero() {
		mutedByZero = false
	}

	fun set(
		percent: Int,
		requireActive: Boolean,
		maxVolume: Int,
		isMuted: () -> Boolean,
		readVolume: () -> Int,
		writeVolume: (Int) -> Unit,
	): Boolean {
		// Consume the previous observation before any write, including a failed or legacy one.
		val restoringZero = mutedByZero
		forgetZero()
		if (maxVolume <= 0 || percent !in 0..100) return false

		val index = percent * maxVolume / 100
		if (!requireActive) {
			writeVolume(index)
			return true
		}

		if (isMuted() && (!restoringZero || readVolume() != 0)) return false
		// A positive percentage must leave the muting index even on coarse volume scales.
		val target = if (percent == 0) 0 else maxOf(1, index)
		writeVolume(target)
		if (readVolume() != target) return false
		mutedByZero = target == 0 && isMuted()
		return true
	}
}
