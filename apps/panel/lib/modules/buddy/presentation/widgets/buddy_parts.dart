import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';

/// Buddy's sizes in design px, by size class (canvas "14 · Buddy, idle,
/// signage").
class BuddyMetrics {
	const BuddyMetrics._({
		required this.padding,
		required this.gap,
		required this.input,
		required this.message,
		required this.title,
		required this.micIcon,
		required this.voiceGap,
	});

	static const compact = BuddyMetrics._(
		padding: 6,
		gap: 4,
		input: 36,
		message: 12,
		title: 14,
		micIcon: 26,
		voiceGap: 6,
	);

	static const regular = BuddyMetrics._(
		padding: 8,
		gap: 8,
		input: 44,
		message: 12,
		title: 16,
		micIcon: 34,
		voiceGap: 16,
	);

	static const expanded = BuddyMetrics._(
		padding: 12,
		gap: 8,
		input: 52,
		message: 14,
		title: 22,
		micIcon: 48,
		voiceGap: 16,
	);

	static BuddyMetrics of(ScreenSizeClass sizeClass) => switch (sizeClass) {
		ScreenSizeClass.compact => compact,
		ScreenSizeClass.regular => regular,
		ScreenSizeClass.expanded => expanded,
	};

	/// Page padding.
	final double padding;

	/// Between the header, the thread, the input row and the messages.
	final double gap;

	/// The input row's height, and the mic and send buttons' side.
	final double input;

	/// Message text.
	final double message;

	/// The empty invitation and the voice screen's title.
	final double title;

	/// The microphone icon on the voice screen.
	final double micIcon;

	/// Between the parts of the voice screen.
	final double voiceGap;

	/// The microphone on the voice screen; smaller on the square.
	static double micFor(ScreenSizeClass sizeClass, {required bool square}) {
		if (square) return 88;

		return switch (sizeClass) {
			ScreenSizeClass.compact => 104,
			ScreenSizeClass.regular => 144,
			ScreenSizeClass.expanded => 200,
		};
	}

	static double micIconFor(ScreenSizeClass sizeClass, {required bool square}) =>
		square ? 22 : of(sizeClass).micIcon;

	/// The widest a message gets, as a share of the thread.
	static const double messageShare = 0.82;

	/// Bubble corners: the corner nearest the sender is the small one.
	static const double bubbleRadius = 12;
	static const double bubbleTail = 4;

	/// Buttons in the thread and on the voice screen.
	static const double button = 36;
	static const double buttonRadius = 8;
	static const double buttonPadding = 12;
	static const double buttonText = 12;

	/// The least width of the voice screen's Cancel.
	static const double cancelMinWidth = 120;

	/// The round Buddy button on the deck.
	static const double fab = 48;
	static const double fabIcon = 22;

	/// The wake-word pill.
	static const double pill = 28;
	static const double pillIcon = 14;
	static const double pillText = 12;
}

/// Buddy's mark in the chat header: the spark on the accent tint, round.
class BuddyMark extends StatelessWidget {
	final double size;
	final double iconSize;

	const BuddyMark({super.key, required this.size, required this.iconSize});

	@override
	Widget build(BuildContext context) {
		final accent = Theme.of(context).accent;

		return Container(
			width: AppSpacings.scale(size),
			height: AppSpacings.scale(size),
			decoration: BoxDecoration(color: accent.soft, shape: BoxShape.circle),
			child: Icon(
				MdiIcons.creation,
				size: AppSpacings.scale(iconSize),
				color: accent.text,
			),
		);
	}
}

/// An outlined button in the thread or on the voice screen. [danger] takes the
/// danger colour for its outline and label (Retry under a failure).
class BuddyOutlineButton extends StatelessWidget {
	final String label;
	final VoidCallback? onPressed;
	final bool danger;
	final double height;
	final double minWidth;

	const BuddyOutlineButton({
		super.key,
		required this.label,
		required this.onPressed,
		this.danger = false,
		this.height = BuddyMetrics.button,
		this.minWidth = 0,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final danger = this.danger ? theme.status(AppStatus.danger) : null;
		final foreground = danger?.text ?? neutrals.textPrimary;

		return Semantics(
			button: true,
			enabled: onPressed != null,
			child: GestureDetector(
				behavior: HitTestBehavior.opaque,
				onTap: onPressed,
				child: Container(
					constraints: BoxConstraints(
						minHeight: AppSpacings.scale(height),
						minWidth: AppSpacings.scale(minWidth),
					),
					padding: EdgeInsets.symmetric(
						horizontal: AppSpacings.scale(BuddyMetrics.buttonPadding),
					),
					decoration: BoxDecoration(
						color: danger == null ? neutrals.surfaceCard : null,
						borderRadius: BorderRadius.circular(
							AppSpacings.scale(BuddyMetrics.buttonRadius),
						),
						border: Border.all(color: danger?.text ?? neutrals.borderBase),
					),
					child: Center(
						widthFactor: 1,
						child: Text(
							label,
							textAlign: TextAlign.center,
							style: TextStyle(
								fontSize: AppSpacings.scale(BuddyMetrics.buttonText),
								fontWeight: FontWeight.w500,
								color: foreground,
							),
						),
					),
				),
			),
		);
	}
}

/// The round Buddy button on the deck, in the accent. It is not shown while
/// the Buddy module is turned off.
class BuddyButton extends StatelessWidget {
	final VoidCallback onTap;

	const BuddyButton({super.key, required this.onTap});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final accent = theme.accent;

		return Consumer<BuddyService>(
			builder: (context, buddyService, _) {
				if (!buddyService.isModuleEnabled) {
					return const SizedBox.shrink();
				}

				return Semantics(
					button: true,
					label: AppLocalizations.of(context)!.buddy_open,
					excludeSemantics: true,
					onTap: onTap,
					child: GestureDetector(
						onTap: onTap,
						child: Container(
							width: AppSpacings.scale(BuddyMetrics.fab),
							height: AppSpacings.scale(BuddyMetrics.fab),
							decoration: BoxDecoration(
								color: accent.fill,
								shape: BoxShape.circle,
								boxShadow: AppRaisedShadow.of(theme.brightness, blur: 14),
							),
							child: Icon(
								MdiIcons.creation,
								color: accent.onFill,
								size: AppSpacings.scale(BuddyMetrics.fabIcon),
							),
						),
					),
				);
			},
		);
	}
}

/// "0:07" for a countdown.
String buddyClock(Duration duration) {
	final seconds = duration.isNegative ? 0 : duration.inSeconds;

	return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
}
