import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channels.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/devices.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/validation.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/composite_command_service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/role_control_state_repository.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_command_order.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/plugins/devices-home-assistant/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-modbus/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-reterminal/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-shelly-ng/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-shelly-v1/plugin.dart';
import 'package:fastybird_smart_panel/plugins/simulator/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-third-party/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-wled/plugin.dart';
import 'package:fastybird_smart_panel/plugins/devices-zigbee2mqtt/plugin.dart';
import 'package:flutter/foundation.dart';

class DevicesModuleService {
  final SocketService _socketService;

  late DevicesRepository _devicesRepository;
  late DeviceControlsRepository _deviceControlsRepository;
  late ChannelsRepository _channelsRepository;
  late ChannelControlsRepository _channelControlsRepository;
  late ChannelPropertiesRepository _channelPropertiesRepository;
  late DeviceValidationRepository _validationRepository;
  late RoleControlStateRepository _roleControlStateRepository;
  late DeviceControlStateService _deviceControlStateService;

  late DevicesService _devicesService;
  late CompositeCommandService _compositeCommands;
  final ChannelInputOccurrencesService _channelInputOccurrences =
      ChannelInputOccurrencesService();

  bool _isLoading = true;

  DevicesModuleService({
    required ApiClient apiClient,
    required SocketService socketService,
  }) : _socketService = socketService {
    // Register all device plugins
    DevicesThirdPartyPlugin.register();
    DevicesVirtualPlugin.register();
    DevicesHomeAssistantPlugin.register();
    DevicesShellyNgPlugin.register();
    DevicesShellyV1Plugin.register();
    SimulatorPlugin.register();
    DevicesWledPlugin.register();
    DevicesReTerminalPlugin.register();
    DevicesZigbee2mqttPlugin.register();
    DevicesModbusPlugin.register();

    // Initialize repositories in dependency order:
    // 1. ChannelPropertiesRepository (no repo dependencies)
    // 2. ChannelsRepository (depends on ChannelPropertiesRepository for embedded data)
    // 3. DevicesRepository (depends on ChannelsRepository for embedded data)
    // 4. Set ChannelsRepository in ChannelPropertiesRepository (for setValue command)

    // One numbering for every property command of the panel, so the gateway
    // can drop an older command that arrives after a newer one.
    final commandOrder = PropertyCommandOrder(socketService: socketService);

    _channelPropertiesRepository = ChannelPropertiesRepository(
      apiClient: apiClient.devicesModule,
      commandDispatch: CommandDispatchService(socketService: socketService),
      commandOrder: commandOrder,
    );
    _channelControlsRepository = ChannelControlsRepository(
      apiClient: apiClient.devicesModule,
    );
    _channelsRepository = ChannelsRepository(
      apiClient: apiClient.devicesModule,
      channelPropertiesRepository: _channelPropertiesRepository,
    );

    // Set the channels repository for command handling
    _channelPropertiesRepository.setChannelsRepository(_channelsRepository);

    _deviceControlsRepository = DeviceControlsRepository(
      apiClient: apiClient.devicesModule,
    );
    _devicesRepository = DevicesRepository(
      apiClient: apiClient.devicesModule,
      channelsRepository: _channelsRepository,
    );

    // Set the devices repository for offline checking
    _channelPropertiesRepository.setDevicesRepository(_devicesRepository);

    _validationRepository = DeviceValidationRepository(
      apiClient: apiClient.devicesModule,
    );

    _roleControlStateRepository = RoleControlStateRepository();

    // Get IntentsRepository if available (registered by IntentsModule)
    IntentsRepository? intentsRepository;
    try {
      intentsRepository = locator<IntentsRepository>();
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][MODULE] IntentsRepository not available, intent-based settling disabled',
        );
      }
    }

    _deviceControlStateService = DeviceControlStateService(
      intentsRepository: intentsRepository,
    );

    _compositeCommands = CompositeCommandService(
      socketService: socketService,
      dispatch: CommandDispatchService(socketService: socketService),
      commandOrder: commandOrder,
    );
    _devicesService = DevicesService(
      devicesRepository: _devicesRepository,
      devicesControlsRepository: _deviceControlsRepository,
      channelsRepository: _channelsRepository,
      channelPropertiesRepository: _channelPropertiesRepository,
      channelControlsRepository: _channelControlsRepository,
      validationRepository: _validationRepository,
      compositeCommands: _compositeCommands,
    );

    // Note: IntentOverlayService is now provided by the IntentsModule
    // to avoid duplicate registrations and ensure single source of truth

    locator.registerSingleton(_devicesRepository);
    locator.registerSingleton(_deviceControlsRepository);

    locator.registerSingleton(_channelsRepository);
    locator.registerSingleton(_channelControlsRepository);
    locator.registerSingleton(_channelPropertiesRepository);
    locator.registerSingleton(_validationRepository);
    locator.registerSingleton(_roleControlStateRepository);
    locator.registerSingleton(_deviceControlStateService);

    locator.registerSingleton(_devicesService);
    locator.registerSingleton(_channelInputOccurrences);
  }

  Future<void> initialize({bool scoped = false}) async {
    _isLoading = true;

    if (scoped) {
      // Eligible doorbell rings are private and independent of the stream.
      _socketService.registerEventHandler(
        DevicesModuleConstants.channelInputOccurrenceEvent,
        _privateOccurrence,
      );
      _compositeCommands.listenForPrivateResults();
      await _devicesService.initialize(scoped: true);
      _isLoading = false;
      return;
    }

    // Subscribed before the first read, not after it. A device hidden while the
    // panel is starting — the wizard replacing it a moment earlier — announces
    // itself once, and a handler registered after the initial fetch is not
    // there to hear it: the list snapshot then carries the physical source and
    // the panel renders it, commandable, beside a replacement it never learned
    // about, until something refreshes it.
    //
    // Safe in the other direction too: an event arriving mid-fetch is what
    // `DevicesRepository` already handles, remembering what was hidden
    // underneath the request and keeping what arrived during it, so the
    // snapshot is applied without the part of it that is already out of date.
    _socketService.registerEventHandler(
      DevicesModuleConstants.moduleWildcardEvent,
      _socketEventHandler,
    );

    await _devicesService.initialize();

    _isLoading = false;

    if (kDebugMode) {
      debugPrint(
        '[DEVICES MODULE][MODULE] Module was successfully initialized',
      );
    }
  }

  bool get isLoading => _isLoading;

  /// Re-fetch all device, channel, property and control data.
  Future<void> refresh() async {
    await _devicesRepository.fetchAll();

    for (var device in _devicesRepository.getItems()) {
      await _deviceControlsRepository.fetchAll(device.id);
    }

    for (var channel in _channelsRepository.getItems()) {
      await _channelControlsRepository.fetchAll(channel.id);
    }

    await _validationRepository.fetchAll();
  }

  void _privateOccurrence(String event, Map<String, dynamic> payload) {
    // A standalone socket lacks the live protocol's private audience filter.
    if (locator.isRegistered<DisplaySnapshotService>()) {
      final snapshots = locator<DisplaySnapshotService>();
      if (!snapshots.live &&
          (!snapshots.isCurrent ||
              snapshots.current?.doorbellDeviceIds?.contains(
                    payload['deviceId'],
                  ) !=
                  true)) {
        return;
      }
    }
    _channelInputOccurrences.addPrivateRing(payload);
  }

  void dispose() {
    _socketService.unregisterEventHandler(
      DevicesModuleConstants.channelInputOccurrenceEvent,
      _privateOccurrence,
    );
    _compositeCommands.dispose();
    _socketService.unregisterEventHandler(
      DevicesModuleConstants.moduleWildcardEvent,
      _socketEventHandler,
    );

    _channelInputOccurrences.dispose();
    if (locator.isRegistered<ChannelInputOccurrencesService>()) {
      locator.unregister<ChannelInputOccurrencesService>();
    }
    if (locator.isRegistered<DevicesService>()) {
      _devicesService.dispose();
      locator.unregister<DevicesService>();
    }
    if (locator.isRegistered<DeviceControlStateService>()) {
      _deviceControlStateService.dispose();
      locator.unregister<DeviceControlStateService>();
    }
    if (locator.isRegistered<RoleControlStateRepository>()) {
      locator.unregister<RoleControlStateRepository>();
    }
    if (locator.isRegistered<DeviceValidationRepository>()) {
      locator.unregister<DeviceValidationRepository>();
    }
    if (locator.isRegistered<ChannelPropertiesRepository>()) {
      _channelPropertiesRepository.dispose();
      locator.unregister<ChannelPropertiesRepository>();
    }
    if (locator.isRegistered<ChannelControlsRepository>()) {
      locator.unregister<ChannelControlsRepository>();
    }
    if (locator.isRegistered<ChannelsRepository>()) {
      locator.unregister<ChannelsRepository>();
    }
    if (locator.isRegistered<DeviceControlsRepository>()) {
      locator.unregister<DeviceControlsRepository>();
    }
    if (locator.isRegistered<DevicesRepository>()) {
      locator.unregister<DevicesRepository>();
    }
  }

  /// ////////////////
  /// SOCKETS HANDLERS
  /// ////////////////

  void _socketEventHandler(String event, Map<String, dynamic> payload) {
    /// Device CREATE/UPDATE
    if (event == DevicesModuleConstants.deviceCreatedEvent ||
        event == DevicesModuleConstants.deviceUpdatedEvent) {
      _devicesRepository.insert([payload]);

      /// Device CONNECTION CHANGED
    } else if (event == DevicesModuleConstants.deviceConnectionChangedEvent &&
        payload.containsKey('device')) {
      final device = payload['device'];
      if (device is Map<String, dynamic>) {
        _devicesRepository.insert([device]);
      }

      /// Device DELETE
    } else if (event == DevicesModuleConstants.deviceDeletedEvent &&
        payload.containsKey('id')) {
      _devicesRepository.delete(payload['id']);

      /// Device control CREATE
    } else if (event == DevicesModuleConstants.deviceControlCreatedEvent) {
      _deviceControlsRepository.insert([payload]);

      /// Device control DELETE
    } else if (event == DevicesModuleConstants.deviceControlDeletedEvent &&
        payload.containsKey('id')) {
      _deviceControlsRepository.delete(payload['id']);

      /// Channel CREATE/UPDATE
    } else if (event == DevicesModuleConstants.channelCreatedEvent ||
        event == DevicesModuleConstants.channelUpdatedEvent) {
      _channelsRepository.insert([payload]);

      /// Channel DELETE
    } else if (event == DevicesModuleConstants.channelDeletedEvent &&
        payload.containsKey('id')) {
      _channelsRepository.delete(payload['id']);

      /// Channel control CREATE
    } else if (event == DevicesModuleConstants.channelControlCreatedEvent) {
      _channelControlsRepository.insert([payload]);

      /// Channel control DELETE
    } else if (event == DevicesModuleConstants.channelControlDeletedEvent &&
        payload.containsKey('id')) {
      _channelControlsRepository.delete(payload['id']);

      /// Channel property CREATE/UPDATE
    } else if (event == DevicesModuleConstants.channelPropertyCreatedEvent ||
        event == DevicesModuleConstants.channelPropertyUpdatedEvent ||
        event == DevicesModuleConstants.channelPropertyValueSetEvent ||
        event == DevicesModuleConstants.channelPropertyValueStateChangedEvent) {
      _channelPropertiesRepository.insert([payload]);

      /// Channel property DELETE
    } else if (event == DevicesModuleConstants.channelPropertyDeletedEvent &&
        payload.containsKey('id')) {
      _channelPropertiesRepository.delete(payload['id']);

      /// Input OCCURRENCE: a button or a doorbell was pressed
    } else if (event == DevicesModuleConstants.channelInputOccurrenceEvent) {
      _channelInputOccurrences.add(payload);
    }
  }
}
