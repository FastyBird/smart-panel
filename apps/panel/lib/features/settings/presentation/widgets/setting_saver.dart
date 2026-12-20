import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

/// Saves the settings a page shows.
///
/// While a setting is being saved, the stored value is still that of an earlier
/// choice. Only the last choice decides what the page shows and says.
mixin SettingSaver<T extends StatefulWidget> on State<T> {
	static const Duration _delay = Duration(milliseconds: 500);

	final Map<Object, int> _choices = {};
	final Set<Object> _saving = {};

	/// Whether the page shows a choice that is not stored yet.
	bool isSaving(Object setting) => _saving.contains(setting);

	/// Show a choice with [show], then save it. At the end [restore] puts the
	/// stored value on the page, whether it was saved or not.
	///
	/// With [settle] the choice is saved once no other one follows, for a slider
	/// that is still being moved.
	Future<void> saveSetting(
		Object setting, {
		required VoidCallback show,
		required Future<bool> Function() save,
		required VoidCallback restore,
		VoidCallback? onFailed,
		String Function(AppLocalizations localizations)? failureMessage,
		bool settle = false,
	}) async {
		final choice = _choices[setting] = (_choices[setting] ?? 0) + 1;
		bool isLast() => choice == _choices[setting];

		_saving.add(setting);
		setState(show);

		if (settle) {
			await Future.delayed(_delay);
			if (!mounted || !isLast()) return;
		}

		final success = await save();

		// The choice stays visible for a moment before it goes back.
		if (!success) await Future.delayed(_delay);
		if (!mounted || !isLast()) return;

		_saving.remove(setting);
		setState(restore);

		if (!success) {
			onFailed?.call();

			final localizations = AppLocalizations.of(context)!;

			Toast.showError(
				context,
				message: failureMessage?.call(localizations) ?? localizations.settings_save_failed,
			);
		}
	}
}
