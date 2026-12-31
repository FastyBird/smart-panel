import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Which Linux screen-off strategy succeeded, so [screenOn] only
/// invokes the matching restore method.
enum _LinuxScreenOffMethod {
	backlight,
	dpms,
	framebuffer,
}

/// The backlight of a Linux display: `/sys/class/backlight/*/brightness`
@visibleForTesting
class LinuxBacklight {
	static const _tag = '[SCREEN POWER]';

	LinuxBacklight({
		this.directory = '/sys/class/backlight',
		Future<bool> Function(String path, int brightness)? write,
	}) : _write = write ?? _sudoWrite;

	final String directory;
	final Future<bool> Function(String path, int brightness) _write;

	/// What [on] restores.
	({String path, int brightness})? _saved;

	/// The last level that was not dark. While an earlier [off] is still under way,
	/// the level read from the display may already be the 0 it wrote.
	int? _lastLit;

	/// Counts the saves, so that [on] does not drop one made while it was writing.
	int _saves = 0;

	/// Turns it dark, unless [isWanted] says after the preparations that it is no
	/// longer asked for: a wake may have passed them.
	Future<bool> off({bool Function() isWanted = _always}) async {
		try {
			final backlightDir = Directory(directory);
			if (!await backlightDir.exists()) return false;

			final entries = await backlightDir.list().toList();
			if (entries.isEmpty) return false;

			final path = '${entries.first.path}/brightness';
			final brightnessFile = File(path);

			if (!await brightnessFile.exists()) return false;

			final content = await brightnessFile.readAsString();
			final current = int.tryParse(content.trim());

			if (current == null) {
				if (kDebugMode) {
					debugPrint('$_tag Could not parse backlight brightness: "$content"');
				}
				return false;
			}

			// Save current brightness for restore
			if (current > 0) _lastLit = current;
			final brightness = _lastLit ?? current;

			if (!isWanted()) return false;
			_save(path, brightness);

			if (!await _write(path, 0)) return false;

			// Once more: a wake that did not wait for this has dropped it, or is about to
			_save(path, brightness);

			if (kDebugMode) {
				debugPrint('$_tag Backlight set to 0 at $path');
			}
			return true;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Backlight off failed: $e');
			}
			return false;
		}
	}

	Future<bool> on() async {
		final saved = _saved;
		final saves = _saves;

		if (saved == null) return false;

		try {
			if (!await _write(saved.path, saved.brightness)) return false;

			if (_saves == saves) _saved = null;

			if (kDebugMode) {
				debugPrint('$_tag Backlight restored to ${saved.brightness} at ${saved.path}');
			}
			return true;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Backlight on failed: $e');
			}
			return false;
		}
	}

	void _save(String path, int brightness) {
		_saved = (path: path, brightness: brightness);
		_saves++;
	}

	static bool _always() => true;

	static Future<bool> _sudoWrite(String path, int brightness) async {
		final quotedPath = path.replaceAll("'", r"'\''");
		final result = await Process.run(
			'bash',
			['-c', "echo $brightness | sudo tee '$quotedPath'"],
		);

		return result.exitCode == 0;
	}
}

/// Service for controlling the physical display power state.
///
/// Supports turning the screen on/off across multiple platforms:
/// - **Linux/X11** (kiosk): Uses `xset dpms force off/on`
/// - **Linux/DRM-KMS** (flutter-pi): Uses backlight sysfs interface
/// - **Linux fallback**: Uses framebuffer blanking (`/sys/class/graphics/fb0/blank`)
/// - **Android**: Uses a MethodChannel to control screen brightness via WindowManager
class ScreenPowerService {
	static const _channel = MethodChannel('com.fastybird.smartpanel/screen_power');
	static const _tag = '[SCREEN POWER]';

	/// How long a call may take before the next one starts. One that hangs must not keep
	/// the screen dark.
	static const _patience = Duration(seconds: 5);

	ScreenPowerService({
		@visibleForTesting Future<bool> Function()? platformOff,
		@visibleForTesting Future<bool> Function()? platformOn,
	})	: _testOff = platformOff,
		_testOn = platformOn;

	final Future<bool> Function()? _testOff;
	final Future<bool> Function()? _testOn;

	/// Done once the next call may start; it never fails.
	Future<void> _ready = Future.value();

	bool _isScreenOff = false;
	// A wake in progress clears the fast path for duplicate sleeps. Only
	// a successful power transition can replace the last confirmed state.
	bool _confirmedOff = false;
	int _brightnessWrites = 0;

	/// What was asked for last, whether or not it was done yet.
	bool _wantsOff = false;
	bool Function()? _lastGuard;

	/// The newest call that actually started can differ from a queued request.
	bool _lastStartedOff = false;

	final _backlight = LinuxBacklight();

	// Which Linux strategy was used to turn the screen off
	_LinuxScreenOffMethod? _linuxMethod;

	bool get isScreenOff => _isScreenOff;

	/// Turn the screen off (display power save).
	///
	/// No-op if the screen is already off, to avoid overwriting the saved
	/// brightness with the dimmed value.
	Future<bool> screenOff() {
		_lastGuard = null;
		_wantsOff = true;

		return _inOrder(off: true);
	}

	/// Turn the screen back on.
	///
	/// Always issues the platform call regardless of [isScreenOff]: the flag
	/// may be wrong after a call that failed.
	Future<bool> screenOn() {
		_lastGuard = null;
		_wantsOff = false;

		return _inOrder(off: false);
	}

	/// Check the remote budget after queueing as well as after each platform
	/// preparation. Local wake and any repair it needs are never time limited.
	Future<bool> requestPower({required bool off, required bool Function() mayApply}) async {
		if (!mayApply()) return false;
		// Once applied, this is local desired state. The command can leave the
		// pending set before an older hardware call finishes. Keep the guard
		// identity for queued repairs, but release the command and its deadline.
		bool Function()? pending = mayApply;
		var applied = false;
		bool guard() => pending?.call() ?? applied;
		final brightnessBefore = _brightnessWrites;
		_lastGuard = guard;
		_wantsOff = off;
		final success = await _inOrder(off: off, guard: guard).timeout(_patience, onTimeout: () => false);
		// A failed or timed-out request cannot justify a later hardware write.
		applied = success;
		pending = null;
		if (!success && !off && _lastGuard == guard && _confirmedOff) {
			// Retire the expired wake without reviving its command guard.
			// The confirmed sleep still owns late brightness writes.
			_lastGuard = null;
			_wantsOff = true;
			if (brightnessBefore != _brightnessWrites) _repairBrightness();
		}
		return success;
	}

	/// A brightness write can finish after its command timed out, or while
	/// a sleep is still being applied. Check ownership again on the power
	/// queue so a subsequent touch or remote wake always wins.
	void brightnessWritten() {
		_brightnessWrites++;
		_repairBrightness();
	}

	void _repairBrightness() {
		if (_wantsOff) unawaited(_inOrder(off: true, guard: _lastGuard, repairBrightness: true));
	}

	/// One call after the other. Waking the screen while it is still being
	/// turned off would restore nothing, and leave it dark.
	Future<bool> _inOrder({required bool off, bool Function()? guard, bool repairBrightness = false}) {
		final result = Completer<bool>();

		_ready = _ready.then((_) async {
			if (guard != null && (!guard() || _lastGuard != guard)) {
				result.complete(false);
				return;
			}
			if (repairBrightness) {
				if (!_wantsOff || _lastGuard != guard || !(_isScreenOff || _confirmedOff)) {
					result.complete(false);
					return;
				}
				_isScreenOff = false;
			}
			final running = _run(off: off, guard: guard);

			result.complete(running);
			await running.timeout(_patience, onTimeout: () => false);
		});

		return result.future;
	}

	Future<bool> _run({required bool off, bool Function()? guard}) async {
		_lastStartedOff = off;
		final wasOff = _confirmedOff || _isScreenOff;
		final success = await (off ? _powerOff(guard) : _powerOn(guard));
		final latest = _lastGuard;
		final latestAllowed = latest == null || latest();
		final current = guard == null || (latest == guard && latestAllowed);
		final sleepExpired = guard != null && _wantsOff && !latestAllowed;

		if (!off && success && wasOff && guard != null &&
				((latest == guard && !latestAllowed) || (latest == null && _wantsOff))) {
			// This wake expired during the platform call. Restore the prior
			// sleep only while no newer local or remote request owns power.
			_isScreenOff = false;
			unawaited(screenOff());
		} else if (off && success && sleepExpired && !_isScreenOff) {
			// The deadline passed inside the platform write and no valid sleep
			// took ownership. A queued wake or a confirmed sleep has priority.
			unawaited(screenOn());
		} else if (_lastStartedOff == off) {
			if (success && current) _confirmedOff = off;
			// Overlapping offs can finish in either order. Remember either
			// success so a failed replacement can still restore the display.
			if (off && success) _isScreenOff = true;
		} else if (off != _wantsOff) {
			// The next call did not wait for this one, so either may have had the last
			// word on the screen. What was asked for last is done once more. A late call
			// that did just that needs no repair: where every call is slow, each repair
			// would be late as well and ask for another.
			_isScreenOff = false;
			if (latest == null) {
				unawaited(_wantsOff ? screenOff() : screenOn());
			} else if (latestAllowed) {
				unawaited(_inOrder(off: _wantsOff, guard: latest));
			} else if (off) {
				// Local safety recovery for a late off, never replay a stale sleep.
				unawaited(screenOn());
			}
		}

		return success && current;
	}

	Future<bool> _powerOff(bool Function()? guard) async {
		if (_isScreenOff) return true;

		try {
			bool success = false;

			if (_testOff case final off?) {
				success = await off();
			} else if (Platform.isLinux) {
				success = await _linuxScreenOff(guard);
			} else if (Platform.isAndroid) {
				success = await _androidScreenOff();
			}

			if (success && kDebugMode) {
				debugPrint('$_tag Screen powered off');
			}

			return success;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to power off screen: $e');
			}
			return false;
		}
	}

	Future<bool> _powerOn(bool Function()? guard) async {
		// Turning it off must not be skipped while this is under way
		_isScreenOff = false;

		try {
			bool success = false;

			if (_testOn case final on?) {
				success = await on();
			} else if (Platform.isLinux) {
				success = await _linuxScreenOn(guard);
			} else if (Platform.isAndroid) {
				success = await _androidScreenOn();
			}

			if (success && kDebugMode) {
				debugPrint('$_tag Screen powered on');
			}

			return success;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to power on screen: $e');
			}
			return false;
		}
	}

	// ---- Linux implementations ----

	Future<bool> _linuxScreenOff(bool Function()? guard) async {
		bool wanted() => _wantsOff && (guard == null || guard());
		// Strategy 1: Backlight sysfs (Raspberry Pi official display, etc.)
		if (await _backlight.off(isWanted: wanted)) {
			_linuxMethod = _LinuxScreenOffMethod.backlight;
			return true;
		}

		// Strategy 2: DPMS via xset (X11 sessions)
		if (wanted() && await _linuxDpmsOff()) {
			_linuxMethod = _LinuxScreenOffMethod.dpms;
			return true;
		}

		// Strategy 3: Framebuffer blanking (DRM/KMS without backlight sysfs)
		if (wanted() && await _linuxFbBlankOff()) {
			_linuxMethod = _LinuxScreenOffMethod.framebuffer;
			return true;
		}

		if (kDebugMode) {
			debugPrint('$_tag No supported Linux screen power method found');
		}
		return false;
	}

	Future<bool> _linuxScreenOn(bool Function()? guard) async {
		final method = _linuxMethod;
		_linuxMethod = null;

		switch (method) {
			case _LinuxScreenOffMethod.backlight:
				return _backlight.on();
			case _LinuxScreenOffMethod.dpms:
				return _linuxDpmsOn();
			case _LinuxScreenOffMethod.framebuffer:
				return _linuxFbBlankOn();
			case null:
				// No method recorded — try all as a fallback
				if (await _backlight.on()) return true;
				if (guard != null && !guard()) return false;
				if (await _linuxDpmsOn()) return true;
				if (guard != null && !guard()) return false;
				if (await _linuxFbBlankOn()) return true;
				return false;
		}
	}

	/// DPMS via xset (X11 only)
	Future<bool> _linuxDpmsOff() async {
		try {
			// Check if DISPLAY is set (X11 session)
			final display = Platform.environment['DISPLAY'];
			if (display == null || display.isEmpty) return false;

			final result = await Process.run('xset', ['dpms', 'force', 'off'],
				environment: {'DISPLAY': display},
			);

			if (result.exitCode == 0) {
				if (kDebugMode) {
					debugPrint('$_tag DPMS force off succeeded');
				}
				return true;
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag DPMS off failed: $e');
			}
			return false;
		}
	}

	Future<bool> _linuxDpmsOn() async {
		try {
			final display = Platform.environment['DISPLAY'];
			if (display == null || display.isEmpty) return false;

			final result = await Process.run('xset', ['dpms', 'force', 'on'],
				environment: {'DISPLAY': display},
			);

			if (result.exitCode == 0) {
				if (kDebugMode) {
					debugPrint('$_tag DPMS force on succeeded');
				}
				return true;
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag DPMS on failed: $e');
			}
			return false;
		}
	}

	/// Framebuffer blanking: `/sys/class/graphics/fb0/blank`
	Future<bool> _linuxFbBlankOff() async {
		try {
			final result = await Process.run(
				'bash',
				['-c', 'echo 1 | sudo tee /sys/class/graphics/fb0/blank'],
			);

			if (result.exitCode == 0) {
				if (kDebugMode) {
					debugPrint('$_tag Framebuffer blank succeeded');
				}
				return true;
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Framebuffer blank failed: $e');
			}
			return false;
		}
	}

	Future<bool> _linuxFbBlankOn() async {
		try {
			final result = await Process.run(
				'bash',
				['-c', 'echo 0 | sudo tee /sys/class/graphics/fb0/blank'],
			);

			if (result.exitCode == 0) {
				if (kDebugMode) {
					debugPrint('$_tag Framebuffer unblank succeeded');
				}
				return true;
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Framebuffer unblank failed: $e');
			}
			return false;
		}
	}

	// ---- Android implementations ----

	Future<bool> _androidScreenOff() async {
		try {
			final result = await _channel.invokeMethod<bool>('screenOff');
			return result ?? false;
		} on MissingPluginException {
			if (kDebugMode) {
				debugPrint('$_tag Android screen power channel not available');
			}
			return false;
		}
	}

	Future<bool> _androidScreenOn() async {
		try {
			final result = await _channel.invokeMethod<bool>('screenOn');
			return result ?? false;
		} on MissingPluginException {
			if (kDebugMode) {
				debugPrint('$_tag Android screen power channel not available');
			}
			return false;
		}
	}
}
