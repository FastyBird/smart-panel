import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/modules/security/utils/entry_points.dart';

double _s(double value) => AppSpacings.scale(value);

ScreenSizeClass _classOf(ScreenSizeClass? sizeClass) => sizeClass ?? locator<ScreenService>().sizeClass;

// =============================================================================
// TABS
// =============================================================================

/// One tab of the Security view's list column.
@immutable
class SecurityTabData {
	const SecurityTabData({
		required this.icon,
		required this.label,
		required this.selected,
		required this.onTap,
		this.count = 0,
		this.countLabel,
	});

	final IconData icon;
	final String label;
	final bool selected;
	final VoidCallback onTap;

	/// A count badge (new alerts); none at 0.
	final int count;

	/// What a screen reader says for the tab with its count.
	final String? countLabel;
}

/// The Security view's tabs: equal widths, icons alone when a label does not
/// fit, and a count badge on a tab that has one (canvas "Tabs").
class SecurityTabBar extends StatelessWidget {
	const SecurityTabBar({super.key, required this.tabs});

	final List<SecurityTabData> tabs;

	@override
	Widget build(BuildContext context) {
		return SizedBox(
			height: _s(SecurityMetrics.tabHeight),
			child: LayoutBuilder(
				builder: (context, constraints) {
					final gap = _s(SecurityMetrics.tabGap);
					final width = (constraints.maxWidth - gap * (tabs.length - 1)) / math.max(1, tabs.length);
					final showLabels = width >= _s(SecurityMetrics.tabLabelMinWidth);

					return Row(
						spacing: gap,
						children: [
							for (final tab in tabs)
								Expanded(child: _SecurityTab(tab: tab, showLabel: showLabels)),
						],
					);
				},
			),
		);
	}
}

class _SecurityTab extends StatelessWidget {
	const _SecurityTab({required this.tab, required this.showLabel});

	final SecurityTabData tab;
	final bool showLabel;

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;
		final foreground = tab.selected ? accent.text : neutrals.textPrimary;
		final radius = BorderRadius.circular(_s(SecurityMetrics.controlRadius));
		final danger = theme.status(AppStatus.danger);

		return Semantics(
			button: true,
			selected: tab.selected,
			label: tab.count > 0 ? (tab.countLabel ?? tab.label) : tab.label,
			excludeSemantics: true,
			onTap: tab.onTap,
			child: Material(
				type: MaterialType.transparency,
				child: InkWell(
					onTap: tab.onTap,
					borderRadius: radius,
					child: Ink(
						decoration: BoxDecoration(
							color: tab.selected ? accent.soft : neutrals.surfaceCard,
							border: Border.all(color: tab.selected ? accent.text : neutrals.borderLight),
							borderRadius: radius,
						),
						padding: EdgeInsets.symmetric(horizontal: _s(6)),
						child: Row(
							mainAxisAlignment: MainAxisAlignment.center,
							spacing: _s(5),
							children: [
								Icon(tab.icon, size: _s(SecurityMetrics.tabIcon), color: foreground),
								if (showLabel)
									Flexible(
										child: Text(
											tab.label,
											maxLines: 1,
											overflow: TextOverflow.ellipsis,
											style: TextStyle(
												fontSize: _s(SecurityMetrics.tabFont),
												fontWeight: FontWeight.w500,
												color: foreground,
											),
										),
									),
								if (tab.count > 0)
									Container(
										constraints: BoxConstraints(
											minWidth: _s(SecurityMetrics.countSize),
											minHeight: _s(SecurityMetrics.countSize),
										),
										padding: EdgeInsets.symmetric(horizontal: _s(4)),
										alignment: Alignment.center,
										decoration: BoxDecoration(
											color: danger.fill,
											borderRadius: BorderRadius.circular(_s(SecurityMetrics.countSize)),
										),
										child: Text(
											'${tab.count}',
											style: TextStyle(
												fontSize: _s(SecurityMetrics.countFont),
												fontWeight: FontWeight.w700,
												height: 1,
												color: AppColors.white,
											),
										),
									),
							],
						),
					),
				),
			),
		);
	}
}

// =============================================================================
// ENTRY POINTS
// =============================================================================

/// What an entry point reports (spec §8: Locked, Closed, Open, Offline). A
/// contact that sends no reading yet has no data.
enum EntryPointStatus {
	open,
	offline,
	noData,
	locked,
	closed;

	static EntryPointStatus of(EntryPointData point) {
		if (!point.isOnline) return EntryPointStatus.offline;
		if (point.isOpen == true) return EntryPointStatus.open;
		// A reported open state wins above (a lock can be locked while its
		// door stands open); otherwise the lock state shows while the contact
		// has not reported yet.
		if (point.isLocked == true) return EntryPointStatus.locked;
		if (point.isOpen == null) return EntryPointStatus.noData;

		return EntryPointStatus.closed;
	}

	AppStatus get tone => switch (this) {
		EntryPointStatus.open => AppStatus.warning,
		EntryPointStatus.offline || EntryPointStatus.noData => AppStatus.info,
		EntryPointStatus.locked || EntryPointStatus.closed => AppStatus.ok,
	};

	IconData get icon => switch (this) {
		EntryPointStatus.open => MdiIcons.alert,
		EntryPointStatus.offline => MdiIcons.wifiOff,
		EntryPointStatus.noData => MdiIcons.helpCircleOutline,
		EntryPointStatus.locked => MdiIcons.lock,
		EntryPointStatus.closed => MdiIcons.check,
	};

	String label(AppLocalizations localizations) => switch (this) {
		EntryPointStatus.open => localizations.security_point_open,
		EntryPointStatus.offline => localizations.security_point_offline,
		EntryPointStatus.noData => localizations.security_point_no_data,
		EntryPointStatus.locked => localizations.security_point_locked,
		EntryPointStatus.closed => localizations.security_point_closed,
	};
}

/// Entry points, the ones that need a look first (open, then offline or
/// silent), then by name.
List<EntryPointData> sortedEntryPoints(Iterable<EntryPointData> points) {
	final list = points.toList();

	list.sort((a, b) {
		final byStatus = EntryPointStatus.of(a).index.compareTo(EntryPointStatus.of(b).index);
		if (byStatus != 0) return byStatus;

		final byName = a.name.compareTo(b.name);
		if (byName != 0) return byName;

		return a.deviceId.compareTo(b.deviceId);
	});

	return list;
}

/// The entry points as a grid of buttons that scrolls: as many columns as fit
/// [SecurityMetrics.pointMinWidthFor], at least two. On Compact the status
/// word is dropped; the icon and its colour carry it.
class EntryPointGrid extends StatelessWidget {
	const EntryPointGrid({
		super.key,
		required this.points,
		required this.onOpen,
		this.sizeClass,
	});

	final List<EntryPointData> points;
	final ValueChanged<EntryPointData> onOpen;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) {
		final resolvedClass = _classOf(sizeClass);
		final gap = _s(SecurityMetrics.itemGap);

		return LayoutBuilder(
			builder: (context, constraints) {
				final columns = math.max(
					2,
					((constraints.maxWidth + gap) / (_s(SecurityMetrics.pointMinWidthFor(resolvedClass)) + gap)).floor(),
				);
				final rows = <List<EntryPointData>>[
					for (var i = 0; i < points.length; i += columns)
						points.sublist(i, math.min(points.length, i + columns)),
				];

				return SingleChildScrollView(
					child: Column(
						spacing: gap,
						children: [
							for (final row in rows)
								IntrinsicHeight(
									child: Row(
										crossAxisAlignment: CrossAxisAlignment.stretch,
										spacing: gap,
										children: [
											for (final point in row)
												Expanded(
													child: EntryPointButton(
														point: point,
														onTap: () => onOpen(point),
														sizeClass: resolvedClass,
													),
												),
											for (var i = row.length; i < columns; i++) const Expanded(child: SizedBox.shrink()),
										],
									),
								),
						],
					),
				);
			},
		);
	}
}

/// One entry point: its status icon, its name and (Regular and up) the status
/// word. An open one is tinted.
class EntryPointButton extends StatelessWidget {
	const EntryPointButton({
		super.key,
		required this.point,
		required this.onTap,
		this.sizeClass,
	});

	final EntryPointData point;
	final VoidCallback onTap;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final localizations = AppLocalizations.of(context)!;
		final resolvedClass = _classOf(sizeClass);
		final status = EntryPointStatus.of(point);
		final palette = theme.status(status.tone);
		final open = status == EntryPointStatus.open;
		final radius = BorderRadius.circular(_s(SecurityMetrics.controlRadius));
		final label = status.label(localizations);

		return Semantics(
			button: true,
			label: '${point.name}, $label',
			excludeSemantics: true,
			onTap: onTap,
			child: Material(
				type: MaterialType.transparency,
				child: InkWell(
					onTap: onTap,
					borderRadius: radius,
					child: Ink(
						decoration: BoxDecoration(
							color: open ? palette.soft : neutrals.surfaceCard,
							border: Border.all(color: open ? palette.border : neutrals.borderLight),
							borderRadius: radius,
						),
						child: ConstrainedBox(
							constraints: BoxConstraints(minHeight: _s(SecurityMetrics.pointHeightFor(resolvedClass))),
							child: Padding(
								padding: EdgeInsets.symmetric(horizontal: _s(SecurityMetrics.pointPadding), vertical: _s(4)),
								child: Row(
									spacing: _s(6),
									children: [
										Icon(status.icon, size: _s(SecurityMetrics.pointIcon), color: palette.text),
										Expanded(
											child: Text(
												point.name,
												maxLines: 1,
												overflow: TextOverflow.ellipsis,
												style: TextStyle(
													fontSize: _s(SecurityMetrics.itemName),
													fontWeight: FontWeight.w500,
													color: neutrals.textPrimary,
												),
											),
										),
										if (resolvedClass != ScreenSizeClass.compact)
											// The name keeps at least as much room as the status word.
											Flexible(
												child: Text(
												label,
												maxLines: 1,
												overflow: TextOverflow.ellipsis,
												style: TextStyle(
													fontSize: _s(SecurityMetrics.itemDetail),
													fontWeight: FontWeight.w500,
													color: palette.text,
												),
											),
											),
									],
								),
							),
						),
					),
				),
			),
		);
	}
}

// =============================================================================
// ROWS
// =============================================================================

/// One row of the Alerts and Events lists, and of the Entry overview's locks:
/// an optional time, an icon, a label with an optional line under it, and an
/// optional action at the end. Its height is a minimum; it grows with the
/// text.
class SecurityListRow extends StatelessWidget {
	const SecurityListRow({
		super.key,
		required this.icon,
		required this.iconColor,
		required this.label,
		required this.minHeight,
		this.detail,
		this.detailColor,
		this.detailLines = 1,
		this.time,
		this.trailing,
		this.onTap,
		this.semanticLabel,
		this.dimmed = false,
	});

	final IconData icon;
	final Color iconColor;
	final String label;
	final String? detail;

	/// The colour of [detail], when it is more than a remark.
	final Color? detailColor;

	/// How many lines [detail] may take before it is cut off.
	final int detailLines;

	/// A time before the icon (events).
	final String? time;

	/// Design px; the row grows past it with the text.
	final double minHeight;

	final Widget? trailing;
	final VoidCallback? onTap;

	/// What a screen reader says for the row; its label and detail otherwise.
	final String? semanticLabel;

	/// A row that is dealt with (an acknowledged alert).
	final bool dimmed;

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final radius = BorderRadius.circular(_s(SecurityMetrics.controlRadius));
		final detail = this.detail;
		final time = this.time;
		final trailing = this.trailing;

		// A row to tap is one button that says everything on it, beside the one
		// [trailing] may hold.
		Widget said(Widget child) => ExcludeSemantics(excluding: onTap != null, child: child);

		final content = ConstrainedBox(
			constraints: BoxConstraints(minHeight: _s(minHeight)),
			child: Padding(
				padding: EdgeInsetsDirectional.only(
					start: _s(SecurityMetrics.rowPaddingStart),
					end: _s(SecurityMetrics.rowPaddingEnd),
				),
				child: LayoutBuilder(
					builder: (context, constraints) => Row(
							spacing: _s(SecurityMetrics.rowGap),
							children: [
								if (time != null)
									said(
										Text(
											time,
											style: TextStyle(
												fontSize: _s(SecurityMetrics.rowTime),
												fontWeight: FontWeight.w500,
												color: neutrals.textSecondary,
												fontFeatures: const [FontFeature.tabularFigures()],
											),
										),
									),
								Icon(icon, size: _s(SecurityMetrics.rowIcon), color: iconColor),
								Expanded(
									child: said(
										Padding(
											padding: EdgeInsets.symmetric(vertical: _s(2)),
											child: Column(
												mainAxisSize: MainAxisSize.min,
												crossAxisAlignment: CrossAxisAlignment.start,
												spacing: _s(1),
												children: [
													Text(
														label,
														maxLines: 1,
														overflow: TextOverflow.ellipsis,
														style: TextStyle(
															fontSize: _s(SecurityMetrics.itemName),
															fontWeight: FontWeight.w500,
															color: neutrals.textPrimary,
														),
													),
													if (detail != null)
														Text(
															detail,
															maxLines: detailLines,
															overflow: TextOverflow.ellipsis,
															style: TextStyle(
																fontSize: _s(SecurityMetrics.itemDetail),
																color: detailColor ?? neutrals.textSecondary,
															),
														),
												],
											),
										),
									),
								),
								if (trailing != null)
									// A long word or large text leaves the name its half.
									ConstrainedBox(
										constraints: BoxConstraints(maxWidth: constraints.maxWidth / 2),
										child: trailing,
									),
							],
						),
				),
			),
		);

		final decorated = Ink(
			decoration: BoxDecoration(
				color: neutrals.surfaceCard,
				border: Border.all(color: neutrals.borderLight),
				borderRadius: radius,
			),
			child: Opacity(opacity: dimmed ? 0.5 : 1, child: content),
		);

		final spoken = semanticLabel ?? (detail == null ? label : '$label, $detail');

		return Material(
			type: MaterialType.transparency,
			child: onTap == null
					? Semantics(container: true, child: decorated)
					: Semantics(
						container: true,
						button: true,
						label: spoken,
						onTap: onTap,
						child: InkWell(
							onTap: onTap,
							borderRadius: radius,
							excludeFromSemantics: true,
							child: decorated,
						),
					),
		);
	}
}

/// The outlined 36 px button of the security lists (Acknowledge, Acknowledge
/// all, Try again). With [iconOnly] it shows its icon and keeps the label for
/// screen readers.
class SecurityListButton extends StatelessWidget {
	const SecurityListButton({
		super.key,
		required this.label,
		required this.onTap,
		this.icon,
		this.iconOnly = false,
		this.semanticLabel,
		this.expand = false,
		this.touchSize,
	});

	final String label;
	final IconData? icon;
	final bool iconOnly;

	/// The side of the area that takes the tap, in design px, where that is
	/// more than the button drawn in its middle.
	final double? touchSize;

	/// Null disables the button.
	final VoidCallback? onTap;

	final String? semanticLabel;

	/// Takes the full width.
	final bool expand;

	@override
	Widget build(BuildContext context) {
		final neutrals = Theme.of(context).neutrals;
		final enabled = onTap != null;
		final foreground = enabled ? neutrals.textPrimary : neutrals.textDisabled;
		final radius = BorderRadius.circular(_s(SecurityMetrics.controlRadius));
		final icon = this.icon;

		final touchSize = this.touchSize;

		final button = Ink(
			decoration: BoxDecoration(
				color: enabled ? neutrals.surfaceCard : neutrals.fillLight,
				border: Border.all(color: enabled ? neutrals.borderBase : neutrals.borderLight),
				borderRadius: radius,
			),
			child: ConstrainedBox(
				constraints: BoxConstraints(
					minHeight: _s(SecurityMetrics.button),
					minWidth: _s(SecurityMetrics.button),
				),
				child: Padding(
					padding: EdgeInsets.symmetric(
						horizontal: iconOnly ? 0 : _s(SecurityMetrics.buttonPadding),
						vertical: _s(4),
					),
					child: Row(
						mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
						mainAxisAlignment: MainAxisAlignment.center,
						spacing: _s(5),
						children: [
							if (icon != null && iconOnly) Icon(icon, size: _s(SecurityMetrics.buttonIcon), color: foreground),
							if (!iconOnly)
								Flexible(
									child: Text(
										label,
										textAlign: TextAlign.center,
										style: TextStyle(
											fontSize: _s(SecurityMetrics.buttonFont),
											fontWeight: FontWeight.w500,
											color: foreground,
										),
									),
								),
						],
					),
				),
			),
		);

		return Semantics(
			// Apart from the row it may stand in.
			container: true,
			button: true,
			enabled: enabled,
			label: semanticLabel ?? label,
			excludeSemantics: true,
			onTap: onTap,
			// Disabled it still takes the tap, or the row under it would.
			child: GestureDetector(
				onTap: enabled ? null : () {},
				child: Material(
					type: MaterialType.transparency,
					child: InkWell(
						onTap: onTap,
						borderRadius: radius,
						child: touchSize == null
								? button
								: ConstrainedBox(
									constraints: BoxConstraints(
										minHeight: _s(touchSize),
										minWidth: _s(touchSize),
									),
									child: Center(widthFactor: 1, heightFactor: 1, child: button),
								),
					),
				),
			),
		);
	}
}

// =============================================================================
// LIST STATES
// =============================================================================

/// A list's own loading, empty or failed state, inside the list's area
/// (canvas "Security · list states"): the DR-9 skeleton and state template.
/// The alarm card beside it is not affected.
class SecurityListState extends StatelessWidget {
	const SecurityListState.loading({super.key, this.sizeClass})
			: state = null,
				title = '',
				message = null,
				icon = null,
				onRetry = null;

	const SecurityListState({
		super.key,
		required AppScreenState this.state,
		required this.title,
		this.message,
		this.icon,
		this.onRetry,
		this.sizeClass,
	});

	/// Null while loading.
	final AppScreenState? state;
	final String title;
	final String? message;
	final IconData? icon;
	final VoidCallback? onRetry;
	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) {
		final neutrals = Theme.of(context).neutrals;
		final resolvedClass = _classOf(sizeClass);
		final state = this.state;
		final gap = _s(SecurityMetrics.listGapFor(resolvedClass));
		final radius = _s(SecurityMetrics.controlRadius);

		if (state == null) {
			return Column(
				spacing: gap,
				children: [
					Expanded(
						flex: 2,
						child: Container(
							decoration: BoxDecoration(
								color: neutrals.surfaceCard,
								border: Border.all(color: neutrals.borderLight),
								borderRadius: BorderRadius.circular(radius),
							),
						),
					),
					SkeletonBlock(height: _s(SecurityMetrics.button), radius: radius),
					SkeletonBlock(height: _s(SecurityMetrics.button), radius: radius),
					Align(
						alignment: AlignmentDirectional.centerStart,
						child: FractionallySizedBox(
							widthFactor: 0.6,
							child: SkeletonBlock(height: _s(SecurityMetrics.button), radius: radius),
						),
					),
				],
			);
		}

		return Container(
			width: double.infinity,
			padding: EdgeInsets.all(_s(8)),
			decoration: BoxDecoration(
				color: neutrals.surfaceCard,
				border: Border.all(color: neutrals.borderLight),
				borderRadius: BorderRadius.circular(radius),
			),
			child: Center(
				child: SingleChildScrollView(
					child: StateTemplate(
						state: state,
						title: title,
						message: message,
						icon: icon,
						onAction: onRetry,
						sizeClass: resolvedClass,
					),
				),
			),
		);
	}
}
