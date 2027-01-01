package com.fastybird.smartpanel

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
	private val SCREEN_POWER_CHANNEL = "com.fastybird.smartpanel/screen_power"
	private val DEVICE_CONTROL_CHANNEL = "com.fastybird.smartpanel/device_control"
	private var savedBrightness: Float = -1f
	private var inventoryChannel: MethodChannel? = null
	private var homeChannel: MethodChannel? = null
	private var homeSettings: HomeActivity.SettingsLauncher? = null
	private var probe: WallPanelProbe? = null

	override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
		super.configureFlutterEngine(flutterEngine)

		if (packageName == HomeActivity.PANEL_PACKAGE) {
			val launcher = HomeActivity.SettingsLauncher(this)
			homeSettings = launcher
			homeChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.fastybird.smartpanel/home")
			homeChannel?.setMethodCallHandler { call, result ->
				when (call.method) {
					"offer", "restore" -> launcher.open(call.method == "offer", result::success)
					else -> result.notImplemented()
				}
			}
		}

		inventoryChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.fastybird.smartpanel/inventory")
		inventoryChannel?.setMethodCallHandler { call, result ->
			when {
				call.method != "capture" -> result.notImplemented()
				probe != null -> result.success(null)
				else -> {
					val session = WallPanelProbe(this) { report ->
						probe = null
						result.success(report)
					}
					probe = session
					session.start()
				}
			}
		}

		MethodChannel(flutterEngine.dartExecutor.binaryMessenger, SCREEN_POWER_CHANNEL).setMethodCallHandler { call, result ->
			when (call.method) {
				"screenOff" -> {
					result.success(setScreenOff())
				}
				"screenOn" -> {
					result.success(setScreenOn())
				}
				else -> {
					result.notImplemented()
				}
			}
		}

		MethodChannel(flutterEngine.dartExecutor.binaryMessenger, DEVICE_CONTROL_CHANNEL).setMethodCallHandler { call, result ->
			when (call.method) {
				"describeControls" -> result.success(describeControls())
				"setBrightness" -> {
					val percent = call.argument<Int>("percent") ?: 100
					result.success(setBrightness(percent))
				}
				"setSpeakerVolume" -> {
					val percent = call.argument<Int>("percent") ?: 50
					result.success(setSpeakerVolume(percent))
				}
				"setSpeakerMute" -> {
					val mute = call.argument<Boolean>("mute") ?: false
					result.success(setSpeakerMute(mute))
				}
				"setMicrophoneVolume" -> {
					val percent = call.argument<Int>("percent") ?: 50
					result.success(setMicrophoneVolume(percent))
				}
				"setMicrophoneMute" -> {
					val mute = call.argument<Boolean>("mute") ?: false
					result.success(setMicrophoneMute(mute))
				}
				else -> {
					result.notImplemented()
				}
			}
		}
	}

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		// HomeActivity normalizes HOME to this same ordinary launcher intent.
		// Only signal a warm launch. Never forward a route or credentials.
		if (intent.action == Intent.ACTION_MAIN && intent.hasCategory(Intent.CATEGORY_LAUNCHER)) {
			homeChannel?.invokeMethod("launch", null)
		}
	}

	override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
		super.onTopResumedActivityChanged(isTopResumedActivity)
		// In split screen or freeform, Settings can take over without pausing us.
		if (!isTopResumedActivity && isInMultiWindowMode) {
			homeSettings?.onTransition()
		}
	}

	override fun onPause() {
		homeSettings?.onTransition()
		probe?.finish()
		super.onPause()
	}

	override fun onStop() {
		// The role picker can replace its entry after pause but before it covers us.
		homeSettings?.onTransition()
		super.onStop()
	}

	override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
		homeSettings?.cancel()
		homeSettings = null
		homeChannel?.setMethodCallHandler(null)
		homeChannel = null
		probe?.finish()
		inventoryChannel?.setMethodCallHandler(null)
		inventoryChannel = null
		super.cleanUpFlutterEngine(flutterEngine)
	}

	private fun setScreenOff(): Boolean {
		return try {
			val window = window ?: return false
			val params = window.attributes

			// Save current brightness for restore
			savedBrightness = params.screenBrightness

			// Set brightness to minimum (effectively black screen)
			params.screenBrightness = 0f
			window.attributes = params

			// Add flag to keep screen on but dim
			window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setScreenOn(): Boolean {
		return try {
			val window = window ?: return false
			val params = window.attributes

			// Restore saved brightness (-1 means use system default)
			params.screenBrightness = if (savedBrightness >= 0f) savedBrightness else -1f
			window.attributes = params

			// Remove the keep-screen-on flag added by setScreenOff
			window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

			// Ensure screen wakes up
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
				setTurnScreenOn(true)
				// Reset after a short delay
				window.decorView.postDelayed({
					setTurnScreenOn(false)
				}, 1000)
			}

			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setBrightness(percent: Int): Boolean {
		return try {
			val window = window ?: return false
			val params = window.attributes
			val brightness = if (percent <= 0) 0.01f else percent / 100.0f

			// Keep savedBrightness in sync so that setScreenOn restores the
			// correct value instead of a stale one from before this call.
			savedBrightness = brightness

			params.screenBrightness = brightness
			window.attributes = params

			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setSpeakerVolume(percent: Int): Boolean {
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			val maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
			val volume = (percent * maxVolume / 100).coerceIn(0, maxVolume)

			audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, volume, 0)

			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setSpeakerMute(mute: Boolean): Boolean {
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager

			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
				audioManager.adjustStreamVolume(
					AudioManager.STREAM_MUSIC,
					if (mute) AudioManager.ADJUST_MUTE else AudioManager.ADJUST_UNMUTE,
					0
				)
			} else {
				@Suppress("DEPRECATION")
				audioManager.setStreamMute(AudioManager.STREAM_MUSIC, mute)
			}

			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setMicrophoneVolume(percent: Int): Boolean {
		// Android has no public API to set microphone input gain level.
		// We use isMicrophoneMute for on/off, and treat volume as a
		// mute threshold: 0% = mute, >0% = unmute.
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			audioManager.isMicrophoneMute = (percent <= 0)

			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setMicrophoneMute(mute: Boolean): Boolean {
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			audioManager.isMicrophoneMute = mute

			true
		} catch (e: Exception) {
			false
		}
	}

	// Inspect only the routes used by this activity. No settings changes or permission requests.
	private fun describeControls(): Map<String, Boolean?> {
		val music = runCatching {
			val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_AUDIO_OUTPUT) &&
				!audio.isVolumeFixed && audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) > 0
		}.getOrNull()
		return mapOf(
			"window" to (window != null && !isDestroyed),
			"music" to music,
			"microphoneDenied" to (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) !=
				android.content.pm.PackageManager.PERMISSION_GRANTED),
		)
	}
}
