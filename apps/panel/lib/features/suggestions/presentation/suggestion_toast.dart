import 'package:flutter/material.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/features/suggestions/types/suggestion.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_nav_tab.dart';

/// Toast notification widget for proactive suggestions.
///
/// Slides in at the bottom of the deck, beside the Buddy button, when a new
/// suggestion arrives (canvas "Buddy, voice and floating layers"). It keeps
/// the four ways out (docs/display-app-design-spec.md §6.6):
/// - Horizontal swipe to dismiss (sends feedback via provider)
/// - Dismiss
/// - The suggestion's action, which accepts it
/// - The notification service's 30 s timeout
///
/// A warning suggestion (conflicts and anomalies) keeps the shape with a
/// warning icon and outline.
class SuggestionToast extends StatefulWidget {
	const SuggestionToast({super.key});

	@override
	State<SuggestionToast> createState() => _SuggestionToastState();
}

class _SuggestionToastState extends State<SuggestionToast>
		with SingleTickerProviderStateMixin {
	late final AnimationController _slideController;
	late final Animation<Offset> _slideAnimation;
	late final SuggestionNotificationService _notificationService;

	AppSuggestion? _displayedSuggestion;
	bool _isAnimatingOut = false;

	@override
	void initState() {
		super.initState();

		_slideController = AnimationController(
			vsync: this,
			duration: const Duration(milliseconds: 300),
		);
		_slideAnimation = Tween<Offset>(
			begin: const Offset(0, 1.5),
			end: Offset.zero,
		).animate(CurvedAnimation(
			parent: _slideController,
			curve: Curves.easeOut,
		));

		_notificationService = locator<SuggestionNotificationService>();
		_notificationService.addListener(_onNotificationChanged);

		// If there's already a notification when this widget mounts, show it
		if (_notificationService.hasNotification) {
			_displayedSuggestion = _notificationService.current;
			_slideController.forward(from: 0);
		}
	}

	@override
	void dispose() {
		_notificationService.removeListener(_onNotificationChanged);
		_slideController.dispose();
		super.dispose();
	}

	void _onNotificationChanged() {
		if (!mounted) return;

		final current = _notificationService.current;

		if (current != null && _displayedSuggestion?.id != current.id) {
			// New notification to show
			if (_isAnimatingOut) {
				// Wait for exit animation to finish before showing new one
				return;
			}
			setState(() {
				_displayedSuggestion = current;
			});
			_slideController.forward(from: 0);
		} else if (current == null && _displayedSuggestion != null && !_isAnimatingOut) {
			// Notification was dismissed - animate out. Rebuilt, so the
			// leaving card's IgnorePointer lets taps through to the deck.
			setState(() => _isAnimatingOut = true);
			_slideController.reverse().then((_) {
				if (mounted) {
					setState(() {
						_displayedSuggestion = null;
						_isAnimatingOut = false;
					});
					// Check if a new notification arrived while animating out
					if (_notificationService.hasNotification) {
						_onNotificationChanged();
					}
				}
			});
		}
	}

	/// Whether the card that rendered [renderedId] may still act: it is the
	/// card on screen, not leaving, and its suggestion is the service's
	/// current one. The service can advance to a queued suggestion before
	/// the old card rebuilds, so the id the card rendered is what counts.
	bool _canAct(String renderedId) =>
			!_isAnimatingOut &&
			_displayedSuggestion?.id == renderedId &&
			_notificationService.current?.id == renderedId;

	/// Runs [action] on the current suggestion only while [_canAct].
	void _act(String renderedId, VoidCallback action) {
		if (_canAct(renderedId)) action();
	}

	/// The swipe already took the card off screen, and a dismissed
	/// [Dismissible] must leave the tree before any rebuild, so it goes now
	/// with no slide out. A swipe that completes after the toast moved on to
	/// another suggestion leaves that one shown: its new key already takes
	/// the swiped card out of the tree.
	void _onSwiped(String renderedId) {
		final act = _canAct(renderedId);

		if (_displayedSuggestion?.id == renderedId) {
			setState(() => _displayedSuggestion = null);
		}

		if (act) _notificationService.dismissCurrent();
	}

	@override
	Widget build(BuildContext context) {
		if (_displayedSuggestion == null) {
			return const SizedBox.shrink();
		}

		final screen = locator<ScreenService>();

		// Rebuilt on the screen's metrics, so a toast that stays up across a
		// resize or rotation moves with the bar or dock.
		return ListenableBuilder(
			listenable: screen,
			builder: (context, _) => _buildPositioned(context, screen),
		);
	}

	Widget _buildPositioned(BuildContext context, ScreenService screen) {
		final sizeClass = screen.sizeClass;
		final portrait = MediaQuery.orientationOf(context) == Orientation.portrait;
		final pagePadding = SuggestionCardMetrics.pagePaddingFor(sizeClass);
		final bar = portrait
				? DeckNavMetrics.barHeightFor(sizeClass, square: screen.isSquare)
				: 0.0;
		final renderedId = _displayedSuggestion!.id;

		// Bounded on top too, so a card taller than the room above the bar
		// (large text on a small square) scrolls instead of leaving the
		// screen.
		return Positioned(
			left: AppSpacings.scale(
				SuggestionCardMetrics.startFor(sizeClass, landscape: !portrait),
			),
			right: AppSpacings.scale(
				2 * pagePadding + SuggestionCardMetrics.buddyClearance,
			),
			top: AppSpacings.scale(2 * pagePadding),
			bottom: AppSpacings.scale(bar + 2 * pagePadding),
			child: SafeArea(
				child: Align(
					alignment: AlignmentDirectional.bottomStart,
					child: SlideTransition(
						position: _slideAnimation,
						// A card on its way out takes no input: the service may
						// already show the next suggestion, which its buttons
						// would accept or dismiss instead.
						child: IgnorePointer(
							ignoring: _isAnimatingOut,
							child: Dismissible(
								key: ValueKey('toast_$renderedId'),
								direction: DismissDirection.horizontal,
								onDismissed: (_) => _onSwiped(renderedId),
								child: SuggestionCard(
									suggestion: _displayedSuggestion!,
									stacked: portrait ||
											screen.canvasWidth < SuggestionCardMetrics.rowFromWidth,
									sizeClass: sizeClass,
									onAccept: () => _act(renderedId, _notificationService.tapCurrent),
									onDismiss: () =>
											_act(renderedId, _notificationService.dismissCurrent),
								),
							),
						),
					),
				),
			),
		);
	}
}

/// The suggestion card's sizes, in design px (canvas "Buddy, voice and
/// floating layers": the suggestion beside the Buddy button).
class SuggestionCardMetrics {
	SuggestionCardMetrics._();

	static double pagePaddingFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
		ScreenSizeClass.compact => 6,
		ScreenSizeClass.regular => 8,
		ScreenSizeClass.expanded => 12,
	};

	static double paddingFor(ScreenSizeClass sizeClass) =>
			sizeClass == ScreenSizeClass.compact ? 8 : 12;

	/// Where the card starts: twice the page padding from the page's edge.
	/// In landscape the page starts after the deck's dock (its inset and
	/// width), so the card does not cover the dock's lower controls.
	static double startFor(
		ScreenSizeClass sizeClass, {
		required bool landscape,
	}) {
		final page = 2 * pagePaddingFor(sizeClass);
		if (!landscape) return page;

		return DeckNavMetrics.dockInsetFor(sizeClass) +
				DeckNavMetrics.dockWidthFor(sizeClass) +
				page;
	}

	/// Room kept on the end for the Buddy button (48) and a gap.
	static const double buddyClearance = 48 + 8;
	static const double maxWidth = 420;

	/// From this canvas width in landscape the actions sit beside the text.
	static const double rowFromWidth = 520;

	/// The least the icon and text keep beside the actions; less stacks them.
	static const double minTextBeside = 140;
	static const double radius = 12;
	static const double gap = 8;
	static const double icon = 16;
	static const double text = 12;
	static const double action = 36;
	static const double actionGap = 6;
	static const double actionPadding = 12;
	static const double actionPaddingVertical = 4;
	static const double actionRadius = 8;
}

/// A proactive suggestion: its icon, title and reason, then Dismiss and the
/// suggestion's action. A warning suggestion keeps the shape with a warning
/// icon colour and outline. One that could not be applied is shown as a
/// warning, says so in place of its reason, and its action tries again.
class SuggestionCard extends StatelessWidget {
	final AppSuggestion suggestion;
	final VoidCallback onAccept;
	final VoidCallback onDismiss;

	/// The actions sit under the text (portrait, narrow screens) instead of
	/// beside it. Beside it only while they leave the suggestion
	/// [SuggestionCardMetrics.minTextBeside], so large system text stacks
	/// them instead of overflowing the card or squeezing the suggestion.
	/// Stacked, they share a row only while each label fits half of it.
	final bool stacked;
	final ScreenSizeClass? sizeClass;

	const SuggestionCard({
		super.key,
		required this.suggestion,
		required this.onAccept,
		required this.onDismiss,
		this.stacked = true,
		this.sizeClass,
	});

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: (context, resolvedClass) => LayoutBuilder(
			builder: (context, constraints) => _build(
				context,
				resolvedClass,
				constraints.maxWidth,
			),
		),
	);

	/// The width each button takes for its [labels] on one line, with the
	/// system text size.
	List<double> _buttonWidths(BuildContext context, List<String> labels) {
		final style = Theme.of(context).textTheme.bodyMedium!.copyWith(
			fontSize: AppSpacings.scale(SuggestionCardMetrics.text),
			fontWeight: FontWeight.w500,
		);
		final textScaler = MediaQuery.textScalerOf(context);
		final chrome = 2 * AppSpacings.scale(SuggestionCardMetrics.actionPadding) +
				2 * AppSpacings.scale(1);

		return [
			for (final label in labels)
				() {
					final painter = TextPainter(
						text: TextSpan(text: label, style: style),
						textScaler: textScaler,
						textDirection: Directionality.of(context),
						maxLines: 1,
					)..layout();
					final width = painter.width + chrome;
					painter.dispose();

					return width;
				}(),
		];
	}

	Widget _build(
		BuildContext context,
		ScreenSizeClass resolvedClass,
		double availableWidth,
	) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;
		final warning = theme.status(AppStatus.warning);
		final localizations = AppLocalizations.of(context)!;
		final failed = suggestion.applyFailed;
		final isWarning = suggestion.isWarning || failed;
		final reason = failed
				? localizations.suggestion_apply_failed
				: suggestion.reason;
		final actionLabel = failed
				? localizations.suggestion_try_again
				: suggestion.actionLabel;
		final textSize = AppSpacings.scale(SuggestionCardMetrics.text);

		final text = Row(
			crossAxisAlignment: CrossAxisAlignment.start,
			spacing: AppSpacings.scale(SuggestionCardMetrics.gap),
			children: [
				Icon(
					suggestion.icon,
					size: AppSpacings.scale(SuggestionCardMetrics.icon),
					color: isWarning ? warning.text : accent.text,
				),
				Flexible(
					child: Column(
						crossAxisAlignment: CrossAxisAlignment.start,
						mainAxisSize: MainAxisSize.min,
						children: [
							Text(
								suggestion.title,
								maxLines: 2,
								overflow: TextOverflow.ellipsis,
								style: TextStyle(
									color: neutrals.textPrimary,
									fontSize: textSize,
									fontWeight: FontWeight.w500,
									height: 1.35,
								),
							),
							if (reason.isNotEmpty)
								Text(
									reason,
									maxLines: 2,
									overflow: TextOverflow.ellipsis,
									style: TextStyle(
										color: neutrals.textSecondary,
										fontSize: textSize,
										height: 1.35,
									),
								),
						],
					),
				),
			],
		);

		final dismiss = _SuggestionButton(
			label: localizations.suggestion_dismiss,
			onTap: onDismiss,
		);
		final accept = _SuggestionButton(
			label: actionLabel,
			onTap: onAccept,
			primary: true,
		);
		final actionGap = AppSpacings.scale(SuggestionCardMetrics.actionGap);
		final padding = AppSpacings.scale(
			SuggestionCardMetrics.paddingFor(resolvedClass),
		);
		final cardWidth = availableWidth.isFinite
				? availableWidth.clamp(
						0.0,
						AppSpacings.scale(SuggestionCardMetrics.maxWidth),
					)
				: AppSpacings.scale(SuggestionCardMetrics.maxWidth);
		final innerWidth = cardWidth - 2 * padding - 2 * AppSpacings.scale(1);
		final buttonWidths = _buttonWidths(
			context,
			[localizations.suggestion_dismiss, actionLabel],
		);
		final actionsWidth =
				buttonWidths.fold(0.0, (sum, width) => sum + width) + actionGap;

		// Beside the text only while the suggestion keeps minTextBeside.
		final stackActions = stacked ||
				actionsWidth +
								AppSpacings.scale(SuggestionCardMetrics.gap) +
								AppSpacings.scale(SuggestionCardMetrics.minTextBeside) >
						innerWidth;

		// Stacked, the two share a row only while each label fits its half;
		// otherwise each takes the full width, so no label is cut.
		final actionsInColumn = stackActions &&
				buttonWidths.any((width) => width > (innerWidth - actionGap) / 2);

		// The card brings its own Material so its text takes the theme's
		// style wherever it is placed, not only under a Scaffold.
		return Semantics(
			container: true,
			child: Material(
				type: MaterialType.transparency,
				child: Container(
					constraints: BoxConstraints(
						maxWidth: AppSpacings.scale(SuggestionCardMetrics.maxWidth),
					),
					padding: EdgeInsets.all(padding),
					decoration: BoxDecoration(
						color: neutrals.surfaceRaised,
						borderRadius: BorderRadius.circular(
							AppSpacings.scale(SuggestionCardMetrics.radius),
						),
						border: Border.all(
							color: isWarning ? warning.border : neutrals.borderLight,
							width: AppSpacings.scale(1),
						),
						boxShadow: AppRaisedShadow.of(theme.brightness),
					),
					// Scrolls when the room it is given is shorter than the card
					// (large text on a small square), so nothing is cut.
					child: SingleChildScrollView(
						child: stackActions
								? Column(
										mainAxisSize: MainAxisSize.min,
										crossAxisAlignment: CrossAxisAlignment.stretch,
										spacing: AppSpacings.scale(SuggestionCardMetrics.gap),
										children: [
											text,
											if (actionsInColumn)
												Column(
													mainAxisSize: MainAxisSize.min,
													crossAxisAlignment: CrossAxisAlignment.stretch,
													spacing: actionGap,
													children: [dismiss, accept],
												)
											else
												Row(
													spacing: actionGap,
													children: [
														Expanded(child: dismiss),
														Expanded(child: accept),
													],
												),
										],
									)
								: Row(
										mainAxisSize: MainAxisSize.min,
										spacing: AppSpacings.scale(SuggestionCardMetrics.gap),
										children: [
											Flexible(child: text),
											Row(
												mainAxisSize: MainAxisSize.min,
												spacing: actionGap,
												children: [dismiss, accept],
											),
										],
									),
					),
				),
			),
		);
	}
}

/// Dismiss (`surface.card` with a `border.base` outline) or the suggestion's
/// action (white on the accent fill).
class _SuggestionButton extends StatelessWidget {
	final String label;
	final VoidCallback onTap;
	final bool primary;

	const _SuggestionButton({
		required this.label,
		required this.onTap,
		this.primary = false,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;
		final (background, outline, foreground) = primary
				? (accent.fill, accent.fill, accent.onFill)
				: (neutrals.surfaceCard, neutrals.borderBase, neutrals.textPrimary);
		final radius = BorderRadius.circular(
			AppSpacings.scale(SuggestionCardMetrics.actionRadius),
		);

		return Semantics(
			button: true,
			child: Material(
				color: background,
				shape: RoundedRectangleBorder(
					borderRadius: radius,
					side: BorderSide(color: outline, width: AppSpacings.scale(1)),
				),
				clipBehavior: Clip.antiAlias,
				child: InkWell(
					onTap: onTap,
					borderRadius: radius,
					// At least the design height; it grows with large system
					// text, and a label too long for the width wraps.
					child: ConstrainedBox(
						constraints: BoxConstraints(
							minHeight: AppSpacings.scale(SuggestionCardMetrics.action),
						),
						child: Padding(
							padding: EdgeInsets.symmetric(
								horizontal: AppSpacings.scale(SuggestionCardMetrics.actionPadding),
								vertical: AppSpacings.scale(SuggestionCardMetrics.actionPaddingVertical),
							),
							child: Center(
								widthFactor: 1,
								heightFactor: 1,
								child: Text(
									label,
									textAlign: TextAlign.center,
									style: TextStyle(
										color: foreground,
										fontSize: AppSpacings.scale(SuggestionCardMetrics.text),
										fontWeight: FontWeight.w500,
									),
								),
							),
						),
					),
				),
			),
		);
	}
}
