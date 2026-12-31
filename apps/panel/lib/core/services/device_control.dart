import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Starts a program of the system, as [Process.start] does.
typedef ProcessStarter = Future<Process> Function(
	String executable,
	List<String> arguments, {
	Map<String, String>? environment,
});

typedef _Backlight = ({String path, int maximum, bool writable});

/// A change of the hardware waiting for its turn
class _Command {
	_Command(this.kind, this.run);

	final String? kind;
	final Future<bool> Function() run;
	final Completer<bool> result = Completer<bool>();
}

/// Service for controlling the physical device hardware:
/// screen brightness, speaker volume, and microphone volume.
///
/// Supports multiple platforms:
/// - **Linux/DRM-KMS** (flutter-pi): Backlight sysfs for brightness,
///   ALSA (amixer) for audio
/// - **Linux/X11** (kiosk): xrandr for brightness, ALSA (amixer) for audio
/// - **Android**: MethodChannel to native WindowManager and AudioManager APIs
class DeviceControlService {
	static const _channel = MethodChannel('com.fastybird.smartpanel/device_control');
	static const _tag = '[DEVICE CONTROL]';
	static const _guardedLevel = 'guarded-level';

	/// How long a program may take before it is stopped
	static const _patience = Duration(seconds: 5);

	DeviceControlService({
		@visibleForTesting bool? isLinux,
		@visibleForTesting ProcessStarter startProcess = Process.start,
		@visibleForTesting String backlights = '/sys/class/backlight',
	})  : _isLinux = isLinux ?? Platform.isLinux,
				_startProcess = startProcess,
				_backlights = backlights;

	final bool _isLinux;
	final ProcessStarter _startProcess;
	final String _backlights;

	/// The commands waiting for the running one, for each part of the hardware
	final Map<String, List<_Command>> _waiting = {};

	// Probes and commands share one sysfs selection regardless of directory order.
	String? _backlightPath;
	Future<_Backlight?>? _backlightLookup;

	/// Run the commands of one part of the hardware one after another.
	///
	/// On Linux each one is a program of its own. Started side by side, they can
	/// finish in another order: an unmute before the volume to unmute at.
	///
	/// A command followed by another of its [kind] before its turn is skipped, so
	/// the hardware keeps up with a slider that is being moved.
	Future<bool> _inOrder(String part, String? kind, Future<bool> Function() run) =>
			_enqueue(part, _Command(kind, run));

	Future<bool> _enqueue(String part, _Command command) {
		final kind = command.kind;
		final waiting = _waiting[part];

		if (waiting == null) {
			_waiting[part] = [command];
			unawaited(_runWaiting(part));
		} else {
			if (kind != null && waiting.isNotEmpty && waiting.last.kind == kind) {
				final previous = waiting.removeLast();
				// Command results are correlated individually. A skipped level
				// cannot borrow the outcome of the newer write.
				if (kind == _guardedLevel) {
					previous.result.complete(false);
				} else {
					previous.result.complete(command.result.future);
				}
			}

			waiting.add(command);
		}

		return command.result.future;
	}

	Future<void> _runWaiting(String part) async {
		final waiting = _waiting[part]!;

		while (waiting.isNotEmpty) {
			final command = waiting.removeAt(0);

			try {
				command.result.complete(await command.run());
			} catch (_) {
				// A failed adapter must not strand the next command in this lane.
				command.result.complete(false);
			}
		}

		_waiting.remove(part);
	}

	/// Negotiated writes share the legacy queue. Each has its own outcome, so
	/// only the command owner can coalesce them or declare them superseded.
	Future<bool> runGuarded(
		String part,
		bool Function() mayApply,
		Future<bool> Function() run, {
		void Function()? onApplied,
		bool level = false,
	}) {
		var expired = false;
		final command = _Command(level ? _guardedLevel : null, () async {
			if (!mayApply()) return false;
			final success = await run();
			// Commit mute state before the next level can enter this lane.
			if (success && !expired && mayApply()) onApplied?.call();
			return success;
		});

		// Limit the caller's wait, including time in the queue. An adapter already
		// writing still owns the lane until its actual future settles.
		return _enqueue(part, command).timeout(_patience, onTimeout: () {
			expired = true;
			_waiting[part]?.remove(command);
			return false;
		});
	}

	/// Run a program, and stop it when it takes too long.
	///
	/// It has ended when this returns, with the programs it started that share its
	/// output: one that is still running could undo the commands after it.
	Future<ProcessResult> _run(
		String executable,
		List<String> arguments, {
		Map<String, String>? environment,
	}) async {
		final process = await _startProcess(executable, arguments, environment: environment);
		final patience = Timer(_patience, () => process.kill(ProcessSignal.sigkill));

		try {
			final (output, errors, exitCode) = await (
				process.stdout.transform(systemEncoding.decoder).join(),
				process.stderr.transform(systemEncoding.decoder).join(),
				process.exitCode,
			).wait;

			return ProcessResult(process.pid, exitCode, output, errors);
		} finally {
			patience.cancel();
		}
	}

	/// A negotiated backlight cannot silently switch to sudo or xrandr.
	Future<bool> writeBrightness(
		int percent, {
		required bool window,
		required bool Function() mayApply,
		Future<bool> Function()? apply,
		void Function()? onWritten,
	}) =>
			runGuarded('screen', mayApply, () async {
				final bool written;
				if (apply != null) {
					written = await apply();
				} else if (!window && _isLinux) {
					written = await _linuxSetBacklightBrightness(percent, mayApply: mayApply);
				} else if (window && Platform.isAndroid) {
					written = await _androidSetBrightness(percent);
				} else {
					return false;
				}
				// Power recovery needs the actual completion even after the
				// command's deadline. This is separate from acknowledging it.
				if (written) onWritten?.call();
				return written;
			}, level: true);

	Future<bool> writeSpeakerMute(bool mute, bool Function() mayApply, void Function() onApplied) =>
			runGuarded('speaker', mayApply, () => _applySpeakerMute(mute), onApplied: onApplied);

	Future<bool> writeSpeakerVolume(int percent, bool Function() mayApply) =>
			runGuarded('speaker', mayApply, () async {
				if (_isLinux) {
					// A local mixer switch can have changed since discovery. Do not
					// risk implicitly enabling a muted output with a level setter.
					final result = await _run('amixer', ['sget', 'Master']);
					final switches = RegExp(r'\bPlayback\b.*?\[(on|off)\]').allMatches(result.stdout as String);
					if (result.exitCode != 0 || switches.isEmpty || switches.any((m) => m[1] != 'on')) return false;
					if (!mayApply()) return false;
				}
				return _applySpeakerVolume(percent, requireActive: true);
			}, level: true);

	// ---- Brightness ----

	/// Set screen brightness as a percentage (0-100).
	Future<bool> setBrightness(int percent) => _inOrder('screen', 'brightness', () => _applyBrightness(percent));

	Future<bool> _applyBrightness(int percent) async {
		final clamped = percent.clamp(0, 100);

		try {
			if (_isLinux) {
				return await _linuxSetBrightness(clamped);
			} else if (Platform.isAndroid) {
				return await _androidSetBrightness(clamped);
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to set brightness to $clamped%: $e');
			}
			return false;
		}
	}

	// ---- Speaker ----

	/// Set speaker volume as a percentage (0-100).
	Future<bool> setSpeakerVolume(int percent) => _inOrder('speaker', 'volume', () => _applySpeakerVolume(percent));

	Future<bool> _applySpeakerVolume(int percent, {bool requireActive = false}) async {
		final clamped = percent.clamp(0, 100);

		try {
			if (_isLinux) {
				return await _linuxSetSpeakerVolume(clamped);
			} else if (Platform.isAndroid) {
				return await _androidSetSpeakerVolume(clamped, requireActive);
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to set speaker volume to $clamped%: $e');
			}
			return false;
		}
	}

	/// Mute or unmute the speaker.
	Future<bool> setSpeakerMute(bool mute) => _inOrder('speaker', 'mute', () => _applySpeakerMute(mute));

	Future<bool> _applySpeakerMute(bool mute) async {
		try {
			if (_isLinux) {
				return await _linuxSetSpeakerMute(mute);
			} else if (Platform.isAndroid) {
				return await _androidSetSpeakerMute(mute);
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to ${mute ? 'mute' : 'unmute'} speaker: $e');
			}
			return false;
		}
	}

	// ---- Microphone ----

	/// Set microphone volume as a percentage (0-100).
	Future<bool> setMicrophoneVolume(int percent) => _inOrder('microphone', 'volume', () => _applyMicrophoneVolume(percent));

	Future<bool> _applyMicrophoneVolume(int percent) async {
		final clamped = percent.clamp(0, 100);

		try {
			if (_isLinux) {
				return await _linuxSetMicrophoneVolume(clamped);
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to set microphone volume to $clamped%: $e');
			}
			return false;
		}
	}

	/// Mute or unmute the microphone.
	Future<bool> setMicrophoneMute(bool mute) => _inOrder('microphone', 'mute', () => _applyMicrophoneMute(mute));

	/// A local privacy request must follow even a slow input enable. It has no
	/// remote command deadline and cannot be coalesced with an unmute.
	Future<bool> muteLocalMicrophone(bool Function() current, {Future<bool> Function()? apply}) =>
			_inOrder('microphone', null, () async {
				if (!current()) return false;
				return apply == null ? _applyMicrophoneMute(true) : apply();
			});

	Future<bool> _applyMicrophoneMute(bool mute) async {
		try {
			if (_isLinux) {
				return await _linuxSetMicrophoneMute(mute);
			} else if (Platform.isAndroid) {
				return await _androidSetMicrophoneMute(mute);
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Failed to ${mute ? 'mute' : 'unmute'} microphone: $e');
			}
			return false;
		}
	}

	// ---- Linux: Brightness ----

	Future<bool> _linuxSetBrightness(int percent) async {
		// Strategy 1: Backlight sysfs (Raspberry Pi and other ARM64 boards via flutter-pi)
		if (await _linuxSetBacklightBrightness(percent)) {
			return true;
		}

		// Strategy 2: xrandr (X11 kiosk sessions)
		if (await _linuxSetXrandrBrightness(percent)) {
			return true;
		}

		if (kDebugMode) {
			debugPrint('$_tag No supported Linux brightness method found');
		}

		return false;
	}

	/// Discovery requires direct access. Local controls can also use a sudo-only fallback.
	Future<({String path, int maximum})?> linuxBacklight({bool allowSudo = false}) async {
		if (!_isLinux) return null;
		// A concurrent probe and write must agree even during rediscovery.
		final lookup = _backlightLookup ??= _findBacklight().whenComplete(() {
			_backlightLookup = null;
		});
		final selected = await lookup;
		if (selected == null || (!selected.writable && !allowSudo)) return null;
		return (path: selected.path, maximum: selected.maximum);
	}

	Future<_Backlight?> _findBacklight() async {
		final cached = _backlightPath;
		_Backlight? fallback;
		if (cached != null) {
			final current = await _readBacklight(cached);
			if (current != null && current.writable) return current;
			fallback = current;
			_backlightPath = null;
		}

		try {
			await for (final entry in Directory(_backlights).list(followLinks: false)) {
				if (entry.path == cached) continue;
				final candidate = await _readBacklight(entry.path);
				if (candidate == null) continue;
				if (!candidate.writable) {
					fallback ??= candidate;
					continue;
				}
				_backlightPath = entry.path;
				return candidate;
			}
		} on FileSystemException {
			// The class directory itself may be absent. Retry on the next lookup.
		}
		return fallback;
	}

	Future<_Backlight?> _readBacklight(String path) async {
		try {
			final value = await File('$path/max_brightness').readAsString();
			final maximum = int.tryParse(value.trim());
			if (maximum == null || maximum <= 0) return null;
			var writable = false;
			try {
				writable = (await _run('test', ['-w', '$path/brightness'])).exitCode == 0;
			} on ProcessException {
				// Without a successful access check only local controls may try this entry.
			}
			return (path: path, maximum: maximum, writable: writable);
		} on FileSystemException {
			// A device may disappear between listing it and reading its maximum.
			return null;
		} on FormatException {
			return null;
		}
	}

	Future<bool> _linuxSetBacklightBrightness(int percent, {bool Function()? mayApply}) async {
		try {
			final backlight = await linuxBacklight(allowSudo: mayApply == null);
			if (backlight == null) return false;

			// Map 0-100% to 1-maxBrightness (minimum 1 to avoid turning off the backlight
			// completely, which would leave the user unable to interact with the UI)
			final raw = (percent * backlight.maximum / 100).round();
			final value = raw < 1 ? 1 : raw;
			final quotedPath = backlight.path.replaceAll("'", r"'\''");

			// As root, or directly: some systems allow that. The panel can stop sudo, but
			// not what it runs as root, so each has its own limit. Without -n sudo could
			// wait for a password.
			final limit = _patience.inSeconds;
			// Access may change after discovery. Check in the same shell as the
			// negotiated write so a missing brightness file is not recreated by tee.
			final guard = mayApply == null ? '' : "test -w '$quotedPath/brightness' && ";
			for (final sudo in [if (mayApply == null) 'timeout -s KILL ${limit + 1} sudo -n ', '']) {
				if (mayApply != null && !mayApply()) return false;
				final result = await _run('bash', [
					'-c',
					"${guard}echo $value | ${sudo}timeout -s KILL $limit tee '$quotedPath/brightness'",
				]);

				if (result.exitCode == 0) {
					if (kDebugMode) {
						debugPrint('$_tag Backlight set to $value ($percent%) at ${backlight.path}');
					}
					return true;
				}
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag Backlight brightness failed: $e');
			}
			return false;
		}
	}

	Future<bool> _linuxSetXrandrBrightness(int percent) async {
		try {
			final display = Platform.environment['DISPLAY'];

			if (display == null || display.isEmpty) return false;

			// Get connected output name
			final queryResult = await _run(
				'xrandr',
				['--query'],
				environment: {'DISPLAY': display},
			);

			if (queryResult.exitCode != 0) return false;

			final outputMatch = RegExp(r'^(\S+)\s+connected', multiLine: true)
					.firstMatch(queryResult.stdout as String);

			if (outputMatch == null) return false;

			final outputName = outputMatch.group(1)!;
			final brightnessValue = (percent / 100.0).clamp(0.1, 1.0);

			final result = await _run(
				'xrandr',
				['--output', outputName, '--brightness', brightnessValue.toStringAsFixed(2)],
				environment: {'DISPLAY': display},
			);

			if (result.exitCode == 0) {
				if (kDebugMode) {
					debugPrint('$_tag xrandr brightness set to $brightnessValue on $outputName');
				}
				return true;
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag xrandr brightness failed: $e');
			}
			return false;
		}
	}

	// ---- Linux: Speaker ----

	Future<bool> _linuxSetSpeakerVolume(int percent) async {
		return _linuxRunAmixer(['set', 'Master', '$percent%']);
	}

	Future<bool> _linuxSetSpeakerMute(bool mute) async {
		return _linuxRunAmixer(['set', 'Master', mute ? 'mute' : 'unmute']);
	}

	// ---- Linux: Microphone ----

	Future<bool> _linuxSetMicrophoneVolume(int percent) async {
		return _linuxRunAmixer(['set', 'Capture', '$percent%']);
	}

	Future<bool> _linuxSetMicrophoneMute(bool mute) async {
		return _linuxRunAmixer(['set', 'Capture', mute ? 'nocap' : 'cap']);
	}

	/// Run an amixer command and return true on success.
	Future<bool> _linuxRunAmixer(List<String> args) async {
		try {
			final result = await _run('amixer', args);

			if (result.exitCode == 0) {
				if (kDebugMode) {
					debugPrint('$_tag amixer ${args.join(' ')} succeeded');
				}
				return true;
			}

			if (kDebugMode) {
				debugPrint('$_tag amixer ${args.join(' ')} failed: ${result.stderr}');
			}

			return false;
		} catch (e) {
			if (kDebugMode) {
				debugPrint('$_tag amixer failed: $e');
			}
			return false;
		}
	}

	// ---- Android implementations ----

	Future<bool> _androidSetBrightness(int percent) async {
		try {
			final result = await _channel.invokeMethod<bool>(
				'setBrightness',
				{'percent': percent},
			);
			return result ?? false;
		} on MissingPluginException {
			if (kDebugMode) {
				debugPrint('$_tag Android device control channel not available');
			}
			return false;
		}
	}

	Future<bool> _androidSetSpeakerVolume(int percent, bool requireActive) async {
		try {
			final result = await _channel.invokeMethod<bool>(
				'setSpeakerVolume',
				{'percent': percent, 'requireActive': requireActive},
			);
			return result ?? false;
		} on MissingPluginException {
			if (kDebugMode) {
				debugPrint('$_tag Android device control channel not available');
			}
			return false;
		}
	}

	Future<bool> _androidSetSpeakerMute(bool mute) async {
		try {
			final result = await _channel.invokeMethod<bool>(
				'setSpeakerMute',
				{'mute': mute},
			);
			return result ?? false;
		} on MissingPluginException {
			if (kDebugMode) {
				debugPrint('$_tag Android device control channel not available');
			}
			return false;
		}
	}

	Future<bool> _androidSetMicrophoneMute(bool mute) async {
		try {
			final result = await _channel.invokeMethod<bool>(
				'setMicrophoneMute',
				{'mute': mute},
			);
			return result ?? false;
		} on MissingPluginException {
			if (kDebugMode) {
				debugPrint('$_tag Android device control channel not available');
			}
			return false;
		}
	}
}
