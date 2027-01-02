import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/capability_publisher.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';
import 'package:flutter_test/flutter_test.dart';

const _yes = Evidence.supported;
const _fixture = HardwareCapabilities([
  DisplayPeripheral(DisplayChannel.illuminance, [
    DisplayFunction(DisplayProperty.illuminance, read: _yes),
  ]),
  DisplayPeripheral(DisplayChannel.proximity, [
    DisplayFunction(DisplayProperty.detected, read: _yes),
  ]),
  DisplayPeripheral(DisplayChannel.button, [
    DisplayFunction(
      DisplayProperty.event,
      event: _yes,
      values: ['press', 'up'],
    ),
  ], identifier: 'left'),
  DisplayPeripheral(DisplayChannel.diagnosticTemperature, [
    DisplayFunction(DisplayProperty.value, read: _yes),
  ], identifier: 'cpu'),
  DisplayPeripheral(DisplayChannel.deviceInformation, [
    DisplayFunction(
      DisplayProperty.connectionType,
      read: _yes,
      values: ['wifi'],
    ),
  ]),
  DisplayPeripheral(DisplayChannel.battery, [
    DisplayFunction(DisplayProperty.percentage, read: _yes),
    DisplayFunction(DisplayProperty.status, read: _yes, values: ['ok']),
  ]),
  DisplayPeripheral(DisplayChannel.microphone, [
    DisplayFunction(DisplayProperty.active, read: _yes),
  ]),
], complete: true);

class _Source implements DisplayTelemetryProvider {
  final stream = StreamController<DisplayObservation>.broadcast(sync: true);
  HardwareCapabilities capabilities = _fixture;

  @override
  Future<HardwareCapabilities> probe() async => capabilities;

  @override
  Stream<DisplayObservation> observe() => stream.stream;
}

class _Socket extends SocketService {
  @override
  String? sessionId = 'fixture-socket';
  final messages = <Map<String, dynamic>>[];
  bool accepted = true;
  late int? Function() serverClock;
  Duration capabilityHop = Duration.zero;
  Duration processing = Duration.zero;
  Duration returnHop = Duration.zero;
  bool? delivered = true;
  bool renew = false;
  final renewals = <String>[];
  bool reportTiming = true;
  Completer<void>? busy;
  late void Function(bool) connection;

  @override
  void addConnectionListener(void Function(bool) listener) =>
      connection = listener;
  @override
  void removeConnectionListener(void Function(bool) listener) {}

  void connect(String? id) {
    sessionId = id;
    connection(id != null);
  }

  @override
  void renewSession(String expectedSession) {
    renewals.add(expectedSession);
    connect(null);
    connect('renewed');
  }

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    expect(handler, 'devices-display');
    if (event == 'DisplaysModule.DisplayCapabilities.Report') {
      if (capabilityHop > Duration.zero) {
        await Future<void>.delayed(capabilityHop);
      }
      final receivedAt = serverClock();
      if (processing > Duration.zero) await Future<void>.delayed(processing);
      final acceptedAt = serverClock();
      if (returnHop > Duration.zero) await Future<void>.delayed(returnHop);
      onAck?.call(
        SocketCommandResponseModel(
          status: accepted,
          message: accepted ? '' : 'Display capability refresh busy',
          data: {
            'accepted_at': acceptedAt,
            if (reportTiming) 'received_at': receivedAt,
            if (reportTiming) 'sent_at': acceptedAt,
          },
        ),
      );
      return;
    }
    expect(event, 'DisplaysModule.DisplayTelemetry.Report');
    messages.add(data as Map<String, dynamic>);
    final receivedAt = serverClock();
    await busy?.future;
    if (delivered != null) {
      onAck?.call(
        SocketCommandResponseModel(
          status: delivered!,
          message: '',
          data: reportTiming
              ? {
                  'received_at': receivedAt,
                  'sent_at': serverClock(),
                  if (renew) 'renew_session': true,
                }
              : null,
        ),
      );
    }
  }
}

class _Panel {
  _Panel(
    this.clock, {
    bool accepted = true,
    this.offset = Duration.zero,
    bool anchor = true,
    Duration hop = Duration.zero,
    Duration processing = Duration.zero,
    Duration? returnHop,
    bool timing = true,
  }) {
    socket.serverClock = () =>
        anchor ? 1800000000000 + clock.elapsed.inMilliseconds : null;
    socket.accepted = accepted;
    socket.capabilityHop = hop;
    socket.returnHop = returnHop ?? hop;
    socket.processing = processing;
    socket.reportTiming = timing;
    publisher = DisplayCapabilityPublisher(
      socket,
      () => 'ff7ee487-85f1-46c5-9682-610a93dcaa52',
      source,
      now: () => now,
      elapsed: () => clock.elapsed,
    )..start();
    clock.flushMicrotasks();
  }
  final FakeAsync clock;
  Duration offset;
  final source = _Source();
  final socket = _Socket();
  late final DisplayCapabilityPublisher publisher;
  DateTime get now => DateTime.fromMillisecondsSinceEpoch(
    1800000000000,
  ).add(clock.elapsed).add(offset);

  void add(
    DisplayChannel channel,
    DisplayProperty property,
    Object value, {
    String? identifier,
    String? occurrenceId,
    String? unit,
    DateTime? observedAt,
  }) {
    source.stream.add(
      DisplayObservation(
        channel: channel,
        property: property,
        value: value,
        identifier: identifier,
        occurrenceId: occurrenceId,
        unit: unit,
        observedAt: observedAt ?? now,
      ),
    );
    clock.flushMicrotasks();
  }

  void lux(num value, {DateTime? time}) => add(
    DisplayChannel.illuminance,
    DisplayProperty.illuminance,
    value,
    unit: 'lx',
    observedAt: time,
  );

  void press(String id, {String value = 'press', DateTime? time}) => add(
    DisplayChannel.button,
    DisplayProperty.event,
    value,
    identifier: 'left',
    occurrenceId: id,
    observedAt: time,
  );
}

void main() {
  for (final accepted in [true, false]) {
    test(
      'renew on a full gesture budget without replay (accepted=$accepted)',
      () {
        fakeAsync((clock) {
          final panel = _Panel(clock);
          final socket = panel.socket;
          socket.renew = true;
          socket.delivered = accepted;
          socket.busy = Completer<void>();
          panel.press('1');
          panel.press('2');
          socket.busy!.complete();
          clock.flushMicrotasks();
          expect(socket.renewals, ['fixture-socket']);
          expect(socket.messages.single['occurrence_id'], '1');
          socket.renew = false;
          socket.delivered = true;
          panel.press('3');
          expect(socket.messages.last, containsPair('session_id', 'renewed'));
          expect(socket.messages.last['sequence'], 1);
          expect(socket.messages.map((m) => m['occurrence_id']), ['1', '3']);
          panel.publisher.dispose();
        });
      },
    );
  }

  test('an expired publisher cannot renew a newer session', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      final socket = panel.socket;
      socket.renew = true;
      socket.busy = Completer<void>();
      panel.press('1');
      socket.connect('other');
      socket.busy!.complete();
      clock.flushMicrotasks();
      expect(socket.renewals, isEmpty);
      expect(socket.sessionId, 'other');
      panel.publisher.dispose();
    });
  });

  for (final skew in [-35000, -100, 100, 35000]) {
    test(
      'server ACK anchors a panel with ${skew}ms clock offset without redating delayed readings',
      () {
        fakeAsync((clock) {
          final panel = _Panel(clock, offset: Duration(milliseconds: skew));
          panel.lux(8);
          expect(panel.socket.messages.single['observed_at'], 1800000000000);
          clock.elapse(const Duration(milliseconds: 300));
          final measured = panel.now;
          clock.elapse(const Duration(seconds: 2));
          panel.lux(65, time: measured);
          expect(panel.socket.messages.last['observed_at'], 1800000000300);
          panel.socket.connect(null);
          panel.socket.connect('second');
          clock.flushMicrotasks();
          panel.press('77', time: measured);
          panel.lux(30, time: measured);
          panel.lux(50, time: panel.now.add(const Duration(milliseconds: 1)));
          expect(panel.socket.messages, hasLength(2));
          panel.lux(25);
          expect(panel.socket.messages.last['observed_at'], 1800000002300);
          clock.elapse(const Duration(seconds: 6));
          panel.press('78', time: measured);
          expect(panel.socket.messages, hasLength(3));
          panel.publisher.dispose();
        });
      },
    );
  }

  test('clock rollback drops pending work and reanchors on this socket', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      panel.socket.busy = Completer<void>();
      panel.lux(1);
      panel.press('1');
      clock.elapse(const Duration(milliseconds: 100));
      panel.lux(2);
      panel.offset = const Duration(hours: -1);
      panel.socket.busy!.complete();
      clock.flushMicrotasks();
      panel.socket.busy = null;
      clock.elapse(const Duration(milliseconds: 500));
      panel.lux(3);
      final messages = panel.socket.messages;
      expect(messages.map((m) => m['value']), [1, 3]);
      expect(messages.last['capability_sequence'], 2);
      expect(messages.last['sequence'], 1);
      expect(messages.last['observed_at'], 1800000000600);
      panel.publisher.dispose();
      expect(clock.pendingTimers, isEmpty);
    });
  });

  test('a backward correction during silence is detected by elapsed time', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      panel.lux(1);
      clock.elapse(const Duration(seconds: 20));
      panel.offset = const Duration(seconds: -10);
      panel.press('1');
      panel.press('2');
      expect(panel.socket.messages.map((m) => m['value']), [1, 'press']);
      final sent = panel.socket.messages.last;
      expect(sent['occurrence_id'], '2');
      expect(sent['capability_sequence'], 2);
      expect(sent['observed_at'], 1800000020000);
      panel.publisher.dispose();
    });
  });

  test(
    'clock drift during silence preserves queued gestures and retimes the next report',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        final socket = panel.socket;
        final original = socket.serverClock;
        clock.elapse(const Duration(hours: 1));
        // The gateway gained 72 ms less than the panel (20 ppm).
        socket.serverClock = () => original()! - 72;
        socket.busy = Completer<void>();
        panel.press('1');
        panel.press('2');
        expect(
          socket.messages.single['observed_at'],
          lessThanOrEqualTo(socket.serverClock()!),
        );
        socket.busy!.complete();
        clock.flushMicrotasks();
        expect(socket.messages.map((m) => m['occurrence_id']), ['1', '2']);
        expect(socket.messages.last['observed_at'], socket.serverClock());
        // Once synchronized, a sudden step must be compared to the new anchor.
        clock.elapse(const Duration(seconds: 1));
        socket.serverClock = () => original()! - 172;
        panel.press('3');
        panel.press('4');
        expect(socket.messages.map((m) => m['capability_sequence']), [
          1,
          1,
          1,
          2,
        ]);
        panel.publisher.dispose();
      });
    },
  );

  for (final rollback in [4000, 60000]) {
    test(
      'a rejected report after a ${rollback}ms gateway rollback renews the grant',
      () {
        fakeAsync((clock) {
          final panel = _Panel(clock);
          final socket = panel.socket;
          panel.press('1');
          clock.elapse(const Duration(seconds: 20));
          // The smaller correction still leaves the gateway ahead of the grant.
          final original = socket.serverClock;
          socket.serverClock = () => original()! - rollback;
          socket.delivered = false;
          socket.busy = Completer<void>();
          panel.press('2');
          panel.press('3');
          socket.busy!.complete();
          clock.flushMicrotasks();
          socket.delivered = true;
          panel.press('4');
          expect(socket.messages.map((m) => m['occurrence_id']), [
            '1',
            '2',
            '4',
          ]);
          final fresh = socket.messages.last;
          expect(fresh['session_id'], 'fixture-socket');
          expect(fresh['capability_sequence'], 2);
          expect(fresh['sequence'], 1);
          expect(fresh['observed_at'], socket.serverClock());
          panel.publisher.dispose();
          expect(clock.pendingTimers, isEmpty);
        });
      },
    );
  }

  test('a gateway rollback during an accepted report never replays input', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      final socket = panel.socket;
      clock.elapse(const Duration(seconds: 10));
      socket.busy = Completer<void>();
      panel.press('1');
      panel.press('3');
      final original = socket.serverClock;
      socket.serverClock = () => original()! - 3000;
      socket.busy!.complete();
      clock.flushMicrotasks();
      panel.press('4');
      expect(socket.messages.map((m) => m['occurrence_id']), ['1', '4']);
      expect(socket.messages.last['capability_sequence'], 2);
      expect(socket.messages.last['observed_at'], socket.serverClock());
      panel.publisher.dispose();
    });
  });

  test('processing time and millisecond rounding do not restart a grant', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      final socket = panel.socket;
      clock.elapse(const Duration(seconds: 10));
      final original = socket.serverClock;
      socket.serverClock = () => original()! - 1;
      socket.busy = Completer<void>();
      panel.press(
        '1',
        time: panel.now.subtract(const Duration(milliseconds: 5)),
      );
      panel.press('2');
      clock.elapse(const Duration(seconds: 2));
      socket.busy!.complete();
      clock.flushMicrotasks();
      expect(socket.messages.map((m) => m['capability_sequence']), [1, 1]);
      panel.publisher.dispose();
    });
  });

  test('an ACK with no clock never authorizes telemetry', () {
    fakeAsync((clock) {
      final panel = _Panel(clock, anchor: false);
      expect(panel.source.stream.hasListener, isFalse);
      panel.publisher.dispose();
    });
  });

  test(
    'subtracts capability processing time and keeps the real observation time',
    () {
      fakeAsync((clock) {
        final panel = _Panel(
          clock,
          hop: const Duration(milliseconds: 1100),
          processing: const Duration(seconds: 2),
          offset: const Duration(seconds: -28),
        );
        clock.elapse(const Duration(milliseconds: 4200));
        panel.press(
          'old',
          time: panel.now.subtract(const Duration(milliseconds: 1)),
        );
        final sampleTime = panel.now;
        // Once the lower bound on server time passes the measurement,
        // the midpoint still recovers its actual timestamp.
        clock.elapse(const Duration(milliseconds: 1250));
        panel.lux(34, time: sampleTime);
        expect(panel.socket.messages.single['observed_at'], 1800000004200);
        panel.publisher.dispose();
      });
    },
  );

  test(
    'a fresh clock sample corrects a slow asymmetric ACK without replay',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock, returnHop: const Duration(seconds: 4));
        clock.elapse(const Duration(seconds: 4));
        panel.socket.delivered = false;
        panel.press('1');
        // Until another timing sample arrives, the gateway is only known
        // to have reached the grant time.
        expect(panel.socket.messages.single['observed_at'], 1800000000000);
        panel.socket.delivered = true;
        clock.elapse(const Duration(milliseconds: 100));
        panel.press('2');
        expect(panel.socket.messages.last['observed_at'], 1800000004100);
        expect(panel.socket.messages, hasLength(2));
        panel.publisher.dispose();
      });
    },
  );

  // The outbound grant request takes 200 ms, the reply is immediate. The
  // initial estimate is 100 ms fast. A telemetry ACK corrects it to zero.
  _Panel asymmetricGrant(FakeAsync clock) {
    final panel = _Panel(
      clock,
      hop: const Duration(milliseconds: 200),
      returnHop: Duration.zero,
    );
    clock.elapse(const Duration(milliseconds: 350));
    return panel;
  }

  test(
    'the first press can arrive immediately after a slow outbound grant',
    () {
      fakeAsync((clock) {
        final panel = asymmetricGrant(clock);
        panel.press('1');
        final first = panel.socket.messages.single;
        expect(first['occurrence_id'], '1');
        expect(first['observed_at'], panel.socket.serverClock());
        panel.publisher.dispose();
      });
    },
  );

  test(
    'a fresh observation respects the gateway clock after a forward wall clock step',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        clock.elapse(const Duration(milliseconds: 300));
        panel.offset = const Duration(minutes: 2);
        panel.add(DisplayChannel.proximity, DisplayProperty.detected, true);
        expect(
          panel.socket.messages.single['observed_at'],
          panel.socket.serverClock(),
        );
        panel.publisher.dispose();
      });
    },
  );

  for (final gesture in [true, false]) {
    test(
      'a tighter clock estimate preserves queued ${gesture ? "presses" : "edges"}',
      () {
        fakeAsync((clock) {
          final panel = asymmetricGrant(clock);
          final blocked = panel.socket.busy = Completer<void>();
          final first = panel.now.subtract(const Duration(milliseconds: 140));
          final second = first.add(const Duration(milliseconds: 10));
          if (gesture) {
            panel.press('1', time: first);
            panel.press('2', time: second);
          } else {
            panel.add(
              DisplayChannel.proximity,
              DisplayProperty.detected,
              true,
              observedAt: first,
            );
            panel.add(
              DisplayChannel.proximity,
              DisplayProperty.detected,
              false,
              observedAt: second,
            );
          }
          panel.lux(28, time: second);
          expect(panel.socket.messages, hasLength(1));
          blocked.complete();
          clock.flushMicrotasks();
          final messages = panel.socket.messages;
          expect(messages.map((m) => m['observed_at']), [
            1800000000310,
            1800000000310,
            1800000000220,
          ]);
          expect(
            messages.take(2).map((m) => m[gesture ? 'occurrence_id' : 'value']),
            gesture ? ['1', '2'] : [true, false],
          );
          expect(messages.map((m) => m['sequence']), [1, 2, 3]);
          panel.publisher.dispose();
        });
      },
    );
  }

  test('a rejected stamp cannot advance the accepted time of a button', () {
    fakeAsync((clock) {
      final panel = asymmetricGrant(clock);
      panel.socket.delivered = false;
      panel.press(
        '1',
        time: panel.now.subtract(const Duration(milliseconds: 140)),
      );
      panel.socket.delivered = true;
      panel.press(
        '2',
        time: panel.now.subtract(const Duration(milliseconds: 130)),
      );
      expect(panel.socket.messages.map((m) => m['observed_at']), [
        1800000000310,
        1800000000220,
      ]);
      panel.publisher.dispose();
    });
  });

  test(
    'a missing ACK preserves press order across a correction on another slot',
    () {
      fakeAsync((clock) {
        final panel = asymmetricGrant(clock);
        final first = panel.now.subtract(const Duration(milliseconds: 140));
        panel.socket.delivered = null;
        panel.press('1', time: first);
        panel.socket.delivered = true;
        panel.lux(28, time: first);
        panel.press('2', time: first.add(const Duration(milliseconds: 10)));
        expect(panel.socket.messages.map((m) => m['observed_at']), [
          1800000000310,
          1800000000310,
          1800000000310,
        ]);
        expect(panel.socket.messages.map((m) => m['occurrence_id']), [
          '1',
          null,
          '2',
        ]);
        panel.publisher.dispose();
      });
    },
  );

  test(
    'a missing ACK never promotes a later press into the estimated future',
    () {
      fakeAsync((clock) {
        final panel = asymmetricGrant(clock);
        panel.socket.delivered = null;
        panel.press('1');
        panel.socket.delivered = true;
        panel.lux(
          28,
          time: panel.now.subtract(const Duration(milliseconds: 140)),
        );
        panel.press('2');
        expect(panel.socket.messages.map((m) => m['observed_at']), [
          1800000000350,
          1800000000310,
          1800000000350,
        ]);
        expect(panel.socket.messages.last['occurrence_id'], '2');
        panel.publisher.dispose();
      });
    },
  );

  test(
    'a transport error preserves state order without suppressing a later measurement',
    () {
      fakeAsync((clock) {
        final panel = asymmetricGrant(clock);
        final first = panel.now.subtract(const Duration(milliseconds: 140));
        void near(bool value, int ms) => panel.add(
          DisplayChannel.proximity,
          DisplayProperty.detected,
          value,
          observedAt: first.add(Duration(milliseconds: ms)),
        );
        final blocked = panel.socket.busy = Completer<void>();
        near(true, 0);
        blocked.completeError(TimeoutException('lost reply'));
        clock.flushMicrotasks();
        panel.socket.busy = null;
        panel.lux(28, time: first);
        near(true, 10);
        near(false, 20);
        clock.elapse(const Duration(milliseconds: 1));
        expect(panel.socket.messages.map((m) => m['observed_at']), [
          1800000000310,
          1800000000310,
          1800000000311,
          1800000000311,
        ]);
        expect(panel.socket.messages.map((m) => m['value']), [
          true,
          28,
          true,
          false,
        ]);
        panel.publisher.dispose();
      });
    },
  );

  test(
    'an unconfirmed edge preserves the timestamp but releases state suppression',
    () {
      fakeAsync((clock) {
        final panel = asymmetricGrant(clock);
        void near(bool value, int age) => panel.add(
          DisplayChannel.proximity,
          DisplayProperty.detected,
          value,
          observedAt: panel.now.subtract(Duration(milliseconds: age)),
        );
        near(true, 100);
        panel.socket.delivered = null;
        near(false, 90);
        panel.socket.delivered = true;
        near(true, 80);
        expect(panel.socket.messages, hasLength(2));
        clock.elapse(const Duration(milliseconds: 1));
        expect(panel.socket.messages.map((m) => m['value']), [
          true,
          false,
          true,
        ]);
        expect(panel.socket.messages.map((m) => m['observed_at']), [
          1800000000350,
          1800000000350,
          1800000000351,
        ]);
        panel.publisher.dispose();
      });
    },
  );

  test('a clock correction never promotes an older or pre-grant gesture', () {
    fakeAsync((clock) {
      final panel = asymmetricGrant(clock);
      panel.press(
        '1',
        time: panel.now.subtract(const Duration(milliseconds: 140)),
      );
      panel.press(
        '2',
        time: panel.now.subtract(const Duration(milliseconds: 145)),
      );
      panel.press(
        '3',
        time: panel.now.subtract(const Duration(milliseconds: 155)),
      );
      panel.press('4');
      expect(panel.socket.messages.map((m) => m['occurrence_id']), ['1', '4']);
      expect(panel.socket.messages.last['observed_at'], 1800000000350);
      panel.publisher.dispose();
    });
  });

  test('a legacy ACK without transport stamps is used conservatively', () {
    fakeAsync((clock) {
      final panel = _Panel(
        clock,
        timing: false,
        returnHop: const Duration(milliseconds: 75),
      );
      clock.elapse(const Duration(milliseconds: 75));
      panel.lux(4);
      expect(panel.socket.messages.single['observed_at'], 1800000000000);
      panel.publisher.dispose();
    });
  });

  for (final delivered in [false, null]) {
    test('a new reading after a $delivered ACK is eligible immediately', () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        panel.socket.delivered = delivered;
        panel.lux(10);
        clock.elapse(const Duration(milliseconds: 500));
        panel.socket.delivered = true;
        panel.lux(10);
        clock.elapse(const Duration(milliseconds: 500));
        panel.lux(10);
        expect(panel.socket.messages.map((m) => m['observed_at']), [
          1800000000000,
          1800000000500,
        ]);
        panel.publisher.dispose();
      });
    });
  }

  test('queue expiry and late ACKs cannot suppress a new measurement', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      final blocked = panel.socket.busy = Completer<void>();
      panel.press('1');
      panel.lux(20);
      clock.elapse(const Duration(seconds: 5));
      blocked.complete();
      clock.flushMicrotasks();
      expect(panel.socket.messages, hasLength(1));
      panel.lux(20);
      // The late reply cannot refresh the clock. Five seconds without an
      // ACK leave two full milliseconds of uncertainty on the new reading.
      expect(panel.socket.messages.last['observed_at'], 1800000004998);
      expect(panel.socket.messages.last['value'], 20);
      expect(panel.socket.messages, hasLength(2));
      panel.publisher.dispose();
    });
  });

  test(
    'latest measured lux wins a burst and only new observations refresh it',
    () {
      final fixture = jsonDecode(
        File(
          '../../spec/devices/fixtures/display-telemetry-v1.json',
        ).readAsStringSync(),
      );
      fakeAsync((clock) {
        final panel = _Panel(clock);
        panel.lux(15.5);
        expect(panel.socket.messages.single, fixture);
        for (var i = 0; i < 49; i++) {
          clock.elapse(const Duration(milliseconds: 10));
          panel.lux(i == 48 ? 25 : 15 + i % 2);
        }
        expect(panel.socket.messages, hasLength(1));
        clock.elapse(const Duration(milliseconds: 10));
        expect(panel.socket.messages.last, containsPair('value', 25));
        expect(panel.socket.messages.last['observed_at'], 1800000000490);
        clock.elapse(const Duration(seconds: 9));
        panel.lux(25);
        expect(panel.socket.messages, hasLength(2));
        clock.elapse(const Duration(seconds: 1));
        panel.lux(25);
        expect(panel.socket.messages.last['sequence'], 3);
        final cached = panel.now;
        clock.elapse(const Duration(seconds: 35));
        panel.lux(25, time: cached);
        expect(panel.socket.messages, hasLength(3));
        panel.publisher.dispose();
      });
    },
  );

  test(
    'losing an intervening ACK does not hide a return to the last value',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        void near(bool value) => panel.add(
          DisplayChannel.proximity,
          DisplayProperty.detected,
          value,
        );
        near(true);
        panel.socket.delivered = null;
        near(false);
        panel.socket.delivered = true;
        near(true);
        expect(panel.socket.messages.map((m) => m['value']), [
          true,
          false,
          true,
        ]);
        panel.publisher.dispose();
      });
    },
  );

  test('repeated pending states leave room for a gesture and both edges', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      final blocked = panel.socket.busy = Completer<void>();
      panel.press('101');
      for (var i = 0; i < 80; i++) {
        clock.elapse(const Duration(milliseconds: 1));
        panel.add(DisplayChannel.proximity, DisplayProperty.detected, true);
      }
      panel.add(DisplayChannel.proximity, DisplayProperty.detected, false);
      panel.press('102');
      blocked.complete();
      clock.flushMicrotasks();
      expect(panel.socket.messages.map((m) => m['value']), [
        'press',
        true,
        false,
        'press',
      ]);
      expect(panel.socket.messages[1]['observed_at'], 1800000000080);
      panel.publisher.dispose();
    });
  });

  test('a replacement publisher inherits the live socket telemetry budget', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      for (var i = 0; i < 64; i++) {
        panel.press('$i');
      }
      panel.publisher.dispose();
      final replacement = DisplayCapabilityPublisher(
        panel.socket,
        () => 'ff7ee487-85f1-46c5-9682-610a93dcaa52',
        panel.source,
        now: () => panel.now,
        elapsed: () => clock.elapsed,
      )..start();
      clock.flushMicrotasks();
      panel.press('64');
      clock.elapse(const Duration(milliseconds: 999));
      expect(panel.socket.messages, hasLength(64));
      clock.elapse(const Duration(milliseconds: 1));
      expect(panel.socket.messages, hasLength(65));
      expect(panel.socket.messages.last['occurrence_id'], '64');
      replacement.dispose();
      expect(clock.pendingTimers, isEmpty);
    });
  });

  test(
    'a refresh keeps the socket budget and disconnect cancels its deferred drain',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        for (var i = 0; i < 64; i++) {
          panel.press('$i');
        }
        unawaited(panel.publisher.refresh());
        clock.flushMicrotasks();
        panel.press('64');
        expect(panel.socket.messages, hasLength(64));
        panel.socket.connect(null);
        panel.socket.connect('replacement');
        clock.flushMicrotasks();
        panel.press('65');
        expect(panel.socket.messages.last['occurrence_id'], '65');
        clock.elapse(const Duration(seconds: 2));
        expect(panel.socket.messages, hasLength(65));
        panel.publisher.dispose();
        expect(clock.pendingTimers, isEmpty);
      });
    },
  );

  test('diagnostics do not debounce rapid near/far and identical gestures', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      for (var i = 0; i < 5; i++) {
        panel.add(
          DisplayChannel.diagnosticTemperature,
          DisplayProperty.value,
          40 + i,
          unit: '°C',
          identifier: 'cpu',
        );
        panel.add(DisplayChannel.proximity, DisplayProperty.detected, i.isEven);
        panel.press('$i');
        clock.elapse(const Duration(milliseconds: 10));
      }
      expect(panel.socket.messages, hasLength(11));
      expect(
        panel.socket.messages
            .where((m) => m['property'] == 'event')
            .map((m) => m['occurrence_id']),
        ['0', '1', '2', '3', '4'],
      );
      clock.elapse(const Duration(seconds: 2));
      expect(panel.socket.messages.last['value'], 44);
      expect(panel.socket.messages, hasLength(12));
      panel.publisher.dispose();
    });
  });

  test('a busy refresh pauses readings until the new sequence is accepted', () {
    fakeAsync((clock) {
      final panel = _Panel(clock);
      panel.lux(1);
      expect(panel.socket.messages.single['capability_sequence'], 1);
      panel.socket.accepted = false;
      unawaited(panel.publisher.refresh());
      clock.flushMicrotasks();
      expect(panel.source.stream.hasListener, isFalse);
      panel.lux(2);
      panel.socket.accepted = true;
      clock.elapse(const Duration(seconds: 1));
      expect(panel.source.stream.hasListener, isTrue);
      panel.lux(3);
      expect(panel.socket.messages, hasLength(2));
      expect(panel.socket.messages.last['capability_sequence'], 3);
      expect(panel.socket.messages.last['observed_at'], 1800000001000);
      panel.publisher.dispose();
      expect(clock.pendingTimers, isEmpty);
    });
  });

  test(
    'requires an acknowledged grant and excludes untrusted or private fields',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock, accepted: false);
        expect(panel.source.stream.hasListener, isFalse);
        panel.socket.accepted = true;
        unawaited(panel.publisher.refresh());
        clock.flushMicrotasks();
        expect(panel.source.stream.hasListener, isTrue);
        panel.add(
          DisplayChannel.battery,
          DisplayProperty.percentage,
          100.1,
          unit: '%',
        );
        panel.add(DisplayChannel.battery, DisplayProperty.status, 'charging');
        panel.add(
          DisplayChannel.deviceInformation,
          DisplayProperty.connectionType,
          'private network',
        );
        panel.add(DisplayChannel.microphone, DisplayProperty.active, true);
        panel.add(
          DisplayChannel.button,
          DisplayProperty.event,
          'press',
          identifier: 'other',
          occurrenceId: '23',
        );
        panel.add(
          DisplayChannel.illuminance,
          DisplayProperty.illuminance,
          2,
          unit: '%',
        );
        panel.lux(double.nan);
        panel.lux(-1);
        panel.lux(15, time: panel.now.add(const Duration(seconds: 1)));
        panel.press('raw log');
        panel.press('2', value: 'long_press');
        panel.source.stream.addError(Exception('private platform error'));
        expect(panel.socket.messages, isEmpty);
        panel.add(
          DisplayChannel.battery,
          DisplayProperty.percentage,
          100,
          unit: '%',
        );
        panel.add(
          DisplayChannel.deviceInformation,
          DisplayProperty.connectionType,
          'wifi',
        );
        expect(panel.socket.messages, hasLength(2));
        panel.source.capabilities = const HardwareCapabilities.unknown();
        unawaited(panel.publisher.refresh());
        clock.flushMicrotasks();
        expect(panel.source.stream.hasListener, isFalse);
        panel.publisher.dispose();
      });
    },
  );

  test(
    'drops queued states and occurrences across disconnect and rejects replay on resume',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        final old = panel.now;
        final blocked = panel.socket.busy = Completer<void>();
        panel.lux(10);
        panel.lux(12);
        panel.press('1');
        panel.socket.connect(null);
        expect(panel.source.stream.hasListener, isFalse);
        panel.press('2');
        clock.elapse(const Duration(seconds: 1));
        blocked.complete();
        panel.socket.connect('next');
        clock.flushMicrotasks();
        panel.press('1', time: old);
        panel.lux(10, time: old);
        panel.lux(18);
        expect(panel.socket.messages, hasLength(2));
        expect(panel.socket.messages.last['session_id'], 'next');
        expect(panel.socket.messages.last['sequence'], 1);
        panel.publisher.dispose();
        panel.press('3');
        expect(panel.socket.messages, hasLength(2));
      });
    },
  );

  test(
    'bounds pending input behind a slow socket and never retries expired gestures',
    () {
      fakeAsync((clock) {
        final panel = _Panel(clock);
        final blocked = panel.socket.busy = Completer<void>();
        for (var i = 0; i < 1000; i++) {
          panel.press('$i');
        }
        expect(panel.socket.messages, hasLength(1));
        blocked.complete();
        clock.flushMicrotasks();
        expect(panel.socket.messages, hasLength(64));
        clock.elapse(const Duration(milliseconds: 999));
        expect(panel.socket.messages, hasLength(64));
        clock.elapse(const Duration(milliseconds: 1));
        expect(panel.socket.messages, hasLength(65));
        expect(
          panel.socket.messages.map((m) => m['occurrence_id']),
          List.generate(65, (i) => '$i'),
        );
        panel.socket.busy = Completer<void>();
        panel.press('1234');
        panel.press('1235');
        clock.elapse(const Duration(seconds: 12));
        expect(panel.socket.messages.last['occurrence_id'], '1234');
        panel.publisher.dispose();
      });
    },
  );
}
