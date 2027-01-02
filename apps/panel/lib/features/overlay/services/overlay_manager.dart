import 'package:collection/collection.dart';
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
		// Stable for equal priorities: the last registered entry paints last.
		return _entries.values.sortedBy<num>((entry) => entry.priority);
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

	AppLifecycleState? _state;
	AppLifecycleListener? _lifecycle;

	/// Start before registering the overlay providers. Even the first camera
	/// lookup must wait if the panel starts while the app is inactive.
	void observeLifecycle() {
		_lifecycle ??= AppLifecycleListener(onStateChange: _onStateChange);
		_onStateChange(WidgetsBinding.instance.lifecycleState);
	}

	void _onStateChange(AppLifecycleState? state) {
		if (_state == state) return;
		_state = state;
		// Also notify ordinary timers: a paused app may receive no more frames.
		notifyListeners();
	}

	@override
	void dispose() {
		_lifecycle?.dispose();
		super.dispose();
	}

	/// A modal scrim still paints the layer below, but takes all its input.
	/// A banner leaves the layer below live. Use the same order as the Stack.
	AppOverlayEntry? get _topBlocking {
		AppOverlayEntry? top;
		for (final entry in _entries.values) {
			if (!entry.isActive || entry.displayType == OverlayDisplayType.banner) continue;
			if (top == null || entry.priority >= top.priority) top = entry;
		}
		return top;
	}

	bool get isDark => _topBlocking?.dark ?? false;

	/// Whether a blocking layer lies over [id], or over the page for null.
	bool isCovered([String? id]) {
		final top = _topBlocking;
		if (top == null) return false;
		final own = _entries[id];
		if (own == null || own.priority < top.priority) return true;
		if (own.priority > top.priority || own == top) return false;
		// Tied priorities follow registration order, including banners.
		return _entries.keys.skipWhile((key) => key != id).contains(top.id);
	}

	bool canRunVisuals([String? id]) {
		final visible = _state == null ||
			_state == AppLifecycleState.resumed ||
			(_state == AppLifecycleState.inactive && _entries[id]?.runWhileInactive == true);
		return visible && !isDark && (id == null || isActive(id)) && !isCovered(id);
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
		bool? dark,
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
		if (dark != null && entry.dark != dark) {
			entry.dark = dark;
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
