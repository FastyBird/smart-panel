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
			// Notification was dismissed - animate out
			_isAnimatingOut = true;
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

		return Positioned(
			left: AppSpacings.scale(
				SuggestionCardMetrics.startFor(sizeClass, landscape: !portrait),
			),
			right: AppSpacings.scale(
				2 * pagePadding + SuggestionCardMetrics.buddyClearance,
			),
			bottom: AppSpacings.scale(bar + 2 * pagePadding),
			child: SafeArea(
				top: false,
				child: Align(
					alignment: AlignmentDirectional.bottomStart,
					child: SlideTransition(
						position: _slideAnimation,
						child: Dismissible(
							key: ValueKey('toast_${_displayedSuggestion!.id}'),
							direction: DismissDirection.horizontal,
							onDismissed: (_) => _notificationService.dismissCurrent(),
							child: SuggestionCard(
								suggestion: _displayedSuggestion!,
								stacked: portrait ||
										screen.canvasWidth < SuggestionCardMetrics.rowFromWidth,
								sizeClass: sizeClass,
								onAccept: () => _notificationService.tapCurrent(),
								onDismiss: () => _notificationService.dismissCurrent(),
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
	static const double actionRadius = 8;
}

/// A proactive suggestion: its icon, title and reason, then Dismiss and the
/// suggestion's action. A warning suggestion keeps the shape with a warning
/// icon colour and outline.
class SuggestionCard extends StatelessWidget {
	final AppSuggestion suggestion;
	final VoidCallback onAccept;
	final VoidCallback onDismiss;

	/// The actions sit under the text (portrait, narrow screens) instead of
	/// beside it. Beside it only while they leave the suggestion
	/// [SuggestionCardMetrics.minTextBeside], so large system text stacks
	/// them instead of overflowing the card or squeezing the suggestion.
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

	/// Whether Dismiss and the action, at their own widths with the system
	/// text size, leave the suggestion [SuggestionCardMetrics.minTextBeside]
	/// of the card's [innerWidth].
	bool _actionsFitBeside(
		BuildContext context,
		List<String> labels,
		double innerWidth,
	) {
		final style = Theme.of(context).textTheme.bodyMedium!.copyWith(
			fontSize: AppSpacings.scale(SuggestionCardMetrics.text),
			fontWeight: FontWeight.w500,
		);
		final textScaler = MediaQuery.textScalerOf(context);
		final chrome = 2 * AppSpacings.scale(SuggestionCardMetrics.actionPadding) +
				2 * AppSpacings.scale(1);

		var actions = AppSpacings.scale(SuggestionCardMetrics.actionGap) *
				(labels.length - 1);
		for (final label in labels) {
			final painter = TextPainter(
				text: TextSpan(text: label, style: style),
				textScaler: textScaler,
				textDirection: Directionality.of(context),
				maxLines: 1,
			)..layout();
			actions += painter.width + chrome;
			painter.dispose();
		}

		return actions +
						AppSpacings.scale(SuggestionCardMetrics.gap) +
						AppSpacings.scale(SuggestionCardMetrics.minTextBeside) <=
				innerWidth;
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
		final isWarning = suggestion.isWarning;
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
							if (suggestion.reason.isNotEmpty)
								Text(
									suggestion.reason,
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
			label: suggestion.actionLabel,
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
		final stackActions = stacked ||
				!_actionsFitBeside(
					context,
					[localizations.suggestion_dismiss, suggestion.actionLabel],
					cardWidth - 2 * padding - 2 * AppSpacings.scale(1),
				);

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
					child: stackActions
							? Column(
									mainAxisSize: MainAxisSize.min,
									crossAxisAlignment: CrossAxisAlignment.stretch,
									spacing: AppSpacings.scale(SuggestionCardMetrics.gap),
									children: [
										text,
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
					child: SizedBox(
						height: AppSpacings.scale(SuggestionCardMetrics.action),
						child: Padding(
							padding: EdgeInsets.symmetric(
								horizontal: AppSpacings.scale(SuggestionCardMetrics.actionPadding),
							),
							child: Center(
								widthFactor: 1,
								child: Text(
									label,
									maxLines: 1,
									overflow: TextOverflow.ellipsis,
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
