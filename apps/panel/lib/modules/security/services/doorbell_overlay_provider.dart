import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/doorbell_ring_view.dart';
import 'package:flutter/widgets.dart' show Listenable, ValueKey;

/// Shows a doorbell's camera on the whole screen while someone rings
/// (docs/cameras-architecture.md, "Doorbell ring").
///
/// There is one overlay: a new ring of the same doorbell keeps it, and one of
/// another doorbell takes its place.
class DoorbellOverlayProvider {
  DoorbellOverlayProvider({
    required OverlayManager overlayManager,
    required ChannelInputOccurrencesService occurrences,
    required DevicesService devicesService,
    required Listenable settings,
    required bool Function() isEnabled,
    required void Function(String deviceId) openDevice,
    DateTime Function() clock = DateTime.now,
  }) : _overlayManager = overlayManager,
       _occurrences = occurrences,
       _devicesService = devicesService,
       _settings = settings,
       _isEnabled = isEnabled,
       _openDevice = openDevice,
       _clock = clock;

  static const String overlayId = 'doorbell:ring';

  /// Over the screen saver (50), under security alerts (100) and connection
  /// loss (200).
  static const int _priority = 90;

  /// How long it stays after the last ring.
  static const Duration visibleFor =
      ChannelInputOccurrencesService.ringLifetime;

  /// How long more rings of a doorbell are ignored after Dismiss or Details.
  static const Duration quietAfterAnswer = Duration(seconds: 10);

  /// A ring that took longer than this to arrive is over.
  static const Duration tooLate = ChannelInputOccurrencesService.ringLifetime;

  /// No ring takes longer than this to arrive: the source's clock is wrong.
  static const Duration wrongClock = Duration(minutes: 10);

  final OverlayManager _overlayManager;
  final ChannelInputOccurrencesService _occurrences;
  final DevicesService _devicesService;

  /// Tells when [_isEnabled] may have changed.
  final Listenable _settings;
  final bool Function() _isEnabled;
  final void Function(String deviceId) _openDevice;

  /// Only measures the time since Dismiss or Details.
  final DateTime Function() _clock;

  bool _isInitialized = false;
  StreamSubscription<ChannelInputOccurrence>? _rings;
  Timer? _closing;

  /// The doorbell that shows; null while none does.
  String? _shownId;

  /// When someone last chose Dismiss or Details for each doorbell.
  final Map<String, DateTime> _answeredAt = {};

  void init() {
    if (_isInitialized) return;
    _isInitialized = true;

    _overlayManager.register(
      AppOverlayEntry(
        id: overlayId,
        displayType: OverlayDisplayType.fullScreen,
        priority: _priority,
      ),
    );
    _rings = _occurrences.stream
        .where(
          (o) => o.channelCategory == DevicesModuleChannelCategory.doorbell,
        )
        .listen(_onRing);
    _devicesService.addListener(_onDevicesChanged);
    _settings.addListener(_onSettingsChanged);
    final ring = _occurrences.takeStartupRing();
    if (ring != null) _onRing(ring);
  }

  void dispose() {
    if (!_isInitialized) return;
    _isInitialized = false;

    unawaited(_rings?.cancel());
    _closing?.cancel();
    _shownId = null;
    _answeredAt.clear();
    _devicesService.removeListener(_onDevicesChanged);
    _settings.removeListener(_onSettingsChanged);
    _overlayManager.unregister(overlayId);
  }

  void _onRing(ChannelInputOccurrence ring) {
    final deviceId = ring.deviceId;
    final waited = _occurrences.bufferedFor(ring);
    if (!_isEnabled() ||
        waited >= visibleFor ||
        _isLate(ring, waited) ||
        _isQuiet(deviceId) ||
        // The panel does not know it: it is hidden, or gone.
        _devicesService.getDevice(deviceId) == null) {
      return;
    }

    _shownId = deviceId;
    _closing?.cancel();
    _closing = Timer(visibleFor - waited, _close);

    _overlayManager.show(
      overlayId,
      customBuilder: (_) => DoorbellRingView(
        // A repeated ring keeps the view, and its picture goes on.
        key: ValueKey(deviceId),
        deviceId: deviceId,
        overlayId: overlayId,
        rangAt: ring.receivedAt,
        onOpen: () => _open(deviceId),
        onDismiss: () => _dismiss(deviceId),
      ),
    );
    // Wakes the panel: this also powers on a screen that is off.
    _overlayManager.hide(InactivityOverlayIds.inactivity);
  }

  /// Only the source-to-backend delay can indicate clock skew. Local queue
  /// time is measured independently of either clock.
  bool _isLate(ChannelInputOccurrence ring, Duration waited) {
    final happenedAt = ring.happenedAt;
    if (happenedAt == null) return false;
    final delay = ring.receivedAt.difference(happenedAt);

    return !delay.isNegative && delay <= wrongClock && delay + waited > tooLate;
  }

  bool _isQuiet(String deviceId) {
    final answeredAt = _answeredAt[deviceId];
    if (answeredAt == null) return false;
    final since = _clock().difference(answeredAt);

    return !since.isNegative && since <= quietAfterAnswer;
  }

  void _dismiss(String deviceId) {
    if (deviceId != _shownId) return;
    _answeredAt[deviceId] = _clock();
    _close();
  }

  void _open(String deviceId) {
    if (deviceId != _shownId) return;
    _answeredAt[deviceId] = _clock();
    _close();
    _openDevice(deviceId);
  }

  void _onDevicesChanged() {
    final shownId = _shownId;
    if (shownId != null && _devicesService.getDevice(shownId) == null) _close();
  }

  /// A ring may come in before the panel hears that it was switched off.
  void _onSettingsChanged() {
    if (_shownId != null && !_isEnabled()) _close();
  }

  void _close() {
    _closing?.cancel();
    _shownId = null;
    _overlayManager.hide(overlayId);
  }
}
