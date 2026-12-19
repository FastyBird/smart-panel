import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';

/// The overlay layout's sizes per class, in design px (canvas
/// "4 · Navigation and overlays": one template for banner, card and full
/// screen; docs/display-ui-design-spec.md §4, "Overlay card").
class OverlayMetrics {
	OverlayMetrics._();

	static double _pick(
		ScreenSizeClass sizeClass,
		double compact,
		double regular,
		double expanded,
	) =>
			switch (sizeClass) {
				ScreenSizeClass.compact => compact,
				ScreenSizeClass.regular => regular,
				ScreenSizeClass.expanded => expanded,
			};

	/// The page padding. The card keeps two of them from each screen edge.
	static double pagePaddingFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 6, 8, 12);

	static double bannerHeightFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 28, 32, 40);

	static double paddingFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 10, 16, 24);

	/// Space between the head, the message, the rows and the actions.
	static double gapFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 6, 10, 14);

	static double iconCircleFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 28, 40, 56);

	static double iconFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 16, 20, 28);

	static double titleFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 14, 16, 20);

	/// The message and the banner's label.
	static double textFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 12, 12, 14);

	static double actionFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 36, 44, 48);

	static double actionTextFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 12, 12, 14);

	/// The card's width when the screen has room for it.
	static double cardWidthFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 228, 320, 420);

	/// The full screen's column width when the screen has room for it.
	static double fullWidthFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 340, 340, 460);

	static double rowFor(ScreenSizeClass sizeClass) =>
			_pick(sizeClass, 28, 36, 36);

	/// Rows a card lists before "+N more". A picture takes one's place on
	/// Compact.
	static int rowsFor(ScreenSizeClass sizeClass, {bool withMedia = false}) =>
			switch (sizeClass) {
				ScreenSizeClass.compact => withMedia ? 1 : 2,
				_ => 3,
			};

	static const double mediaAspect = 16 / 9;

	/// The most of a card's height its picture takes.
	static const double mediaMaxShare = 0.4;

	/// The least height of a picture; a card too short for it scrolls.
	static const double mediaMinHeight = 40;

	static const double radius = 12;
	static const double headGap = 8;
	static const double actionGap = 6;
	static const double actionPadding = 6;
	static const double actionPaddingVertical = 4;
	static const double rowPaddingVertical = 4;
	static const double controlRadius = 8;
	static const double rowGap = 4;
	static const double rowPadding = 8;
	static const double rowIcon = 14;
	static const double rowLabel = 12;
	static const double rowDetail = 10;

	/// The widest share of a row its detail takes before it ellipsizes.
	static const double rowDetailShare = 0.45;
	static const double bannerIcon = 14;
	static const double bannerGap = 6;

	/// A banner with an action grows to the touch floor.
	static const double touchFloor = 36;
}

/// The colours a scheme gives the overlay: [soft] and [text] tint the icon
/// circle, [fill] is the banner. Buttons never take them; they keep the
/// accent.
@immutable
class OverlaySchemeColors {
	const OverlaySchemeColors({
		required this.fill,
		required this.text,
		required this.soft,
	});

	final Color fill;
	final Color text;
	final Color soft;

	/// White on [fill], in both themes.
	Color get onFill => AppColors.white;

	static OverlaySchemeColors of(ThemeData theme, OverlayColorScheme scheme) {
		if (scheme == OverlayColorScheme.primary) {
			final accent = theme.accent;

			return OverlaySchemeColors(
				fill: accent.fill,
				text: accent.text,
				soft: accent.soft,
			);
		}

		final status = theme.status(switch (scheme) {
			OverlayColorScheme.error => AppStatus.danger,
			OverlayColorScheme.warning => AppStatus.warning,
			OverlayColorScheme.success => AppStatus.ok,
			OverlayColorScheme.info || OverlayColorScheme.primary => AppStatus.info,
		});

		return OverlaySchemeColors(
			fill: status.fill,
			text: status.text,
			soft: status.soft,
		);
	}
}

/// Builds with [sizeClass] when given. Otherwise with the screen's class,
/// and again whenever the screen's metrics change, so an overlay that stays
/// up across a resize or rotation takes the new class.
class OverlaySizeClassBuilder extends StatelessWidget {
	const OverlaySizeClassBuilder({
		super.key,
		required this.sizeClass,
		required this.builder,
	});

	final ScreenSizeClass? sizeClass;
	final Widget Function(BuildContext context, ScreenSizeClass sizeClass) builder;

	@override
	Widget build(BuildContext context) {
		final fixed = sizeClass;
		if (fixed != null) return builder(context, fixed);

		final screen = locator<ScreenService>();

		return ListenableBuilder(
			listenable: screen,
			builder: (context, _) => builder(context, screen.sizeClass),
		);
	}
}

double _s(double value) => AppSpacings.scale(value);

/// The card and the full screen: an icon in a tinted circle, a title, one or
/// two lines, optional rows and zero to two actions.
///
/// On Compact the card puts the icon beside the title and aligns its text to
/// the start; on Regular and up, and on every full screen, the icon sits
/// above the title and the text is centred. The card is `surface.raised`
/// with a `border.light` outline (and the light theme's soft shadow); the
/// full screen is the page background with no card.
///
/// An [alert] (a security alert) keeps the room accent off its actions: its
/// primary action takes the scheme's fill instead.
class OverlayCardLayout extends StatelessWidget {
	const OverlayCardLayout({
		super.key,
		required this.title,
		this.message,
		this.icon,
		this.scheme = OverlayColorScheme.primary,
		this.showProgress = false,
		this.rows = const [],
		this.rowTotal,
		this.media,
		this.content,
		this.actions = const [],
		this.fullScreen = false,
		this.alert = false,
		this.sizeClass,
	});

	final String title;
	final String? message;
	final IconData? icon;
	final OverlayColorScheme scheme;

	/// Turns the icon while something runs (reconnecting, restarting).
	final bool showProgress;
	final List<OverlayRow> rows;
	final int? rowTotal;

	/// A 16:9 picture between the head and the message. It is as wide as the
	/// card, or smaller so that the first row and the actions stay in view.
	final Widget? media;
	final Widget? content;
	final List<OverlayAction> actions;
	final bool fullScreen;
	final bool alert;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: _build,
	);

	Widget _build(BuildContext context, ScreenSizeClass resolvedClass) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final colors = OverlaySchemeColors.of(theme, scheme);

		final iconBeside = resolvedClass == ScreenSizeClass.compact && !fullScreen;
		final pagePadding = _s(OverlayMetrics.pagePaddingFor(resolvedClass));
		final padding = _s(OverlayMetrics.paddingFor(resolvedClass));
		final gap = _s(OverlayMetrics.gapFor(resolvedClass));
		final textAlign = iconBeside ? TextAlign.start : TextAlign.center;

		return LayoutBuilder(
			builder: (context, constraints) {
				final preferred = _s(
					fullScreen
							? OverlayMetrics.fullWidthFor(resolvedClass)
							: OverlayMetrics.cardWidthFor(resolvedClass),
				);
				// The full screen sits inside a SafeArea, which takes the
				// system insets off these constraints.
				final safeInsets = fullScreen
						? MediaQuery.paddingOf(context)
						: EdgeInsets.zero;
				final safeVertical = safeInsets.vertical;
				final available = constraints.maxWidth.isFinite
						? constraints.maxWidth - safeInsets.horizontal - 4 * pagePadding
						: preferred;
				final width = math.max(0.0, math.min(available, preferred));
				final inner = math.max(0.0, width - 2 * padding);

				final titleStyle = TextStyle(
					color: neutrals.textPrimary,
					fontSize: _s(OverlayMetrics.titleFor(resolvedClass)),
					fontWeight: FontWeight.w500,
					height: 1.2,
				);
				final titleText = Text(
					title,
					textAlign: textAlign,
					style: titleStyle,
				);
				final circle = OverlayIconCircle(
					icon: icon,
					colors: colors,
					spinning: showProgress,
					sizeClass: resolvedClass,
				);

				final Widget head = icon == null
						? titleText
						: iconBeside
						? Row(
								children: [
									circle,
									SizedBox(width: _s(OverlayMetrics.headGap)),
									Expanded(child: titleText),
								],
							)
						: Column(
								mainAxisSize: MainAxisSize.min,
								children: [
									circle,
									SizedBox(height: _s(OverlayMetrics.headGap)),
									titleText,
								],
							);

				final actionRow = OverlayActionRow(
					actions: actions,
					palette: alert ? colors : null,
					sizeClass: resolvedClass,
				);
				final media = this.media;

				final body = <Widget>[
					head,
					if (media != null) ...[
						SizedBox(height: gap),
						Center(
							child: SizedBox(
								height: _mediaHeight(
									context,
									resolvedClass,
									// The card's outline takes its width too.
									width: inner - (fullScreen ? 0 : 2 * _s(1)),
									cardHeight:
											constraints.maxHeight - safeVertical - 4 * pagePadding,
									titleStyle: titleStyle,
									iconBeside: iconBeside,
									actionRow: actionRow,
								),
								child: AspectRatio(
									aspectRatio: OverlayMetrics.mediaAspect,
									child: ClipRRect(
										borderRadius: BorderRadius.circular(
											_s(OverlayMetrics.controlRadius),
										),
										child: media,
									),
								),
							),
						),
					],
					if (message != null) ...[
						SizedBox(height: gap),
						Text(
							message!,
							textAlign: textAlign,
							style: TextStyle(
								color: neutrals.textSecondary,
								fontSize: _s(OverlayMetrics.textFor(resolvedClass)),
								height: 1.4,
							),
						),
					],
					if (rows.isNotEmpty) ...[
						SizedBox(height: gap),
						OverlayRowList(
							rows: rows,
							rowTotal: rowTotal,
							width: inner,
							withMedia: media != null,
							sizeClass: resolvedClass,
						),
					],
					if (content != null) ...[SizedBox(height: gap), content!],
				];

				final scrollable = SingleChildScrollView(
					child: Column(
						mainAxisSize: MainAxisSize.min,
						crossAxisAlignment: CrossAxisAlignment.stretch,
						children: body,
					),
				);

				// What the card has for its body and actions, inside the full
				// screen's safe area, and how much of it the actions take.
				final bounded = constraints.maxHeight.isFinite;
				final room = bounded
						? constraints.maxHeight -
								safeVertical -
								4 * pagePadding -
								2 * padding -
								gap
						: double.infinity;
				final actionCap = bounded ? _actionCap(room, resolvedClass) : 0.0;
				// A body viewport shorter than one line of the title shows
				// nothing readable. Then the body and the actions scroll
				// together instead.
				final titleLine = MediaQuery.textScalerOf(context).scale(
							_s(OverlayMetrics.titleFor(resolvedClass)),
						) *
						1.2;
				final scrollTogether =
						bounded && actions.isNotEmpty && room - actionCap < titleLine;

				final card = Container(
					width: width,
					padding: EdgeInsets.all(padding),
					decoration: fullScreen
							? null
							: BoxDecoration(
									color: neutrals.surfaceRaised,
									borderRadius: BorderRadius.circular(
										_s(OverlayMetrics.radius),
									),
									border: Border.all(
										color: neutrals.borderLight,
										width: _s(1),
									),
									boxShadow: AppRaisedShadow.of(theme.brightness),
								),
					child: scrollTogether
							? Column(
									mainAxisSize: MainAxisSize.min,
									crossAxisAlignment: CrossAxisAlignment.stretch,
									children: [
										Flexible(
											child: SingleChildScrollView(
												child: Column(
													mainAxisSize: MainAxisSize.min,
													crossAxisAlignment:
															CrossAxisAlignment.stretch,
													children: [
														...body,
														SizedBox(height: gap),
														actionRow,
													],
												),
											),
										),
									],
								)
							: Column(
									mainAxisSize: MainAxisSize.min,
									crossAxisAlignment: CrossAxisAlignment.stretch,
									children: [
										// A screen too short for the whole card scrolls its
										// body and keeps the actions in reach.
										bounded ? Flexible(child: scrollable) : scrollable,
										if (actions.isNotEmpty) ...[
											SizedBox(height: gap),
											// Stacked actions with large text can be taller
											// than the card has room for. They keep at most
											// half of it, but at least one button's height
											// when the card has it, and scroll beyond that,
											// so both they and the body stay in reach.
											if (bounded)
												ConstrainedBox(
													constraints: BoxConstraints(maxHeight: actionCap),
													child: SingleChildScrollView(child: actionRow),
												)
											else
												actionRow,
										],
									],
								),
				);

				final framed = Padding(
					padding: EdgeInsets.all(2 * pagePadding),
					child: Center(
						child: Semantics(
							container: true,
							namesRoute: true,
							label: title,
							child: card,
						),
					),
				);

				if (!fullScreen) return framed;

				return ColoredBox(
					color: neutrals.surfacePage,
					child: SafeArea(child: framed),
				);
			},
		);
	}

	/// The picture's height in a card [cardHeight] high with [width] for its
	/// content: 16:9, but at most [OverlayMetrics.mediaMaxShare] of the card,
	/// and no more than leaves the head, the first row and the actions in view.
	/// "+N more" stays in view too while the picture is not tiny for it.
	double _mediaHeight(
		BuildContext context,
		ScreenSizeClass resolvedClass, {
		required double width,
		required double cardHeight,
		required TextStyle titleStyle,
		required bool iconBeside,
		required OverlayActionRow actionRow,
	}) {
		final whole = width / OverlayMetrics.mediaAspect;
		if (!cardHeight.isFinite) return whole;

		final gap = _s(OverlayMetrics.gapFor(resolvedClass));
		final circle = _s(OverlayMetrics.iconCircleFor(resolvedClass));
		final headGap = _s(OverlayMetrics.headGap);
		final titleWidth = icon != null && iconBeside
				? width - circle - headGap
				: width;
		final title = _textHeight(context, this.title, titleStyle, titleWidth);
		final head = icon == null
				? title
				: iconBeside
				? math.max(circle, title)
				: circle + headGap + title;

		// The padding and the outline, the head, and the gap over the picture.
		var taken =
				2 * _s(OverlayMetrics.paddingFor(resolvedClass)) + 2 * _s(1) + head + gap;
		var more = 0.0;

		if (rows.isNotEmpty) {
			final label = TextStyle(fontSize: _s(OverlayMetrics.rowLabel));
			taken += gap +
					math.max(
						_s(OverlayMetrics.rowFor(resolvedClass)),
						_lineHeight(context, label) +
								2 * _s(OverlayMetrics.rowPaddingVertical),
					);

			final listed = OverlayMetrics.rowsFor(resolvedClass, withMedia: true);
			if (math.max(rowTotal ?? 0, rows.length) > listed) {
				final detail = TextStyle(fontSize: _s(OverlayMetrics.rowDetail));
				more = _s(OverlayMetrics.rowGap) + _lineHeight(context, detail);
			}
		}
		if (actions.isNotEmpty) {
			taken += gap + actionRow.heightFor(context, resolvedClass, width);
		}

		final least = _s(OverlayMetrics.mediaMinHeight);
		final left = cardHeight - taken;
		final wanted = left - more >= least ? left - more : math.max(left, least);

		return math.max(
			0,
			math.min(
				math.min(whole, cardHeight * OverlayMetrics.mediaMaxShare),
				wanted,
			),
		);
	}
}

/// The height of one line of text in [style], at the system text size.
double _lineHeight(BuildContext context, TextStyle style) =>
		_textHeight(context, ' ', style, double.infinity);

/// The height of [text] wrapped to [width].
double _textHeight(
	BuildContext context,
	String text,
	TextStyle style,
	double width,
) {
	final painter = TextPainter(
		text: TextSpan(
			text: text,
			style: DefaultTextStyle.of(context).style.merge(style),
		),
		textScaler: MediaQuery.textScalerOf(context),
		textDirection: Directionality.of(context),
	)..layout(maxWidth: math.max(0, width));
	final height = painter.height;
	painter.dispose();

	return height;
}

/// The most height stacked actions take of the [room] a card has for its
/// body and actions: half of it, but never less than one button (and the
/// touch floor) while the room allows, and never more than the room.
double _actionCap(double room, ScreenSizeClass sizeClass) {
	if (room <= 0) return 0;

	final floor = math.max(
		_s(OverlayMetrics.actionFor(sizeClass)),
		_s(OverlayMetrics.touchFloor),
	);

	return math.min(room, math.max(room / 2, floor));
}

/// The icon in its tinted circle; it turns while [spinning].
class OverlayIconCircle extends StatelessWidget {
	const OverlayIconCircle({
		super.key,
		required this.icon,
		required this.colors,
		this.spinning = false,
		this.sizeClass,
	});

	final IconData? icon;
	final OverlaySchemeColors colors;
	final bool spinning;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: _build,
	);

	Widget _build(BuildContext context, ScreenSizeClass resolvedClass) {
		final diameter = _s(OverlayMetrics.iconCircleFor(resolvedClass));

		return Container(
			width: diameter,
			height: diameter,
			decoration: BoxDecoration(color: colors.soft, shape: BoxShape.circle),
			alignment: Alignment.center,
			child: icon == null
					? null
					: OverlaySpin(
							spinning: spinning,
							child: Icon(
								icon,
								size: _s(OverlayMetrics.iconFor(resolvedClass)),
								color: colors.text,
							),
						),
		);
	}
}

/// Turns [child] once every 1.2 s while [spinning], unless the platform asks
/// for no animations.
class OverlaySpin extends StatefulWidget {
	const OverlaySpin({super.key, required this.spinning, required this.child});

	final bool spinning;
	final Widget child;

	@override
	State<OverlaySpin> createState() => _OverlaySpinState();
}

class _OverlaySpinState extends State<OverlaySpin>
		with SingleTickerProviderStateMixin {
	late final AnimationController _controller = AnimationController(
		vsync: this,
		duration: const Duration(milliseconds: 1200),
	);

	@override
	void didChangeDependencies() {
		super.didChangeDependencies();
		_sync();
	}

	@override
	void didUpdateWidget(OverlaySpin oldWidget) {
		super.didUpdateWidget(oldWidget);
		_sync();
	}

	void _sync() {
		final animate = widget.spinning &&
				!(MediaQuery.maybeDisableAnimationsOf(context) ?? false);

		if (animate && !_controller.isAnimating) {
			_controller.repeat();
		} else if (!animate && _controller.isAnimating) {
			_controller
				..stop()
				..value = 0;
		}
	}

	@override
	void dispose() {
		_controller.dispose();
		super.dispose();
	}

	@override
	Widget build(BuildContext context) =>
			RotationTransition(turns: _controller, child: widget.child);
}

/// The card's rows: as many as the class lists, then "+N more".
class OverlayRowList extends StatelessWidget {
	const OverlayRowList({
		super.key,
		required this.rows,
		required this.width,
		this.rowTotal,
		this.withMedia = false,
		this.sizeClass,
	});

	final List<OverlayRow> rows;
	final int? rowTotal;

	/// The list's width, for the detail's share.
	final double width;

	/// Whether the card shows a picture, which leaves room for fewer rows.
	final bool withMedia;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: _build,
	);

	Widget _build(BuildContext context, ScreenSizeClass resolvedClass) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final localizations = AppLocalizations.of(context)!;

		final visible = rows
				.take(OverlayMetrics.rowsFor(resolvedClass, withMedia: withMedia))
				.toList();
		final total = math.max(rowTotal ?? rows.length, rows.length);
		final more = total - visible.length;
		final rowPadding = _s(OverlayMetrics.rowPadding);
		final detailWidth = math.max(
			0.0,
			(width - 2 * rowPadding) * OverlayMetrics.rowDetailShare,
		);

		return Column(
			mainAxisSize: MainAxisSize.min,
			crossAxisAlignment: CrossAxisAlignment.stretch,
			spacing: _s(OverlayMetrics.rowGap),
			children: [
				for (final row in visible)
					// At least the design height; it grows with large system text.
					Container(
						constraints: BoxConstraints(
							minHeight: _s(OverlayMetrics.rowFor(resolvedClass)),
						),
						padding: EdgeInsets.symmetric(
							horizontal: rowPadding,
							vertical: _s(OverlayMetrics.rowPaddingVertical),
						),
						decoration: BoxDecoration(
							color: neutrals.fillLight,
							borderRadius: BorderRadius.circular(
								_s(OverlayMetrics.controlRadius),
							),
						),
						child: Row(
							spacing: _s(OverlayMetrics.headGap),
							children: [
								Icon(
									row.icon,
									size: _s(OverlayMetrics.rowIcon),
									color: theme.status(row.status).text,
								),
								Expanded(
									child: Text(
										row.label(localizations),
										maxLines: 1,
										overflow: TextOverflow.ellipsis,
										style: TextStyle(
											color: neutrals.textPrimary,
											fontSize: _s(OverlayMetrics.rowLabel),
											fontWeight: FontWeight.w500,
										),
									),
								),
								if (row.detail != null)
									ConstrainedBox(
										constraints: BoxConstraints(maxWidth: detailWidth),
										child: Text(
											row.detail!(localizations),
											maxLines: 1,
											overflow: TextOverflow.ellipsis,
											style: TextStyle(
												color: neutrals.textSecondary,
												fontSize: _s(OverlayMetrics.rowDetail),
											),
										),
									),
							],
						),
					),
				if (more > 0)
					Padding(
						padding: EdgeInsets.symmetric(horizontal: rowPadding),
						child: Text(
							localizations.overlay_more_rows(more),
							style: TextStyle(
								color: neutrals.textSecondary,
								fontSize: _s(OverlayMetrics.rowDetail),
							),
						),
					),
			],
		);
	}
}

/// Up to two actions side by side, equal width. When a label, at the
/// system text size, does not fit its share of the row, the actions stack
/// at full width instead, so no label is cut.
class OverlayActionRow extends StatelessWidget {
	const OverlayActionRow({
		super.key,
		required this.actions,
		this.palette,
		this.sizeClass,
	});

	final List<OverlayAction> actions;

	/// Colours for the primary and busy actions instead of the accent (see
	/// [OverlayActionButton.palette]).
	final OverlaySchemeColors? palette;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: (context, resolvedClass) => LayoutBuilder(
			builder: (context, constraints) =>
					_build(context, resolvedClass, constraints.maxWidth),
		),
	);

	/// Whether every label fits its equal share of [width] on one line.
	bool _fitsSideBySide(
		BuildContext context,
		ScreenSizeClass resolvedClass,
		List<String> labels,
		double width,
	) {
		if (labels.length < 2 || !width.isFinite) return true;

		final gap = _s(OverlayMetrics.actionGap);
		final share = (width - gap * (labels.length - 1)) / labels.length;
		final chrome = 2 * _s(OverlayMetrics.actionPadding) + 2 * _s(1);
		final style = Theme.of(context).textTheme.bodyMedium!.copyWith(
			fontSize: _s(OverlayMetrics.actionTextFor(resolvedClass)),
			fontWeight: FontWeight.w500,
		);
		final textScaler = MediaQuery.textScalerOf(context);
		final direction = Directionality.of(context);

		for (final label in labels) {
			final painter = TextPainter(
				text: TextSpan(text: label, style: style),
				textScaler: textScaler,
				textDirection: direction,
				maxLines: 1,
			)..layout();
			final fits = painter.width + chrome <= share;
			painter.dispose();

			if (!fits) return false;
		}

		return true;
	}

	/// The height the actions take in [width].
	double heightFor(
		BuildContext context,
		ScreenSizeClass resolvedClass,
		double width,
	) {
		final localizations = AppLocalizations.of(context)!;
		final labels = [for (final action in actions) action.label(localizations)];
		if (labels.isEmpty) return 0;

		final style = Theme.of(context).textTheme.bodyMedium!.copyWith(
			fontSize: _s(OverlayMetrics.actionTextFor(resolvedClass)),
			fontWeight: FontWeight.w500,
		);
		final sideBySide = _fitsSideBySide(context, resolvedClass, labels, width);
		final heights = [
			for (final label in sideBySide ? labels.take(1) : labels)
				math.max(
					_s(OverlayMetrics.actionFor(resolvedClass)),
					_textHeight(
								context,
								label,
								style,
								width - 2 * _s(OverlayMetrics.actionPadding),
							) +
							2 * _s(OverlayMetrics.actionPaddingVertical),
				),
		];

		return heights.reduce((a, b) => a + b) +
				(heights.length - 1) * _s(OverlayMetrics.actionGap);
	}

	Widget _build(
		BuildContext context,
		ScreenSizeClass resolvedClass,
		double width,
	) {
		final localizations = AppLocalizations.of(context)!;
		final labels = [for (final action in actions) action.label(localizations)];
		final gap = _s(OverlayMetrics.actionGap);

		final buttons = [
			for (var i = 0; i < actions.length; i++)
				OverlayActionButton(
					label: labels[i],
					onTap: actions[i].onPressed,
					primary: actions[i].style == OverlayActionStyle.filled,
					busy: actions[i].loading,
					palette: palette,
					sizeClass: resolvedClass,
				),
		];

		if (!_fitsSideBySide(context, resolvedClass, labels, width)) {
			return Column(
				mainAxisSize: MainAxisSize.min,
				crossAxisAlignment: CrossAxisAlignment.stretch,
				spacing: gap,
				children: buttons,
			);
		}

		return Row(
			spacing: gap,
			children: [
				for (final button in buttons) Expanded(child: button),
			],
		);
	}
}

/// An overlay button. The primary action is white on the accent fill, the
/// secondary one is `surface.card` with a `border.base` outline, and a busy
/// action ("Trying…") is accent text on the accent tint and takes no taps.
class OverlayActionButton extends StatelessWidget {
	const OverlayActionButton({
		super.key,
		required this.label,
		required this.onTap,
		this.primary = false,
		this.busy = false,
		this.palette,
		this.sizeClass,
	});

	final String label;
	final VoidCallback? onTap;
	final bool primary;
	final bool busy;

	/// When set (an alert overlay, which the accent never colours), the
	/// primary action is white on its fill and a busy one its text on its
	/// soft tint.
	final OverlaySchemeColors? palette;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: _build,
	);

	Widget _build(BuildContext context, ScreenSizeClass resolvedClass) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;
		final palette = this.palette;

		final (background, outline, foreground) = busy
				? palette != null
						? (palette.soft, palette.soft, palette.text)
						: (accent.soft, accent.soft, accent.text)
				: primary
				? palette != null
						? (palette.fill, palette.fill, palette.onFill)
						: (accent.fill, accent.fill, accent.onFill)
				: (neutrals.surfaceCard, neutrals.borderBase, neutrals.textPrimary);
		final radius = BorderRadius.circular(_s(OverlayMetrics.controlRadius));
		final enabled = !busy && onTap != null;

		return Semantics(
			button: true,
			enabled: enabled,
			child: Material(
				color: background,
				shape: RoundedRectangleBorder(
					borderRadius: radius,
					side: BorderSide(color: outline, width: _s(1)),
				),
				clipBehavior: Clip.antiAlias,
				child: InkWell(
					onTap: enabled ? onTap : null,
					borderRadius: radius,
					// At least the design height; it grows with large system
					// text, and a label too long for the width wraps.
					child: ConstrainedBox(
						constraints: BoxConstraints(
							minHeight: _s(OverlayMetrics.actionFor(resolvedClass)),
						),
						child: Padding(
							padding: EdgeInsets.symmetric(
								horizontal: _s(OverlayMetrics.actionPadding),
								vertical: _s(OverlayMetrics.actionPaddingVertical),
							),
							child: Center(
								heightFactor: 1,
								child: Text(
									label,
									textAlign: TextAlign.center,
									style: TextStyle(
										color: foreground,
										fontSize: _s(OverlayMetrics.actionTextFor(resolvedClass)),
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

/// The banner: a bar across the top in the scheme's fill with white text.
/// The page under it stays usable. An action, when there is one, sits at
/// the end and the bar grows to the touch floor. The title wraps, and the
/// bar grows with it. When the actions, at the system text size, would
/// take more than half the bar (a narrow screen, a long label, large
/// text), they go under the title and their labels wrap, so none is cut or
/// pushed off the screen.
class OverlayBannerLayout extends StatelessWidget {
	const OverlayBannerLayout({
		super.key,
		required this.title,
		this.icon,
		this.scheme = OverlayColorScheme.warning,
		this.showProgress = false,
		this.actions = const [],
		this.sizeClass,
	});

	final String title;
	final IconData? icon;
	final OverlayColorScheme scheme;
	final bool showProgress;
	final List<OverlayAction> actions;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) => OverlaySizeClassBuilder(
		sizeClass: sizeClass,
		builder: _build,
	);

	/// Whether the icon and the actions take at most half of [width].
	bool _fitsBeside(
		BuildContext context,
		List<String> labels,
		TextStyle style,
		double width,
	) {
		if (labels.isEmpty || !width.isFinite) return true;

		final gap = _s(OverlayMetrics.bannerGap);
		final textScaler = MediaQuery.textScalerOf(context);
		final direction = Directionality.of(context);

		var taken = icon == null ? 0.0 : _s(OverlayMetrics.bannerIcon) + gap;

		for (final label in labels) {
			final painter = TextPainter(
				text: TextSpan(text: label, style: style),
				textScaler: textScaler,
				textDirection: direction,
				maxLines: 1,
			)..layout();
			taken += math.max(
				_s(OverlayMetrics.touchFloor),
				painter.width + 2 * _s(OverlayMetrics.rowPadding),
			) + gap;
			painter.dispose();
		}

		return taken <= width / 2;
	}

	Widget _build(BuildContext context, ScreenSizeClass resolvedClass) {
		final theme = Theme.of(context);
		final colors = OverlaySchemeColors.of(theme, scheme);
		final localizations = AppLocalizations.of(context)!;
		final foreground = colors.onFill;
		final fontSize = _s(OverlayMetrics.textFor(resolvedClass));
		final barHeight = _s(OverlayMetrics.bannerHeightFor(resolvedClass));
		final touchFloor = _s(OverlayMetrics.touchFloor);
		final height = math.max(barHeight, actions.isEmpty ? 0.0 : touchFloor);
		final pagePadding = _s(OverlayMetrics.pagePaddingFor(resolvedClass));
		final gap = _s(OverlayMetrics.bannerGap);
		final labels = [
			for (final action in actions) action.label(localizations),
		];
		final actionStyle = theme.textTheme.bodyMedium!.copyWith(
			color: foreground,
			fontSize: fontSize,
			fontWeight: FontWeight.w700,
		);

		final titleParts = <Widget>[
			if (icon != null)
				OverlaySpin(
					spinning: showProgress,
					child: Icon(
						icon,
						size: _s(OverlayMetrics.bannerIcon),
						color: foreground,
					),
				),
			// The title wraps rather than being cut: a long message, a narrow
			// screen or large text makes the bar taller. The padding keeps
			// wrapped lines off its edges; one line stays inside the bar.
			Flexible(
				child: Padding(
					padding: EdgeInsets.symmetric(
						vertical: _s(OverlayMetrics.actionPaddingVertical),
					),
					child: Text(
						title,
						textAlign: TextAlign.center,
						style: TextStyle(
							color: foreground,
							fontSize: fontSize,
							fontWeight: FontWeight.w500,
						),
					),
				),
			),
		];

		Widget actionButton(int index, {required bool stacked}) {
			final action = actions[index];

			return Semantics(
				button: true,
				enabled: !action.loading && action.onPressed != null,
				child: InkWell(
					onTap: action.loading ? null : action.onPressed,
					child: ConstrainedBox(
						constraints: BoxConstraints(
							minHeight: stacked ? touchFloor : height,
							minWidth: touchFloor,
						),
						child: Padding(
							padding: EdgeInsets.symmetric(
								horizontal: _s(OverlayMetrics.rowPadding),
							),
							child: Center(
								widthFactor: 1,
								heightFactor: 1,
								child: Text(
									labels[index],
									maxLines: stacked ? null : 1,
									textAlign: TextAlign.center,
									style: actionStyle,
								),
							),
						),
					),
				),
			);
		}

		return Semantics(
			liveRegion: true,
			container: true,
			child: Material(
				color: colors.fill,
				child: SafeArea(
					bottom: false,
					child: Padding(
						padding: EdgeInsets.symmetric(horizontal: 2 * pagePadding),
						child: LayoutBuilder(
							builder: (context, constraints) {
								if (!_fitsBeside(
									context,
									labels,
									actionStyle,
									constraints.maxWidth,
								)) {
									return Column(
										mainAxisSize: MainAxisSize.min,
										crossAxisAlignment: CrossAxisAlignment.stretch,
										children: [
											ConstrainedBox(
												constraints: BoxConstraints(minHeight: barHeight),
												child: Row(
													mainAxisAlignment: MainAxisAlignment.center,
													spacing: gap,
													children: titleParts,
												),
											),
											for (var i = 0; i < actions.length; i++)
												actionButton(i, stacked: true),
										],
									);
								}

								// At least the design height; it grows with large
								// system text.
								return ConstrainedBox(
									constraints: BoxConstraints(minHeight: height),
									child: Row(
										mainAxisAlignment: MainAxisAlignment.center,
										spacing: gap,
										children: [
											...titleParts,
											for (var i = 0; i < actions.length; i++)
												actionButton(i, stacked: false),
										],
									),
								);
							},
						),
					),
				),
			),
		);
	}
}
