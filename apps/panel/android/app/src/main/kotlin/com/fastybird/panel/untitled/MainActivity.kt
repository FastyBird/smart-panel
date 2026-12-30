package com.fastybird.smartpanel

import android.content.Context
import android.media.AudioManager
import android.os.Build
import android.view.KeyEvent
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
	private var sensors: DisplaySensors? = null
	private var powerChannel: MethodChannel? = null
	private var controlChannel: MethodChannel? = null
	private val SCREEN_POWER_CHANNEL = "com.fastybird.smartpanel/screen_power"
	private val DEVICE_CONTROL_CHANNEL = "com.fastybird.smartpanel/device_control"
	private var savedBrightness: Float = -1f
	private val speakerVolume = SpeakerVolume()
	private var inventoryChannel: MethodChannel? = null
	private var probe: WallPanelProbe? = null

	override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
		super.configureFlutterEngine(flutterEngine)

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

		// The separate inventory application cannot start live reporting or write controls.
		if (packageName != "com.fastybird.smartpanel") return
		val messenger = flutterEngine.dartExecutor.binaryMessenger
		sensors = DisplaySensors(this, messenger)
		powerChannel = MethodChannel(messenger, SCREEN_POWER_CHANNEL)
		powerChannel?.setMethodCallHandler { call, result ->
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

		controlChannel = MethodChannel(messenger, DEVICE_CONTROL_CHANNEL)
		controlChannel?.setMethodCallHandler { call, result ->
			if (call.argument<Boolean>("negotiated") == true && sensors?.resumed != true) {
				result.success(false)
				return@setMethodCallHandler
			}
			when (call.method) {
				"describeControls" -> result.success(describeControls())
				"setBrightness" -> {
					val percent = call.argument<Int>("percent") ?: -1
					result.success(percent in 0..100 && setBrightness(percent))
				}
				"setSpeakerVolume" -> {
					val percent = call.argument<Int>("percent") ?: -1
					val requireActive = call.argument<Boolean>("requireActive") == true
					result.success(percent in 0..100 && setSpeakerVolume(percent, requireActive))
				}
				"setSpeakerMute" -> {
					val mute = call.argument<Boolean>("mute")
					result.success(mute != null && setSpeakerMute(mute))
				}
				"setMicrophoneMute" -> {
					val mute = call.argument<Boolean>("mute")
					result.success(mute != null && setMicrophoneMute(mute))
				}
				else -> {
					result.notImplemented()
				}
			}
		}
	}

	override fun dispatchKeyEvent(event: KeyEvent): Boolean {
		// Local controls can change the mute flag without going through setSpeakerMute.
		when (event.keyCode) {
			KeyEvent.KEYCODE_VOLUME_MUTE, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_UP ->
				speakerVolume.forgetZero()
		}
		return super.dispatchKeyEvent(event)
	}

	override fun onWindowFocusChanged(hasFocus: Boolean) {
		// System controls can take focus without pausing the activity.
		if (!hasFocus) speakerVolume.forgetZero()
		super.onWindowFocusChanged(hasFocus)
	}

	override fun onPause() {
		speakerVolume.forgetZero()
		probe?.finish()
		super.onPause()
	}

	override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
		speakerVolume.forgetZero()
		probe?.finish()
		inventoryChannel?.setMethodCallHandler(null)
		inventoryChannel = null
		sensors?.dispose()
		sensors = null
		powerChannel?.setMethodCallHandler(null)
		powerChannel = null
		controlChannel?.setMethodCallHandler(null)
		controlChannel = null
		super.cleanUpFlutterEngine(flutterEngine)
	}

	private fun setScreenOff(): Boolean {
		return try {
			val window = window ?: return false
			val params = window.attributes

			// A repeated dim must never replace the touch-wake level with zero.
			if (params.screenBrightness != 0f) savedBrightness = params.screenBrightness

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

			params.screenBrightness = brightness
			window.attributes = params
			if (window.attributes.screenBrightness != brightness) return false
			savedBrightness = brightness
			true
		} catch (e: Exception) {
			false
		}
	}

	private fun setSpeakerVolume(percent: Int, requireActive: Boolean): Boolean {
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			val stream = AudioManager.STREAM_MUSIC
			speakerVolume.set(
				percent,
				requireActive,
				maxVolume = if (audioManager.isVolumeFixed) 0 else audioManager.getStreamMaxVolume(stream),
				isMuted = { audioManager.isStreamMute(stream) },
				readVolume = { audioManager.getStreamVolume(stream) },
				writeVolume = { audioManager.setStreamVolume(stream, it, 0) },
			)
		} catch (e: Exception) {
			speakerVolume.forgetZero()
			false
		}
	}

	private fun setSpeakerMute(mute: Boolean): Boolean {
		// Even a failed explicit mute must prevent a later level from clearing it.
		speakerVolume.forgetZero()
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			if (audioManager.isVolumeFixed) return false

			audioManager.adjustStreamVolume(
				AudioManager.STREAM_MUSIC,
				if (mute) AudioManager.ADJUST_MUTE else AudioManager.ADJUST_UNMUTE,
				0
			)
			audioManager.isStreamMute(AudioManager.STREAM_MUSIC) == mute
		} catch (e: Exception) {
			false
		}
	}

	private fun setMicrophoneMute(mute: Boolean): Boolean {
		return try {
			val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
			if (!mute && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) !=
				android.content.pm.PackageManager.PERMISSION_GRANTED) return false
			audioManager.isMicrophoneMute = mute
			audioManager.isMicrophoneMute == mute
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
