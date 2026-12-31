import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/connection_overlay_provider.dart';
import 'package:fastybird_smart_panel/core/services/connection_state_manager.dart';
import 'package:fastybird_smart_panel/core/services/navigation.dart';
import 'package:fastybird_smart_panel/core/types/connection_state.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

final AppLocalizations _l = AppLocalizationsEn();

/// A connection manager the test drives directly.
class _FakeConnection extends ConnectionStateManager {
  SocketConnectionState _fakeState = SocketConnectionState.online;
  ConnectionUISeverity _fakeSeverity = ConnectionUISeverity.none;
  Duration _fakeDuration = Duration.zero;
  DateTime? fakeLastConnectedAt;

  @override
  SocketConnectionState get state => _fakeState;

  @override
  ConnectionUISeverity get uiSeverity => _fakeSeverity;

  @override
  Duration get disconnectedDuration => _fakeDuration;

  @override
  DateTime? get lastConnectedAt => fakeLastConnectedAt;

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

  // The recovery toast looks up the navigator, which needs the binding.
  TestWidgetsFlutterBinding.ensureInitialized();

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

  test('missing first socket event escalates once and recovers', () {
    fakeAsync((clock) {
      final connection = ConnectionStateManager(
        now: () => DateTime(2026).add(clock.elapsed),
      );
      connection.watchFirstConnection();
      clock.elapse(const Duration(seconds: 9));
      connection.watchFirstConnection();
      expect(connection.uiSeverity, ConnectionUISeverity.splash);
      clock.elapse(const Duration(seconds: 1));
      expect(connection.state, SocketConnectionState.reconnecting);
      clock.elapse(const Duration(seconds: 60));
      expect(connection.uiSeverity, ConnectionUISeverity.fullScreen);
      connection.onConnected();
      clock.elapse(const Duration(seconds: 70));
      expect(connection.uiSeverity, ConnectionUISeverity.none);
      connection.dispose();
      expect(clock.nonPeriodicTimerCount + clock.periodicTimerCount, 0);
    });
  });

  test('Home settings on a full-screen error never changes the pairing', () async {
    provider.dispose();
    var opened = 0;
    provider = ConnectionOverlayProvider(
      overlayManager: manager,
      connectionManager: connection,
      navigationService: NavigationService(),
      onReconnect: () => reconnects++,
      onChangeGateway: () => gatewayChanges++,
      onOpenHomeSettings: () async {
        opened++;
        return false;
      },
    )..init();
    connection.set(SocketConnectionState.offline, ConnectionUISeverity.fullScreen);
    expect(actionLabels(), ['Android Home', 'Gateway setup', 'Try again']);
    manager.register(AppOverlayEntry(
      id: InactivityOverlayIds.inactivity,
      displayType: OverlayDisplayType.fullScreen,
      priority: 100,
    ));
    manager.show(InactivityOverlayIds.inactivity);
    expect(actionLabels().first, 'Android Home after unlock');
    expect(entry().actions.first.onPressed, isNull);
    expect(manager.isCovered(InactivityOverlayIds.inactivity), isTrue);
    expect(opened, 0);
    manager.hide(InactivityOverlayIds.inactivity);
    expect(actionLabels().first, 'Android Home');
    entry().actions.first.onPressed!();
    await Future<void>.delayed(Duration.zero);
    expect(opened, 1);
    expect(actionLabels().first, 'Home settings unavailable');
    expect(reconnects + gatewayChanges, 0);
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
    expect(entry().title!(_l), 'Can’t connect to the gateway');
    // DNS failures, timeouts and refused connections land here too, so it
    // does not say the panel has no network.
    expect(entry().message!(_l), isNot(contains('no network')));
    expect(entry().colorScheme, OverlayColorScheme.error);
    expect(actionLabels(), ['Try again']);

    connection.set(
      SocketConnectionState.serverUnavailable,
      ConnectionUISeverity.fullScreen,
    );

    expect(entry().title!(_l), 'The gateway is unavailable');
    // 503 and maintenance land here too, so it does not say the gateway did
    // not respond.
    expect(entry().message!(_l), isNot(contains('respond')));
    expect(entry().colorScheme, OverlayColorScheme.warning);
    expect(actionLabels(), ['Try again']);

    entry().actions.single.onPressed!();
    expect(reconnects, 1);
  });

  test('after a minute the full screen says when the panel was last '
      'connected and offers Gateway setup and Try again', () {
    connection.fakeLastConnectedAt = DateTime(2026, 12, 2, 9, 41, 20);
    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 65),
    );

    expect(entry().title!(_l), 'Can’t reach the gateway');
    expect(
      entry().message!(_l),
      'No connection for over a minute. Last connected at 09:41. The panel '
      'keeps trying in the background.',
    );
    expect(actionLabels(), ['Gateway setup', 'Try again']);
    expect(entry().actions.first.style, OverlayActionStyle.outlined);
    expect(entry().actions.last.style, OverlayActionStyle.filled);
  });

  test('the last connected time follows the 12-hour clock', () {
    twelveHour = true;
    connection.fakeLastConnectedAt = DateTime(2026, 12, 2, 9, 41, 20);

    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 65),
    );

    expect(entry().message!(_l), contains('at 9:41 AM.'));
  });

  test('a panel not connected since it started does not make up a time', () {
    connection.set(
      SocketConnectionState.offline,
      ConnectionUISeverity.fullScreen,
      duration: const Duration(seconds: 65),
    );

    expect(
      entry().message!(_l),
      'No connection for over a minute. The panel keeps trying in the '
      'background.',
    );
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

  group('with the real connection manager', () {
    final start = DateTime(2026, 12, 2, 9, 41);

    /// The panel the way body.dart wires it: Try again reconnects and
    /// restarts the escalation, with the banner at once from a full screen.
    (ConnectionStateManager, ConnectionOverlayProvider) wire(FakeAsync async) {
      provider.dispose();

      final real = ConnectionStateManager(now: () => start.add(async.elapsed));
      final wired = ConnectionOverlayProvider(
        overlayManager: manager,
        connectionManager: real,
        navigationService: NavigationService(),
        onReconnect: () {
          reconnects++;
          real.onReconnecting(
            showBannerImmediately:
                real.uiSeverity == ConnectionUISeverity.fullScreen,
          );
        },
        onChangeGateway: () => gatewayChanges++,
      )..init();
      provider = wired;

      return (real, wired);
    }

    test('Try again on the card keeps "Trying…" on the card for 2 s, then '
        'the banner shows the new attempt', () {
      fakeAsync((async) {
        final (real, _) = wire(async);

        real.onConnected();
        real.onDisconnected();
        async.elapse(const Duration(seconds: 35));

        expect(entry().displayType, OverlayDisplayType.overlay);
        expect(actionLabels(), ['Try again']);

        entry().actions.single.onPressed!();

        expect(reconnects, 1);
        expect(manager.isActive(ConnectionOverlayIds.connection), isTrue);
        expect(entry().displayType, OverlayDisplayType.overlay);
        expect(actionLabels(), ['Trying…']);
        expect(entry().actions.single.loading, isTrue);

        async.elapse(const Duration(seconds: 1));
        expect(entry().displayType, OverlayDisplayType.overlay);
        expect(actionLabels(), ['Trying…']);

        async.elapse(const Duration(seconds: 1));
        expect(entry().displayType, OverlayDisplayType.banner);

        real.dispose();
      });
    });

    test('Try again on the full screen keeps it with "Trying…" for 2 s', () {
      fakeAsync((async) {
        final (real, _) = wire(async);

        real.onConnected();
        real.onDisconnected();
        async.elapse(const Duration(seconds: 65));

        expect(entry().displayType, OverlayDisplayType.fullScreen);

        entry().actions.last.onPressed!();

        expect(entry().displayType, OverlayDisplayType.fullScreen);
        expect(actionLabels(), ['Gateway setup', 'Trying…']);

        async.elapse(const Duration(seconds: 2));
        expect(entry().displayType, OverlayDisplayType.banner);

        real.dispose();
      });
    });

    test('a retry that never connects keeps the time the connection was '
        'last up', () {
      fakeAsync((async) {
        final (real, _) = wire(async);

        real.onConnected();
        real.onDisconnected();
        async.elapse(const Duration(seconds: 65));

        expect(entry().message!(_l), contains('at 09:41.'));

        // Retry at 09:42:05; it never connects and escalates again.
        entry().actions.last.onPressed!();
        async.elapse(const Duration(seconds: 70));

        expect(entry().displayType, OverlayDisplayType.fullScreen);
        expect(entry().message!(_l), contains('at 09:41.'));

        real.dispose();
      });
    });

    test('a retry from the card that fails into a full screen shows that '
        'failure at once', () {
      fakeAsync((async) {
        final (real, _) = wire(async);

        real.onConnected();
        real.onDisconnected();
        async.elapse(const Duration(seconds: 35));
        entry().actions.single.onPressed!();
        expect(actionLabels(), ['Trying…']);

        async.elapse(const Duration(milliseconds: 500));
        real.onNetworkUnavailable();

        expect(entry().displayType, OverlayDisplayType.fullScreen);
        expect(entry().title!(_l), 'Can’t connect to the gateway');
        expect(actionLabels(), ['Try again']);
        expect(entry().actions.single.loading, isFalse);

        // The ended hold does not come back when its timer would have run.
        async.elapse(const Duration(seconds: 2));
        expect(entry().title!(_l), 'Can’t connect to the gateway');

        real.dispose();
      });
    });

    test('a retry from the full screen that fails again shows the new '
        'failure with Try again', () {
      fakeAsync((async) {
        final (real, _) = wire(async);

        real.onConnected();
        real.onNetworkUnavailable();
        entry().actions.single.onPressed!();
        expect(actionLabels(), ['Trying…']);

        real.onServerUnavailable();

        expect(entry().displayType, OverlayDisplayType.fullScreen);
        expect(entry().title!(_l), 'The gateway is unavailable');
        expect(actionLabels(), ['Try again']);

        entry().actions.single.onPressed!();
        expect(reconnects, 2);
        real.onAuthError();

        expect(entry().title!(_l), 'The gateway no longer accepts this panel');
        expect(actionLabels(), ['Set up gateway']);

        async.elapse(const Duration(seconds: 5));
        real.dispose();
      });
    });

    test('a connection that comes back during a retry ends it at once', () {
      fakeAsync((async) {
        final (real, _) = wire(async);

        real.onConnected();
        real.onDisconnected();
        async.elapse(const Duration(seconds: 35));
        entry().actions.single.onPressed!();

        real.onConnected();

        expect(manager.isActive(ConnectionOverlayIds.connection), isFalse);

        async.elapse(const Duration(seconds: 5));
        real.dispose();
      });
    });
  });
}
