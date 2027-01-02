import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/property.dart';
import 'package:fastybird_smart_panel/modules/devices/models/channels/channel.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/properties.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channels.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/devices.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/repository.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_command_order.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

/// A write on its way to the gateway.
class _PropertyWrite {
  final Completer<bool> owner;
  final PropertyValueState? valueState;
  _PropertyWrite(this.owner, this.valueState);

  /// A report received since dispatch takes precedence over this write's ACK.
  bool hasReport = false;

  /// Completes once it is answered or given up.
  final Completer<void> done = Completer<void>();

  /// Whether its property was removed in the meantime: its answer says nothing
  /// about a property that came back.
  bool isRemoved = false;
}

class ChannelPropertiesRepository extends Repository<ChannelPropertyModel> {
  final CommandDispatchService _commandDispatch;

  ChannelsRepository? _channelsRepository;
  DevicesRepository? _devicesRepository;

  final Map<String, PropertyValueState?> _valueBackup = {};
  final Map<String, Timer> _debounceTimers = {};

  /// Only unsent commands, including those waiting for the previous ACK.
  final Map<String, Completer<bool>> _queuedCommands = {};

  /// The write each property is waiting on an answer for.
  final Map<String, _PropertyWrite> _writes = {};

  // A retired write still serializes dispatch, but no longer owns local state.
  _PropertyWrite? _activeWrite(String id) {
    final write = _writes[id];
    return write == null || write.isRemoved || write.owner.isCompleted
        ? null
        : write;
  }

  /// How long a write may go without an answer. It is longer than the gateway
  /// works on one command (up to 30 s, as for a group), so a write given up is
  /// not still on its way when the next one goes.
  static const Duration writeTimeout = Duration(seconds: 35);
  final Set<String> _removedChannels = {};

  void restoreChannel(String id) => _removedChannels.remove(id);

  void removeChannel(String id) {
    _removedChannels.add(id);
    for (final property
        in data.values.where((property) => property.channel == id).toList()) {
      delete(property.id);
    }
  }

  ChannelPropertiesRepository({
    required super.apiClient,
    required CommandDispatchService commandDispatch,
    PropertyCommandOrder? commandOrder,
  }) : _commandDispatch = commandDispatch,
       _commandOrder = commandOrder;

  final PropertyCommandOrder? _commandOrder;

  Future<CommandDispatchResult> _send(
    Map<String, dynamic> payload,
    Future<CommandDispatchResult> Function(Map<String, dynamic> payload) send,
  ) => _commandOrder?.send(payload, send) ?? send(payload);

  /// Set the channels repository after construction to avoid circular dependency
  void setChannelsRepository(ChannelsRepository channelsRepository) {
    _channelsRepository = channelsRepository;
  }

  /// Set the devices repository after construction to avoid circular dependency
  void setDevicesRepository(DevicesRepository devicesRepository) {
    _devicesRepository = devicesRepository;
  }

  void insert(List<Map<String, dynamic>> json) {
    late Map<String, ChannelPropertyModel> insertData = {...data};

    for (var row in json) {
      if (_removedChannels.contains(row['channel'])) {
        continue;
      }
      if (!row.containsKey('type')) {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNELS PROPERTIES] Missing required attribute: "type" for property: "${row['id']}"',
          );
        }

        continue;
      }

      try {
        ChannelPropertyModel property = buildChannelPropertyModel(
          row['type'],
          row,
        );

        insertData[property.id] = property;
      } catch (e) {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNELS PROPERTIES] Failed to create property model: ${e.toString()}',
          );
        }

        /// Failed to create new model
      }
    }

    if (!mapEquals(data, insertData)) {
      data = insertData;

      notifyListeners();
    }
  }

  @override
  void stageSnapshot(
    SnapshotBatch batch,
    Map<String, ChannelPropertyModel> next,
  ) {
    batch.replace(() {
      for (final entry in data.entries) {
        final replacement = next[entry.key];
        if (replacement == null ||
            replacement.channel != entry.value.channel ||
            replacement.dataType != entry.value.dataType ||
            replacement.category != entry.value.category ||
            replacement.type != entry.value.type ||
            replacement.isWritable != entry.value.isWritable) {
          _cancelWrite(entry.key, keepOutcome: true);
        } else if (_queuedCommands.containsKey(entry.key) ||
            _activeWrite(entry.key) != null) {
          // The snapshot is a rollback point, not a command acknowledgement.
          _valueBackup[entry.key] = replacement.valueState;
          _activeWrite(entry.key)?.hasReport = true;
          next[entry.key] = replacement.copyWith(
            valueState: entry.value.valueState,
            clearValue: entry.value.valueState == null,
          );
        }
      }
      data = next;
    }, notifyListeners);
  }

  /// A report can arrive before an ACK. On failure roll back only to the
  /// latest report, never to the value from before the command.
  void stageReport(SnapshotBatch batch, String id, PropertyValueState? state) {
    batch.replace(() {
      final property = data[id]!;
      _activeWrite(id)?.hasReport = true;
      if (_valueBackup.containsKey(id)) _valueBackup[id] = state;
      // This report predates dispatch of the queued value. Keep its preview
      // and use the report only if that command fails or is cancelled.
      if (_queuedCommands.containsKey(id)) return;
      data[id] = property.copyWith(
        valueState: state,
        clearValue: state == null,
      );
    }, notifyListeners);
  }

  bool Function()? canWrite;

  /// Cancel unsent slider writes, including a write waiting for an earlier
  /// ACK. Already submitted commands keep their own outcome.
  void pauseWrites() {
    for (final id in _queuedCommands.keys.toList()) {
      _cancelQueued(id);
      final write = _activeWrite(id);
      // Remove only the queued preview. The submitted write still needs its
      // rollback value until it receives an answer.
      final state = write != null && !write.hasReport
          ? write.valueState
          : _valueBackup[id];
      if (write == null) _valueBackup.remove(id);
      _restoreValue(id, state);
    }
  }

  void _cancelQueued(String id) {
    _debounceTimers.remove(id)?.cancel();
    _queuedCommands.remove(id)?.complete(false);
  }

  void _cancelWrite(String id, {bool keepOutcome = false}) {
    _cancelQueued(id);
    _valueBackup.remove(id);
    final write = _activeWrite(id);
    if (write == null) return;
    write.isRemoved = true;
    if (!keepOutcome) write.owner.complete(false);
  }

  @override
  void dispose() {
    for (final id in {..._queuedCommands.keys, ..._writes.keys}) {
      _cancelWrite(id);
    }
    super.dispose();
  }

  void delete(String id) {
    _cancelWrite(id);
    if (data.containsKey(id) && data.remove(id) != null) {
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][CHANNELS PROPERTIES] Removed property: $id',
        );
      }

      notifyListeners();
    }
  }

  Future<bool> toggleValue(String id) async {
    final ChannelPropertyModel? property = getItem(id);

    if (property == null) {
      return false;
    }

    if (property.dataType != DevicesModuleDataType.valueBool) {
      debugPrint(
        '[DEVICES MODULE][CHANNEL PROPERTIES] Only boolean values could be toggled',
      );
    }

    bool newValue = false;

    if (property.value == null) {
      newValue = true;
    } else {
      newValue = !(property.value as BooleanValueType).value;
    }

    return await setValue(id, newValue);
  }

  Future<bool> setValue(String id, dynamic value) async {
    if (canWrite?.call() == false) return false;
    ChannelPropertyModel? property = getItem(id);

    if (property == null) {
      return false;
    }

    // Check if the device is offline before proceeding
    ChannelModel? channel = _channelsRepository?.getItem(property.channel);
    if (channel != null && _devicesRepository != null) {
      final device = _devicesRepository!.getItem(channel.device);
      if (device != null && !device.isOnline) {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNEL PROPERTIES] Rejecting command for property: $id - device is offline',
          );
        }
        return false;
      }
    }

    if (!_valueBackup.containsKey(id)) {
      _valueBackup[id] = property.valueState;
    }

    if (property.dataType == DevicesModuleDataType.valueBool) {
      try {
        property = property.copyWith(
          valueState: PropertyValueState(
            value: BooleanValueType(_valueToBoolean(value)),
            producer: property.valueState?.producer,
          ),
        );
      } on ArgumentError {
        /// Clearing of backup value
        _valueBackup.remove(id);

        return false;
      }
    } else if (property.dataType == DevicesModuleDataType.char ||
        property.dataType == DevicesModuleDataType.uchar ||
        property.dataType == DevicesModuleDataType.short ||
        property.dataType == DevicesModuleDataType.ushort ||
        property.dataType == DevicesModuleDataType.valueInt ||
        property.dataType == DevicesModuleDataType.uint ||
        property.dataType == DevicesModuleDataType.float) {
      try {
        property = property.copyWith(
          valueState: PropertyValueState(
            value: NumberValueType(_valueToNumber(value)),
            producer: property.valueState?.producer,
          ),
        );
      } on ArgumentError {
        /// Clearing of backup value
        _valueBackup.remove(id);

        return false;
      }
    } else if (property.dataType == DevicesModuleDataType.string ||
        property.dataType == DevicesModuleDataType.valueEnum) {
      property = property.copyWith(
        valueState: PropertyValueState(
          value: StringValueType(value.toString()),
          producer: property.valueState?.producer,
        ),
      );
    } else {
      /// Clearing of backup value
      _valueBackup.remove(id);

      return false;
    }

    replaceItem(property);

    // Reuse the channel from offline check, or fetch if not already loaded
    channel ??= _channelsRepository?.getItem(property.channel);

    if (channel != null) {
      final completer = Completer<bool>();
      _cancelQueued(id);
      _queuedCommands[id] = completer;

      // Start new debounce timer
      final requested = property;
      _debounceTimers[id] = Timer(const Duration(milliseconds: 300), () async {
        _debounceTimers.remove(id);
        // One write at a time: two on their way could be applied in either
        // order, and the older value would win.
        final previousWrite = _writes[id];
        if (previousWrite != null) {
          await previousWrite.done.future;
          // A newer command took over, or the property is gone.
          if (_queuedCommands[id] != completer) return;
        }
        // Send command and wait for result
        _queuedCommands.remove(id);
        final write = _PropertyWrite(completer, requested.valueState);
        _writes[id] = write;
        await _sendCommandToBackend(channel!, requested, write);
        _writes.remove(id);
        write.done.complete();

        // Note: _valueBackup is cleared in _sendCommandToBackend on success,
        // or used for revert on failure. Don't clear here as ack is async.
      });

      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][CHANNEL PROPERTIES] Updated property: ${property.id} value: ${property.value?.value}',
        );
      }

      notifyListeners();

      return completer.future;
    }

    if (kDebugMode) {
      debugPrint(
        '[DEVICES MODULE][CHANNEL PROPERTIES] Failed to load property channel. Property: ${property.id} value can not be propagated to backend',
      );
    }

    _revertValue(id: id);

    /// Clearing of backup value
    _valueBackup.remove(id);

    return false;
  }

  /// Send command to backend via WebSocket with API fallback.
  ///
  /// Uses WebSocket as primary channel. If WebSocket is unavailable or fails,
  /// falls back to API call.
  Future<void> _sendCommandToBackend(
    ChannelModel channel,
    ChannelPropertyModel property,
    _PropertyWrite write,
  ) async {
    final completer = write.owner;
    // Generate a unique request ID for tracking this command through the intent system
    final requestId = const Uuid().v4();

    final payload = {
      'request_id': requestId,
      'properties': [
        {
          'device': channel.device,
          'channel': property.channel,
          'property': property.id,
          'value': property.value?.value,
        },
      ],
    };

    try {
      // Use command dispatch with WebSocket primary and API fallback
      // Each attempt gets its own deadline: an older gateway's refusal is
      // followed by a second send without the order.
      final result = await _send(
        payload,
        (payload) => _commandDispatch
            .dispatch(
              event: DevicesModuleConstants.setPropertyEvent,
              handler: DevicesModuleEventHandlerName.setProperty,
              payload: payload,
              apiFallback: () => _setPropertyValueViaApi(
                channel.id,
                property.id,
                property.value?.value,
              ),
            )
            .timeout(writeTimeout),
      );

      // Never change a restored property or overwrite a queued preview.
      if (write.isRemoved || _queuedCommands.containsKey(property.id)) {
        if (!completer.isCompleted) {
          completer.complete(result.success || isSupersededAnswer(result));
        }
        // A live report since dispatch is a better rollback point than the ACK.
        if (result.success && !write.isRemoved && !write.hasReport) {
          _valueBackup[property.id] = property.valueState;
        }
        return;
      }

      // Superseded: writes go one at a time, so a newer batch or composite
      // command of this panel replaced it. That command keeps its own
      // pending value, so this one goes back to the gateway's value without
      // a failure. A value the gateway reported since then stays.
      if (!result.success && isSupersededAnswer(result)) {
        if (identical(getItem(property.id)?.valueState, property.valueState)) {
          _revertValue(id: property.id);
        }
        _valueBackup.remove(property.id);

        completer.complete(true);
      } else if (result.success) {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNEL PROPERTIES] Successfully sent command via ${result.channel.name} for property: ${property.id}, requestId: $requestId',
          );
        }

        // Clear backup on success - server now has the new value
        _valueBackup.remove(property.id);

        completer.complete(true);
      } else {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNEL PROPERTIES] Failed to process command for property: ${property.id}, reason: ${result.reason}',
          );
        }

        _revertValue(id: property.id);

        // Clear backup after revert
        _valueBackup.remove(property.id);

        completer.complete(false);
      }
    } catch (e) {
      if (write.isRemoved || _queuedCommands.containsKey(property.id)) {
        if (!completer.isCompleted) completer.complete(false);
        return;
      }
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][CHANNEL PROPERTIES] Exception sending command for property: ${property.id}: $e',
        );
      }

      _revertValue(id: property.id);
      _valueBackup.remove(property.id);

      completer.complete(false);
    }
  }

  /// Set property value via API (used as fallback when WebSocket is unavailable)
  ///
  /// Note: Device property updates are primarily handled via WebSocket.
  /// The REST API for individual property updates is not currently available,
  /// so this fallback returns null to indicate the operation should fail gracefully.
  Future<Map<String, dynamic>?> _setPropertyValueViaApi(
    String channelId,
    String propertyId,
    dynamic value,
  ) async {
    // REST API for property updates is not available - WebSocket is the only channel
    // Return null to indicate fallback is not available
    if (kDebugMode) {
      debugPrint(
        '[DEVICES MODULE][CHANNEL PROPERTIES] API fallback not available for property updates',
      );
    }
    return null;
  }

  /// Set multiple property values in a single command
  ///
  /// This creates a single intent on the backend for all properties.
  /// Uses WebSocket as primary channel with API fallback for each property
  /// when WebSocket is unavailable.
  Future<bool> setMultipleValues({
    required List<PropertyCommandItem> properties,
    PropertyCommandContext? context,
    bool requireAtomicBatch = false,
  }) async {
    if (properties.isEmpty) {
      return true;
    }

    if (canWrite?.call() == false) return false;
    // Check if any target device is offline before proceeding
    if (_devicesRepository != null) {
      for (final prop in properties) {
        final device = _devicesRepository!.getItem(prop.deviceId);
        if (device != null && !device.isOnline) {
          if (kDebugMode) {
            debugPrint(
              '[DEVICES MODULE][CHANNEL PROPERTIES] Rejecting batch command - device ${prop.deviceId} is offline',
            );
          }
          return false;
        }
      }
    }

    try {
      // Generate single request ID for tracking
      final requestId = const Uuid().v4();

      // Build properties payload
      final propertiesPayload = properties
          .map((prop) => prop.toJson())
          .toList();

      // Build context payload if provided
      Map<String, dynamic>? contextPayload;
      if (context != null) {
        contextPayload = context.toJson();
      }

      // Build command payload
      final payload = <String, dynamic>{
        'request_id': requestId,
        'properties': propertiesPayload,
      };
      if (contextPayload != null && contextPayload.isNotEmpty) {
        payload['context'] = contextPayload;
      }

      // The REST fallback sends one property at a time. Climate mode updates
      // must reach the server as one scoped batch or fail without changing mode.
      final result = await _send(
        payload,
        (payload) async => requireAtomicBatch
            ? await _commandDispatch.dispatchWebSocketOnly(
                    event: DevicesModuleConstants.setPropertyEvent,
                    handler: DevicesModuleEventHandlerName.setProperty,
                    payload: payload,
                  ) ??
                  CommandDispatchResult(
                    success: false,
                    reason: 'atomic transport unavailable',
                    channel: CommandDispatchChannel.websocket,
                    sent: false,
                  )
            : await _commandDispatch.dispatch(
                event: DevicesModuleConstants.setPropertyEvent,
                handler: DevicesModuleEventHandlerName.setProperty,
                payload: payload,
                apiFallback: () => _setMultiplePropertiesViaApi(properties),
              ),
      );

      // Properties a newer command replaced are not a failure: that command
      // carries their value.
      if (result.success || isSupersededAnswer(result)) {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNEL PROPERTIES] Successfully sent batch command via ${result.channel.name} for ${properties.length} properties, requestId: $requestId',
          );
        }
        return true;
      } else {
        if (kDebugMode) {
          debugPrint(
            '[DEVICES MODULE][CHANNEL PROPERTIES] Failed batch command for ${properties.length} properties, reason: ${result.reason}',
          );
        }
        return false;
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][CHANNEL PROPERTIES] Exception in batch command: ${e.toString()}',
        );
      }
      return false;
    }
  }

  /// Set multiple properties via API (used as fallback when WebSocket is unavailable)
  ///
  /// Note: Device property updates are primarily handled via WebSocket.
  /// The REST API for batch property updates is not currently available,
  /// so this fallback returns null to indicate the operation should fail gracefully.
  Future<Map<String, dynamic>?> _setMultiplePropertiesViaApi(
    List<PropertyCommandItem> properties,
  ) async {
    try {
      bool allSuccess = true;

      for (final prop in properties) {
        final result = await _setPropertyValueViaApi(
          prop.channelId,
          prop.propertyId,
          prop.value,
        );

        if (result == null) {
          allSuccess = false;
          if (kDebugMode) {
            debugPrint(
              '[DEVICES MODULE][CHANNEL PROPERTIES] API fallback failed for property: ${prop.propertyId}',
            );
          }
        }
      }

      // Return a result map to indicate success/failure
      return allSuccess ? {'success': true} : null;
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][CHANNEL PROPERTIES] API batch fallback error: $e',
        );
      }
      return null;
    }
  }

  void _revertValue({required String id}) =>
      _restoreValue(id, _valueBackup[id]);

  void _restoreValue(String id, PropertyValueState? state) {
    ChannelPropertyModel? property = getItem(id);

    if (property != null) {
      replaceItem(
        property.copyWith(valueState: state, clearValue: state == null),
      );

      notifyListeners();
    }
  }

  bool _valueToBoolean(dynamic value) {
    if (value is bool) {
      return value;
    }

    if (value is String) {
      return value.toLowerCase() == 'true' || value == '1';
    }

    if (value is num) {
      return value != 0;
    }

    throw ArgumentError('Cannot convert value to boolean: $value');
  }

  num _valueToNumber(dynamic value) {
    if (value is num) {
      return value;
    }

    if (value is String) {
      final parsedValue = num.tryParse(value);

      if (parsedValue != null) {
        return parsedValue;
      }
    }

    throw ArgumentError('Cannot convert value to number: $value');
  }

  Future<void> fetchOne(String channelId, String id) async {
    return handleApiCall(() async {
      final response = await apiClient.getDevicesModuleChannelProperty(
        channelId: channelId,
        id: id,
      );

      final raw = response.response.data['data'] as Map<String, dynamic>;

      insert([raw]);
    }, 'fetch channel property');
  }

  Future<void> fetchAll(String channelId) async {
    return handleApiCall(() async {
      final response = await apiClient.getDevicesModuleChannelProperties(
        channelId: channelId,
      );

      final raw = response.response.data['data'] as List;

      insert(raw.cast<Map<String, dynamic>>());
    }, 'fetch channel properties');
  }
}
