# Optimistic UI Architecture - Device Details

This document describes the optimistic UI architecture for device control in the Smart Panel Flutter application.

## Overview

The device details screens use an optimistic UI pattern that provides immediate visual feedback when users interact with device controls. This improves perceived responsiveness by showing the expected state immediately, while the actual API call happens in the background.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                   Device Detail Page (UI)                        │
│                  (e.g., AirHumidifierDeviceDetails)              │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Device Controller                             │
│               (e.g., AirHumidifierDeviceController)             │
│  - Composes channel controllers                                  │
│  - Device-level getters (optimistic-aware)                       │
│  - Device-level commands (delegates to channels)                 │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                ┌───────────────┼───────────────┐
                ▼               ▼               ▼
┌───────────────────┐ ┌─────────────────┐ ┌──────────────────────┐
│ HumidifierChannel │ │ FanChannel      │ │ Other Channel        │
│    Controller     │ │   Controller    │ │   Controllers...     │
│ - isOn            │ │ - isOn          │ │                      │
│ - humidity        │ │ - speed         │ │                      │
│ - setPower()      │ │ - setPower()    │ │                      │
│ - setHumidity()   │ │ - setSpeed()    │ │                      │
└─────────┬─────────┘ └────────┬────────┘ └──────────────────────┘
          │                    │
          └─────────┬──────────┘
                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                 DeviceControlStateService                        │
│  - State machine per property                                    │
│  - Group API for coordinated updates (RGB, HSV)                  │
│  - Settling timeout management                                   │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                       DevicesService                             │
│  - setPropertyValue() API calls                                  │
│  - Property change subscriptions                                 │
└─────────────────────────────────────────────────────────────────┘
```

## Optimistic UI State Machine

Each property follows a 4-state machine:

```
┌──────────────────────────────────────────────────────────────────────┐
│                                                                       │
│     ┌───────┐                                                        │
│     │ IDLE  │◄──────────────────────────────────────────────┐        │
│     └───┬───┘                                               │        │
│         │                                                   │        │
│         │ User interaction                                  │        │
│         │ (command: setPower, setBrightness, etc.)         │        │
│         ▼                                                   │        │
│     ┌─────────┐                                             │        │
│     │ PENDING │ ← Shows desired value                       │        │
│     └────┬────┘                                             │        │
│          │                                                  │        │
│          ├─── API failure ──────────────────────────────────┤        │
│          │    (clear state, call onError)                   │        │
│          │                                                  │        │
│          │ API success                                      │        │
│          ▼                                                  │        │
│     ┌──────────┐                                            │        │
│     │ SETTLING │ ← Still shows desired value                │        │
│     └────┬─────┘   (waiting for actual value to match)      │        │
│          │                                                  │        │
│          ├── Actual value matches ──────────────────────────┘        │
│          │                                                   │        │
│          └── timeout ──► ┌──────────┐                                │
│                           │  MIXED   │── fresh report ───────┘        │
│                           └──────────┘                                │
│                                                                       │
└──────────────────────────────────────────────────────────────────────┘
```

### State Details

| State | Locked | Description |
|-------|--------|-------------|
| IDLE | No | No pending command, show actual server value |
| PENDING | Yes | Command sent, show desired value until API responds |
| SETTLING | Yes | API succeeded, waiting for actual value to sync |
| MIXED | Yes | The confirmation window elapsed; retain the optimistic result until a fresh report resolves it |

SETTLING lasts 800 ms. A device that needs longer, such as a lock turning its bolt, is given its own time with
`setPending(settlingDuration: …)`. It holds whether the gateway's answer or the end of an intent starts SETTLING.
A command that a report on another property answers, such as an unlock that the lock's status confirms, is set
with `settlesOnAnswer: true`. No intent holds that property, so only the gateway's answer starts its SETTLING.
A page that uses `DeviceStateCommands` goes on watching its commands after it closes, until SETTLING is over.

## Backend read-back reconciliation

The backend treats platform acceptance and a device report as separate facts. A command window is
keyed by the canonical source property, so a virtual alias and its source share one generation. The
window uses the platform TTL only to bound stale-read-back handling; acceptance alone never confirms
that hardware changed state.

While a command is pending, a report equal to the prior value is held outside current state and
history. A report equal to the commanded value confirms the generation and enters a fixed grace
period. During that grace period a prior-value report is discarded. A third, distinct value is fresh
device truth and replaces the window. On an unconfirmed expiry or dispatch failure, the held report is
reconciled once through the ordinary value path; confirmed grace never replays it.

Reconciliation publishes the held provider value once even if it equals the backend's cached value:
HomeKit or another optimistic client may still display the unconfirmed command. If a fresh report
supersedes that pending reconciliation, it likewise publishes the accepted state once. The normal
storage deduplication remains in effect, so this notification does not create a duplicate history sample.

HomeKit distinguishes accepted value events from metadata updates carrying a cached value. Accepted
values win over a pending local SET, including confirmation through another virtual alias. SET handlers
use HAP's write-response support to complete with the current mapped value; otherwise HAP republishes
the original request value after awaiting dispatch, even if a newer command or report already won.
The same rule applies to thermostat characteristics. Tests observe the full HAP change-event sequence,
not only the final value after a scheduled refresh.

This is intentionally heuristic: without a provider-side causal receipt, two identical scalar reports
cannot prove which command caused them. Generation tokens prevent an earlier A→B→A callback from
acting on the final A. Suppressed reports are omitted from both current state and history, so projected
aliases receive only the accepted source event. The panel's PENDING, SETTLING, and MIXED semantics are
unchanged: MIXED remains a locked state until a fresh report resolves it.

### Order of commands from one client

A client can number its property commands with the optional `order` field: a random `session` ID it picks
when it starts, and a `sequence` that grows with every command. Before the backend hands a property to its
platform, it checks whether it has admitted a newer command of the same session for that property. If so,
the property is left out and the rest of the command still goes. The answer is then not a success and lists
the property as superseded (`Superseded by a newer command`). A command that is refused, for example for an
invalid value, does not replace an older one. Commands without `order` are never superseded this way.

An alias and its source count as one property, and so do position, tilt and open/close/stop of one cover
motor. The backend remembers the newest command of a property for 15 minutes. After that, for one more
day, it refuses every earlier command of the session, for any property: it was sent more than 15 minutes ago.

The check covers the time up to the platform call. Platforms that use a prepared dispatch repeat it right
before they send; for the others, the platform itself decides the order of what it already accepted.

**On the panel** (`PropertyCommandOrder`), single writes, batches and group commands all number one
session. A gateway from before ordering answers `Invalid payload` to the unknown field: the panel then
sends the same command once more without it and stops numbering until it reconnects. Each send has its
own deadline, and an answer from an earlier connection does not change what the panel knows. The REST route
carries `order` only when the gateway is known to read it (what the panel learnt stays while the socket is
down), so an older gateway cannot refuse a command for it. An answer where everything that failed was
superseded is no failure: the newer command carries the value. A single write a newer batch or group
command replaced goes back to the gateway's value without an error, since that command keeps its own
pending value.

### Getter Behavior

```dart
bool get isOn {
  // Check if property is locked (PENDING or SETTLING)
  if (_controlState.isLocked(deviceId, channelId, prop.id)) {
    // Return the desired (optimistic) value
    final value = _controlState.getDesiredValue(deviceId, channelId, prop.id);
    if (value != null) return value as bool;
  }
  // Return actual server value
  return channel.on;
}
```

## Controller Pattern

### Channel Controllers

**Location:** `lib/modules/devices/controllers/channels/`

Each channel type has a controller that wraps its view:

| Controller | Channel | Key Properties |
|------------|---------|----------------|
| `FanChannelController` | Fan | isOn, swing, speed, mode |
| `HumidifierChannelController` | Humidifier | isOn, humidity, mode, mistLevel |
| `DehumidifierChannelController` | Dehumidifier | isOn, humidity, mode, timer |
| `HeaterChannelController` | Heater | isOn, temperature |
| `CoolerChannelController` | Cooler | isOn, temperature |
| `ThermostatChannelController` | Thermostat | isLocked |
| `LightChannelController` | Light | isOn, brightness, color (RGB/HSV) |

### Device Controllers

**Location:** `lib/modules/devices/controllers/devices/`

Device controllers compose channel controllers:

```dart
class AirHumidifierDeviceController {
  late final HumidifierChannelController _humidifierController;
  FanChannelController? _fanController;  // Optional

  // Access to channel controllers
  HumidifierChannelController get humidifier => _humidifierController;
  FanChannelController? get fan => _fanController;

  // Device-level getters (delegate to channels)
  bool get isOn => _humidifierController.isOn;

  // Device-level commands (delegate to channels)
  void setPower(bool value) => _humidifierController.setPower(value);
}
```

## Command Flow

```dart
void setPower(bool value) {
  final prop = channel.onProp;

  // 1. Set PENDING state immediately (optimistic update)
  _controlState.setPending(deviceId, channel.id, prop.id, value);

  // 2. Make API call
  _devicesService.setPropertyValue(prop.id, value).then((success) {
    if (success) {
      // 3a. On success: transition to SETTLING
      _controlState.setSettling(deviceId, channel.id, prop.id);
    } else {
      // 3b. On failure: clear state (rollback) and notify
      _controlState.clear(deviceId, channel.id, prop.id);
      _onError?.call(prop.id, Exception('Failed to set power'));
    }
  }).catchError((error) {
    // 3c. On exception: clear state (rollback) and notify
    _controlState.clear(deviceId, channel.id, prop.id);
    _onError?.call(prop.id, error);
  });
}
```

## Group API (for coordinated updates)

When multiple properties must update together (e.g., RGB color), use the group API:

```dart
void setColorRGB(int red, int green, int blue) {
  // 1. Set group PENDING state
  _controlState.setGroupPending(
    deviceId,
    colorGroupId,
    [
      PropertyConfig(channelId, redPropId, red),
      PropertyConfig(channelId, greenPropId, green),
      PropertyConfig(channelId, bluePropId, blue),
    ],
  );

  // 2. Make parallel API calls
  Future.wait([
    _devicesService.setPropertyValue(redPropId, red),
    _devicesService.setPropertyValue(greenPropId, green),
    _devicesService.setPropertyValue(bluePropId, blue),
  ]).then((results) {
    if (results.every((success) => success)) {
      // 3a. All succeeded: transition group to SETTLING
      _controlState.setGroupSettling(deviceId, colorGroupId);
    } else {
      // 3b. Any failed: clear group and notify
      _controlState.clearGroup(deviceId, colorGroupId);
      _onError?.call(redPropId, Exception('Failed to set RGB color'));
    }
  }).catchError((error) {
    _controlState.clearGroup(deviceId, colorGroupId);
    _onError?.call(redPropId, error);
  });
}
```

## Error Handling

### Error Callback

Controllers accept an optional error callback:

```dart
typedef ControllerErrorCallback = void Function(String propertyId, Object error);

final controller = FanChannelController(
  deviceId: device.id,
  channel: channel,
  controlState: controlState,
  devicesService: devicesService,
  onError: (propId, error) {
    // Handle error (e.g., show snackbar)
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Failed to update: $error')),
    );
  },
);
```

### Error Scenarios

| Scenario | Behavior |
|----------|----------|
| API returns `false` | Clear state, call `onError` |
| API throws exception | Clear state, call `onError` |
| Network timeout | Clear state (via catchError), call `onError` |

## Device Details Pages

Device detail pages use controllers directly:

```dart
class AirHumidifierDeviceDetails extends ConsumerStatefulWidget {
  late final AirHumidifierDeviceController _controller;

  @override
  void initState() {
    _controller = AirHumidifierDeviceController(
      device: widget.device,
      controlState: ref.read(deviceControlStateServiceProvider),
      devicesService: ref.read(devicesServiceProvider),
      onError: _handleError,
    );
  }

  // UI reads optimistic values from controller
  bool get _isOn => _controller.isOn;

  // Commands go through controller
  void _togglePower() => _controller.togglePower();
}
```

## Testing

### Channel Controller Tests

**Location:** `test/modules/devices/controllers/channels/`

Each controller has comprehensive tests for:
- **Optimistic-aware getters** - Return desired vs actual values
- **Passthrough getters** - Delegate to channel view
- **Commands** - State transitions (setPending → setSettling)
- **Error handling** - clear() on failure, onError callback
- **Null-safety** - Graceful handling when optional properties are null

### Device Controller Tests

**Location:** `test/modules/devices/controllers/devices/`

Device controllers are thin wrappers, so tests focus on:
- **Channel access** - Controllers are properly created
- **Delegation** - Commands delegate to correct channel controller

### Running Tests

```bash
cd apps/panel

# All controller tests
flutter test test/modules/devices/controllers/

# Specific controller
flutter test test/modules/devices/controllers/channels/fan_channel_controller_test.dart
```

## Decision: Controllers vs Direct Service Calls

### Why Controllers?

1. **Encapsulation** - State machine logic is centralized, not scattered in UI
2. **Testability** - Controllers can be unit tested without widget tests
3. **Consistency** - All device details follow the same pattern
4. **Reusability** - Channel controllers can be composed into different device controllers

### Why Not Direct Service Calls in UI?

The previous approach had `_setPropertyValue` methods directly in device detail pages:

```dart
// OLD APPROACH (in device details page)
void _togglePower() async {
  final prop = widget.device.onProp;
  _controlState.setPending(deviceId, channelId, prop.id, !_isOn);

  final success = await _devicesService.setPropertyValue(prop.id, !_isOn);
  if (success) {
    _controlState.setSettling(deviceId, channelId, prop.id);
  } else {
    _controlState.clear(deviceId, channelId, prop.id);
  }
}
```

Problems:
- Code duplication across device details
- Error handling inconsistent
- State machine logic mixed with UI logic
- Hard to test

## File Structure

```
lib/modules/devices/
├── controllers/
│   ├── channels/
│   │   ├── fan.dart
│   │   ├── humidifier.dart
│   │   ├── dehumidifier.dart
│   │   ├── heater.dart
│   │   ├── cooler.dart
│   │   ├── thermostat.dart
│   │   ├── light.dart
│   │   └── export.dart
│   ├── devices/
│   │   ├── fan.dart
│   │   ├── air_humidifier.dart
│   │   ├── air_dehumidifier.dart
│   │   ├── air_conditioner.dart
│   │   ├── air_purifier.dart
│   │   ├── heating_unit.dart
│   │   ├── thermostat.dart
│   │   ├── lighting.dart
│   │   └── export.dart
│   └── export.dart
├── services/
│   └── device_control_state.service.dart
└── models/
    └── control_state.dart
```
