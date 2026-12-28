import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:uuid/uuid.dart';

/// The gateway's answer for a property a newer command of this panel replaced.
const String supersededCommandReason = 'Superseded by a newer command';

/// What a gateway answers for a command it cannot read, such as one with a
/// field it does not know.
const String invalidPayloadReason = 'Invalid payload';

/// True when the gateway left out everything that failed for a newer command
/// of this panel: the newer command carries the value, so nothing is wrong.
bool isSupersededAnswer(CommandDispatchResult result) {
  if (result.success) return false;
  if (result.reason == supersededCommandReason) return true;

  final results = result.data?['results'];
  if (results is! List || results.isEmpty) return false;

  var superseded = false;

  for (final item in results) {
    if (item is! Map) return false;
    if (item['reason'] == supersededCommandReason) {
      superseded = true;
    } else if (item['success'] != true) {
      return false;
    }
    final replaced = item['superseded'];
    if (replaced is List && replaced.isNotEmpty) superseded = true;
  }

  return superseded;
}

/// Numbers property commands so the gateway can drop an older one that
/// arrives after a newer one (docs/optimistic-ui-architecture.md).
///
/// One [session] for the life of the panel, with a [sequence] that goes up
/// with every command. A gateway from before ordering refuses the unknown
/// field, so the command is sent once more without it, and not numbered
/// again until the panel reconnects (the gateway may have been updated).
class PropertyCommandOrder {
  final String session;
  int _sequence = 0;
  bool? _supported;

  /// Counts connection changes: an answer from an earlier connection says
  /// nothing about the gateway the panel talks to now.
  int _connection = 0;

  PropertyCommandOrder({SocketService? socketService, String? session})
    : session = session ?? const Uuid().v4() {
    socketService?.addConnectionListener((connected) {
      _connection++;
      // Kept while the socket is down, so REST can still number commands.
      if (connected) _supported = null;
    });
  }

  int get sequence => _sequence;

  /// True when the gateway is known to read the order field.
  bool get supported => _supported == true;

  /// Sends [payload] through [send], numbered when the gateway can take it.
  Future<CommandDispatchResult> send(
    Map<String, dynamic> payload,
    Future<CommandDispatchResult> Function(Map<String, dynamic> payload) send,
  ) async {
    if (_supported == false) return send(payload);

    _sequence++;
    final connection = _connection;

    final result = await send({
      ...payload,
      'order': {'session': session, 'sequence': _sequence},
    });

    // Only a gateway answer over the socket tells whether it reads the field.
    if (result.channel != CommandDispatchChannel.websocket ||
        !result.answered ||
        !result.sent ||
        connection != _connection) {
      return result;
    }

    // Only an accepted command proves the order passed validation: a
    // refusal for another reason (such as authorization) says nothing.
    if (result.success || isSupersededAnswer(result)) {
      _supported = true;

      return result;
    }

    if (result.reason != invalidPayloadReason || _supported == true) {
      return result;
    }

    final plain = await send(payload);

    // Accepted without the order: the gateway does not read it. Refused
    // again, the command itself is wrong, not the order field.
    if (connection == _connection &&
        plain.channel == CommandDispatchChannel.websocket &&
        plain.answered &&
        plain.sent &&
        plain.success) {
      _supported = false;
    }

    return plain;
  }
}

/// A copy of [payload] without the order, for the REST route when the
/// gateway is not known to read it: an older gateway refuses the unknown
/// field there too.
Map<String, dynamic> withoutOrder(Map<String, dynamic> payload) =>
    Map.of(payload)..remove('order');
