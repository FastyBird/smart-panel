package com.fastybird.smartpanel

import java.util.ArrayDeque

/** One sensor registration. Sensor timestamps and the subscription boundary share elapsedRealtimeNanos. */
internal class DisplayReadings(
	private val proximity: Boolean,
	private val maximum: Float,
	private val startedNs: Long,
) {
	data class Reading(val value: Any, val capturedMs: Long)

	private var lastNs = Long.MIN_VALUE
	private var lastValue: Any? = null
	private var nextMs = 0L
	private val pending = ArrayDeque<Reading>()

	fun offer(value: Float, accuracy: Int, timestampNs: Long, nowNs: Long, wallMs: Long): Boolean {
		if (accuracy <= 0 || !value.isFinite() || value < 0 ||
			!maximum.isFinite() || maximum <= 0 || value > maximum) return false
		if (timestampNs < startedNs || timestampNs <= lastNs || timestampNs > nowNs ||
			nowNs - timestampNs >= 5_000_000_000L) return false

		// Binary sensors use maximumRange for far. Cap the threshold for distance sensors.
		val normalized = if (proximity) value < minOf(5f, maximum) else {
			if (value > 100_000f) return false
			value.toDouble()
		}
		if (normalized == lastValue && timestampNs - lastNs < 10_000_000_000L) return false
		lastNs = timestampNs
		lastValue = normalized
		val sample = Reading(normalized, wallMs - (nowNs - timestampNs) / 1_000_000L)
		// Coalesce light. Keep near/far edges ordered, retaining the final state even on overflow.
		if (!proximity || pending.size == 16) pending.pollLast()
		pending.addLast(sample)
		return true
	}

	fun delayMs(nowMs: Long): Long? = if (pending.isEmpty()) null else maxOf(0L, nextMs - nowMs)

	fun take(nowMs: Long): Reading? {
		if (nowMs < nextMs) return null
		val reading = pending.pollFirst() ?: return null
		nextMs = nowMs + if (proximity) 50 else 500
		return reading
	}
}
