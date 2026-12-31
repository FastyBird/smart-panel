package com.fastybird.smartpanel

internal object SpeakerVolume {
	fun set(
		percent: Int,
		requireActive: Boolean,
		maxVolume: Int,
		isMuted: () -> Boolean,
		readVolume: () -> Int,
		writeVolume: (Int) -> Unit,
	): Boolean {
		if (maxVolume <= 0 || percent !in 0..100) return false

		val index = percent * maxVolume / 100
		if (!requireActive) {
			writeVolume(index)
			return true
		}

		// Even after our own zero, an external mute can leave both the index
		// and mute flag unchanged. Only an explicit enable may clear it.
		if (isMuted()) return false
		// A positive percentage must leave the muting index even on coarse volume scales.
		val target = if (percent == 0) 0 else maxOf(1, index)
		writeVolume(target)
		return readVolume() == target
	}
}
