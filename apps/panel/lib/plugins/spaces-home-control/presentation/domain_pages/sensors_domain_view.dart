// Sensors domain view: the room's sensor readings.
//
// **Purpose:** the room's Sensors page ([SensorsView]): the alert banner, the
// environment summary, the category filter and one card per sensor. A card
// or the banner opens the sensor's device.
//
// **Data flow:**
// - [SpaceStateRepository] holds the room's [SensorStateModel]; DeckService
//   prefetches it and websocket events update it. Without one the page
//   fetches it.
// - [DevicesService] says which devices are connected.
// - The view data is built on every rebuild, so units, language and ages are
//   always current; a timer rebuilds the page while readings get old.

import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/deck_page_activated_event.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/sensors_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/sensors_view_builder.dart';

/// How often the page rebuilds so a silent sensor turns amber.
const Duration _freshnessInterval = Duration(seconds: 30);

/// Sensors domain page for a room.
class SensorsDomainViewPage extends StatefulWidget {
  final DomainViewItem viewItem;

  const SensorsDomainViewPage({super.key, required this.viewItem});

  @override
  State<SensorsDomainViewPage> createState() => _SensorsDomainViewPageState();
}

class _SensorsDomainViewPageState extends State<SensorsDomainViewPage>
    with PanelVisibility<SensorsDomainViewPage> {
  SpacesService? _spacesService;
  SpaceStateRepository? _spaceStateRepository;
  DevicesService? _devicesService;
  ChannelPropertiesRepository? _propertiesRepository;
  StreamSubscription<DeckPageActivatedEvent>? _pageActivatedSubscription;
  Timer? _freshnessTimer;

  /// A fetch is running; only shown while there is no state yet.
  bool _loading = false;
  SensorFilter _filter = SensorFilter.all;

  String get _roomId => widget.viewItem.roomId;

  @override
  void initState() {
    super.initState();

    _spacesService = _tryLocate<SpacesService>()?..addListener(_onDataChanged);
    _spaceStateRepository = _tryLocate<SpaceStateRepository>()
      ?..addListener(_onDataChanged);
    _devicesService = _tryLocate<DevicesService>()
      ?..addListener(_onDataChanged);
    _propertiesRepository = _tryLocate<ChannelPropertiesRepository>();
    _pageActivatedSubscription = _tryLocate<EventBus>()
        ?.on<DeckPageActivatedEvent>()
        .listen(_onPageActivated);
  }

  @override
  void onPanelVisibilityChanged(bool visible) {
    _freshnessTimer?.cancel();
    if (!visible) return;
    _freshnessTimer = Timer.periodic(_freshnessInterval, (_) {
      if (mounted) setState(() {});
    });

    if (!_loading && _spaceStateRepository?.getSensorState(_roomId) == null) {
      _loading = true;
      unawaited(_fetch());
    }
  }

  @override
  void dispose() {
    _pageActivatedSubscription?.cancel();
    _freshnessTimer?.cancel();
    _spacesService?.removeListener(_onDataChanged);
    _spaceStateRepository?.removeListener(_onDataChanged);
    _devicesService?.removeListener(_onDataChanged);
    super.dispose();
  }

  T? _tryLocate<T extends Object>() =>
      locator.isRegistered<T>() ? locator<T>() : null;

  // ---------------------------------------------------------------------------
  // DATA
  // ---------------------------------------------------------------------------

  /// Fetches the room's state into the repository, which notifies this page.
  Future<void> _fetch() async {
    try {
      await _spacesService?.fetchSensorState(_roomId);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SensorsDomainViewPage] Failed to fetch sensor data: $e');
      }
    }
    if (mounted) setState(() => _loading = false);
  }

  void _retry() {
    setState(() => _loading = true);
    unawaited(_fetch());
  }

  /// The services may notify while the tree builds.
  void _onDataChanged() {
    if (!mounted || !panelVisible) return;
    WidgetsBinding.instance
      ..addPostFrameCallback((_) {
        if (mounted) setState(() {});
      })
      ..ensureVisualUpdate();
  }

  /// The page has no mode for the bottom bar.
  void _onPageActivated(DeckPageActivatedEvent event) {
    if (!mounted || event.itemId != widget.viewItem.id) return;
    _tryLocate<BottomNavModeNotifier>()?.clear();
  }

  void _openSensor(SensorCardData sensor) {
    final isSensorDevice =
        _devicesService?.getDevice(sensor.deviceId)?.category ==
        DevicesModuleDeviceCategory.sensor;

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => DeviceDetailPage(
          sensor.deviceId,
          initialChannelId: isSensorDevice ? sensor.id : null,
        ),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // BUILD
  // ---------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final state = _spaceStateRepository?.getSensorState(_roomId);
    final data = state == null || !state.hasSensors
        ? const SensorsViewData()
        : buildSensorsViewData(
            state,
            localizations: localizations,
            units: DisplayUnits.fromLocator(),
            isOnline: (id) => _devicesService?.getDevice(id)?.isOnline ?? false,
            lastSeen: (id) {
              final at = _devicesService?.getDevice(id)?.lastStateChange;

              return at == null
                  ? null
                  : DatetimeUtils.formatTimeAgo(at, localizations);
            },
            propertyOf: (id) => _propertiesRepository?.getItem(id),
            roomName: _spacesService?.getSpace(_roomId)?.name,
          );

    return SensorsView(
      status: switch (state) {
        null => _loading ? SensorsViewStatus.loading : SensorsViewStatus.failed,
        _ when data.sensors.isEmpty => SensorsViewStatus.notConfigured,
        _ => SensorsViewStatus.ready,
      },
      sensors: data.sensors,
      summary: data.summary,
      filter: _filter,
      onFilterChanged: (filter) => setState(() => _filter = filter),
      onOpenSensor: _openSensor,
      onRetry: _retry,
    );
  }
}
