package com.fastybird.smartpanel

/** Replay public Android sensor traces on the JVM, without an emulator or a live sensor. */
fun main() {
	fun DisplayReadings.offerAt(ms: Long, value: Float, accuracy: Int = 3) =
		offer(value, accuracy, ms * 1_000_000, ms * 1_000_000, 10_000 + ms)

	for (range in listOf(0.5f, 1f, 3f, 5f, 20f)) {
		val proximity = DisplayReadings(true, range, 1_000_000)
		check(proximity.offerAt(1, range))
		check(proximity.take(1)?.value == false)
		check(proximity.offerAt(2, 0f))
		check(!proximity.offerAt(3, 0f))
		check(proximity.offerAt(4, minOf(5f, range)))
		check(proximity.take(50) == null)
		check(proximity.take(51)?.value == true)
		check(proximity.take(101)?.value == false)
		check(!proximity.offerAt(105, range + 1))
		check(proximity.offerAt(10_004, range))
	}
	for (range in listOf(-1f, 0f, Float.NaN, Float.POSITIVE_INFINITY)) {
		check(!DisplayReadings(true, range, 0).offerAt(1, 0f))
	}

	val light = DisplayReadings(false, 200_000f, 100_000_000)
	check(!light.offerAt(99, 1f)) // queued before this registration
	check(!light.offerAt(100, 1f, 0))
	check(!light.offer(1f, 3, 100_000_000, 5_100_000_000, 10_000))
	check(!light.offer(1f, 3, 101_000_000, 100_000_000, 10_000))
	for (bad in listOf(-0.1f, Float.NaN, Float.POSITIVE_INFINITY, 100_001f)) {
		check(!light.offerAt(100, bad))
	}
	check(light.offer(0f, 3, 100_000_000, 180_000_000, 10_180))
	check(light.take(180) == DisplayReadings.Reading(0.0, 10_100))
	check(!light.offerAt(100, 100f))
	repeat(500) { light.offerAt(181L + it, it.toFloat()) }
	check(light.delayMs(679) == 1L)
	check(light.take(679) == null)
	check(light.take(680) == DisplayReadings.Reading(499.0, 10_680))
	check(light.delayMs(680) == null)

	val noisy = DisplayReadings(true, 1f, 0)
	repeat(10_001) { noisy.offerAt(it.toLong(), (it % 2).toFloat()) }
	val drained = generateSequence(10_000L) { it + 50 }.map { noisy.take(it) }.takeWhile { it != null }.toList()
	check(drained.size == 16 && drained.last()?.value == true)
}
