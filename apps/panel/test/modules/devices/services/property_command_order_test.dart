import 'dart:async';

import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_command_order.dart';
import 'package:flutter_test/flutter_test.dart';

class _Socket extends SocketService {
  void Function(bool)? connection;

  @override
  void addConnectionListener(void Function(bool) listener) =>
      connection = listener;
}

CommandDispatchResult _answer({
  bool success = true,
  String? reason,
  Map<String, dynamic>? data,
  CommandDispatchChannel channel = CommandDispatchChannel.websocket,
  bool answered = true,
  bool sent = true,
}) => CommandDispatchResult(
  success: success,
  reason: reason,
  data: data,
  channel: channel,
  answered: answered,
  sent: sent,
);

final _refused = _answer(success: false, reason: invalidPayloadReason);

/// A gateway that answers from [answers] in turn and keeps what it got.
class _Gateway {
  final List<CommandDispatchResult> answers;
  final List<Map<String, dynamic>> received = [];

  _Gateway(this.answers);

  Future<CommandDispatchResult> call(Map<String, dynamic> payload) async {
    received.add(payload);

    return answers.length > 1 ? answers.removeAt(0) : answers.first;
  }
}

const _payload = <String, dynamic>{
  'request_id': 'r',
  'properties': [
    {'device': 'd', 'channel': 'c', 'property': 'p', 'value': true},
  ],
};

void main() {
  group('PropertyCommandOrder', () {
    test('numbers every command of one session upwards', () async {
      final order = PropertyCommandOrder(session: 's');
      final gateway = _Gateway([_answer()]);

      await order.send(_payload, gateway.call);
      await order.send(_payload, gateway.call);

      expect(gateway.received.map((p) => p['order']), [
        {'session': 's', 'sequence': 1},
        {'session': 's', 'sequence': 2},
      ]);
      expect(gateway.received.first['properties'], _payload['properties']);
    });

    test('picks a random version 4 session', () {
      final first = PropertyCommandOrder().session;

      expect(
        first,
        matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab]')),
      );
      expect(PropertyCommandOrder().session, isNot(first));
    });

    test('resends once without the order to an older gateway', () async {
      final order = PropertyCommandOrder(session: 's');
      final gateway = _Gateway([_refused, _answer()]);

      final result = await order.send(_payload, gateway.call);

      expect(result.success, isTrue);
      expect(gateway.received, hasLength(2));
      expect(gateway.received.first.containsKey('order'), isTrue);
      expect(gateway.received.last, _payload);

      // The gateway is known now: the next command goes without the order.
      await order.send(_payload, gateway.call);
      expect(gateway.received, hasLength(3));
      expect(gateway.received.last, _payload);
    });

    test(
      'numbers again after a reconnect: the gateway may be updated',
      () async {
        final socket = _Socket();
        final order = PropertyCommandOrder(socketService: socket, session: 's');
        final gateway = _Gateway([_refused, _answer()]);

        await order.send(_payload, gateway.call);
        socket.connection!(true);
        await order.send(_payload, gateway.call);

        expect(gateway.received[2]['order'], {'session': 's', 'sequence': 2});
      },
    );

    test('keeps what it knows while the socket is down', () async {
      final socket = _Socket();
      final order = PropertyCommandOrder(socketService: socket, session: 's');

      await order.send(_payload, _Gateway([_answer()]).call);
      socket.connection!(false);

      expect(order.supported, isTrue);

      socket.connection!(true);

      expect(order.supported, isFalse);
    });

    test('ignores answers from an earlier connection', () async {
      final socket = _Socket();
      final order = PropertyCommandOrder(socketService: socket, session: 's');
      final plainAnswer = Completer<CommandDispatchResult>();
      var calls = 0;

      // An older gateway refuses the order; its answer to the plain resend
      // comes after a reconnect to an updated gateway that reads the order.
      final pending = order.send(_payload, (payload) {
        calls++;
        return calls == 1 ? Future.value(_refused) : plainAnswer.future;
      });
      await Future<void>.delayed(Duration.zero);
      socket.connection!(false);
      socket.connection!(true);
      await order.send(_payload, _Gateway([_answer()]).call);
      plainAnswer.complete(_answer());
      await pending;

      expect(order.supported, isTrue);
    });

    test(
      'a command refused without the order too keeps the numbering',
      () async {
        final order = PropertyCommandOrder(session: 's');
        final gateway = _Gateway([_refused]);

        final result = await order.send(_payload, gateway.call);
        expect(result.reason, invalidPayloadReason);
        expect(gateway.received, hasLength(2));

        await order.send(_payload, gateway.call);
        expect(gateway.received[2]['order'], {'session': 's', 'sequence': 2});
      },
    );

    test('learns nothing from a refusal for another reason', () async {
      final order = PropertyCommandOrder(session: 's');
      final forbidden = _answer(success: false, reason: 'Forbidden');
      final gateway = _Gateway([forbidden, _refused, _answer()]);

      await order.send(_payload, gateway.call);
      expect(order.supported, isFalse);

      // An older gateway's refusal of the order still gets the resend.
      final result = await order.send(_payload, gateway.call);
      expect(result.success, isTrue);
      expect(gateway.received, hasLength(3));
      expect(gateway.received.last, _payload);
    });

    test('a plain resend refused for another reason keeps numbering', () async {
      final order = PropertyCommandOrder(session: 's');
      final forbidden = _answer(success: false, reason: 'Forbidden');
      final gateway = _Gateway([_refused, forbidden, _answer()]);

      await order.send(_payload, gateway.call);
      await order.send(_payload, gateway.call);

      expect(gateway.received[2]['order'], {'session': 's', 'sequence': 2});
    });

    test('is not sent again to a gateway that reads the order', () async {
      final order = PropertyCommandOrder(session: 's');
      final gateway = _Gateway([_answer(), _refused]);

      await order.send(_payload, gateway.call);
      final result = await order.send(_payload, gateway.call);

      expect(result.reason, invalidPayloadReason);
      expect(gateway.received, hasLength(2));
    });

    for (final (name, answer) in [
      ('unanswered', _answer(success: false, answered: false)),
      ('not sent', _answer(success: false, sent: false)),
      (
        'sent over REST',
        _answer(
          success: false,
          reason: invalidPayloadReason,
          channel: CommandDispatchChannel.api,
        ),
      ),
    ]) {
      test('a command $name is not sent twice', () async {
        final order = PropertyCommandOrder(session: 's');
        final gateway = _Gateway([answer]);

        await order.send(_payload, gateway.call);
        await order.send(_payload, gateway.call);

        expect(gateway.received, hasLength(2));
        expect(gateway.received.last['order'], isNotNull);
      });
    }
  });

  group('isSupersededAnswer', () {
    test('a fully replaced command', () {
      expect(
        isSupersededAnswer(
          _answer(success: false, reason: supersededCommandReason),
        ),
        isTrue,
      );
    });

    test('a batch with some properties replaced and the rest done', () {
      expect(
        isSupersededAnswer(
          _answer(
            success: false,
            data: {
              'results': [
                {
                  'device': 'a',
                  'success': true,
                  'superseded': ['p'],
                },
                {
                  'device': 'b',
                  'success': false,
                  'reason': supersededCommandReason,
                },
                {'device': 'c', 'success': true},
              ],
            },
          ),
        ),
        isTrue,
      );
    });

    test('a batch where something else failed', () {
      expect(
        isSupersededAnswer(
          _answer(
            success: false,
            data: {
              'results': [
                {
                  'device': 'a',
                  'success': true,
                  'superseded': ['p'],
                },
                {'device': 'b', 'success': false, 'reason': 'Device offline'},
              ],
            },
          ),
        ),
        isFalse,
      );
    });

    test('a plain failure or success', () {
      expect(
        isSupersededAnswer(_answer(success: false, reason: 'Device offline')),
        isFalse,
      );
      expect(isSupersededAnswer(_answer()), isFalse);
      expect(
        isSupersededAnswer(
          _answer(
            success: false,
            data: {
              'results': [
                {'device': 'a', 'success': true},
              ],
            },
          ),
        ),
        isFalse,
      );
    });
  });

  test('withoutOrder drops only the order', () {
    expect(
      withoutOrder({
        ..._payload,
        'order': {'session': 's', 'sequence': 1},
      }),
      _payload,
    );
  });
}
