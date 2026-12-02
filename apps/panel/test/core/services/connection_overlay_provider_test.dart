import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/connection_overlay_provider.dart';
import 'package:fastybird_smart_panel/core/services/connection_state_manager.dart';
import 'package:fastybird_smart_panel/core/services/navigation.dart';
import 'package:fastybird_smart_panel/core/types/connection_state.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

final AppLocalizations _l = AppLocalizationsEn();

/// A connection manager the test drives directly.
class _FakeConnection extends ConnectionStateManager {
  SocketConnectionState _fakeState = SocketConnectionState.online;
  ConnectionUISeverity _fakeSeverity = ConnectionUISeverity.none;
  Duration _fakeDuration = Duration.zero;

  @override
  SocketConnectionState get state => _fakeState;

  @override
  ConnectionUISeverity get uiSeverity => _fakeSeverity;

  @override
  Duration get disconnectedDuration => _fakeDuration;

  void set(
    SocketConnectionState state,
    ConnectionUISeverity severity, {
    Duration duration = Duration.zero,
  }) {
    _fakeState = state;
    _fakeSeverity = severity;
    _fakeDuration = duration;
    notifyListeners();
  }
}

void main() {
  late OverlayManager manager;
  late _FakeConnection connection;
  late ConnectionOverlayProvider provider;
  late int reconnects;
  late int gatewayChanges;
  late bool twelveHour;

  AppOverlayEntry entry() =>
      manager.getEntry(ConnectionOverlayIds.connection)!;

  List<String> actionLabels() =>
      entry().actions.map((a) => a.label(_l)).toList();

  setUpAll(() async {
    await initializeDateFormatting('en');
  });

  setUp(() {
    manager = OverlayManager();
    connection = _FakeConnection();
    reconnects = 0;
    gatewayChanges = 0;
    twelveHour = false;
    provider = ConnectionOverlayProvider(
      overlayManager: manager,
      connectionManager: connection,
      navigationService: NavigationService(),
      onReconnect: () => reconnects++,
      onChangeGateway: () => gatewayChanges++,
      useTwelveHourClock: () => twelveHour,
    )..init();
  });

  tearDown(() {
    provider.dispose();
  });

  test('the banner says the connection is lost and offers no action', () {
    connection.set(
      SocketConnectionState.reconnecting,
      ConnectionUISeverity.banner,
      duration: const Duration(seconds: 3),
    );

    expect(manager.isActive(ConnectionOverlayIds.connection), isTrue);
    expect(entry().displayType, OverlayDisplayType.banner);
    expect(entry().title!(_l), 'Connection lost. Reconnecting');
    expect(entry().colorScheme, OverlayColorScheme.warning);
    expect(entry().closable, isFalse);
    expect(entry().actions, isEmpty);
  });

  test('the card pauses controls with no action until 30 s', () {
    connection.set(
      SocketConnectionState.reconnecting,
      ConnectionUISeverity.overlay,
      duration: const Duration(seconds: 12),
    );

    expect(entry().displayType, OverlayDisplayType.overlay);
    expect(entry().title!(_l), 'Reconnecting to the gateway');
    expect(
      entry().message!(_l),
      'Controls are paused. Values on screen may be out of date.',
    );
    expect(entry().closable, isTrue);
    expect(entry().actions, isEmpty);
  });

  test('from 30 s the card offers Try again, which reads Trying… for 2 s', () {
    fakeAsync((async) {
      connection.set(
        SocketConnectionState.reconnecting,
        ConnectionUISeverity.overlay,
        duration: const Duration(seconds: 31),
      );

      expect(entry().title!(_l), 'Still trying to reconnect');
      expect(actionLabels(), ['Try again']);
      expect(entry().actions.single.style, OverlayActionStyle.filled);

      entry().actions.single.onPressed!();

      expect(reconnects, 1);
      expect(actionLabels(), ['Trying…']);
      expect(entry().actions.single.loading, isTrue);

      async.elapse(const Duration(seconds: 2));

      expect(actionLabels(), ['Try again']);
      expect(entry().actions.single.loading, isFalse);
    });
  });

  test('a dismissed card stays dismissed until the severity changes', () {
    connection.set(
      SocketConnectionState.reconnecting,
      ConnectionUISeverity.overlay,
      duration: const Duration(seconds: 12),
    );
    manager.hide(ConnectionOverlayIds.connection);

    connection.set(
      SocketConnectionState.reconnecting,
      ConnectionUISeverity.overlay,
      duration: const Duration(seconds: 31),
    );
    expect(manager.isActive(ConnectionOverlayIds.connection), isFalse);

    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 61),
    );
    expect(manager.isActive(ConnectionOverlayIds.connection), isTrue);
  });

  test('a refused panel goes straight to a full screen with only Set up '
      'gateway', () {
    connection.set(SocketConnectionState.authError, ConnectionUISeverity.fullScreen);

    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().closable, isFalse);
    expect(entry().colorScheme, OverlayColorScheme.error);
    expect(entry().title!(_l), 'The gateway no longer accepts this panel');
    expect(actionLabels(), ['Set up gateway']);

    entry().actions.single.onPressed!();
    expect(gatewayChanges, 1);
  });

  test('no network and a silent gateway go straight to full screen with Try '
      'again', () {
    connection.set(
      SocketConnectionState.networkUnavailable,
      ConnectionUISeverity.fullScreen,
    );

    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().title!(_l), 'This panel is offline');
    expect(entry().colorScheme, OverlayColorScheme.error);
    expect(actionLabels(), ['Try again']);

    connection.set(
      SocketConnectionState.serverUnavailable,
      ConnectionUISeverity.fullScreen,
    );

    expect(entry().title!(_l), 'The gateway is not answering');
    expect(entry().colorScheme, OverlayColorScheme.warning);
    expect(actionLabels(), ['Try again']);

    entry().actions.single.onPressed!();
    expect(reconnects, 1);
  });

  test('after a minute the full screen says when the panel was last '
      'connected and offers Gateway setup and Try again', () {
    final lastConnected = DateTime.now().subtract(const Duration(seconds: 65));
    String hm(DateTime t) =>
        '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 65),
    );

    final message = entry().message!(_l);

    expect(entry().title!(_l), 'Can’t reach the gateway');
    // The minute can turn between the two clocks; either side is right.
    expect(
      message.contains(hm(lastConnected)) ||
          message.contains(hm(lastConnected.add(const Duration(seconds: 1)))),
      isTrue,
      reason: message,
    );
    expect(actionLabels(), ['Gateway setup', 'Try again']);
    expect(entry().actions.first.style, OverlayActionStyle.outlined);
    expect(entry().actions.last.style, OverlayActionStyle.filled);

    // A later tick keeps the same time.
    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 200),
    );
    expect(entry().message!(_l), message);
  });

  test('the last connected time follows the 12-hour clock', () {
    twelveHour = true;

    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 65),
    );

    expect(entry().message!(_l), matches(RegExp(r'at \d{1,2}:\d{2} (AM|PM)\.')));
  });

  test('coming back online hides the overlay', () {
    connection.set(
      SocketConnectionState.reconnecting,
      ConnectionUISeverity.overlay,
      duration: const Duration(seconds: 12),
    );
    connection.set(SocketConnectionState.online, ConnectionUISeverity.none);

    expect(manager.isActive(ConnectionOverlayIds.connection), isFalse);
  });
}
