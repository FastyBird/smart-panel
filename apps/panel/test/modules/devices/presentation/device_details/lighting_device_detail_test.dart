import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/app_switch.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/channels/light.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/models/control_state.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_power_button.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/light.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/brightness.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/color_temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/hue.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/saturation.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _MockDevicesService extends Mock implements DevicesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Config implements ConfigModuleService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _id = 'light-1';

LightChannelView _channel(
  String id, {
  String? name,
  bool on = true,
  int brightness = 80,
  bool temperature = true,
  bool color = false,
}) => LightChannelView(
  id: id,
  type: 'light',
  name: name ?? id,
  category: DevicesModuleChannelCategory.light,
  device: _id,
  properties: [
    OnChannelPropertyView(
      id: '$id-on',
      type: 'on',
      channel: id,
      category: DevicesModulePropertyCategory.valueOn,
      valueState: PropertyValueState(value: BooleanValueType(on)),
    ),
    BrightnessChannelPropertyView(
      id: '$id-brightness',
      type: 'brightness',
      channel: id,
      category: DevicesModulePropertyCategory.brightness,
      valueState: PropertyValueState(value: NumberValueType(brightness)),
      format: NumberListFormatType([0, 100]),
    ),
    if (temperature)
      ColorTemperatureChannelPropertyView(
        id: '$id-temperature',
        type: 'color_temperature',
        channel: id,
        category: DevicesModulePropertyCategory.colorTemperature,
        valueState: PropertyValueState(value: NumberValueType(4000)),
        format: NumberListFormatType([2700, 6500]),
      ),
    if (color) ...[
      HueChannelPropertyView(
        id: '$id-hue',
        type: 'hue',
        channel: id,
        category: DevicesModulePropertyCategory.hue,
        valueState: PropertyValueState(value: NumberValueType(120)),
        format: NumberListFormatType([0, 360]),
      ),
      SaturationChannelPropertyView(
        id: '$id-saturation',
        type: 'saturation',
        channel: id,
        category: DevicesModulePropertyCategory.saturation,
        valueState: PropertyValueState(value: NumberValueType(50)),
        format: NumberListFormatType([0, 100]),
      ),
    ],
  ],
);

LightingDeviceView _device({
  List<LightChannelView>? channels,
  bool online = true,
}) => LightingDeviceView(
  id: _id,
  type: 'lighting',
  category: DevicesModuleDeviceCategory.lighting,
  name: 'Desk lamp',
  isOnline: online,
  channels: channels ?? [_channel('light')],
);

void main() {
  late _MockDevicesService devices;
  final writes = <(String, Object?)>[];

  /// Properties whose writes the gateway answers only when the test
  /// completes their answer.
  final answers = <String, Completer<bool>>{};

  setUp(() {
    writes.clear();
    answers.clear();
    devices = _MockDevicesService();
    when(() => devices.addListener(any())).thenReturn(null);
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => devices.compositeCommands).thenReturn(null);
    when(() => devices.setPropertyValue(any(), any())).thenAnswer((
      invocation,
    ) async {
      writes.add((
        invocation.positionalArguments[0] as String,
        invocation.positionalArguments[1],
      ));
      return answers[invocation.positionalArguments[0]]?.future ?? true;
    });
    locator.registerSingleton<DevicesService>(devices);
    locator.registerSingleton<DeviceControlStateService>(
      DeviceControlStateService(),
    );
    locator.registerSingleton<EventBus>(EventBus());
    locator.registerSingleton<DisplayRepository>(_Display());
    locator.registerSingleton<ConfigModuleService>(_Config());
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() => locator.reset());

  /// One design px is one logical px at DPR 2 and density 1.0.
  Future<void> mount(
    WidgetTester tester,
    LightingDeviceView device, {
    Size size = const Size(1280, 800),
    Brightness brightness = Brightness.light,
    DeviceDetailConfig? config,
  }) async {
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: brightness == Brightness.dark
            ? AppTheme.darkThemeFor(AppAccent.blue)
            : AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // Without its header the detail sits in the device page's scaffold.
        home: config == null
            ? LightingDeviceDetail(device: device)
            : Scaffold(
                body: LightingDeviceDetail(device: device, config: config),
              ),
      ),
    );
    await tester.pump();
  }

  /// Lets the debounce and optimistic settle timers of a sent command run
  /// out.
  Future<void> settleCommands(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  Finder inHero(Finder matching) => find.descendant(
    of: find.byKey(const ValueKey('lighting-hero')),
    matching: matching,
  );

  testWidgets('the hero shows the brightness with its presets', (tester) async {
    await mount(tester, _device());

    expect(
      inHero(find.textContaining('80', findRichText: true)),
      findsOneWidget,
    );
    expect(find.byKey(const ValueKey('lighting-property')), findsOneWidget);
    expect(find.byKey(const ValueKey('lighting-presets')), findsOneWidget);
    expect(
      find.byKey(const ValueKey('lighting-preset-brightness-50')),
      findsOneWidget,
    );
    expect(find.text('On · 80 %'), findsOneWidget);
  });

  testWidgets('a preset sends its value and shows Setting until it lands', (
    tester,
  ) async {
    await mount(tester, _device());

    await tester.tap(
      find.byKey(const ValueKey('lighting-preset-brightness-50')),
    );
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump();

    expect(writes, contains(('light-brightness', 50)));
    expect(inHero(find.text('Setting')), findsOneWidget);
    await settleCommands(tester);
  });

  testWidgets('the property selector switches the hero to the temperature', (
    tester,
  ) async {
    await mount(tester, _device());

    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('lighting-property')),
        matching: find.text('Temperature'),
      ),
    );
    await tester.pump();

    expect(
      inHero(find.textContaining(RegExp(r'4\D?000'), findRichText: true)),
      findsOneWidget,
    );
    expect(
      find.byKey(const ValueKey('lighting-preset-colorTemp-2700')),
      findsOneWidget,
    );
    final slider = tester.widget<AppSlider>(
      find.byKey(const ValueKey('lighting-hero-slider')),
    );
    expect(slider.value, closeTo((4000 - 2700) / (6500 - 2700), 0.001));
  });

  testWidgets('Compact drops the presets and keeps the slider', (tester) async {
    await mount(tester, _device(), size: const Size(320, 240));

    expect(find.byKey(const ValueKey('lighting-presets')), findsNothing);
    expect(find.byKey(const ValueKey('lighting-hero-slider')), findsOneWidget);
  });

  testWidgets('the slider is disabled while the light is off', (tester) async {
    await mount(tester, _device(channels: [_channel('light', on: false)]));

    final slider = tester.widget<AppSlider>(
      find.byKey(const ValueKey('lighting-hero-slider')),
    );
    expect(slider.onChanged, isNull);
    expect(find.text('Off'), findsWidgets);
  });

  testWidgets('channel rows pick the hero channel and switch power', (
    tester,
  ) async {
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Ceiling'),
          _channel('b', name: 'Wall', brightness: 30),
        ],
      ),
    );

    expect(find.byKey(const ValueKey('lighting-channel-a')), findsOneWidget);
    expect(find.byKey(const ValueKey('lighting-channel-b')), findsOneWidget);
    expect(find.byKey(const ValueKey('lighting-channels')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('lighting-channel-b')));
    await tester.pump();
    expect(
      inHero(find.textContaining('30', findRichText: true)),
      findsOneWidget,
    );

    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('lighting-channel-a')),
        matching: find.byType(AppSwitch),
      ),
    );
    await tester.pump();
    expect(writes, contains(('a-on', false)));
    await settleCommands(tester);
  });

  testWidgets('the square keeps the channels behind a header button', (
    tester,
  ) async {
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Ceiling'),
          _channel('b', name: 'Wall'),
        ],
      ),
      size: const Size(240, 240),
    );

    expect(find.byKey(const ValueKey('lighting-channel-a')), findsNothing);
    await tester.tap(find.byKey(const ValueKey('lighting-channels')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('lighting-channel-a')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('lighting-channel-b')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('lighting-channel-a')), findsNothing);
    expect(find.text('Wall'), findsWidgets);
  });

  testWidgets('an offline light covers the body and warns in the header', (
    tester,
  ) async {
    await mount(tester, _device(online: false));

    expect(find.byType(DeviceOfflineState), findsOneWidget);
    expect(find.text('Offline'), findsWidgets);
  });

  testWidgets('a mixed power state reads Not confirmed', (tester) async {
    await mount(tester, _device());
    final service = locator<DeviceControlStateService>();
    service.setPending(_id, 'light', 'light-on', false);
    service.setSettling(
      _id,
      'light',
      'light-on',
      duration: const Duration(milliseconds: 10),
    );
    await tester.pump(const Duration(milliseconds: 20));
    await tester.pump();

    expect(find.text('Not confirmed'), findsWidgets);
    service.clear(_id, 'light', 'light-on');
    await settleCommands(tester);
  });

  testWidgets('a light without a channel shows the empty state', (
    tester,
  ) async {
    await mount(tester, _device(channels: []));

    expect(tester.takeException(), isNull);
    expect(find.text('Desk lamp'), findsOneWidget);
    expect(find.text('No controls for this device'), findsOneWidget);
    expect(find.byType(DevicePowerButton), findsNothing);
  });

  testWidgets('without the header Compact offers Off and On', (tester) async {
    await mount(
      tester,
      _device(channels: [_channel('light', on: false)]),
      size: const Size(320, 240),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('lighting-presets')), findsNothing);
    await tester.tap(find.byKey(const ValueKey('lighting-power-on')));
    await tester.pump();
    expect(writes, contains(('light-on', true)));
    await settleCommands(tester);
  });

  testWidgets('without the header Regular keeps Off and On beside the '
      'presets', (tester) async {
    await mount(
      tester,
      _device(),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('lighting-power-off')), findsOneWidget);
    expect(
      find.byKey(const ValueKey('lighting-preset-brightness-50')),
      findsOneWidget,
    );
    await tester.tap(find.byKey(const ValueKey('lighting-power-off')));
    await tester.pump();
    expect(writes, contains(('light-on', false)));
    await settleCommands(tester);
  });

  testWidgets('without the header the square opens the channels from the '
      'hero', (tester) async {
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Ceiling'),
          _channel('b', name: 'Wall'),
        ],
      ),
      size: const Size(240, 240),
      config: const DeviceDetailConfig(showHeader: false),
    );

    await tester.tap(inHero(find.byKey(const ValueKey('lighting-channels'))));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('lighting-channel-b')), findsOneWidget);
  });

  testWidgets('the square channel sheet shows a refused switch back on', (
    tester,
  ) async {
    final answer = answers['a-on'] = Completer();
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Ceiling'),
          _channel('b', name: 'Wall'),
        ],
      ),
      size: const Size(240, 240),
    );
    await tester.tap(find.byKey(const ValueKey('lighting-channels')));
    await tester.pumpAndSettle();

    Finder switchOf(String id) => find.descendant(
      of: find.byKey(ValueKey('lighting-channel-$id')),
      matching: find.byType(AppSwitch),
    );
    await tester.tap(switchOf('a'));
    await tester.pump();
    expect(tester.widget<AppSwitch>(switchOf('a')).value, isFalse);

    // The gateway refuses it: the channel is on again, in the sheet too.
    answer.complete(false);
    await tester.pump();
    await tester.pump();
    expect(writes, contains(('a-on', false)));
    expect(tester.widget<AppSwitch>(switchOf('a')).value, isTrue);
    await settleCommands(tester);
    // The error toast's own timer.
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('a colour write shows Setting only on its own channel', (
    tester,
  ) async {
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Ceiling', color: true),
          _channel('b', name: 'Wall', color: true),
        ],
      ),
    );
    Future<void> showHue(String channel) async {
      await tester.tap(find.byKey(ValueKey('lighting-channel-$channel')));
      await tester.pump();
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('lighting-property')),
          matching: find.text('Color'),
        ),
      );
      await tester.pump();
    }

    await showHue('b');
    locator<DeviceControlStateService>().setGroupPending(
      _id,
      LightChannelController.colorGroupId,
      const [
        PropertyConfig(channelId: 'a', propertyId: 'a-hue', desiredValue: 10),
      ],
    );
    await tester.pump();
    expect(inHero(find.text('Setting')), findsNothing);

    await showHue('a');
    expect(inHero(find.text('Setting')), findsOneWidget);
    locator<DeviceControlStateService>().clearGroup(
      _id,
      LightChannelController.colorGroupId,
    );
    await settleCommands(tester);
  });

  group('fits every screen', () {
    const sizes = [
      Size(208, 348),
      Size(240, 240),
      Size(400, 240),
      Size(512, 300),
      Size(640, 360),
      Size(640, 400),
      Size(960, 540),
      Size(1280, 800),
      Size(348, 208),
      Size(240, 400),
      Size(360, 640),
      Size(540, 960),
    ];

    for (final size in sizes) {
      for (final brightness in Brightness.values) {
        testWidgets('${size.width}×${size.height} ${brightness.name}', (
          tester,
        ) async {
          await mount(
            tester,
            _device(
              channels: [
                _channel('a', name: 'Ceiling'),
                _channel('b', name: 'Wall'),
              ],
            ),
            size: size,
            brightness: brightness,
          );

          expect(tester.takeException(), isNull);
          expect(find.byKey(const ValueKey('lighting-hero')), findsOneWidget);
        });
      }
    }
  });

  group('group command outcome', () {
    CompositeCommandOutcome outcome(String status, {bool terminal = true}) =>
        CompositeCommandOutcome(
          id: 'parent',
          requestId: 'request',
          status: status,
          children: const [],
          terminal: terminal,
        );

    test('a member keeps the reason the gateway gave', () {
      final en = AppLocalizationsEn();
      CompositeChildOutcome child(String? reason) => CompositeChildOutcome(
        memberId: 'm1',
        memberIdentity: 'Ceiling',
        status: 'superseded',
        reason: reason,
      );

      expect(
        lightingCompositeChildRow(en, child('binding revision changed')).status,
        'Replaced by a newer request · binding revision changed',
      );
      expect(lightingCompositeChildRow(en, child(null)).status, isNull);
      expect(lightingCompositeChildRow(en, child('')).status, isNull);
    });

    test('maps the group status onto the outcome vocabulary', () {
      expect(
        lightingCompositeOutcome(outcome('confirmed')),
        AppOutcome.completed,
      );
      expect(lightingCompositeOutcome(outcome('partial')), AppOutcome.partial);
      expect(lightingCompositeOutcome(outcome('failed')), AppOutcome.failed);
      expect(lightingCompositeOutcome(outcome('accepted')), AppOutcome.pending);
      expect(
        lightingCompositeOutcome(outcome('confirmed', terminal: false)),
        AppOutcome.pending,
      );
      expect(
        lightingCompositeOutcome(outcome('timeout')),
        AppOutcome.notConfirmed,
      );
    });
  });
}
