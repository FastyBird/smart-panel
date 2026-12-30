import 'package:flutter/widgets.dart';

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';

/// A function that resolves a localized string from [AppLocalizations].
typedef LocalizedString = String Function(AppLocalizations localizations);

/// Color scheme for config-driven overlays.
///
/// The scheme tints the icon circle (and fills the banner); buttons keep the
/// accent whatever the scheme (docs/display-ui-design-spec.md, canvas
/// "4 · Navigation and overlays"):
/// - [error]: the danger status (refused, offline, security alert, failed)
/// - [warning]: the warning status (reconnecting, gateway not answering)
/// - [info]: the info status (neutral notices)
/// - [success]: the ok status (done)
/// - [primary]: the accent (restart, power off)
enum OverlayColorScheme { error, warning, info, success, primary }

/// Visual style for overlay action buttons.
///
/// [filled] is the primary action on the accent fill; [outlined] is the
/// secondary action on the card surface with a `border.base` outline.
enum OverlayActionStyle { filled, outlined }

/// Describes a single action button rendered by [OverlayRenderer].
class OverlayAction {
	final LocalizedString label;

	/// Kept for callers that still pass one; the overlay layout's buttons
	/// carry a label only.
	final IconData? icon;
	final VoidCallback? onPressed;
	final OverlayActionStyle style;

	/// While true the button is busy: it shows [label] on the accent tint and
	/// takes no taps. Pass the busy label ("Trying…") as [label].
	final bool loading;

	const OverlayAction({
		required this.label,
		this.icon,
		this.onPressed,
		this.style = OverlayActionStyle.filled,
		this.loading = false,
	});
}

/// One row in an overlay card's list (security alerts, open entry points):
/// an icon in the [status] colour, a [label] and a short [detail] at the end.
class OverlayRow {
	final IconData icon;
	final LocalizedString label;
	final LocalizedString? detail;

	/// The icon's colour, for example the alert's severity.
	final AppStatus status;

	const OverlayRow({
		required this.icon,
		required this.label,
		this.detail,
		this.status = AppStatus.danger,
	});
}

/// Display type for an overlay entry.
///
/// Determines how the overlay is rendered in the UI stack:
/// - [banner]: Non-blocking top bar (e.g., reconnecting indicator)
/// - [overlay]: Semi-blocking overlay with dimmed content visible underneath
/// - [fullScreen]: Full-screen blocking overlay requiring user action
enum OverlayDisplayType {
	/// Non-blocking top banner
	banner,

	/// Semi-blocking overlay with dimmed content
	overlay,

	/// Full-screen blocking overlay
	fullScreen,
}

/// A registered overlay in the [OverlayManager].
///
/// Named [AppOverlayEntry] to avoid conflict with Flutter's built-in
/// [OverlayEntry] class from the widgets library.
///
/// Each module/provider registers one entry per logical overlay. When
/// the overlay is shown, the provider updates [displayType] and other
/// properties to reflect the current state. For example, the connection
/// provider registers a single `'connection'` entry and escalates its
/// [displayType] from [banner] -> [overlay] -> [fullScreen] over time.
///
/// ## Config-driven rendering
///
/// Providers supply **configuration** (icon, title, message, actions) and
/// the [OverlayRenderer] handles all visual rendering through standard
/// layout templates for each [OverlayDisplayType].
///
/// For cases that need full control over rendering, set [customBuilder]
/// which bypasses the standard layout entirely.
class AppOverlayEntry {
	/// Unique identifier for this overlay registration.
	final String id;

	/// How this overlay is currently rendered.
	OverlayDisplayType displayType;

	/// Priority for z-ordering. Higher values render on top.
	///
	/// Recommended ranges:
	/// - 0-99: Low priority (informational)
	/// - 100-199: Module overlays (security, etc.)
	/// - 200-299: Core overlays (connection, etc.)
	/// - 300+: Critical system overlays
	final int priority;

	/// Whether this overlay is currently active/visible.
	bool isActive;

	/// A black inactivity lock. A banner alone must not light it up.
	bool dark;

	/// Allow visible, passive content such as the clock to keep time on focus loss.
	final bool runWhileInactive;

	/// Whether the user can dismiss this overlay.
	bool closable;

	/// An alert overlay (a security alert): the room accent never colours
	/// it, so its primary action takes the [colorScheme]'s fill.
	final bool alert;

	// -- Config fields (standard layout) --

	/// Standard icon shown in a circular container.
	IconData? icon;

	/// Theme-mapped color for icon background and banner color.
	OverlayColorScheme colorScheme;

	/// Whether to show a progress spinner (ring around icon or inline spinner).
	bool showProgress;

	/// Title text, resolved with [AppLocalizations] from [BuildContext].
	LocalizedString? title;

	/// Body text, resolved with [AppLocalizations] from [BuildContext].
	LocalizedString? message;

	/// A picture between the head and the message, such as what a camera sees.
	/// The layout gives it its size.
	Widget? media;

	/// Custom widget shown under the message.
	Widget? content;

	/// Rows listed under the message. The card shows as many as its class
	/// allows (two on Compact, or one with [media]; three on Regular and up)
	/// and then "+N more".
	List<OverlayRow> rows;

	/// How many rows there are in all, when [rows] holds only the first few.
	/// Null means [rows] is the whole list.
	int? rowTotal;

	/// Zero to two action buttons under the message, rows or content.
	List<OverlayAction> actions;

	// -- Escape hatch --

	/// When set, the standard layout is bypassed and this builder is
	/// rendered directly. Used for lock screen, screen saver, recovery toast.
	WidgetBuilder? customBuilder;

	AppOverlayEntry({
		required this.id,
		required this.displayType,
		required this.priority,
		this.isActive = false,
		this.dark = false,
		this.runWhileInactive = false,
		this.closable = false,
		this.alert = false,
		this.icon,
		this.colorScheme = OverlayColorScheme.primary,
		this.showProgress = false,
		this.title,
		this.message,
		this.media,
		this.content,
		this.rows = const [],
		this.rowTotal,
		this.actions = const [],
		this.customBuilder,
	});
}
