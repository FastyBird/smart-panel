import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/system_module/system_module_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/system/constants.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';
import 'package:fastybird_smart_panel/modules/system/module.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Api extends Mock implements ApiClient {}

class _SystemClient extends Mock implements SystemModuleClient {}

class _Socket extends Mock implements SocketService {}

class _Displays extends Mock implements DisplaysModuleService {}

void main() {
  late EventBus bus;
  late SystemModuleService module;
  late _Displays displays;
  late List<Object> errors;
  late List<Object> started;

  setUp(() async {
    await locator.reset();

    final api = _Api();
    when(() => api.systemModule).thenReturn(_SystemClient());

    displays = _Displays();
    locator.registerSingleton<DisplaysModuleService>(displays);

    bus = EventBus(sync: true);
    errors = [];
    bus.on<RebootErrorEvent>().listen(errors.add);
    bus.on<PowerOffErrorEvent>().listen(errors.add);
    bus.on<FactoryResetErrorEvent>().listen(errors.add);
    started = [];
    bus.on<RebootInProgressEvent>().listen(started.add);
    bus.on<PowerOffInProgressEvent>().listen(started.add);
    bus.on<FactoryResetInProgressEvent>().listen(started.add);

    module = SystemModuleService(
      apiClient: api,
      socketService: _Socket(),
      eventBus: bus,
    );
  });

  tearDown(() async {
    await locator.reset();
  });

  void fail(String event) {
    module.handleSocketEvent(event, {'status': 'processing'});
    module.handleSocketEvent(event, {'status': 'error', 'reason': 'test'});
  }

  SystemActionTarget target(Object event) => switch (event) {
    RebootInProgressEvent e => e.target,
    PowerOffInProgressEvent e => e.target,
    FactoryResetInProgressEvent e => e.target,
    RebootErrorEvent e => e.target,
    PowerOffErrorEvent e => e.target,
    FactoryResetErrorEvent e => e.target,
    _ => throw StateError('unexpected $event'),
  };

  bool retryable(Object event) => switch (event) {
    RebootErrorEvent e => e.retryable,
    PowerOffErrorEvent e => e.retryable,
    FactoryResetErrorEvent e => e.retryable,
    _ => throw StateError('unexpected $event'),
  };

  test('in gateway mode a failed gateway action cannot be retried from the '
      'panel, which would act on the display instead', () {
    when(() => displays.isGatewayMode).thenReturn(true);

    fail(SystemModuleConstants.systemRebootEvent);
    fail(SystemModuleConstants.systemPowerOffEvent);
    fail(SystemModuleConstants.systemFactoryResetEvent);

    expect(errors, hasLength(3));
    expect(errors.map(retryable), everyElement(isFalse));
    // They ran on the gateway, so the overlay names it.
    expect(started, hasLength(3));
    expect(
      [...started, ...errors].map(target),
      everyElement(SystemActionTarget.gateway),
    );
  });

  test('in all-in-one mode the failed action is this device, so it can be '
      'retried', () {
    when(() => displays.isGatewayMode).thenReturn(false);

    fail(SystemModuleConstants.systemRebootEvent);
    fail(SystemModuleConstants.systemPowerOffEvent);
    fail(SystemModuleConstants.systemFactoryResetEvent);

    expect(errors, hasLength(3));
    expect(errors.map(retryable), everyElement(isTrue));
    // The panel is the gateway too, so the overlay says so.
    expect(
      [...started, ...errors].map(target),
      everyElement(SystemActionTarget.allInOne),
    );
  });
}
