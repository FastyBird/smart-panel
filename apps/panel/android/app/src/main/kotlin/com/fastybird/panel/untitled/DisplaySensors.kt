package com.fastybird.smartpanel

import android.content.Intent
import android.content.IntentFilter
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import io.flutter.embedding.android.FlutterActivity
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel

/** Main-thread owner of one discovery or one post-ACK subscription. No listeners before negotiation. */
internal class DisplaySensors(
	private val activity: FlutterActivity,
	messenger: BinaryMessenger,
) : DefaultLifecycleObserver {
	private val channel = MethodChannel(messenger, "com.fastybird.smartpanel/display_sensors")
	private var session: Session? = null
	var resumed = false
		private set

	init {
		channel.setMethodCallHandler { call, result ->
			val id = call.argument<Number>("id")?.toLong()
			when {
				id == null -> result.notImplemented()
				call.method == "stop" -> {
					if (session?.id == id) session?.stop()
					result.success(null)
				}
				!resumed -> result.success(null)
				call.method == "probe" || call.method == "observe" -> {
					session?.stop()
					val probe = call.method == "probe"
					val sources = if (probe) {
						listOf("light", "proximity", "battery")
					} else {
						call.argument<List<String>>("sources").orEmpty()
					}
					val current = Session(id, if (probe) result else null)
					session = current
					current.start(sources)
					if (!probe) result.success(null)
				}
				else -> result.notImplemented()
			}
		}
		activity.lifecycle.addObserver(this)
	}

	override fun onResume(owner: LifecycleOwner) = setActive(true)

	override fun onPause(owner: LifecycleOwner) = setActive(false)

	private fun setActive(active: Boolean) {
		if (active == resumed) return
		resumed = active
		if (!active) session?.stop()
		channel.invokeMethod("active", active)
	}

	fun dispose() {
		activity.lifecycle.removeObserver(this)
		setActive(false)
		channel.setMethodCallHandler(null)
	}

	private inner class Session(val id: Long, val probe: MethodChannel.Result?) : SensorEventListener {
		private val handler = Handler(Looper.getMainLooper())
		private val evidence = mutableMapOf<String, String>()
		private val readings = mutableMapOf<Sensor, DisplayReadings>()
		private val pending = mutableSetOf<String>()
		private var manager: SensorManager? = null

		fun start(sources: List<String>) {
			if ("light" in sources) listen("light", Sensor.TYPE_LIGHT)
			if ("proximity" in sources) listen("proximity", Sensor.TYPE_PROXIMITY)
			if ("battery" in sources) readBattery()
			if (pending.isEmpty()) checkEvidence() else handler.postDelayed(::checkEvidence, 2000)
		}

		private fun listen(key: String, type: Int) {
			evidence[key] = inspect {
				val sensors = activity.getSystemService(SensorManager::class.java) ?: return@inspect "unavailable"
				manager = sensors
				val sensor = sensors.getDefaultSensor(type) ?: return@inspect "unsupported"
				val trace = DisplayReadings(
					type == Sensor.TYPE_PROXIMITY, sensor.maximumRange, SystemClock.elapsedRealtimeNanos(),
				)
				if (sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, handler)) {
					readings[sensor] = trace
					pending.add(key)
				}
				// Registration alone cannot grant access. Wait for a usable event.
				"unavailable"
			}
		}

		override fun onSensorChanged(event: SensorEvent) {
			if (session !== this) return
			val trace = readings[event.sensor] ?: return
			val key = if (event.sensor.type == Sensor.TYPE_LIGHT) "light" else "proximity"
			val queued = trace.delayMs(SystemClock.elapsedRealtime()) != null
			val accepted = trace.offer(
				event.values.firstOrNull() ?: return, event.accuracy, event.timestamp,
				SystemClock.elapsedRealtimeNanos(), System.currentTimeMillis(),
			)
			if (!accepted) return
			pending.remove(key)
			evidence[key] = "supported"
			if (probe != null) {
				if (pending.isEmpty()) checkEvidence()
			} else if (!queued) {
				drain(key, trace)
			}
		}

		override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {
			if (session !== this || probe != null || accuracy > SensorManager.SENSOR_STATUS_UNRELIABLE) return
			val key = if (sensor.type == Sensor.TYPE_LIGHT) "light" else "proximity"
			if (evidence[key] == "supported") withdraw(mapOf(key to "unavailable"))
		}

		private fun drain(key: String, trace: DisplayReadings) {
			if (session !== this) return
			val now = SystemClock.elapsedRealtime()
			trace.take(now)?.let { sample(key, it.value, it.capturedMs) }
			trace.delayMs(now)?.let { handler.postDelayed({ drain(key, trace) }, it) }
		}

		private fun sample(key: String, value: Any, at: Long) {
			channel.invokeMethod("sample", mapOf("id" to id, "source" to key, "value" to value, "at" to at))
		}

		private fun readBattery() {
			if (session !== this) return
			val polling = evidence["battery"] == "supported"
			evidence["battery"] = inspect {
				if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@inspect "unsupported"
				// The sticky intent establishes presence only. Never replay its charge or temperature.
				val intent = activity.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
					?: return@inspect "unavailable"
				if (!intent.hasExtra(BatteryManager.EXTRA_PRESENT)) return@inspect "unavailable"
				if (!intent.getBooleanExtra(BatteryManager.EXTRA_PRESENT, false)) return@inspect "unsupported"
				val battery = activity.getSystemService(BatteryManager::class.java) ?: return@inspect "unavailable"
				val at = System.currentTimeMillis()
				val level = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
				if (level !in 0..100) return@inspect "unavailable"
				val status = when (battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_STATUS)) {
					BatteryManager.BATTERY_STATUS_CHARGING -> "charging"
					BatteryManager.BATTERY_STATUS_FULL -> "ok"
					BatteryManager.BATTERY_STATUS_DISCHARGING, BatteryManager.BATTERY_STATUS_NOT_CHARGING ->
						if (level <= 15) "low" else "ok"
					else -> return@inspect "unavailable"
				}
				if (probe == null) {
					sample("battery", listOf(level, status), at)
					handler.postDelayed(::readBattery, 10_000)
				}
				"supported"
			}
			if (polling && evidence["battery"] != "supported") checkEvidence()
		}

		private fun checkEvidence() {
			if (session !== this) return
			if (probe != null) {
				stop(evidence)
				return
			}
			val lost = evidence.filterValues { it != "supported" }
			if (lost.isNotEmpty()) withdraw(lost)
		}

		private fun withdraw(lost: Map<String, String>) {
			stop()
			channel.invokeMethod("lost", mapOf("id" to id, "sources" to lost))
		}

		fun stop(result: Map<String, String>? = null) {
			if (session !== this) return
			session = null
			handler.removeCallbacksAndMessages(null)
			runCatching { manager?.unregisterListener(this) }
			readings.clear()
			probe?.success(result)
		}
	}

	private inline fun inspect(block: () -> String): String = try {
		block()
	} catch (_: SecurityException) {
		"permission_denied"
	} catch (_: UnsupportedOperationException) {
		"unsupported"
	} catch (_: RuntimeException) {
		"unavailable"
	} catch (_: LinkageError) {
		"unsupported"
	}
}
