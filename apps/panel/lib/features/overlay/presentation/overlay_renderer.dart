import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';

/// The layers above the navigator must not inherit its muted ticker mode.
class PanelLayers extends StatelessWidget {
	const PanelLayers({super.key, required this.child});

	final Widget child;

	@override
	Widget build(BuildContext context) => Stack(
		children: [
			Selector<OverlayManager, bool>(
				selector: (_, manager) => manager.canRunVisuals(),
				builder: (context, _, child) => PanelLayer(
					manager: context.read<OverlayManager>(),
					child: child!,
				),
				child: child,
			),
			const OverlayRenderer(),
		],
	);
}

/// Renders active overlays from the [OverlayManager] as a Stack layer.
///
/// Place this widget as a child in the main app Stack. It listens to
/// the [OverlayManager] and renders all active overlays sorted by priority,
/// with appropriate positioning based on their [OverlayDisplayType].
///
/// For each entry, if [AppOverlayEntry.customBuilder] is set it is rendered
/// directly. Otherwise the one overlay layout ([OverlayCardLayout],
/// [OverlayBannerLayout]) draws it:
/// - **banner** — a bar across the top that slides in; the page stays usable
/// - **overlay** — the scrim and a centred card; a closable card hides on a
///   tap on the scrim, and taps on the card itself never close it
/// - **fullScreen** — the page background and the same column without a card
class OverlayRenderer extends StatelessWidget {
	const OverlayRenderer({super.key});

	@override
	Widget build(BuildContext context) {
		return Consumer<OverlayManager>(
			builder: (context, manager, _) {
				final active = manager.activeEntries;

				if (active.isEmpty) {
					return const SizedBox.shrink();
				}

				final children = <Widget>[];

				for (final entry in active) {
					final banner = entry.displayType == OverlayDisplayType.banner;
					if (banner && manager.isDark) continue;
					children.add(
						Positioned(
							key: ValueKey(entry.id),
							top: 0,
							left: 0,
							right: 0,
							bottom: banner ? null : 0,
							child: PanelLayer(
								manager: manager,
								overlayId: entry.id,
								child: Builder(
									builder: (context) => _buildEntry(context, entry, manager),
								),
							),
						),
					);
				}

				return Stack(children: children);
			},
		);
	}

	Widget _buildEntry(
		BuildContext context,
		AppOverlayEntry entry,
		OverlayManager manager,
	) {
		// Escape hatch: custom builder bypasses the standard layout. A closable
		// custom entry (the screen saver, the lock screen) hides on any tap.
		if (entry.customBuilder != null) {
			final custom = entry.customBuilder!(context);

			if (!entry.closable || entry.displayType == OverlayDisplayType.banner) {
				return custom;
			}

			return GestureDetector(
				onTap: () => manager.hide(entry.id),
				behavior: HitTestBehavior.opaque,
				child: custom,
			);
		}

		final localizations = AppLocalizations.of(context)!;

		return switch (entry.displayType) {
			OverlayDisplayType.banner => _SlideInBanner(
				child: OverlayBannerLayout(
					title: entry.title?.call(localizations) ?? '',
					icon: entry.icon,
					scheme: entry.colorScheme,
					showProgress: entry.showProgress,
					actions: entry.actions,
				),
			),
			OverlayDisplayType.overlay => _CardOverlay(
				entry: entry,
				onDismiss: entry.closable ? () => manager.hide(entry.id) : null,
			),
			OverlayDisplayType.fullScreen => _FullScreenOverlay(
				entry: entry,
				onDismiss: entry.closable ? () => manager.hide(entry.id) : null,
			),
		};
	}
}

OverlayCardLayout _layoutFor(
	BuildContext context,
	AppOverlayEntry entry, {
	required bool fullScreen,
}) {
	final localizations = AppLocalizations.of(context)!;

	return OverlayCardLayout(
		title: entry.title?.call(localizations) ?? '',
		message: entry.message?.call(localizations),
		icon: entry.icon,
		scheme: entry.colorScheme,
		showProgress: entry.showProgress,
		rows: entry.rows,
		rowTotal: entry.rowTotal,
		media: entry.media,
		content: entry.content,
		actions: entry.actions,
		fullScreen: fullScreen,
		alert: entry.alert,
	);
}

/// The scrim and the card. The scrim takes every tap so the page under it
/// cannot be used; it closes a closable card. The card is a safe area.
class _CardOverlay extends StatelessWidget {
	const _CardOverlay({required this.entry, required this.onDismiss});

	final AppOverlayEntry entry;
	final VoidCallback? onDismiss;

	@override
	Widget build(BuildContext context) {
		return Material(
			type: MaterialType.transparency,
			child: Stack(
				fit: StackFit.expand,
				children: [
					GestureDetector(
						onTap: onDismiss,
						behavior: HitTestBehavior.opaque,
						child: const ColoredBox(color: AppScrim.color),
					),
					// Only the card hits: the space around it falls through to the
					// scrim.
					_layoutFor(context, entry, fullScreen: false),
				],
			),
		);
	}
}

class _FullScreenOverlay extends StatelessWidget {
	const _FullScreenOverlay({required this.entry, required this.onDismiss});

	final AppOverlayEntry entry;
	final VoidCallback? onDismiss;

	@override
	Widget build(BuildContext context) {
		return Material(
			type: MaterialType.transparency,
			child: GestureDetector(
				onTap: onDismiss,
				behavior: HitTestBehavior.opaque,
				child: _layoutFor(context, entry, fullScreen: true),
			),
		);
	}
}

class _SlideInBanner extends StatefulWidget {
	const _SlideInBanner({required this.child});

	final Widget child;

	@override
	State<_SlideInBanner> createState() => _SlideInBannerState();
}

/// Slides in from the top once, unless the platform asks for no
/// animations: then it is in place at once.
class _SlideInBannerState extends State<_SlideInBanner>
		with SingleTickerProviderStateMixin {
	late final AnimationController _controller = AnimationController(
		duration: const Duration(milliseconds: 300),
		vsync: this,
	);

	bool _started = false;

	@override
	void didChangeDependencies() {
		super.didChangeDependencies();

		final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;

		if (!_started) {
			_started = true;
			if (still) {
				_controller.value = 1;
			} else {
				_controller.forward();
			}
		} else if (still && _controller.isAnimating) {
			_controller.value = 1;
		}
	}

	late final Animation<Offset> _slide = Tween<Offset>(
		begin: const Offset(0, -1),
		end: Offset.zero,
	).animate(CurvedAnimation(parent: _controller, curve: Curves.easeOut));

	@override
	void dispose() {
		_controller.dispose();
		super.dispose();
	}

	@override
	Widget build(BuildContext context) =>
			SlideTransition(position: _slide, child: widget.child);
}
