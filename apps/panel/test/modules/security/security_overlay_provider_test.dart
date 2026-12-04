import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:flutter_test/flutter_test.dart';

final AppLocalizations _l = AppLocalizationsEn();

SecurityAlertModel _alert(
  String id,
  Severity severity, {
  String? message,
  int minutesAgo = 0,
}) => SecurityAlertModel(
  id: id,
  type: SecurityAlertType.smoke,
  severity: severity,
  message: message,
  timestamp: DateTime.now().subtract(Duration(minutes: minutesAgo)),
  acknowledged: false,
);

void main() {
  late OverlayManager manager;
  late SecurityOverlayController controller;
  late SecurityOverlayProvider provider;

  AppOverlayEntry entry() => manager.getEntry(SecurityOverlayIds.alert)!;

  setUp(() {
    manager = OverlayManager();
    controller = SecurityOverlayController();
    provider = SecurityOverlayProvider(
      overlayManager: manager,
      securityController: controller,
      eventBus: EventBus(),
    )..init();
  });

  tearDown(() {
    provider.dispose();
  });

  test('lists the first alerts as rows with the total for +N more', () {
    final alerts = [
      _alert('a', Severity.critical, message: 'Water leak'),
      _alert('b', Severity.warning, message: 'Window open'),
      _alert('c', Severity.info, message: 'Smoke sensor offline', minutesAgo: 5),
      _alert('d', Severity.info, message: 'Door open', minutesAgo: 30),
    ];

    controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: Severity.critical,
        activeAlertsCount: alerts.length,
        hasCriticalAlert: true,
        activeAlerts: alerts,
      ),
    );

    expect(manager.isActive(SecurityOverlayIds.alert), isTrue);
    expect(entry().displayType, OverlayDisplayType.overlay);
    // An alert: the room accent stays off its actions.
    expect(entry().alert, isTrue);
    expect(entry().content, isNull);
    expect(entry().rows.map((r) => r.label(_l)).toList(), [
      'Water leak',
      'Window open',
      'Smoke sensor offline',
    ]);
    expect(entry().rows.map((r) => r.status).toList(), [
      AppStatus.danger,
      AppStatus.warning,
      AppStatus.info,
    ]);
    expect(entry().rowTotal, 4);
    expect(entry().actions.map((a) => a.label(_l)).toList(), [
      'Open security',
      'Acknowledge',
    ]);
    expect(entry().actions.first.style, OverlayActionStyle.outlined);
    expect(entry().actions.last.style, OverlayActionStyle.filled);
  });

  test('Acknowledge hides the card', () {
    final alerts = [_alert('a', Severity.critical)];

    controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: Severity.critical,
        activeAlertsCount: 1,
        hasCriticalAlert: true,
        activeAlerts: alerts,
      ),
    );

    entry().actions.last.onPressed!();

    expect(manager.isActive(SecurityOverlayIds.alert), isFalse);
  });
}
