// Sensor detail: one layout for a sensor device and for a single sensor
// channel of any other device (design canvas "9 · Device details", the sensor
// boards).
//
// - Header: the name and whether the sensor reports.
// - Hero: the value, how it changed, its history as bars and the period.
// - List: the device's channels, and the period's statistics or, for a state
//   (open, detected), its events.

import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/offline_note.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_freshness.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_history.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_number_format.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_channels_section.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_data.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_history_chart.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/presentation/measurement_diagnostics.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The sensor detail's sizes, in design px, and times.
class SensorDetailMetrics {
  SensorDetailMetrics._();

  /// A portrait hero keeps at least this height: the value, the chart and the
  /// period.
  static double minHeroHeightFor(ScreenSizeClass c) => switch (c) {
    ScreenSizeClass.compact => 168,
    ScreenSizeClass.regular => 230,
    ScreenSizeClass.expanded => 320,
  };

  /// The events in the list; a row opens the others.
  static const int listedEvents = 5;

  /// How often ages move on, and how often the history loads again.
  static const Duration ageInterval = Duration(seconds: 30);
  static const Duration reloadInterval = Duration(minutes: 5);

  /// How many changes the page remembers; the history has the older ones, to
  /// the bucket.
  static const int keptChanges = 1000;
}

/// The detail of one of [sensors]; the others are its list.
class SensorDetailView extends StatefulWidget {
  const SensorDetailView({
    super.key,
    required this.title,
    required this.icon,
    required this.sensors,
    this.selectedId,
    this.onSelect,
    this.source,
    this.isOnline = true,
    this.lastSeen,
    this.config,
    this.onBack,
    this.now = DateTime.now,
  });

  final String title;
  final IconData icon;

  /// The device's sensors; more than one makes a list to pick from.
  final List<SensorData> sensors;

  /// The channel shown; the first sensor without one.
  final String? selectedId;
  final ValueChanged<String>? onSelect;

  /// Where the sensor is, for the header's second line, when [title] does not
  /// name the device.
  final String? source;

  final bool isOnline;

  /// When the device was last heard from; it shows as an age, which moves on
  /// while the page is open.
  final DateTime? lastSeen;
  final DeviceDetailConfig? config;
  final VoidCallback? onBack;

  /// The clock; a test sets its own.
  final DateTime Function() now;

  @override
  State<SensorDetailView> createState() => _SensorDetailViewState();
}

class _SensorDetailViewState extends State<SensorDetailView> {
  static const _ranges = [
    TimeRange.oneHour,
    TimeRange.oneDay,
    TimeRange.sevenDays,
    TimeRange.thirtyDays,
  ];

  final ScreenService _screenService = locator<ScreenService>();
  final PropertyTimeseriesService _timeseriesService =
      locator<PropertyTimeseriesService>();

  /// Bumped on every change, so the open sheets follow the sensor.
  final ValueNotifier<int> _version = ValueNotifier(0);

  /// The sheets opened over the page; they close with it.
  final Set<Route<dynamic>> _routes = {};

  TimeRange _range = TimeRange.oneDay;

  /// The last history that loaded, and the period it is of: while another
  /// period loads, the old one stays, in grey.
  PropertyTimeseries? _history;

  /// The level when [_history] was asked for.
  TimeseriesPoint? _heldLevel;

  /// The newest of [_changes] when [_history] was asked for; null for a level.
  DateTime? _statesUntil;

  /// The changes that this page saw. A bucket of the history does not say when
  /// a value in it changed, so they stay when it loads again.
  final List<SensorChange> _changes = [];

  /// The points of [_history] with those; null until they are needed again.
  List<TimeseriesPoint>? _points;
  TimeRange _historyRange = TimeRange.oneDay;
  bool _loading = false;
  bool _failed = false;

  /// Whether a request is under way, a quiet one too.
  bool _inFlight = false;

  /// Whether the first value came while a request was under way, which may
  /// have missed it.
  bool _again = false;

  /// Counts the requests, so a late answer to an old one is dropped.
  int _request = 0;

  Timer? _timer;
  int _ticks = 0;
  bool _bumpScheduled = false;

  SensorData? get _sensor => _sensorOf(widget);

  static SensorData? _sensorOf(SensorDetailView view) =>
      view.sensors.where((s) => s.channel.id == view.selectedId).firstOrNull ??
      view.sensors.firstOrNull;

  bool get _showsHeader => widget.config?.showHeader ?? true;

  // --------------------------------------------------------------------------
  // LIFECYCLE
  // --------------------------------------------------------------------------

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
  }

  /// A virtual reading expires on its own, so it is checked every second.
  void _tick() {
    _ticks++;
    if (_sensor?.property?.valueState?.producer != null ||
        _ticks % SensorDetailMetrics.ageInterval.inSeconds == 0) {
      _changed(() {});
    }
    if (_ticks % SensorDetailMetrics.reloadInterval.inSeconds == 0) {
      _load(quiet: true);
    }
  }

  @override
  void didUpdateWidget(covariant SensorDetailView oldWidget) {
    super.didUpdateWidget(oldWidget);
    final before = _sensorOf(oldWidget);
    final sensor = _sensor;
    if (before?.channel.id != sensor?.channel.id ||
        before?.property?.id != sensor?.property?.id) {
      _range = TimeRange.oneDay;
      _history = null;
      _changes.clear();
      _load();
    } else if (sensor != null && _liveOf(sensor) != _liveOf(before!)) {
      // A value that comes back after none may have been there before, so that
      // is no change. But when the history has none, it has one now.
      final (from, to) = (_readingOf(before), _readingOf(sensor));
      if (from == null && to != null) {
        _again = _inFlight;
        if (!_inFlight && _hasNoPoints) _load(quiet: true);
      } else if (from != null && to != null) {
        _changes.add(SensorChange(from: from, to: to));
        if (_changes.length > SensorDetailMetrics.keptChanges) {
          _changes.removeAt(0);
        }
        _points = null;
      }
    }
    _scheduleBump();
  }

  @override
  void dispose() {
    _timer?.cancel();
    final routes = [..._routes];
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final route in routes) {
        if (route.isActive) route.navigator?.removeRoute(route);
      }
    });
    _version.dispose();
    super.dispose();
  }

  void _changed(VoidCallback change) {
    setState(change);
    _version.value++;
  }

  /// The sheets are other routes: they may not rebuild while this page
  /// builds, so they hear of it after the frame.
  void _scheduleBump() {
    if (_bumpScheduled) return;
    _bumpScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _bumpScheduled = false;
      if (mounted) _version.value++;
    });
  }

  void _track(BuildContext routeContext) {
    final route = ModalRoute.of(routeContext);
    if (route != null) _routes.add(route);
  }

  // --------------------------------------------------------------------------
  // HISTORY
  // --------------------------------------------------------------------------

  bool get _hasNoPoints {
    final sensor = _sensor;

    return sensor == null || (_historyOf(sensor)?.isEmpty ?? true);
  }

  /// Loads the history of [_range]. A [quiet] load shows nothing until it is
  /// done, and keeps what there is when it fails.
  Future<void> _load({bool quiet = false}) async {
    final sensor = _sensor;
    final property = sensor?.property;
    if (sensor == null || property == null) {
      _request++;
      _inFlight = false;
      _loading = false;
      _failed = false;
      return;
    }
    // The request under way brings the newest points anyway.
    if (quiet && _inFlight) return;

    final request = ++_request;
    final range = _range;
    final held = _isState(sensor) ? null : _readingOf(sensor);
    final statesUntil = _isState(sensor) ? _changes.lastOrNull?.to.time : null;
    _inFlight = true;
    _again = false;
    if (!quiet) {
      _loading = true;
      _failed = false;
    }

    PropertyTimeseries? history;
    try {
      history = await _timeseriesService.getTimeseries(
        channelId: sensor.channel.id,
        propertyId: property.id,
        timeRange: range,
        states: _isState(sensor),
      );
    } catch (_) {
      history = null;
    }
    if (!mounted || request != _request) return;
    // The gateway also answers with no points when it could not read them.
    // What was there before still holds. The same goes for an answer that
    // lacks the value the range starts with.
    final emptied =
        (history?.isEmpty ?? false) && !(_historyOf(sensor)?.isEmpty ?? true);
    final cut =
        !(history?.isComplete ?? true) && (_history?.isComplete ?? false);
    if (quiet && (emptied || cut)) history = null;

    _inFlight = false;
    _changed(() {
      _loading = false;
      if (history != null) {
        _history = history;
        _heldLevel = held;
        _statesUntil = statesUntil;
        _points = null;
        _historyRange = range;
        _failed = false;
      } else if (!quiet) {
        _history = null;
        _failed = true;
      }
    });
    if (_again && _hasNoPoints) unawaited(_load(quiet: true));
  }

  void _selectRange(TimeRange range) {
    if (range == _range) return;
    _changed(() {
      _range = range;
      _load();
    });
  }

  void _retry() => _changed(() {
    _load();
  });

  SensorHistory? _historyOf(SensorData sensor) {
    final history = _history;
    if (history == null) return null;

    return SensorHistory(
      range: _historyRange,
      now: widget.now(),
      points: _points ??= SensorHistory.merge(
        history.points,
        bucket: TimeRange.widthOf(
          _isState(sensor) ? _historyRange.stateBucket : _historyRange.bucket,
        ),
        bucketsFrom: history.bucketsFrom,
        held: _heldLevel,
        changes: _changes,
        statesUntil: _statesUntil,
      ),
      live: _liveOf(sensor),
      liveSince: sensor.property?.lastUpdated,
      isBinary: _isBinary(sensor),
    );
  }

  // --------------------------------------------------------------------------
  // VALUE
  // --------------------------------------------------------------------------

  bool _isBinary(SensorData sensor) =>
      sensor.isDetection != null ||
      sensor.property?.dataType == DevicesModuleDataType.valueBool;

  /// Whether the sensor has states ("Open", "Good") and not a level: they
  /// make events instead of a chart.
  bool _isState(SensorData sensor) =>
      _isBinary(sensor) ||
      switch (sensor.property?.dataType) {
        DevicesModuleDataType.valueEnum || DevicesModuleDataType.string => true,
        _ => false,
      };

  /// What the sensor reads now: a number, a yes or no, or a state's name.
  /// Null without a valid reading.
  Object? _liveOf(SensorData sensor) {
    final property = sensor.property;
    final value = property?.value;
    if (property == null || value == null) return null;
    if (sensor.isDetection case final detected?) return detected;

    final format =
        sensor.valueFormatter ??
        SensorUtils.valueFormatterForCategory(sensor.channel.category);
    final text = format(property);
    if (text == null) return null;

    return switch (value) {
      BooleanValueType(:final value) when _isBinary(sensor) => value,
      NumberValueType(:final value) when !_isState(sensor) => value.toDouble(),
      // A named state may be called "True" or "01": it stays the name that was
      // sent, as it does in the history.
      NumberValueType(:final value, :final source) =>
        source ?? TimeseriesPoint.nameOf(value),
      BooleanValueType(:final value, :final source) =>
        source ?? TimeseriesPoint.nameOf(value),
      StringValueType(:final value) => value,
      _ => text,
    };
  }

  /// What the sensor reads now, as a point of its history at the time it was
  /// last reported; null without a valid reading.
  TimeseriesPoint? _readingOf(SensorData sensor) {
    final time = sensor.property?.lastUpdated ?? widget.now();

    return switch (_liveOf(sensor)) {
      final double level => TimeseriesPoint(time: time, numericValue: level),
      final bool state => TimeseriesPoint(
        time: time,
        numericValue: state ? 1 : 0,
      ),
      final String name => TimeseriesPoint(
        time: time,
        numericValue: 0,
        text: name,
      ),
      _ => null,
    };
  }

  SensorNumberFormat _formatOf(SensorData sensor) => SensorNumberFormat.of(
    sensor.channel.category,
    units: DisplayUnits.fromLocator(),
    unit: sensor.unit,
    property: sensor.property,
  );

  String _stateLabel(AppLocalizations l, SensorData sensor, Object state) =>
      state is bool
      ? SensorUtils.translateBinaryState(
          l,
          sensor.channel.category,
          state,
          short: false,
        )
      : SensorUtils.translateSensorValue(
          l,
          '$state',
          sensor.channel.category,
          short: false,
        );

  /// The value and its unit; "–" without one.
  (String, String?) _valueOf(AppLocalizations l, SensorData sensor) {
    final live = _liveOf(sensor);
    if (live == null) return ('–', null);
    if (live is! double) return (_stateLabel(l, sensor, live), null);
    final format = _formatOf(sensor);

    return (format.number(live), format.suffix);
  }

  String _nameOf(SensorData sensor) =>
      sensor.channel.hasName ? sensor.channel.name : sensor.label;

  String _clock(BuildContext context, DateTime time) => thermostatClock(
    time,
    now: widget.now(),
    locale: Localizations.localeOf(context).toString(),
    twelveHour: thermostatUsesTwelveHourClock(),
  );

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final sensor = _sensor;

    return ListenableBuilder(
      listenable: _screenService,
      builder: (context, _) {
        final sizeClass = _screenService.sizeClass;
        final pad = DeviceLayoutMetrics.pad(sizeClass);

        final Widget content;
        if (sensor == null) {
          content = Center(
            child: SingleChildScrollView(
              padding: EdgeInsets.all(pad),
              child: StateTemplate(
                key: const ValueKey('sensor-empty'),
                state: AppScreenState.empty,
                icon: widget.icon,
                title: localizations.sensor_empty_no_data,
              ),
            ),
          );
        } else {
          content = Padding(
            padding: EdgeInsets.only(top: _showsHeader ? 0 : pad),
            child: DeviceDetailLayout(
              sizeClass: sizeClass,
              minHeroHeight: SensorDetailMetrics.minHeroHeightFor(sizeClass),
              hero: _buildHero(context, sensor, sizeClass),
              sections: _buildSections(context, sensor, sizeClass),
            ),
          );
        }

        final body = Stack(
          children: [
            Positioned.fill(child: content),
            if (!widget.isOnline)
              DeviceOfflineState(
                isDark: theme.brightness == Brightness.dark,
                lastSeenText: _lastSeenText(localizations),
              ),
          ],
        );

        if (!_showsHeader) return body;

        return Scaffold(
          backgroundColor: theme.neutrals.surfacePage,
          body: SafeArea(
            child: Column(
              children: [
                _buildHeader(context, localizations, sensor),
                Expanded(child: body),
              ],
            ),
          ),
        );
      },
    );
  }

  // --------------------------------------------------------------------------
  // HEADER
  // --------------------------------------------------------------------------

  Widget _buildHeader(
    BuildContext context,
    AppLocalizations localizations,
    SensorData? sensor,
  ) {
    final theme = Theme.of(context);
    final (status, line) = _stateLine(localizations, sensor);
    final showBack = widget.config?.showBackButton ?? true;

    return PageHeader(
      title: widget.config?.titleOverride ?? widget.title,
      subtitle: outcomeLine([widget.source, line]),
      subtitleIcon: status == null ? null : MdiIcons.alert,
      subtitleColor: status == null ? null : theme.status(status).text,
      onBack: showBack
          ? (widget.onBack ?? () => Navigator.of(context).pop())
          : null,
      icon: widget.config?.iconOverride ?? widget.icon,
      iconColor: widget.isOnline ? ThemeColors.sensors : ThemeColors.neutral,
      trailing: buildCombinedTrailing(
        config: widget.config,
        // On the square the list leaves the body: a button opens it.
        deviceTrailing: sensor == null || DeviceDetailLayout.showsSections()
            ? null
            : HeaderIconButton(
                key: const ValueKey('sensor-list'),
                icon: MdiIcons.dotsHorizontal,
                semanticLabel: localizations.thermostat_details,
                onTap: _showSectionsSheet,
              ),
      ),
    );
  }

  String? _lastSeenText(AppLocalizations l) {
    final lastSeen = widget.lastSeen;

    return lastSeen == null
        ? null
        : DatetimeUtils.formatTimeAgo(lastSeen, l, now: widget.now());
  }

  /// The header's state: what is wrong, or that the sensor reports and when
  /// it last did.
  (AppStatus?, String) _stateLine(AppLocalizations l, SensorData? sensor) {
    if (!widget.isOnline) {
      return (AppStatus.warning, offlineLine(l, _lastSeenText(l)));
    }
    if (sensor == null) return (null, '');

    final live = _liveOf(sensor);
    // An alarm shows even while the level it belongs to has no value.
    if (sensor.isAlert ?? false) {
      return (
        AppStatus.danger,
        sensor.alertLabel ??
            (live == null ? l.outcome_no_data : _stateLabel(l, sensor, live)),
      );
    }
    if (live == null) return (AppStatus.warning, l.outcome_no_data);

    // A door that stays shut has nothing new to say: only levels get old.
    final updated = sensor.property?.lastUpdated;
    final ageing = SensorFreshnessUtils.categoryOf(sensor.channel.category);
    if (_isState(sensor) || updated == null) {
      return (null, l.sensor_detail_reporting);
    }
    final now = widget.now();
    final age = SensorFreshnessUtils.formatAge(now.difference(updated), l);
    if (ageing != null &&
        SensorFreshnessUtils.evaluate(updated, ageing, now: now) ==
            SensorFreshness.stale) {
      return (AppStatus.warning, l.sensor_detail_last_update(age));
    }

    return (null, outcomeLine([l.sensor_detail_reporting, age]));
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------

  Widget _buildHero(
    BuildContext context,
    SensorData sensor,
    ScreenSizeClass sizeClass,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final (value, unit) = _valueOf(localizations, sensor);
    final history = _historyOf(sensor);
    final showsChart = !_isState(sensor) && sensor.property != null;

    return HeroCard.slots(
      key: const ValueKey('sensor-hero'),
      fill: true,
      sizeClass: sizeClass,
      caption: _nameOf(sensor),
      value: value,
      unit: unit,
      isWord: _liveOf(sensor) is! double && _liveOf(sensor) != null,
      dimmed: !widget.isOnline || _liveOf(sensor) == null,
      feedback: _buildFeedback(context, sensor, history, sizeClass),
      rows: [
        if (showsChart)
          SizedBox(
            height: AppSpacings.scale(
              SensorHistoryChartMetrics.heightFor(sizeClass),
            ),
            child: _buildChart(context, sensor, history, sizeClass),
          ),
      ],
      rowsHeight: showsChart
          ? SensorHistoryChartMetrics.heightFor(sizeClass)
          : 0,
      buttons: sensor.property == null
          ? null
          : ModeSelector<TimeRange>(
              key: const ValueKey('sensor-range'),
              modes: [
                for (final range in _ranges)
                  ModeOption(
                    value: range,
                    icon: MdiIcons.history,
                    label: switch (range) {
                      TimeRange.oneHour => localizations.sensor_ui_period_1h,
                      TimeRange.sevenDays => localizations.sensor_ui_period_7d,
                      TimeRange.thirtyDays =>
                        localizations.sensor_ui_period_30d,
                      _ => localizations.sensor_ui_period_24h,
                    },
                  ),
              ],
              selectedValue: _range,
              onChanged: _selectRange,
              color: ThemeColors.sensors,
              showIcon: false,
              segmentMinHeight: HeroCardMetrics.of(sizeClass).buttonsHeight,
            ),
    );
  }

  /// The line under the value: a virtual sensor's quality, what is wrong, or
  /// how the value changed.
  ///
  /// Without the header the square has no button for the list, so there the
  /// line opens it.
  Widget? _buildFeedback(
    BuildContext context,
    SensorData sensor,
    SensorHistory? history,
    ScreenSizeClass sizeClass,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final opensList = !_showsHeader && !DeviceDetailLayout.showsSections();
    final quality = _qualityOf(sensor);

    var warning = false;
    String? text;
    if (quality != null) {
      text = _qualityLine(localizations, quality);
      warning = quality != PropertyProducerQuality.good;
    } else if (!_isState(sensor) && sensor.alertLabel != null) {
      text = sensor.alertLabel;
      warning = sensor.isAlert ?? false;
    } else if (widget.isOnline) {
      text = _changeLine(context, sensor, history);
    }

    if (text == null) {
      if (!opensList) return null;
      text = localizations.thermostat_details;
    }

    return HeroFeedback(
      key: const ValueKey('sensor-feedback'),
      text: text,
      warning: warning,
      keep: warning,
      sizeClass: sizeClass,
      semanticLabel: localizations.outcome_show_details(text),
      onTap: opensList
          ? _showSectionsSheet
          : quality != null
          ? _showDiagnosticsSheet
          : null,
    );
  }

  /// "Up 0.3° in the last hour", or "Since 16:05" for a state.
  String? _changeLine(
    BuildContext context,
    SensorData sensor,
    SensorHistory? history,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final live = _liveOf(sensor);
    if (history == null || live == null) return null;

    if (live is! double) {
      final since = history.since;

      return since == null
          ? null
          : localizations.sensor_detail_since(_clock(context, since));
    }

    final hourAgo = history.hourAgo;
    if (hourAgo == null) return null;
    final change = _formatOf(sensor).change(hourAgo, live);

    return change == null
        ? localizations.sensor_detail_steady_hour
        : change.up
        ? localizations.sensor_detail_up_hour(change.text)
        : localizations.sensor_detail_down_hour(change.text);
  }

  Widget _buildChart(
    BuildContext context,
    SensorData sensor,
    SensorHistory? history,
    ScreenSizeClass sizeClass,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;

    if (_failed) {
      return Center(
        child: HeroFeedback(
          key: const ValueKey('sensor-history-retry'),
          text: outcomeLine([
            localizations.sensor_history_failed,
            localizations.action_retry,
          ]),
          warning: true,
          sizeClass: sizeClass,
          onTap: _retry,
        ),
      );
    }
    if (history != null && history.isEmpty && !_loading) {
      return Center(
        child: Text(
          key: const ValueKey('sensor-history-empty'),
          _liveOf(sensor) == null
              ? localizations.outcome_no_data
              : localizations.sensor_history_empty,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: AppFontSize.small,
            color: neutrals.textSecondary,
          ),
        ),
      );
    }

    final now = widget.now();
    final locale = Localizations.localeOf(context).toString();
    // The old bars stay, in grey, while another period loads; the first load
    // has even ones.
    final bars = history == null || history.isEmpty
        ? List<double?>.filled(SensorHistory.barsFor(_range), 0.5)
        : SensorHistory.heights(history.bars());
    final range = history == null ? _range : history.range;
    String at(DateTime time) => range.duration.inDays > 1
        ? DateFormat.MMMd(locale).format(time)
        : DateFormat(
            thermostatUsesTwelveHourClock() ? 'h:mm a' : 'HH:mm',
            locale,
          ).format(time);

    return SensorHistoryChart(
      key: const ValueKey('sensor-chart'),
      bars: bars,
      axis: [
        at(now.subtract(range.duration)),
        at(now.subtract(range.duration ~/ 2)),
        localizations.sensor_chart_label_now,
      ],
      sizeClass: sizeClass,
      muted: _loading || history == null,
      semanticLabel: _loading && history == null
          ? localizations.state_loading
          : outcomeLine([_nameOf(sensor), _rangeLabel(localizations, range)]),
    );
  }

  static String _rangeLabel(AppLocalizations l, TimeRange range) =>
      switch (range) {
        TimeRange.oneHour => l.sensor_range_hour,
        TimeRange.sevenDays => l.sensor_range_week,
        TimeRange.thirtyDays => l.sensor_range_month,
        _ => l.sensor_range_day,
      };

  // --------------------------------------------------------------------------
  // LIST
  // --------------------------------------------------------------------------

  List<DeviceSideSection> _buildSections(
    BuildContext context,
    SensorData sensor,
    ScreenSizeClass sizeClass, {
    bool sheet = false,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final history = _historyOf(sensor);

    void closeSheet() {
      if (sheet && Navigator.of(context).canPop()) Navigator.of(context).pop();
    }

    return [
      if (widget.sensors.length > 1)
        DeviceSideSection(
          label: localizations.device_channels,
          rows: [
            for (final item in widget.sensors)
              AppListRow(
                key: ValueKey('sensor-channel-${item.channel.id}'),
                title: _nameOf(item),
                icon: item.isAlert ?? false ? MdiIcons.alert : null,
                warning: item.isAlert ?? false,
                selected: item.channel.id == sensor.channel.id,
                sizeClass: sizeClass,
                trailing: _rowValue(context, _valueText(localizations, item)),
                onTap: () {
                  widget.onSelect?.call(item.channel.id);
                  closeSheet();
                },
              ),
          ],
        ),
      if (sensor.property != null)
        _isState(sensor)
            ? _buildEvents(context, sensor, history, sizeClass, closeSheet)
            : _buildStatistics(context, sensor, history, sizeClass),
      if (_qualityOf(sensor) case final quality? when sheet && !_showsHeader)
        DeviceSideSection(
          label: localizations.thermostat_details,
          rows: [
            AppListRow(
              key: const ValueKey('sensor-quality-row'),
              title: _qualityLine(localizations, quality),
              sizeClass: sizeClass,
              trailing: Icon(MdiIcons.chevronRight),
              onTap: () {
                closeSheet();
                _showDiagnosticsSheet();
              },
            ),
          ],
        ),
    ];
  }

  String _valueText(AppLocalizations l, SensorData sensor) {
    final (value, unit) = _valueOf(l, sensor);

    return '$value${unit ?? ''}';
  }

  Widget _rowValue(BuildContext context, String text) => Padding(
    padding: EdgeInsetsDirectional.only(end: AppSpacings.pMd),
    child: Text(
      text,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        fontSize: AppFontSize.small,
        fontWeight: FontWeight.w500,
        color: Theme.of(context).neutrals.textSecondary,
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
    ),
  );

  DeviceSideSection _buildStatistics(
    BuildContext context,
    SensorData sensor,
    SensorHistory? history,
    ScreenSizeClass sizeClass,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final format = _formatOf(sensor);

    Widget row(String key, String label, double? value) => AppListRow(
      key: ValueKey('sensor-$key'),
      title: label,
      sizeClass: sizeClass,
      trailing: _rowValue(context, value == null ? '–' : format.text(value)),
    );

    return DeviceSideSection(
      label: _rangeLabel(
        localizations,
        history == null ? _range : history.range,
      ),
      rows: [
        row('min', localizations.sensor_ui_min, history?.lowest),
        row('max', localizations.sensor_ui_max, history?.highest),
        row('avg', localizations.sensor_ui_avg, history?.average),
      ],
    );
  }

  /// The newest events, and a row for all of them when there are more.
  DeviceSideSection _buildEvents(
    BuildContext context,
    SensorData sensor,
    SensorHistory? history,
    ScreenSizeClass sizeClass,
    VoidCallback closeSheet,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final events = history?.events ?? const <SensorEvent>[];
    final List<Widget> rows;

    if (_failed) {
      rows = [
        AppListRow(
          key: const ValueKey('sensor-history-retry'),
          title: localizations.sensor_history_failed,
          subtitle: localizations.action_retry,
          icon: MdiIcons.alert,
          warning: true,
          sizeClass: sizeClass,
          onTap: _retry,
        ),
      ];
    } else if (history == null) {
      rows = [
        for (var i = 0; i < 3; i++)
          SkeletonBlock(
            height: AppSpacings.scale(AppListRowMetrics.heightFor(sizeClass)),
          ),
      ];
    } else if (events.isEmpty) {
      rows = [
        AppListRow(
          key: const ValueKey('sensor-history-empty'),
          title: history.isEmpty
              ? localizations.sensor_history_empty
              : localizations.sensor_history_unchanged,
          sizeClass: sizeClass,
        ),
      ];
    } else {
      rows = [
        for (final event in events.take(SensorDetailMetrics.listedEvents))
          _eventRow(context, sensor, event, sizeClass),
        if (events.length > SensorDetailMetrics.listedEvents)
          AppListRow(
            key: const ValueKey('sensor-events-all'),
            title: localizations.sensor_events_all,
            sizeClass: sizeClass,
            trailing: _rowValue(context, '${events.length}'),
            onTap: () {
              closeSheet();
              _showEventsSheet();
            },
          ),
      ];
    }

    return DeviceSideSection(
      label: localizations.sensor_ui_event_log,
      rows: rows,
    );
  }

  Widget _eventRow(
    BuildContext context,
    SensorData sensor,
    SensorEvent event,
    ScreenSizeClass sizeClass,
  ) => AppListRow(
    title: _stateLabel(AppLocalizations.of(context)!, sensor, event.state),
    subtitle: event.isFirst
        ? AppLocalizations.of(context)!.sensor_event_first
        : null,
    sizeClass: sizeClass,
    trailing: _rowValue(context, _clock(context, event.time)),
  );

  // --------------------------------------------------------------------------
  // VIRTUAL SENSOR QUALITY
  // --------------------------------------------------------------------------

  /// How good a virtual sensor's reading is now; null for any other sensor.
  PropertyProducerQuality? _qualityOf(SensorData sensor) {
    final property = sensor.property;
    final producer = property?.valueState?.producer;
    if (property?.type != 'virtual' || producer == null) return null;

    return producer.isCurrentAt(widget.now())
        ? producer.quality
        : PropertyProducerQuality.unavailable;
  }

  String _qualityLine(AppLocalizations l, PropertyProducerQuality quality) => l
      .virtual_measurement_quality(measurementDiagnosticLabel(l, quality.name));

  // --------------------------------------------------------------------------
  // SHEETS
  // --------------------------------------------------------------------------

  /// On the square the list sits in a sheet.
  void _showSectionsSheet() => DeviceChannelsSection.showChannelsSheet(
    context,
    title: widget.title,
    icon: widget.icon,
    itemCount: 1,
    tileBuilder: (c, _) {
      _track(c);
      final sensor = _sensor;
      if (sensor == null) return const SizedBox.shrink();

      return DeviceSideSections(
        sections: _buildSections(
          c,
          sensor,
          _screenService.sizeClass,
          sheet: true,
        ),
      );
    },
    listenable: _version,
  );

  void _showEventsSheet() {
    // Read once for each build of the list, not for each of its rows.
    var events = const <SensorEvent>[];
    int count() {
      final sensor = _sensor;
      events = sensor == null
          ? const []
          : _historyOf(sensor)?.events ?? const [];

      return events.length;
    }

    DeviceChannelsSection.showChannelsSheet(
      context,
      title: AppLocalizations.of(context)!.sensor_ui_event_log,
      icon: MdiIcons.history,
      itemCount: count(),
      currentCount: count,
      tileBuilder: (c, index) {
        _track(c);
        final sensor = _sensor;
        if (sensor == null) return const SizedBox.shrink();

        return _eventRow(c, sensor, events[index], _screenService.sizeClass);
      },
      listenable: _version,
    );
  }

  void _showDiagnosticsSheet() => DeviceChannelsSection.showChannelsSheet(
    context,
    title: AppLocalizations.of(context)!.thermostat_details,
    icon: widget.icon,
    itemCount: 1,
    tileBuilder: (c, _) {
      _track(c);
      final property = _sensor?.property;
      if (property == null) return const SizedBox.shrink();

      return VirtualMeasurementDiagnostics(property: property);
    },
    listenable: _version,
  );
}
