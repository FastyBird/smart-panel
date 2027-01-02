import 'dart:async';

import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_announcement.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_board.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_backdrop.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_panel.dart';
import 'package:flutter/material.dart';

/// The signage board's sizes (design canvas "Ambient", signage).
class SignageMetrics {
  SignageMetrics._();

  /// The sky takes 42 % of the width in landscape, else 34 % of the height
  /// (46 % on a square panel).
  static const double skyRowShare = 0.42;
  static const double skyColumnShare = 0.34;
  static const double skySquareShare = 0.46;

  /// The padding: 10 / 20 / 32.
  static double paddingFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 10,
    ScreenSizeClass.regular => 20,
    ScreenSizeClass.expanded => 32,
  };

  /// The gap: 4 / 8 / 14.
  static double gapFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 4,
    ScreenSizeClass.regular => 8,
    ScreenSizeClass.expanded => 14,
  };

  /// The board's title: 12 / 16 / 22.
  static double titleFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 12,
    ScreenSizeClass.regular => 16,
    ScreenSizeClass.expanded => 22,
  };

  /// The date: 10 / 14 / 18.
  static double dateFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 10,
    ScreenSizeClass.regular => 14,
    ScreenSizeClass.expanded => 18,
  };

  /// The clock: 34 % of the sky's width and at most 42 % of its height.
  static const double clockWidthShare = 0.34;
  static const double clockHeightShare = 0.42;
}

/// The signage board (spec §14): the sky with the board's title, the clock,
/// the date and the weather, then the announcements.
///
/// A display in a signage space shows only this board: no deck, no controls,
/// and it never sleeps (see `DeckService.isSignage`). Its content moves a few
/// px every minute against burn-in.
///
/// Only the active announcements delivered with this board are rendered.
class SignageInfoPanelOverviewPage extends StatelessWidget {
  final SystemViewItem viewItem;

  const SignageInfoPanelOverviewPage({super.key, required this.viewItem});

  @override
  Widget build(BuildContext context) {
    if (locator.isRegistered<DisplaySnapshotService>()) {
      final snapshots = locator<DisplaySnapshotService>();
      return ListenableBuilder(
        listenable: snapshots,
        builder: (_, _) => _buildBoard(context, snapshots.current?.board),
      );
    }
    return _buildBoard(context, null);
  }

  Widget _buildBoard(
    BuildContext context,
    DisplaysModuleDataSnapshotBoard? board,
  ) {
    final screen = locator<ScreenService>();

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: LayoutBuilder(
        builder: (context, constraints) {
          final size = constraints.biggest;
          final square = screen.isSquare;
          final row = size.width > size.height && !square;

          return SkyPanel(
            landscape: row,
            builder: (context, sky) => _Board(
              board: board,
              title: viewItem.title,
              sky: sky,
              size: size,
              row: row,
              square: square,
            ),
          );
        },
      ),
    );
  }
}

class _Board extends StatelessWidget {
  const _Board({
    required this.board,
    required this.title,
    required this.sky,
    required this.size,
    required this.row,
    required this.square,
  });

  final DisplaysModuleDataSnapshotBoard? board;
  final String title;
  final SkyPanelData sky;
  final Size size;
  final bool row;
  final bool square;

  @override
  Widget build(BuildContext context) {
    final sizeClass = sky.sizeClass;
    final skyBasis = row
        ? size.width * SignageMetrics.skyRowShare
        : size.height *
              (square
                  ? SignageMetrics.skySquareShare
                  : SignageMetrics.skyColumnShare);
    final skySize = row
        ? Size(skyBasis, size.height)
        : Size(size.width, skyBasis);
    final padding = EdgeInsets.all(
      AppSpacings.scale(SignageMetrics.paddingFor(sizeClass)),
    );
    final amplitude = BurnInDriftMetrics.amplitudeFor(sizeClass);

    Widget layout(Widget skyPart, Widget rest) => Flex(
      direction: row ? Axis.horizontal : Axis.vertical,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          width: row ? skyBasis : null,
          height: row ? null : skyBasis,
          child: skyPart,
        ),
        Expanded(child: rest),
      ],
    );

    return Stack(
      fit: StackFit.expand,
      children: [
        // The sky stays put; only the content drifts.
        layout(ClipRect(child: SkyBackdrop(look: sky.look)), const SizedBox()),
        BurnInDrift(
          amplitude: Offset(
            AppSpacings.scale(amplitude.dx),
            AppSpacings.scale(amplitude.dy),
          ),
          child: layout(
            Padding(
              padding: padding,
              child: _SkyContent(
                title: title,
                sky: sky,
                clock: [
                  skySize.width * SignageMetrics.clockWidthShare,
                  skySize.height * SignageMetrics.clockHeightShare,
                ].reduce((a, b) => a < b ? a : b),
                showClock: board?.showClock ?? true,
                showWeather: !square && (board?.showWeather ?? true),
              ),
            ),
            Padding(
              padding: padding,
              child: board?.showAnnouncements == false
                  ? const SizedBox()
                  : _Announcements(sizeClass: sizeClass, board: board),
            ),
          ),
        ),
      ],
    );
  }
}

/// The title, the clock, the date and the weather, in the sky's colours.
class _SkyContent extends StatelessWidget {
  const _SkyContent({
    required this.title,
    required this.sky,
    required this.clock,
    required this.showClock,
    required this.showWeather,
  });

  final String title;
  final SkyPanelData sky;
  final double clock;
  final bool showClock;
  final bool showWeather;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final sizeClass = sky.sizeClass;
    final color = sky.look.text;
    final meridiem = sky.meridiem;
    final weather = sky.weather;

    // A short panel or enlarged text scales the block down, never clips it.
    // A long title is cut at the sky's width instead of shrinking the clock.
    return LayoutBuilder(
      builder: (context, constraints) => FittedBox(
        fit: BoxFit.scaleDown,
        alignment: AlignmentDirectional.centerStart,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpacings.scale(SignageMetrics.gapFor(sizeClass)),
          children: [
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: constraints.maxWidth),
              child: Text(
                title.isEmpty ? localizations.signage_default_title : title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: color,
                  fontSize: AppSpacings.scale(
                    SignageMetrics.titleFor(sizeClass),
                  ),
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            if (showClock)
              Text.rich(
                TextSpan(
                  text: sky.time,
                  children: [
                    if (meridiem != null)
                      TextSpan(
                        text: ' $meridiem',
                        style: TextStyle(
                          fontFamily: DefaultTextStyle.of(
                            context,
                          ).style.fontFamily,
                          fontSize: clock * SkyPanelMetrics.meridiemShare,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                  ],
                ),
                maxLines: 1,
                style: TextStyle(
                  color: color,
                  fontFamily: AppNumeralFont.family,
                  fontSize: clock,
                  fontWeight: AppNumeralFont.display,
                  height: SkyPanelMetrics.clockLineHeight,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            Text(
              sky.date,
              maxLines: 1,
              style: TextStyle(
                color: color,
                fontSize: AppSpacings.scale(SignageMetrics.dateFor(sizeClass)),
                fontWeight: FontWeight.w500,
              ),
            ),
            if (showWeather && weather != null)
              SkyWeatherCard(
                look: sky.look,
                weather: weather,
                sizeClass: sizeClass,
              ),
          ],
        ),
      ),
    );
  }
}

/// Announcement text is read-only and carries no external feed URL.
class _Announcements extends StatefulWidget {
  const _Announcements({required this.sizeClass, required this.board});

  final DisplaysModuleDataSnapshotBoard? board;

  final ScreenSizeClass sizeClass;

  @override
  State<_Announcements> createState() => _AnnouncementsState();
}

class _AnnouncementsState extends State<_Announcements>
    with WidgetsBindingObserver {
  Timer? _boundary;
  List<DisplaysModuleDataSnapshotAnnouncement> _items = [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _schedule();
  }

  @override
  void didUpdateWidget(_Announcements oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.board != oldWidget.board) _schedule();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) setState(_schedule);
  }

  void _schedule() {
    _boundary?.cancel();
    final now = DateTime.now();
    DateTime? next;
    _items = [];
    for (final item
        in widget.board?.announcements ??
            const <DisplaysModuleDataSnapshotAnnouncement>[]) {
      final from = item.activeFrom;
      final until = item.activeUntil;
      if (until != null && !now.isBefore(until)) continue;
      final upcoming = from != null && from.isAfter(now);
      if (!upcoming) _items.add(item);
      final boundary = upcoming ? from : until;
      if (boundary != null && (next == null || boundary.isBefore(next))) {
        next = boundary;
      }
    }
    if (next != null) {
      _boundary = Timer(next.difference(now), () => setState(_schedule));
    }
  }

  @override
  void dispose() {
    _boundary?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final sizeClass = widget.sizeClass;
    final configured = widget.board != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.scale(SignageMetrics.gapFor(sizeClass)),
      children: [
        SectionLabel(label: localizations.signage_announcements),
        if (_items.isNotEmpty)
          Expanded(
            child: ListView(
              children: [
                for (final item in _items)
                  Padding(
                    padding: EdgeInsets.only(
                      bottom: AppSpacings.scale(
                        SignageMetrics.gapFor(sizeClass),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.title,
                          style: Theme.of(context).textTheme.titleSmall,
                        ),
                        if (item.body case final body?) Text(body),
                      ],
                    ),
                  ),
              ],
            ),
          )
        else
          Expanded(
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: StateTemplate(
                  state: configured
                      ? AppScreenState.empty
                      : AppScreenState.notConfigured,
                  title: configured
                      ? localizations.signage_announcements_empty
                      : localizations.signage_announcements_not_set_up,
                  message: configured
                      ? localizations.signage_announcements_empty_hint
                      : '',
                  sizeClass: sizeClass,
                ),
              ),
            ),
          ),
      ],
    );
  }
}
