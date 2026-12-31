import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/material.dart';

/// Saves the settings a page shows.
///
/// While a setting is being saved, the stored value is still that of an earlier
/// choice. Only the last choice decides what the page shows and says.
mixin SettingSaver<T extends StatefulWidget> on State<T> {
	static const Duration _delay = Duration(milliseconds: 500);

	final SettingChoices _choices = locator<DisplayRepository>().choices;

	@override
	void initState() {
		super.initState();

		_choices.addListener(_showChoices);
	}

	@override
	void dispose() {
		_choices.removeListener(_showChoices);

		super.dispose();
	}

	void _showChoices() => setState(() {});

	/// The value to show: a choice that is not saved yet, or else what is [stored].
	V shown<V>(Object setting, V stored) => _choices.shown(setting, stored);

	/// Show a choice, then [save] it. At the end the page shows the stored value
	/// again, whether the choice was saved or not.
	///
	/// For legacy gateways [apply] brings the hardware to the effective value
	/// after saving. Set [applyImmediately] to false for changes that first
	/// require confirmation, such as releasing a local microphone mute.
	/// In command mode the repository dispatches local microphone mutes on
	/// the input queue before saving, even without a socket.
	///
	/// With [settle] the choice is saved once no other one follows, for a slider
	/// that is still being moved. Leaving the page does not drop a choice.
	Future<void> saveSetting<V>(
		Object setting,
		V value, {
		required Future<bool> Function(V value) save,
		VoidCallback? apply,
		bool applyImmediately = true,
		String Function(AppLocalizations localizations)? failureMessage,
		bool settle = false,
	}) async {
		final choice = _choices.choose(setting, value);
		if (applyImmediately && !_choices.usesHardwareCommands) apply?.call();

		if (settle) {
			await Future.delayed(_delay);
			if (!_choices.isLast(setting, choice)) return;
		}

		final success = await save(value);

		// The choice stays visible for a moment before it goes back.
		if (!success) await Future.delayed(_delay);
		if (!_choices.isLast(setting, choice)) return;

		_choices.remove(setting);
		if (!_choices.usesHardwareCommands) apply?.call();

		if (!success && mounted) {
			final localizations = AppLocalizations.of(context)!;

			Toast.showError(
				context,
				message: failureMessage?.call(localizations) ?? localizations.settings_save_failed,
			);
		}
	}
}
