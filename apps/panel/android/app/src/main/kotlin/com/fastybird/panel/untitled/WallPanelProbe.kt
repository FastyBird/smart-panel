package com.fastybird.smartpanel

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.app.role.RoleManager
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.StatFs
import android.view.WindowManager

/** One foreground request. Only the closed inventory schema may cross the channel. */
internal class WallPanelProbe(
	private val activity: Activity,
	private val complete: (Map<String, Any>) -> Unit
) : SensorEventListener {
	private val handler = Handler(Looper.getMainLooper())
	private val deadline = Runnable { finish() }
	private val report = mutableMapOf<String, Any>()
	private val pending = mutableMapOf<Int, String>()
	private var manager: SensorManager? = null
	private var finished = false

	fun start() {
		// Product labels and stock firmware are checked manually. OEM build strings
		// and device or peripheral names can include identifiers or user content.
		report["api"] = Build.VERSION.SDK_INT
		report["release"] = read {
			Build.VERSION.RELEASE.takeIf { it.matches(Regex("""\d{1,2}(\.\d{1,2}){0,2}""")) }
		}
		report["abis"] = read {
			val known = setOf("armeabi", "armeabi-v7a", "arm64-v8a", "x86", "x86_64", "mips", "mips64", "riscv64")
			Build.SUPPORTED_ABIS.filter { it in known }
		}
		report["memoryClassMiB"] = read { activity.getSystemService(ActivityManager::class.java)?.memoryClass }
		report["totalRamMiB"] = read {
			val info = ActivityManager.MemoryInfo()
			activity.getSystemService(ActivityManager::class.java)?.getMemoryInfo(info) ?: return@read null
			info.totalMem / MIB
		}
		report["freeDataMiB"] = read { StatFs(activity.dataDir.path).availableBytes / MIB }
		report["densityDpi"] = read { activity.resources.displayMetrics.densityDpi }
		report["physicalPx"] = read {
			@Suppress("DEPRECATION")
			val display = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
				activity.display
			} else {
				activity.windowManager.defaultDisplay
			}
			display?.mode?.let { listOf(it.physicalWidth, it.physicalHeight) }
		}
		report["touch"] = feature(PackageManager.FEATURE_TOUCHSCREEN)
		report["multiTouch"] = feature(PackageManager.FEATURE_TOUCHSCREEN_MULTITOUCH)
		report["audioOutput"] = feature(PackageManager.FEATURE_AUDIO_OUTPUT)
		report["microphone"] = feature(PackageManager.FEATURE_MICROPHONE)
		report["recordAudio"] = read {
			val permission = activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
			if (permission == PackageManager.PERMISSION_GRANTED) "granted" else "denied"
		}
		report["musicVolumeIndex"] = read {
			activity.getSystemService(AudioManager::class.java)?.getStreamVolume(AudioManager.STREAM_MUSIC)
		}
		report["windowBrightness"] = read { activity.window.attributes.screenBrightness.toDouble() }
		report["keepScreenOn"] = read {
			activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0
		}
		report["interactive"] = read { activity.getSystemService(PowerManager::class.java)?.isInteractive }
		report["turnScreenOnApi"] = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) "advertised" else "unsupported"
		report["homeRole"] = read {
			if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@read "unsupported"
			val roles = activity.getSystemService(RoleManager::class.java) ?: return@read null
			if (roles.isRoleAvailable(RoleManager.ROLE_HOME)) "advertised" else "missing"
		}

		report["light"] = feature(PackageManager.FEATURE_SENSOR_LIGHT)
		report["proximity"] = feature(PackageManager.FEATURE_SENSOR_PROXIMITY)
		report["sensorTypes"] = read {
			val sensors = activity.getSystemService(SensorManager::class.java) ?: return@read null
			manager = sensors
			val listed = sensors.getSensorList(Sensor.TYPE_ALL)
			listen(sensors, listed, Sensor.TYPE_LIGHT, "lightLux")
			listen(sensors, listed, Sensor.TYPE_PROXIMITY, "proximityCm")
			// Collapse all private and unrecognised types. Never send sensor names or IDs.
			listed.map { if (it.type in 1..43 && it.type != 33) it.type else 0 }.distinct().sorted()
		}
		if (report["sensorTypes"] == "denied") {
			report["lightLux"] = "denied"
			report["proximityCm"] = "denied"
		}
		if (pending.isEmpty() || !handler.postDelayed(deadline, 2000)) finish()
	}

	private fun feature(name: String) = read {
		if (activity.packageManager.hasSystemFeature(name)) "advertised" else "missing"
	}

	private fun listen(sensors: SensorManager, listed: List<Sensor>, type: Int, key: String) {
		report[key] = read {
			val sensor = listed.firstOrNull { it.type == type } ?: return@read "missing"
			if (sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, handler)) {
				pending[type] = key
			}
			// Registration, even when successful, is not a measurement.
			"noSample"
		}
	}

	override fun onSensorChanged(event: SensorEvent) {
		val type = event.sensor.type
		val key = pending[type] ?: return
		val value = event.values.firstOrNull() ?: return
		if (!value.isFinite() || value < 0 || event.accuracy <= SensorManager.SENSOR_STATUS_UNRELIABLE) return

		report[key] = value.toDouble()
		pending.remove(type)
		if (pending.isEmpty()) finish()
	}

	override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

	fun finish() {
		if (finished) return
		finished = true
		handler.removeCallbacks(deadline)
		pending.clear()
		read { manager?.unregisterListener(this) }
		complete(report)
	}

	// Keep partial results and discard all OEM exception text.
	private inline fun read(block: () -> Any?): Any = try {
		block() ?: "unknown"
	} catch (_: SecurityException) {
		"denied"
	} catch (_: UnsupportedOperationException) {
		"unsupported"
	} catch (_: RuntimeException) {
		"unknown"
	} catch (_: LinkageError) {
		"unsupported"
	}

	private companion object {
		const val MIB = 1024L * 1024
	}
}
