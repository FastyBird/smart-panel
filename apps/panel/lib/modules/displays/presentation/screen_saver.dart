import 'dart:async';
import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/core/widgets/flip_clock.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// The screen saver's sizes (design canvas "Ambient").
class ScreenSaverMetrics {
  ScreenSaverMetrics._();

  /// The page padding the clock keeps clear of: 6 / 8 / 12.
  static double paddingFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 6,
    ScreenSizeClass.regular => 8,
    ScreenSizeClass.expanded => 12,
  };

  /// The clock takes the width of 5.2 cards and at most 42 % of the height.
  static const double cardsAcross = 5.2;
  static const double heightShare = 0.42;

  /// Between the clock and the date: 20 % of a card's height.
  static const double dateGapShare = 0.2;

  /// The date: 12 / 16 / 22.
  static double dateFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 12,
    ScreenSizeClass.regular => 16,
    ScreenSizeClass.expanded => 22,
  };

  /// A card's width on a screen of [size], inside [padding].
  static double digitWidthFor(Size size, double padding) => math.min(
    ((size.width - 2 * padding) / cardsAcross).floorToDouble(),
    (size.height * heightShare / FlipClockMetrics.heightShare).floorToDouble(),
  );
}

/// The screen saver (spec §14): the flip clock on black, the digits in the
/// accent so a panel glows in its own colour, the date below. The block
/// moves a few px every minute against burn-in.
class ScreenSaverScreen extends StatefulWidget {
  const ScreenSaverScreen({super.key, this.now = DateTime.now});

  /// Local wall time, sampled on entry, on wake and at each minute boundary.
  final DateTime Function() now;

  @override
  State<ScreenSaverScreen> createState() => _ScreenSaverScreenState();
}

class _ScreenSaverScreenState extends State<ScreenSaverScreen>
    with WidgetsBindingObserver {
  Timer? _timer;
  DateTime? _time;
  bool _enabled = false;
  int _driftStep = 0;
  int _session = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final enabled = TickerMode.valuesOf(context).enabled;
    if (enabled == _enabled) return;

    _enabled = enabled;
    if (enabled) {
      WidgetsBinding.instance.addObserver(this);
    } else {
      WidgetsBinding.instance.removeObserver(this);
    }
    _sync();
  }

  @override
  void didUpdateWidget(ScreenSaverScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.now != oldWidget.now) _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Inactive windows are still visible. Only cross the visibility boundary
    // once, even when hidden, paused and resumed arrive between two frames.
    if (_visible(state) != (_time != null)) setState(_sync);
  }

  bool _visible(AppLifecycleState? state) =>
      _enabled &&
      (state == null ||
          state == AppLifecycleState.resumed ||
          state == AppLifecycleState.inactive);

  void _sync() {
    _timer?.cancel();
    if (!_visible(WidgetsBinding.instance.lifecycleState)) {
      _time = null;
      return;
    }

    // A pause and resume can share a frame. Drop any half-flipped old cards.
    if (_time == null) _session++;
    _time = _readAndSchedule();
  }

  DateTime _readAndSchedule() {
    final now = widget.now();
    // Count from the current second, even in a repeated local hour. Round
    // the delay up to whole milliseconds so Timer never truncates it to zero.
    final delay = Duration(
      seconds: Duration.secondsPerMinute - now.second,
      milliseconds: -now.millisecond,
    );
    _timer = Timer(delay, _tick);
    return now;
  }

  void _tick() {
    final previous = _time!;
    final now = _readAndSchedule();
    if (DateUtils.isSameDay(now, previous) &&
        now.hour == previous.hour &&
        now.minute == previous.minute) {
      return;
    }

    setState(() {
      _time = now;
      _driftStep++;
    });
  }

  @override
  void dispose() {
    if (_enabled) WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = _time;
    if (now == null) return const ColoredBox(color: AppColors.black);

    final locale = AppLocalizations.of(context)!.localeName;
    final sizeClass = locator<ScreenService>().sizeClass;
    final accent =
        Theme.of(context).extension<AppAccentTheme>()?.accent ??
        AppAccents.current;
    // Always on black: the dark theme's colours, whatever the theme.
    final digitColor = AppAccentPalette.of(accent, Brightness.dark).text;
    final dateColor = AppNeutralPalette.of(Brightness.dark).textMuted;
    final amplitude = BurnInDriftMetrics.amplitudeFor(sizeClass);

    return Material(
      color: AppColors.black,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final digitWidth = ScreenSaverMetrics.digitWidthFor(
            constraints.biggest,
            AppSpacings.scale(ScreenSaverMetrics.paddingFor(sizeClass)),
          );

          return Center(
            child: Transform.translate(
              offset: BurnInDrift.offsetAt(
                _driftStep,
                Offset(
                  AppSpacings.scale(amplitude.dx),
                  AppSpacings.scale(amplitude.dy),
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                spacing:
                    digitWidth *
                    FlipClockMetrics.heightShare *
                    ScreenSaverMetrics.dateGapShare,
                children: [
                  Semantics(
                    label: DateFormat('HH:mm', locale).format(now),
                    child: ExcludeSemantics(
                      child: FlipClock(
                        key: ValueKey(_session),
                        time: now,
                        digitWidth: digitWidth,
                        digitColor: digitColor,
                      ),
                    ),
                  ),
                  Text(
                    DateFormat.MMMMEEEEd(locale).format(now),
                    style: TextStyle(
                      fontSize: AppSpacings.scale(
                        ScreenSaverMetrics.dateFor(sizeClass),
                      ),
                      fontWeight: FontWeight.w500,
                      color: dateColor,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
