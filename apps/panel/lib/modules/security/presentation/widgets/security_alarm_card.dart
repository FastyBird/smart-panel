import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/security/utils/entry_points.dart';
import 'package:fastybird_smart_panel/modules/security/utils/security_event_ui.dart';

/// The Security view's and Entry overview's sizes per class, in design px
/// (design canvas "5 · Security, Entry, cameras"; docs/display-ui-design-spec.md
/// §4). Scale them with `AppSpacings.scale`.
class SecurityMetrics {
	SecurityMetrics._();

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

	/// Page padding and the gaps between blocks: 6 / 8 / 12.
	static double padFor(ScreenSizeClass c) => _pick(c, 6, 8, 12);

	/// Gaps inside a list column: 4 / 6 / 6.
	static double listGapFor(ScreenSizeClass c) => _pick(c, 4, 6, 6);

	static double radiusFor(ScreenSizeClass c) => _pick(c, 8, 8, 12);

	// ── Alarm card ───────────────────────────────────────────────────────

	static double cardPaddingFor(ScreenSizeClass c) => _pick(c, 8, 12, 16);

	static double cardGapFor(ScreenSizeClass c) => _pick(c, 6, 10, 14);

	static double ringFor(ScreenSizeClass c) => _pick(c, 52, 64, 96);

	static double ringIconFor(ScreenSizeClass c) => _pick(c, 24, 28, 40);

	static const double ringBorder = 3;

	/// The state label: 14 / 16 / 22.
	static double stateFontFor(ScreenSizeClass c) => _pick(c, 14, 16, 22);

	/// The line under the state and every caption: 10, 12 on Expanded.
	static double detailFontFor(ScreenSizeClass c) => _pick(c, 10, 10, 12);

	/// A card narrower than this puts its text under the ring.
	static const double cardColumnMaxWidth = 200;

	// ── Tabs ─────────────────────────────────────────────────────────────

	static const double tabHeight = 36;
	static const double tabGap = 4;
	static const double tabIcon = 16;
	static const double tabFont = 12;

	/// A tab narrower than this shows its icon alone.
	static const double tabLabelMinWidth = 112;
	static const double countSize = 16;
	static const double countFont = 10;

	// ── Lists ────────────────────────────────────────────────────────────

	static const double controlRadius = 8;
	static const double itemGap = 4;

	static double pointHeightFor(ScreenSizeClass c) => _pick(c, 36, 44, 52);

	/// An entry point column narrower than this drops one column.
	static double pointMinWidthFor(ScreenSizeClass c) => _pick(c, 96, 150, 150);

	static const double pointPadding = 8;
	static const double pointIcon = 14;
	static const double itemName = 12;
	static const double itemDetail = 10;

	static double alertRowFor(ScreenSizeClass c) => _pick(c, 40, 48, 56);

	static double eventRowFor(ScreenSizeClass c) => _pick(c, 36, 40, 48);

	static const double rowIcon = 16;
	static const double rowGap = 8;
	static const double rowPaddingStart = 8;
	static const double rowPaddingEnd = 4;

	/// The event's time: 14, Roboto (numerals under 18 px are Roboto).
	static const double rowTime = 14;

	static const double button = 36;

	/// What takes the tap of a primary action such as Unlock
	/// (docs/display-ui-design-spec.md §4, physical floors).
	static const double primaryTouch = 48;
	static const double buttonFont = 12;
	static const double buttonPadding = 10;
	static const double buttonIcon = 16;

	// ── Entry overview ───────────────────────────────────────────────────

	static double houseModeMinFor(ScreenSizeClass c) => _pick(c, 52, 52, 64);

	static double houseModeIconFor(ScreenSizeClass c) => _pick(c, 20, 20, 24);

	static double houseModeFontFor(ScreenSizeClass c) => _pick(c, 12, 12, 14);

	static double lockRowFor(ScreenSizeClass c) => _pick(c, 40, 48, 56);

	static const double badgeHeight = 24;
	static const double badgeIcon = 12;
	static const double badgeFont = 10;
	static const double badgePadding = 8;
}

double _s(double value) => AppSpacings.scale(value);

/// How the ring is drawn: solid for an armed or alarming system, outlined
/// for a disarmed one or one with alerts, dashed when the state is unknown.
enum SecurityRingStyle { solid, outlined, dashed }

/// What the status ring says: its tone, style and icon, the state label and
/// the line under it (spec §6 "Security, Entry"; §8 alarm labels).
@immutable
class SecurityAlarmLook {
	const SecurityAlarmLook({
		required this.tone,
		required this.style,
		required this.icon,
		required this.label,
		this.detail,
		this.pulse = false,
	});

	final AppStatus tone;
	final SecurityRingStyle style;
	final IconData icon;
	final String label;
	final String? detail;

	/// The alarm sounds: the ring pulses (not with reduced motion).
	final bool pulse;

	/// The header's subtitle takes the tone, except for the calm states.
	bool get calm => tone == AppStatus.info;

	/// The look of [status]. [entryPoints] gives the line under a calm state.
	static SecurityAlarmLook of(
		SecurityStatusModel status,
		AppLocalizations localizations, {
		EntryPointsSummary? entryPoints,
	}) {
		final alert = _topAlert(status.activeAlerts);
		final alertLine = alert == null ? null : securityAlertTypeTitle(alert.type, localizations);
		final severity = _severityOf(status, alert);

		switch (status.alarmState) {
			case AlarmState.triggered:
				return SecurityAlarmLook(
					tone: AppStatus.danger,
					style: SecurityRingStyle.solid,
					icon: MdiIcons.alert,
					label: localizations.security_ring_alarm,
					detail: alertLine,
					pulse: true,
				);
			case AlarmState.pending:
				// A critical condition during the entry delay keeps its colour.
				return SecurityAlarmLook(
					tone: severity == Severity.critical ? AppStatus.danger : AppStatus.warning,
					style: SecurityRingStyle.outlined,
					icon: MdiIcons.timerSandComplete,
					label: localizations.security_ring_entry_delay,
					detail: alertLine,
				);
			case AlarmState.silenced:
				return SecurityAlarmLook(
					tone: AppStatus.danger,
					style: SecurityRingStyle.outlined,
					icon: MdiIcons.volumeOff,
					label: localizations.security_ring_silenced,
					detail: alertLine,
				);
			case AlarmState.idle:
			case null:
				break;
		}

		final (IconData icon, String label, bool armed) = switch (status.armedState) {
			ArmedState.armedHome => (MdiIcons.homeLock, localizations.security_ring_armed_home, true),
			ArmedState.armedAway => (MdiIcons.lock, localizations.security_ring_armed_away, true),
			ArmedState.armedNight => (MdiIcons.weatherNight, localizations.security_ring_armed_night, true),
			ArmedState.disarmed => (MdiIcons.lockOpenVariantOutline, localizations.security_ring_disarmed, false),
			null => (MdiIcons.shieldOffOutline, localizations.security_ring_no_data, false),
		};

		// Alerts that do not sound the alarm keep the arming state and take
		// their severity's colour. The backend can report a critical or
		// warning condition with no alert in the list; the ring still shows it,
		// as the security overlay does.
		if (severity != Severity.info) {
			return SecurityAlarmLook(
				tone: severity == Severity.critical ? AppStatus.danger : AppStatus.warning,
				style: status.armedState == null ? SecurityRingStyle.dashed : SecurityRingStyle.outlined,
				icon: icon,
				label: label,
				detail: alertLine ?? localizations.security_overlay_default_title,
			);
		}

		if (status.armedState == null) {
			return SecurityAlarmLook(
				tone: AppStatus.info,
				style: SecurityRingStyle.dashed,
				icon: icon,
				label: label,
				detail: _pointsLine(entryPoints, localizations),
			);
		}

		return SecurityAlarmLook(
			tone: armed ? AppStatus.ok : AppStatus.info,
			style: armed ? SecurityRingStyle.solid : SecurityRingStyle.outlined,
			icon: icon,
			label: label,
			detail: _pointsLine(entryPoints, localizations),
		);
	}

	/// The most severe of the top alert and the status the backend reports.
	static Severity _severityOf(SecurityStatusModel status, SecurityAlertModel? alert) {
		var severity = status.hasCriticalAlert ? Severity.critical : status.highestSeverity;

		if (alert != null && alert.severity.rank > severity.rank) {
			severity = alert.severity;
		}

		return severity;
	}

	static SecurityAlertModel? _topAlert(List<SecurityAlertModel> alerts) {
		SecurityAlertModel? top;

		for (final alert in alerts) {
			if (top == null ||
					alert.severity.rank > top.severity.rank ||
					(alert.severity.rank == top.severity.rank && alert.timestamp.isAfter(top.timestamp))) {
				top = alert;
			}
		}

		return top;
	}

	static String? _pointsLine(EntryPointsSummary? points, AppLocalizations localizations) {
		if (points == null || points.isEmpty) return null;

		if (points.openCount > 0) {
			return localizations.security_ring_points_open(points.openCount);
		}

		if (points.allClosed) {
			return localizations.security_ring_points_closed(points.all.length);
		}

		return null;
	}
}

/// The status ring: the arming state as colour, icon and style. It pulses
/// while the alarm sounds, unless the system asks for reduced motion.
class SecurityStatusRing extends StatefulWidget {
	const SecurityStatusRing({
		super.key,
		required this.look,
		this.sizeClass,
	});

	final SecurityAlarmLook look;
	final ScreenSizeClass? sizeClass;

	@override
	State<SecurityStatusRing> createState() => _SecurityStatusRingState();
}

class _SecurityStatusRingState extends State<SecurityStatusRing> with SingleTickerProviderStateMixin {
	late final AnimationController _pulse = AnimationController(
		vsync: this,
		duration: const Duration(milliseconds: 1500),
	);

	@override
	void didChangeDependencies() {
		super.didChangeDependencies();
		_syncPulse();
	}

	@override
	void didUpdateWidget(covariant SecurityStatusRing oldWidget) {
		super.didUpdateWidget(oldWidget);
		_syncPulse();
	}

	void _syncPulse() {
		final animate = widget.look.pulse && !(MediaQuery.maybeDisableAnimationsOf(context) ?? false);

		if (animate && !_pulse.isAnimating) {
			_pulse.repeat(reverse: true);
		} else if (!animate && _pulse.isAnimating) {
			_pulse
				..stop()
				..value = 0;
		}
	}

	@override
	void dispose() {
		_pulse.dispose();
		super.dispose();
	}

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final sizeClass = widget.sizeClass ?? locator<ScreenService>().sizeClass;
		final palette = theme.status(widget.look.tone);
		final size = _s(SecurityMetrics.ringFor(sizeClass));
		final solid = widget.look.style == SecurityRingStyle.solid;

		final ring = SizedBox.square(
			dimension: size,
			child: CustomPaint(
				painter: _RingPainter(
					color: solid ? palette.fill : palette.text,
					fill: solid ? palette.fill : palette.soft,
					width: _s(SecurityMetrics.ringBorder),
					dashed: widget.look.style == SecurityRingStyle.dashed,
				),
				child: Center(
					child: Icon(
						widget.look.icon,
						size: _s(SecurityMetrics.ringIconFor(sizeClass)),
						color: solid ? AppColors.white : palette.text,
					),
				),
			),
		);

		return ExcludeSemantics(
			child: AnimatedBuilder(
				animation: _pulse,
				builder: (context, child) => Opacity(
					opacity: 1 - 0.4 * _pulse.value,
					child: child,
				),
				child: ring,
			),
		);
	}
}

class _RingPainter extends CustomPainter {
	_RingPainter({
		required this.color,
		required this.fill,
		required this.width,
		required this.dashed,
	});

	final Color color;
	final Color fill;
	final double width;
	final bool dashed;

	@override
	void paint(Canvas canvas, Size size) {
		final center = size.center(Offset.zero);
		final radius = size.shortestSide / 2;

		canvas.drawCircle(center, radius, Paint()..color = fill);

		final stroke = Paint()
			..color = color
			..style = PaintingStyle.stroke
			..strokeWidth = width;
		final edge = radius - width / 2;

		if (!dashed) {
			canvas.drawCircle(center, edge, stroke);

			return;
		}

		// Dashes about three strokes long with gaps as long.
		final circumference = 2 * math.pi * edge;
		final count = math.max(8, (circumference / (width * 6)).floor());
		final sweep = 2 * math.pi / count;

		for (var i = 0; i < count; i++) {
			canvas.drawArc(
				Rect.fromCircle(center: center, radius: edge),
				-math.pi / 2 + i * sweep,
				sweep / 2,
				false,
				stroke,
			);
		}
	}

	@override
	bool shouldRepaint(_RingPainter old) =>
			old.color != color || old.fill != fill || old.width != width || old.dashed != dashed;
}

/// The alarm card of the Security view and the Entry overview: the status
/// ring, the state label and the line under it.
///
/// **Arm control slot.** The card is read-only in this redesign: it reports
/// the arming state. The alarm keypad epic (spec §10; #1291 and the space
/// security epic #1287) adds the arm control here through [armControl]: one
/// segment per mode the alarm supports (Disarmed, Home, Away, Night; "Off" on
/// Compact, two columns when the card is narrower than
/// [SecurityMetrics.cardColumnMaxWidth]), one Cancel arming button while the
/// exit delay runs, and Disarm and Silence while the alarm sounds. Segments
/// are 36 / 44 / 52 high and sit under the ring, [SecurityMetrics.cardGapFor]
/// below it.
class SecurityAlarmCard extends StatelessWidget {
	const SecurityAlarmCard({
		super.key,
		required this.look,
		this.armControl,
		this.sizeClass,
	});

	final SecurityAlarmLook look;

	/// The arm control (follow-up epic); nothing in this redesign.
	final Widget? armControl;

	final ScreenSizeClass? sizeClass;

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
		final palette = theme.status(look.tone);
		final alarm = look.tone == AppStatus.danger && look.style == SecurityRingStyle.solid;
		final gap = _s(SecurityMetrics.cardGapFor(resolvedClass));
		final detail = look.detail;

		return Semantics(
			container: true,
			label: detail == null ? look.label : '${look.label}. $detail',
			child: Container(
				padding: EdgeInsets.all(_s(SecurityMetrics.cardPaddingFor(resolvedClass))),
				decoration: BoxDecoration(
					color: neutrals.surfaceCard,
					border: Border.all(color: alarm ? palette.border : neutrals.borderLight),
					borderRadius: BorderRadius.circular(_s(SecurityMetrics.radiusFor(resolvedClass))),
				),
				child: LayoutBuilder(
					builder: (context, constraints) {
						final column = constraints.maxWidth < _s(SecurityMetrics.cardColumnMaxWidth);

						final text = ExcludeSemantics(
							child: Column(
								mainAxisSize: MainAxisSize.min,
								crossAxisAlignment: column ? CrossAxisAlignment.center : CrossAxisAlignment.start,
								spacing: _s(2),
								children: [
									Text(
										look.label,
										textAlign: column ? TextAlign.center : TextAlign.start,
										style: TextStyle(
											fontSize: _s(SecurityMetrics.stateFontFor(resolvedClass)),
											fontWeight: FontWeight.w500,
											height: 1.15,
											color: neutrals.textPrimary,
										),
									),
									if (detail != null)
										Text(
											detail,
											textAlign: column ? TextAlign.center : TextAlign.start,
											style: TextStyle(
												fontSize: _s(SecurityMetrics.detailFontFor(resolvedClass)),
												height: 1.3,
												color: neutrals.textSecondary,
											),
										),
								],
							),
						);

						final ring = SecurityStatusRing(look: look, sizeClass: resolvedClass);

						final top = column
								? Column(
									mainAxisSize: MainAxisSize.min,
									spacing: gap,
									children: [ring, text],
								)
								: Row(
									spacing: gap,
									children: [ring, Flexible(child: text)],
								);

						final body = Column(
							mainAxisSize: MainAxisSize.min,
							spacing: gap,
							crossAxisAlignment: CrossAxisAlignment.stretch,
							children: [
								top,
								if (armControl != null) armControl!,
							],
						);

						if (!constraints.hasBoundedHeight) return body;

						// Centred in the height it is given; scrolls when the
						// text grows past it.
						return Center(
							child: SingleChildScrollView(
								child: body,
							),
						);
					},
				),
			),
		);
	}
}
