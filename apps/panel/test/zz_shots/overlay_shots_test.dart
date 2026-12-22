// Throwaway screenshot harness for the DR-13 PR; not committed.
// Lines marked AFTER-ONLY are stripped for the run on main.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/connection_overlay_provider.dart';
import 'package:fastybird_smart_panel/core/services/connection_state_manager.dart';
import 'package:fastybird_smart_panel/core/services/navigation.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/types/connection_state.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/suggestions/presentation/suggestion_toast.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_provider.dart';
import 'package:fastybird_smart_panel/features/suggestions/types/suggestion.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/services/system_actions_overlay_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

final _out = Platform.environment['SHOTS_DIR'] ?? '/tmp/shots';
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

class _FakeConnection extends ConnectionStateManager {
  SocketConnectionState _s = SocketConnectionState.online;
  ConnectionUISeverity _sev = ConnectionUISeverity.none;
  Duration _d = Duration.zero;

  @override
  SocketConnectionState get state => _s;

  @override
  ConnectionUISeverity get uiSeverity => _sev;

  @override
  Duration get disconnectedDuration => _d;

  void set(SocketConnectionState s, ConnectionUISeverity sev, Duration d) {
    _s = s;
    _sev = sev;
    _d = d;
    notifyListeners();
  }
}

class _Suggestion implements AppSuggestion {
  @override
  String get id => 'evening';
  @override
  String get title => 'It is getting dark';
  @override
  String get reason => 'Turn on the evening lights in the living room?';
  @override
  IconData get icon => MdiIcons.weatherSunset;
  @override
  bool get isWarning => false;
  @override
  bool get isExpired => false;
  @override
  String get actionLabel => 'Turn on';
}

class _SuggestionSource implements SuggestionProvider {
  @override
  String get providerId => 'shots';
  @override
  void onSuggestionTapped(AppSuggestion suggestion) {}
  @override
  void onSuggestionDismissed(AppSuggestion suggestion) {}
}

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final f in files) {
      final bytes = File(f).readAsBytesSync();
      loader.addFont(Future.value(ByteData.view(bytes.buffer)));
    }
    await loader.load();
  }

  await load('Roboto', [
    'assets/fonts/Roboto-Regular.ttf',
    'assets/fonts/Roboto-Medium.ttf',
    'assets/fonts/Roboto-Bold.ttf',
  ]);
  await load('BarlowSemiCondensed', [
    'assets/fonts/BarlowSemiCondensed-Light.ttf',
    'assets/fonts/BarlowSemiCondensed-Medium.ttf',
  ]);
  await load('DIN1451', ['assets/fonts/DIN-1451.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', [
    '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf',
  ]);
}

SecurityAlertModel _alert(String id, Severity s, String message, int minutesAgo) => SecurityAlertModel(
  id: id,
  type: SecurityAlertType.smoke,
  severity: s,
  message: message,
  timestamp: DateTime.now().subtract(Duration(minutes: minutesAgo)),
  acknowledged: false,
);

void main() {
  setUpAll(() async {
    await _loadFonts();
    await initializeDateFormatting('en');
  });

  const boards = {
    'XS': Size(400, 240),
    'Mplus': Size(640, 400),
    'L': Size(960, 540),
  };

  const scenes = [
    'conn-banner',
    'conn-card',
    'conn-offline',
    'security',
    'reboot-running',
    'reboot-failed',
    'suggestion',
  ];

  for (final scene in scenes) {
    for (final board in boards.entries) {
      for (final dark in [false, true]) {
        testWidgets('$scene ${board.key} ${dark ? 'dark' : 'light'}', (tester) async {
          await locator.reset();
          final canvas = board.value;
          locator.registerSingleton<ScreenService>(
            ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2),
          );
          locator.registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2));
          final bus = EventBus(sync: true);
          locator.registerSingleton<EventBus>(bus);
          final suggestions = SuggestionNotificationService()..registerProvider(_SuggestionSource());
          locator.registerSingleton<SuggestionNotificationService>(suggestions);

          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);

          final manager = OverlayManager();
          final connection = _FakeConnection();
          final controller = SecurityOverlayController();
          final conn = ConnectionOverlayProvider(
            overlayManager: manager,
            connectionManager: connection,
            navigationService: NavigationService(),
            onReconnect: () {},
            onChangeGateway: () {},
            useTwelveHourClock: () => false, // AFTER-ONLY
          )..init();
          final security = SecurityOverlayProvider(
            overlayManager: manager,
            securityController: controller,
            eventBus: bus,
          )..init();
          final system = SystemActionsOverlayProvider(
            overlayManager: manager,
            eventBus: bus,
            onRetry: (_) async => true, // AFTER-ONLY
          )..init();

          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final key = GlobalKey();
          await tester.pumpWidget(
            ChangeNotifierProvider<OverlayManager>.value(
              value: manager,
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
                themeAnimationDuration: Duration.zero,
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                supportedLocales: AppLocalizations.supportedLocales,
                locale: const Locale('en'),
                home: RepaintBoundary(
                  key: key,
                  child: Stack(
                    children: [
                      Scaffold(
                        body: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Living room', style: base.textTheme.titleLarge),
                              const SizedBox(height: 8),
                              Text('21.5 °C · 3 lights on', style: base.textTheme.bodyMedium),
                            ],
                          ),
                        ),
                      ),
                      const SuggestionToast(),
                      const OverlayRenderer(),
                    ],
                  ),
                ),
              ),
            ),
          );

          switch (scene) {
            case 'conn-banner':
              connection.set(SocketConnectionState.reconnecting, ConnectionUISeverity.banner, const Duration(seconds: 3));
            case 'conn-card':
              connection.set(SocketConnectionState.reconnecting, ConnectionUISeverity.overlay, const Duration(seconds: 35));
            case 'conn-offline':
              connection.set(SocketConnectionState.offline, ConnectionUISeverity.fullScreen, const Duration(seconds: 65));
            case 'security':
              final alerts = [
                _alert('a', Severity.critical, 'Water leak in the kitchen', 0),
                _alert('b', Severity.warning, 'Back door left open', 2),
                _alert('c', Severity.info, 'Smoke sensor battery low', 5),
                _alert('d', Severity.info, 'Garage window open', 30),
              ];
              controller.updateStatus(
                SecurityStatusModel(
                  highestSeverity: Severity.critical,
                  activeAlertsCount: alerts.length,
                  hasCriticalAlert: true,
                  activeAlerts: alerts,
                ),
              );
            case 'reboot-running':
              bus.fire(RebootInProgressEvent());
            case 'reboot-failed':
              bus.fire(RebootErrorEvent());
            case 'suggestion':
              suggestions.enqueue(_Suggestion(), providerId: 'shots');
          }

          for (var i = 0; i < 6; i++) {
            await tester.pump(const Duration(milliseconds: 150));
          }

          final exception = tester.takeException();
          if (exception != null) {
            // ignore: avoid_print
            print('EXCEPTION $scene ${board.key}: $exception');
          }

          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2);
            final data = await image.toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$scene-${board.key}-${dark ? 'dark' : 'light'}.png')
                .writeAsBytesSync(data!.buffer.asUint8List());
          });

          conn.dispose();
          security.dispose();
          system.dispose();
          suggestions.dismissCurrent(sendFeedback: false);
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 40));
          suggestions.dispose();
          await locator.reset();
        });
      }
    }
  }
}
