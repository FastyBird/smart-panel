import 'package:flutter/widgets.dart';

import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';

/// Sentinel value used by [OverlayManager.show] to distinguish "parameter not
/// passed" (keep current value) from "explicitly passed null" (clear the field).
class _Unset {
	const _Unset();
}

const _unset = _Unset();

/// Typed sentinels for function-typed parameters in [OverlayManager.show].
///
/// Using [Object?] with [_Unset] for function-typed fields erases type
/// information, causing Dart to infer lambdas as `(dynamic) => dynamic`
/// instead of the expected signature. These typed sentinel functions preserve
/// proper type inference at call sites while still distinguishing "not passed"
/// from "explicitly passed null" via [identical].
String _unsetLocalizedString(AppLocalizations _) => '';
Widget _unsetWidgetBuilder(BuildContext _) => const SizedBox.shrink();

/// Central manager for all application overlays.
///
/// Modules, plugins, and core services register their overlays here.
/// Each provider registers **one entry** per logical overlay and updates
/// its properties (display type, config fields, closable) as state changes.
///
/// Example usage:
/// ```dart
/// // Register an overlay once
/// overlayManager.register(AppOverlayEntry(
///   id: 'connection',
///   displayType: OverlayDisplayType.banner,
///   priority: 200,
///   colorScheme: OverlayColorScheme.warning,
///   showProgress: true,
///   title: (l) => l.connection_banner_lost,
/// ));
///
/// // Show it - optionally updating properties at the same time
/// overlayManager.show('connection');
///
/// // Later escalate to a different display type + config
/// overlayManager.show(
///   'connection',
///   displayType: OverlayDisplayType.fullScreen,
///   icon: MdiIcons.wifiOff,
///   colorScheme: OverlayColorScheme.error,
///   showProgress: false,
///   title: (l) => l.connection_offline_title,
///   message: (l) => l.connection_offline_message(time),
///   actions: [...],
/// );
///
/// // Hide when no longer needed
/// overlayManager.hide('connection');
/// ```
class OverlayManager extends ChangeNotifier {
	final Map<String, AppOverlayEntry> _entries = {};

	/// All registered overlay entries, sorted by priority (ascending).
	List<AppOverlayEntry> get entries {
		final sorted = _entries.values.toList()
			..sort((a, b) => a.priority.compareTo(b.priority));
		return sorted;
	}

	/// Only active overlay entries, sorted by priority (ascending).
	List<AppOverlayEntry> get activeEntries {
		return entries.where((e) => e.isActive).toList();
	}

	/// Whether any overlay is currently active.
	bool get hasActiveOverlay => _entries.values.any((e) => e.isActive);

	/// Whether any full-screen overlay is currently active.
	bool get hasActiveFullScreen => _entries.values.any(
		(e) => e.isActive && e.displayType == OverlayDisplayType.fullScreen,
	);

	/// Whether a full-screen overlay lies over the overlay [id], or over the
	/// page for null.
	bool isCovered([String? id]) {
		final own = _entries[id]?.priority;

		return _entries.values.any(
			(e) =>
				e.isActive &&
				e.displayType == OverlayDisplayType.fullScreen &&
				(own == null || e.priority > own),
		);
	}

	@override
	void dispose() {
		// A gateway reset tears down the session before the widget tree unmounts.
		// Providers can then unregister without notifying a disposed manager.
		_entries.clear();
		super.dispose();
	}

	/// Register a new overlay entry.
	///
	/// If an entry with the same [id] already exists, it is replaced.
	/// The entry starts inactive unless [AppOverlayEntry.isActive] is true.
	void register(AppOverlayEntry entry) {
		_entries[entry.id] = entry;
		notifyListeners();
	}

	/// Unregister an overlay entry by [id].
	void unregister(String id) {
		if (_entries.remove(id) != null) {
			notifyListeners();
		}
	}

	/// Show (activate) an overlay by [id].
	///
	/// Optionally update any combination of config fields at the same time.
	/// This is the primary API for providers that need to change how their
	/// overlay is presented based on current state.
	///
	/// Nullable fields ([icon], [title], [message], [media], [content],
	/// [rowTotal], [customBuilder])
	/// use a sentinel default so that callers can explicitly pass `null` to
	/// **clear** the field. Omitting the parameter keeps the current value.
	void show(
		String id, {
		OverlayDisplayType? displayType,
		bool? closable,
		Object? icon = _unset,
		OverlayColorScheme? colorScheme,
		bool? showProgress,
		LocalizedString? title = _unsetLocalizedString,
		LocalizedString? message = _unsetLocalizedString,
		Object? media = _unset,
		Object? content = _unset,
		List<OverlayRow>? rows,
		Object? rowTotal = _unset,
		List<OverlayAction>? actions,
		WidgetBuilder? customBuilder = _unsetWidgetBuilder,
	}) {
		final entry = _entries[id];
		if (entry == null) return;

		bool changed = !entry.isActive;
		entry.isActive = true;

		if (displayType != null && entry.displayType != displayType) {
			entry.displayType = displayType;
			changed = true;
		}
		if (closable != null && entry.closable != closable) {
			entry.closable = closable;
			changed = true;
		}
		if (icon is! _Unset) {
			entry.icon = icon as IconData?;
			changed = true;
		}
		if (colorScheme != null && entry.colorScheme != colorScheme) {
			entry.colorScheme = colorScheme;
			changed = true;
		}
		if (showProgress != null && entry.showProgress != showProgress) {
			entry.showProgress = showProgress;
			changed = true;
		}
		if (!identical(title, _unsetLocalizedString)) {
			entry.title = title;
			changed = true;
		}
		if (!identical(message, _unsetLocalizedString)) {
			entry.message = message;
			changed = true;
		}
		if (media is! _Unset) {
			entry.media = media as Widget?;
			changed = true;
		}
		if (content is! _Unset) {
			entry.content = content as Widget?;
			changed = true;
		}
		if (rows != null) {
			entry.rows = rows;
			changed = true;
		}
		if (rowTotal is! _Unset) {
			entry.rowTotal = rowTotal as int?;
			changed = true;
		}
		if (actions != null) {
			entry.actions = actions;
			changed = true;
		}
		if (!identical(customBuilder, _unsetWidgetBuilder)) {
			entry.customBuilder = customBuilder;
			changed = true;
		}

		if (changed) {
			notifyListeners();
		}
	}

	/// Hide (deactivate) an overlay by [id].
	void hide(String id) {
		final entry = _entries[id];
		if (entry != null && entry.isActive) {
			entry.isActive = false;
			notifyListeners();
		}
	}

	/// Check if an overlay with the given [id] is registered.
	bool isRegistered(String id) => _entries.containsKey(id);

	/// Check if an overlay with the given [id] is active.
	bool isActive(String id) => _entries[id]?.isActive ?? false;

	/// Get a specific overlay entry by [id], or null if not found.
	AppOverlayEntry? getEntry(String id) => _entries[id];
}
