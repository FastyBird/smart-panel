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
    when(() => startup.resetToDiscovery()).thenAnswer((_) async => true);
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

  test('a display reset waits for local deletion before reporting success', () async {
    when(() => displays.isGatewayMode).thenReturn(true);
    final deletion = Completer<bool>();
    when(() => startup.resetToDiscovery()).thenAnswer((_) => deletion.future);
    final result = module.factoryResetDevice();
    socket.acks.single(SocketCommandResponseModel(status: true, message: 'ok'));
    await pumpEventQueue();
    verify(() => startup.resetToDiscovery()).called(1);
    expect(resets, isEmpty);
    deletion.complete(false);
    expect(await result, isFalse);
    expect(resets, isEmpty);
    expect(socket.acks, hasLength(1));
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
      when(() => displays.displayId).thenReturn('this-panel');
    });

    void processing({String by = 'this-panel', String? operation}) {
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {
          'status': 'processing',
          'triggered_by': by,
          if (operation != null) 'operation_id': operation,
        },
      );
    }

    /// The answer of the one command sent. A reset the command started
    /// names its [operation]; a refusal names none.
    void answer({required bool ok, String? operation}) {
      socket.acks.single(
        SocketCommandResponseModel(
          status: ok,
          message: ok ? 'ok' : 'failed',
          data: operation != null ? {'operation_id': operation} : null,
        ),
      );
    }

    void failedAnswer({String? operation}) =>
        answer(ok: false, operation: operation);

    test('whose error event is lost ends with its failed answer', () {
      final result = module.factoryResetDevice();
      processing(operation: 'reset-1');
      failedAnswer(operation: 'reset-1');

      expect(result, completion(isFalse));
      expect(errors.map(target), [SystemActionTarget.allInOne]);
      expect(errors.map(retryable), [isTrue]);
      // It failed: this panel stays, and Try again can still be sent.
      verifyNever(() => startup.resetToDiscovery());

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
      failedAnswer();

      expect(result, completion(isFalse));
      expect(errors, isEmpty);
    });

    test('another client started is not ended by this panel\'s failed answer',
        () {
      final result = module.factoryResetDevice();
      processing(by: 'admin-user');
      failedAnswer();

      expect(result, completion(isFalse));
      expect(errors, isEmpty);

      // That reset still runs, and its own result ends it.
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok', 'triggered_by': 'admin-user'},
      );
      expect(resets.map((e) => e.target), [SystemActionTarget.allInOne]);
    });

    test('asked for again while one is unanswered joins it instead of '
        'sending a second command', () {
      final first = module.factoryResetDevice();
      final second = module.factoryResetDevice();
      processing(operation: 'reset-1');

      expect(socket.acks, hasLength(1));

      failedAnswer(operation: 'reset-1');

      expect(first, completion(isFalse));
      expect(second, completion(isFalse));
      expect(errors, hasLength(1));
    });

    test('a late answer to a request that ended does not end a newer reset',
        () {
      final first = module.factoryResetDevice();
      processing();
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'err', 'reason': 'test'},
      );
      expect(first, completion(isFalse));

      // Try again: a new command, a new reset of this panel.
      final second = module.factoryResetDevice();
      processing();
      expect(socket.acks, hasLength(2));

      // The first command's answer comes only now.
      socket.acks.first(
        SocketCommandResponseModel(status: false, message: 'failed'),
      );
      expect(errors, hasLength(1));

      // The newer reset still runs, and its own result ends it.
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok'},
      );
      expect(resets.map((e) => e.target), [SystemActionTarget.allInOne]);
      expect(second, completion(isTrue));
    });

    test('whose answer is lost lets a later request send a new command', () {
      fakeAsync((async) {
        bool? answer;
        module.factoryResetDevice().then((result) => answer = result);

        async.elapse(
          SystemModuleService.factoryResetAnswerTimeout -
              const Duration(seconds: 1),
        );
        module.factoryResetDevice();
        expect(socket.acks, hasLength(1));
        expect(answer, isNull);

        async.elapse(const Duration(seconds: 1));
        expect(answer, isFalse);

        module.factoryResetDevice();
        expect(socket.acks, hasLength(2));
      });
    });

    test('that still runs after the answer timeout keeps later requests '
        'joined until its result', () {
      fakeAsync((async) {
        bool? answer;
        module.factoryResetDevice().then((result) => answer = result);
        processing();

        async.elapse(
          SystemModuleService.factoryResetAnswerTimeout +
              const Duration(minutes: 1),
        );
        // It still runs: no answer yet, and no second reset to overlap it.
        expect(answer, isNull);
        module.factoryResetDevice();
        expect(socket.acks, hasLength(1));

        module.handleSocketEvent(
          SystemModuleConstants.systemFactoryResetEvent,
          {'status': 'err', 'reason': 'test'},
        );
        async.flushMicrotasks();
        expect(answer, isFalse);

        module.factoryResetDevice();
        expect(socket.acks, hasLength(2));
      });
    });

    test('whose result is lost gives up after the result timeout', () {
      fakeAsync((async) {
        bool? answer;
        module.factoryResetDevice().then((result) => answer = result);
        processing();

        async.elapse(
          SystemModuleService.factoryResetResultTimeout -
              const Duration(seconds: 1),
        );
        expect(answer, isNull);

        async.elapse(const Duration(seconds: 1));
        expect(answer, isFalse);
        expect(module.processingFactoryReset, isFalse);

        module.factoryResetDevice();
        expect(socket.acks, hasLength(2));
      });
    });

    test('whose result was lost is replaced by the next reset that starts',
        () {
      bool? answer;
      module.factoryResetDevice().then((result) => answer = result);
      processing();

      // The backend starts a reset only when none runs, so this panel's
      // lost its result.
      processing(by: 'admin-user');
      expect(module.processingFactoryReset, isTrue);

      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok', 'triggered_by': 'admin-user'},
      );

      expect(errors, isEmpty);
      expect(resets, hasLength(1));
      expect(module.processingFactoryReset, isFalse);
      return Future(() => expect(answer, isFalse));
    });

    test('is not answered by the result of a reset another client started',
        () {
      bool? answer;
      module.factoryResetDevice().then((result) => answer = result);
      processing();

      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'err', 'reason': 'test', 'triggered_by': 'admin-user'},
      );

      return Future(() {
        expect(answer, isNull);
        expect(errors, isEmpty);
        // A new request still joins this panel's reset that runs.
        module.factoryResetDevice();
        expect(socket.acks, hasLength(1));

        module.handleSocketEvent(
          SystemModuleConstants.systemFactoryResetEvent,
          {'status': 'ok', 'triggered_by': 'this-panel'},
        );
      }).then((_) => Future(() => expect(answer, isTrue)));
    });

    test('another client started and whose result is lost expires', () {
      fakeAsync((async) {
        // Its answer goes to that client only.
        processing(by: 'admin-user');

        async.elapse(
          SystemModuleService.factoryResetResultTimeout -
              const Duration(seconds: 1),
        );
        expect(module.processingFactoryReset, isTrue);

        async.elapse(const Duration(seconds: 1));
        expect(module.processingFactoryReset, isFalse);
        expect(errors, isEmpty);
        expect(resets, isEmpty);
      });
    });

    test('whose result comes after it expired does not end or answer a '
        'newer reset', () {
      fakeAsync((async) {
        bool? first;
        module.factoryResetDevice().then((result) => first = result);
        processing(operation: 'reset-1');
        async.elapse(SystemModuleService.factoryResetResultTimeout);
        expect(first, isFalse);

        bool? second;
        module.factoryResetDevice().then((result) => second = result);
        processing(operation: 'reset-2');
        async.flushMicrotasks();
        expect(socket.acks, hasLength(2));

        // The first reset's result comes only now, after the second began.
        module.handleSocketEvent(
          SystemModuleConstants.systemFactoryResetEvent,
          {'status': 'ok', 'triggered_by': 'this-panel', 'operation_id': 'reset-1'},
        );
        async.flushMicrotasks();
        expect(second, isNull);
        expect(module.processingFactoryReset, isTrue);
        expect(resets, isEmpty);
        verifyNever(() => startup.resetToDiscovery());

        module.handleSocketEvent(
          SystemModuleConstants.systemFactoryResetEvent,
          {'status': 'ok', 'triggered_by': 'this-panel', 'operation_id': 'reset-2'},
        );
        async.flushMicrotasks();
        expect(second, isTrue);
        expect(resets, hasLength(1));
      });
    });

    test('whose result is lost ends with its successful answer', () {
      final result = module.factoryResetDevice();
      processing(operation: 'reset-1');

      answer(ok: true, operation: 'reset-1');

      expect(result, completion(isTrue));
      expect(module.processingFactoryReset, isFalse);
      expect(resets.map((e) => e.target), [SystemActionTarget.allInOne]);
      // The reset erased this panel's registration.
      verify(() => startup.resetToDiscovery()).called(1);
    });

    test('refused while the reset it timed out before runs stays joined to '
        'that reset', () {
      fakeAsync((async) {
        bool? first;
        module.factoryResetDevice().then((result) => first = result);
        async.elapse(SystemModuleService.factoryResetAnswerTimeout);
        expect(first, isFalse);

        // The first reset starts only now, and a second request is
        // refused: one runs already.
        processing(operation: 'reset-1');
        bool? second;
        module.factoryResetDevice().then((result) => second = result);
        socket.acks.last(
          SocketCommandResponseModel(
            status: false,
            message: 'A factory reset is already running',
          ),
        );
        async.flushMicrotasks();

        expect(second, isNull);
        expect(errors, isEmpty);
        expect(module.processingFactoryReset, isTrue);

        // The reset that runs ends both, and goes back to discovery.
        module.handleSocketEvent(
          SystemModuleConstants.systemFactoryResetEvent,
          {'status': 'ok', 'triggered_by': 'this-panel', 'operation_id': 'reset-1'},
        );
        async.flushMicrotasks();

        expect(second, isTrue);
        expect(resets, hasLength(1));
        verify(() => startup.resetToDiscovery()).called(1);
      });
    });

    test('done while its processing event was lost goes back to discovery '
        'with its answer', () {
      final result = module.factoryResetDevice();
      // Neither its 'processing' nor its result came.
      answer(ok: true, operation: 'reset-1');

      expect(result, completion(isTrue));
      expect(resets.map((e) => e.target), [SystemActionTarget.allInOne]);
      verify(() => startup.resetToDiscovery()).called(1);
    });

    test('done and seen to end is not reported again by its answer', () {
      final result = module.factoryResetDevice();
      processing(operation: 'reset-1');
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok', 'triggered_by': 'this-panel', 'operation_id': 'reset-1'},
      );
      answer(ok: true, operation: 'reset-1');

      expect(result, completion(isTrue));
      expect(resets, hasLength(1));
      verify(() => startup.resetToDiscovery()).called(1);
    });

    test('done after it expired goes back to discovery with its late answer',
        () {
      fakeAsync((async) {
        bool? result;
        module.factoryResetDevice().then((value) => result = value);
        processing(operation: 'reset-1');
        async.elapse(SystemModuleService.factoryResetResultTimeout);
        expect(result, isFalse);
        expect(resets, isEmpty);

        answer(ok: true, operation: 'reset-1');

        expect(resets, hasLength(1));
        verify(() => startup.resetToDiscovery()).called(1);
      });
    });

    test('unanswered when the module is disposed fails its callers', () {
      fakeAsync((async) {
        bool? answer;
        module.factoryResetDevice().then((result) => answer = result);

        module.dispose();
        async.flushMicrotasks();

        expect(answer, isFalse);
      });
    });

    test('that is done goes back to discovery, since it erased this panel '
        'too', () {
      processing();
      // The backend sends no display reset on an all-in-one panel.
      verifyNever(() => startup.resetToDiscovery());

      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'ok'},
      );

      expect(resets.map((e) => e.target), [SystemActionTarget.allInOne]);
      verify(() => startup.resetToDiscovery()).called(1);
    });

    test('that fails stays connected so it can be retried', () {
      processing();
      module.handleSocketEvent(
        SystemModuleConstants.systemFactoryResetEvent,
        {'status': 'err', 'reason': 'test'},
      );

      expect(resets, isEmpty);
      expect(errors.map(target), [SystemActionTarget.allInOne]);
      expect(errors.map(retryable), [isTrue]);
      verifyNever(() => startup.resetToDiscovery());
    });
  });

  test('in gateway mode the gateway\'s own reset leaves the displays to '
      'their own reset events', () {
    when(() => displays.isGatewayMode).thenReturn(true);

    module.handleSocketEvent(
      SystemModuleConstants.systemFactoryResetEvent,
      {'status': 'processing'},
    );
    module.handleSocketEvent(
      SystemModuleConstants.systemFactoryResetEvent,
      {'status': 'ok'},
    );

    expect(resets.map((e) => e.target), [SystemActionTarget.gateway]);
    verifyNever(() => startup.resetToDiscovery());
  });
}
