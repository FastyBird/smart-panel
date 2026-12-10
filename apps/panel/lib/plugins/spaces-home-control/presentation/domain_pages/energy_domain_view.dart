// Energy domain view: the room's energy use, production and top consumers.
//
// **Purpose:** the room's Energy page ([EnergyView], shared with the
// standalone whole-home screen): the consumption card, the chart with its
// Today / Week / Month picker, and the Top consumers list.
//
// **Data flow:**
// - [EnergyService] fetches `/api/energy/spaces/:spaceId/*` for the range.
// - The latest fetch wins: a range picked while another loads, or a device
//   change, starts a new fetch, and older answers are dropped.
// - While a range reloads the previous data stays, greyed and labelled with
//   its own range; a failed fetch shows the error card.
// - A change in the room's energy device count refetches; a meter's first
//   reading redraws, so an all-zero range reads as data.

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/energy/export.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_view.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_meters.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/room_domain_classifier.dart';

/// Energy domain page for a room.
class EnergyDomainViewPage extends StatefulWidget {
  final DomainViewItem viewItem;

  const EnergyDomainViewPage({super.key, required this.viewItem});

  @override
  State<EnergyDomainViewPage> createState() => _EnergyDomainViewPageState();
}

class _EnergyDomainViewPageState extends State<EnergyDomainViewPage> {
  EnergyService? _energyService;
  DevicesService? _devicesService;

  EnergyRange _selectedRange = EnergyRange.today;
  EnergySummary? _summary;
  EnergyTimeseries? _timeseries;
  EnergyBreakdown? _breakdown;

  /// The range the numbers belong to; null until a load lands and after a
  /// failed one.
  EnergyRange? _dataRange;
  EnergyMeters _meters = noEnergyMeters;
  bool _loading = true;
  bool _failed = false;

  /// Bumped by every fetch; an answer for an older one is dropped.
  int _generation = 0;
  int _lastEnergyDeviceCount = -1;

  String get _roomId => widget.viewItem.roomId;

  @override
  void initState() {
    super.initState();

    if (locator.isRegistered<EnergyService>()) {
      _energyService = locator<EnergyService>();
    }
    if (locator.isRegistered<DevicesService>()) {
      _devicesService = locator<DevicesService>();
      // Seed the count so only a real change refetches.
      final devices = _devicesService!.getDevicesForRoom(_roomId);
      _lastEnergyDeviceCount = countEnergyDevices(devices);
      _meters = energyMetersOf(devices);
      _devicesService!.addListener(_onDevicesChanged);
    }

    unawaited(_fetch());
  }

  @override
  void dispose() {
    _devicesService?.removeListener(_onDevicesChanged);
    super.dispose();
  }

  // ---------------------------------------------------------------------------
  // DATA
  // ---------------------------------------------------------------------------

  /// Fetches the selected range again; the current data stays, greyed.
  Future<void> _load() {
    setState(() {
      _loading = true;
      _failed = false;
    });

    return _fetch();
  }

  Future<void> _fetch() async {
    final generation = ++_generation;
    final range = _selectedRange;

    try {
      final service = _energyService;
      if (service == null) {
        throw StateError('EnergyService not available');
      }

      final results = await Future.wait([
        service.fetchSummary(_roomId, range),
        service.fetchTimeseries(_roomId, range),
        service.fetchBreakdown(
          _roomId,
          range,
          limit: EnergyViewMetrics.breakdownLimit,
        ),
      ]);
      if (!mounted || generation != _generation) return;

      setState(() {
        _dataRange = range;
        _summary = results[0] as EnergySummary?;
        _timeseries = results[1] as EnergyTimeseries?;
        _breakdown = results[2] as EnergyBreakdown?;
        _loading = false;
      });
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[EnergyDomainViewPage] Failed to fetch data: $e');
      }
      if (!mounted || generation != _generation) return;

      setState(() {
        _dataRange = null;
        _loading = false;
        _failed = true;
      });
    }
  }

  void _onRangeChanged(EnergyRange range) {
    if (range == _selectedRange) return;

    _selectedRange = range;
    unawaited(_load());
  }

  /// Refetches when the room's energy device count changes and redraws when
  /// its meters do, not on every device property update.
  void _onDevicesChanged() {
    if (!mounted) return;

    final devices =
        _devicesService?.getDevicesForRoom(_roomId) ?? const <DeviceView>[];
    final count = countEnergyDevices(devices);
    final meters = energyMetersOf(devices);
    final countChanged = count != _lastEnergyDeviceCount;
    if (!countChanged && meters == _meters) return;
    _lastEnergyDeviceCount = count;
    _meters = meters;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (countChanged) {
        unawaited(_load());
      } else {
        setState(() {});
      }
    });
    // A property update alone may not bring a frame.
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  // ---------------------------------------------------------------------------
  // BUILD
  // ---------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final dataRange = _dataRange;
    final data = dataRange == null
        ? null
        : EnergyViewData(
            range: dataRange,
            summary: _summary,
            timeseries: _timeseries,
            breakdown: _breakdown,
            meters: _meters,
          );

    return EnergyView(
      title: localizations.domain_energy,
      status: _failed
          ? EnergyViewStatus.failed
          : data == null
          ? EnergyViewStatus.loading
          : EnergyViewStatus.ready,
      data: data,
      selectedRange: _selectedRange,
      reloading: _loading,
      onRangeChanged: _onRangeChanged,
      onRetry: () => unawaited(_load()),
    );
  }
}
