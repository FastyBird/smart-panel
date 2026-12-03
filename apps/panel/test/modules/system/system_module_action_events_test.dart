import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/system_module/system_module_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/platform_actions.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/system/constants.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_done.dart';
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

/// Keeps each command's acknowledgement for the test to answer.
class _Socket extends Mock implements SocketService {
  final List<Function(SocketCommandResponseModel?)> acks = [];

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    if (onAck != null) acks.add(onAck);
  }
}

class _Displays extends Mock implements DisplaysModuleService {}

class _Startup extends Mock implements StartupManagerService {}

/// Reboots and powers off only when the test completes the call.
class _Platform implements PlatformActionsService {
  final List<Completer<bool>> reboots = [];
  final List<Completer<bool>> powerOffs = [];

  @override
  Future<bool> reboot() {
    final call = Completer<bool>();
    reboots.add(call);

    return call.future;
  }

  @override
  Future<bool> powerOff() {
    final call = Completer<bool>();
    powerOffs.add(call);

    return call.future;
  }
}

void main() {
  late EventBus bus;
  late SystemModuleService module;
  late _Displays displays;
  late List<Object> errors;
  late List<Object> started;
  late List<FactoryResetDoneEvent> resets;
  late _Platform platform;
  late _Startup startup;
  late _Socket socket;

  setUp(() async {
    await locator.reset();

    final api = _Api();
    when(() => api.systemModule).thenReturn(_SystemClient());

    displays = _Displays();
    locator.registerSingleton<DisplaysModuleService>(displays);
    startup = _Startup();
    when(() => startup.resetToDiscovery()).thenAnswer((_) async {});
    locator.registerSingleton<StartupManagerService>(startup);

    bus = EventBus(sync: true);
    errors = [];
    bus.on<RebootErrorEvent>().listen(errors.add);
    bus.on<PowerOffErrorEvent>().listen(errors.add);
    bus.on<FactoryResetErrorEvent>().listen(errors.add);
    started = [];
    bus.on<RebootInProgressEvent>().listen(started.add);
    bus.on<PowerOffInProgressEvent>().listen(started.add);
    bus.on<FactoryResetInProgressEvent>().listen(started.add);
    resets = [];
    bus.on<FactoryResetDoneEvent>().listen(resets.add);

    platform = _Platform();
    socket = _Socket();
    module = SystemModuleService(
      apiClient: api,
      socketService: socket,
      eventBus: bus,
      platformActions: platform,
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

  test('a display reboot asked for again while one runs does not start a '
      'second one', () async {
    when(() => displays.isGatewayMode).thenReturn(true);

    for (final event in [
      SystemModuleConstants.displayRebootEvent,
      SystemModuleConstants.displayPowerOffEvent,
    ]) {
      module.handleSocketEvent(event, {'status': 'processing'});
      module.handleSocketEvent(event, {'status': 'processing'});
    }
    // A tap meanwhile joins the run too, and gets its result.
    final tap = module.rebootDevice();

    expect(platform.reboots, hasLength(1));
    expect(platform.powerOffs, hasLength(1));
    expect(started, hasLength(2));

    // Its failure is the only one, and a new request afterwards runs.
    platform.reboots.single.complete(false);
    expect(await tap, isFalse);
    expect(errors, hasLength(1));

    module.handleSocketEvent(
      SystemModuleConstants.displayRebootEvent,
      {'status': 'processing'},
    );
    expect(platform.reboots, hasLength(2));
  });

  test('on an all-in-one panel a display reset alone does not claim the '
      'gateway was reset', () {
    when(() => displays.isGatewayMode).thenReturn(false);

    module.handleSocketEvent(
      SystemModuleConstants.displayFactoryResetEvent,
      {'status': 'processing'},
    );

    expect(started.map(target), [SystemActionTarget.panel]);
    expect(resets.map((e) => e.target), [SystemActionTarget.panel]);
  });

  test('a request that joins a local reboot or power off gets its failure',
      () async {
    when(() => displays.isGatewayMode).thenReturn(true);

    final first = module.rebootDevice();
    final second = module.rebootDevice();
    final firstOff = module.powerOffDevice();
    final secondOff = module.powerOffDevice();

    expect(platform.reboots, hasLength(1));
    expect(platform.powerOffs, hasLength(1));

    platform.reboots.single.complete(false);
    platform.powerOffs.single.complete(false);

    expect(await first, isFalse);
    expect(await second, isFalse);
    expect(await firstOff, isFalse);
    expect(await secondOff, isFalse);
  });

  group('an all-in-one factory reset', () {
    setUp(() {
      when(() => displays.isGatewayMode).thenReturn(false);
    });

    test('whose reset handler fails ends with the failed answer alone', () {
      final result = module.factoryResetDevice();
      // The backend says processing, then a handler fails and it answers
      // the command with a failure and no error event.
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'processing'},
      );
      socket.acks.single(
        SocketCommandResponseModel(status: false, message: 'failed'),
      );

      expect(result, completion(isFalse));
      expect(errors.map(target), [SystemActionTarget.allInOne]);
      expect(errors.map(retryable), [isTrue]);

      // It is over: a stray result later is not a second one.
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok'},
      );
      expect(resets, isEmpty);
    });

    test('that is refused before it starts leaves the failure to the caller',
        () {
      final result = module.factoryResetDevice();
      socket.acks.single(
        SocketCommandResponseModel(status: false, message: 'failed'),
      );

      expect(result, completion(isFalse));
      expect(errors, isEmpty);
    });
  });

  group('on an all-in-one panel a display reset inside a gateway reset', () {
    void startReset() {
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'processing'},
      );
      module.handleSocketEvent(
        SystemModuleConstants.displayFactoryResetEvent,
        {'status': 'processing'},
      );
    }

    setUp(() {
      when(() => displays.isGatewayMode).thenReturn(false);
    });

    test('is the gateway reset, and is done only when that is', () {
      startReset();

      expect(
        started.map(target),
        everyElement(SystemActionTarget.allInOne),
      );
      // The gateway's reset still runs and can fail; the socket its result
      // comes on stays open.
      expect(resets, isEmpty);
      verifyNever(() => startup.resetToDiscovery());

      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok'},
      );

      expect(resets.map((e) => e.target), [SystemActionTarget.allInOne]);
      verify(() => startup.resetToDiscovery()).called(1);
    });

    test('that fails reports the failure, not a reset, with no retry', () {
      startReset();

      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'err', 'reason': 'test'},
      );

      expect(resets, isEmpty);
      expect(errors.map(target), [SystemActionTarget.allInOne]);
      // This display's registration is gone either way, and with it the
      // socket a retry would be sent on.
      verify(() => startup.resetToDiscovery()).called(1);
      expect(errors.map(retryable), [isFalse]);
    });

    test('that fails with only a failed answer ends the same way', () {
      final result = module.factoryResetDevice();
      startReset();

      socket.acks.single(
        SocketCommandResponseModel(status: false, message: 'failed'),
      );

      expect(result, completion(isFalse));
      expect(resets, isEmpty);
      expect(errors.map(target), [SystemActionTarget.allInOne]);
      expect(errors.map(retryable), [isFalse]);
      verify(() => startup.resetToDiscovery()).called(1);
    });

    test('with no result reports only this panel after a while', () {
      fakeAsync((async) {
        startReset();

        async.elapse(
          SystemModuleService.allInOneResetWait - const Duration(seconds: 1),
        );
        expect(resets, isEmpty);

        async.elapse(const Duration(seconds: 1));
        expect(resets.map((e) => e.target), [SystemActionTarget.panel]);
        verify(() => startup.resetToDiscovery()).called(1);

        // A late result does not go to discovery again.
        module.handleSocketEvent(
          SystemModuleConstants.systemFactoryResetEvent,
          {'status': 'ok'},
        );
        verifyNever(() => startup.resetToDiscovery());
      });
    });
  });
}
