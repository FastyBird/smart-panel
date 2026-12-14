import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/command.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/obstruction.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/position.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/status.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/tilt.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/type.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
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

const _id = 'cover-1';

WindowCoveringChannelView _channel(
  String id, {
  String? name,
  int position = 40,
  bool tilt = false,
  bool? obstruction,
  String type = 'roller',
  String status = 'stopped',
}) => WindowCoveringChannelView(
  id: id,
  type: 'window_covering',
  name: name ?? id,
  category: DevicesModuleChannelCategory.windowCovering,
  device: _id,
  properties: [
    StatusChannelPropertyView(
      id: '$id-status',
      type: 'status',
      channel: id,
      category: DevicesModulePropertyCategory.status,
      valueState: PropertyValueState(value: StringValueType(status)),
      format: StringListFormatType([
        'opened',
        'closed',
        'opening',
        'closing',
        'stopped',
      ]),
    ),
    PositionChannelPropertyView(
      id: '$id-position',
      type: 'position',
      channel: id,
      category: DevicesModulePropertyCategory.position,
      valueState: PropertyValueState(value: NumberValueType(position)),
      format: NumberListFormatType([0, 100]),
    ),
    TypeChannelPropertyView(
      id: '$id-type',
      type: 'type',
      channel: id,
      category: DevicesModulePropertyCategory.type,
      valueState: PropertyValueState(value: StringValueType(type)),
    ),
    CommandChannelPropertyView(
      id: '$id-command',
      type: 'command',
      channel: id,
      category: DevicesModulePropertyCategory.command,
      format: StringListFormatType(['open', 'close', 'stop']),
    ),
    if (tilt)
      TiltChannelPropertyView(
        id: '$id-tilt',
        type: 'tilt',
        channel: id,
        category: DevicesModulePropertyCategory.tilt,
        valueState: PropertyValueState(value: NumberValueType(30)),
        format: NumberListFormatType([0, 90]),
      ),
    if (obstruction != null)
      ObstructionChannelPropertyView(
        id: '$id-obstruction',
        type: 'obstruction',
        channel: id,
        category: DevicesModulePropertyCategory.obstruction,
        valueState: PropertyValueState(value: BooleanValueType(obstruction)),
      ),
  ],
);

WindowCoveringDeviceView _device({
  List<WindowCoveringChannelView>? channels,
  bool online = true,
}) => WindowCoveringDeviceView(
  id: _id,
  type: 'window_covering',
  category: DevicesModuleDeviceCategory.windowCovering,
  name: 'Bedroom blind',
  isOnline: online,
  channels: channels ?? [_channel('cover')],
);

void main() {
  late _MockDevicesService devices;
  late WindowCoveringDeviceView current;
  final writes = <(String, Object?)>[];

  setUp(() {
    writes.clear();
    devices = _MockDevicesService();
    when(() => devices.addListener(any())).thenReturn(null);
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => devices.getDevice(_id)).thenAnswer((_) => current);
    when(() => devices.setPropertyValue(any(), any())).thenAnswer((
      invocation,
    ) async {
      writes.add((
        invocation.positionalArguments[0] as String,
        invocation.positionalArguments[1],
      ));
      return true;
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
    WindowCoveringDeviceView device, {
    Size size = const Size(1280, 800),
    Brightness brightness = Brightness.light,
    DeviceDetailConfig? config,
  }) async {
    current = device;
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
            ? WindowCoveringDeviceDetail(device: device)
            : Scaffold(
                body: WindowCoveringDeviceDetail(
                  device: device,
                  config: config,
                ),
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
    of: find.byKey(const ValueKey('cover-hero')),
    matching: matching,
  );

  testWidgets('the hero shows the position, the picture and the commands', (
    tester,
  ) async {
    await mount(tester, _device());

    expect(inHero(find.textContaining('40', findRichText: true)), findsWidgets);
    expect(inHero(find.byType(CoverIllustration)), findsOneWidget);
    expect(find.byKey(const ValueKey('cover-open')), findsOneWidget);
    expect(find.byKey(const ValueKey('cover-stop')), findsOneWidget);
    expect(find.byKey(const ValueKey('cover-close')), findsOneWidget);
    expect(find.byKey(const ValueKey('cover-property')), findsNothing);
    expect(find.text('Stopped · 40 %'), findsOneWidget);
  });

  testWidgets('Open, Stop and Close send their commands', (tester) async {
    await mount(tester, _device());

    for (final command in ['open', 'stop', 'close']) {
      await tester.tap(find.byKey(ValueKey('cover-$command')));
      await tester.pump();
    }

    expect(writes, [
      ('cover-command', 'open'),
      ('cover-command', 'stop'),
      ('cover-command', 'close'),
    ]);
    await settleCommands(tester);
  });

  testWidgets('a preset row sets the position', (tester) async {
    await mount(tester, _device());

    await tester.tap(find.byKey(const ValueKey('cover-preset-evening')));
    await tester.pump();

    expect(writes, contains(('cover-position', 30)));
    expect(inHero(find.text('Setting')), findsOneWidget);
    await settleCommands(tester);
  });

  testWidgets('a cover with tilt switches the hero to the tilt', (
    tester,
  ) async {
    await mount(tester, _device(channels: [_channel('cover', tilt: true)]));

    expect(find.byKey(const ValueKey('cover-property')), findsOneWidget);
    expect(find.byKey(const ValueKey('cover-tilt-toggle')), findsNothing);

    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('cover-property')),
        matching: find.text('Tilt'),
      ),
    );
    await tester.pump();

    expect(find.byKey(const ValueKey('cover-open')), findsNothing);
    expect(find.byKey(const ValueKey('cover-tilt-45')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('cover-tilt-90')));
    await tester.pump(const Duration(milliseconds: 200));
    expect(writes, contains(('cover-tilt', 90)));
    await settleCommands(tester);
  });

  testWidgets('Compact moves the tilt selector into the header', (
    tester,
  ) async {
    await mount(
      tester,
      _device(channels: [_channel('cover', tilt: true)]),
      size: const Size(320, 240),
    );

    expect(find.byKey(const ValueKey('cover-property')), findsNothing);
    expect(find.byKey(const ValueKey('cover-open')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('cover-tilt-toggle')));
    await tester.pump();

    expect(find.byKey(const ValueKey('cover-open')), findsNothing);
    expect(find.byKey(const ValueKey('cover-tilt-0')), findsOneWidget);
  });

  testWidgets('an obstruction warns in the header and the status list', (
    tester,
  ) async {
    await mount(
      tester,
      _device(channels: [_channel('cover', obstruction: true)]),
    );

    expect(find.byKey(const ValueKey('cover-obstruction')), findsOneWidget);
    expect(find.text('Stopped · 40 %'), findsNothing);
  });

  testWidgets('channel rows pick the hero channel', (tester) async {
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Left'),
          _channel('b', name: 'Right', position: 70),
        ],
      ),
    );

    await tester.tap(find.byKey(const ValueKey('cover-channel-b')));
    await tester.pump();

    expect(find.text('Stopped · 70 %'), findsOneWidget);
  });

  testWidgets('the square keeps the list behind a header button', (
    tester,
  ) async {
    await mount(tester, _device(), size: const Size(240, 240));

    expect(find.byKey(const ValueKey('cover-preset-morning')), findsNothing);
    await tester.tap(find.byKey(const ValueKey('cover-list')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('cover-preset-morning')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('cover-preset-morning')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('cover-preset-morning')), findsNothing);
    expect(writes, contains(('cover-position', 100)));
    await settleCommands(tester);
  });

  testWidgets('without the header the square opens the list from the hero', (
    tester,
  ) async {
    await mount(
      tester,
      _device(),
      size: const Size(240, 240),
      config: const DeviceDetailConfig(showHeader: false),
    );

    await tester.tap(inHero(find.byKey(const ValueKey('cover-list'))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('cover-preset-morning')));
    await tester.pumpAndSettle();
    expect(writes, contains(('cover-position', 100)));
    await settleCommands(tester);
  });

  testWidgets('without the header Compact keeps the tilt selector in the '
      'hero', (tester) async {
    await mount(
      tester,
      _device(channels: [_channel('cover', tilt: true)]),
      size: const Size(320, 240),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('cover-property')), findsOneWidget);
    // Compact shows the selector's icons alone.
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('cover-property')),
        matching: find.byIcon(MdiIcons.angleAcute),
      ),
    );
    await tester.pump();
    expect(find.byKey(const ValueKey('cover-tilt-0')), findsOneWidget);
  });

  testWidgets('the tilt keeps Stop while the cover moves', (tester) async {
    await mount(
      tester,
      _device(channels: [_channel('cover', tilt: true, status: 'opening')]),
    );
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('cover-property')),
        matching: find.text('Tilt'),
      ),
    );
    await tester.pump();

    expect(find.byKey(const ValueKey('cover-tilt-45')), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('cover-stop')));
    await tester.pump();
    expect(writes, contains(('cover-command', 'stop')));
    await settleCommands(tester);
  });

  testWidgets('the tilt has no Stop while the cover rests', (tester) async {
    await mount(tester, _device(channels: [_channel('cover', tilt: true)]));
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('cover-property')),
        matching: find.text('Tilt'),
      ),
    );
    await tester.pump();

    expect(find.byKey(const ValueKey('cover-stop')), findsNothing);
  });

  testWidgets('a slider value still to be sent goes to the channel it was '
      'set on', (tester) async {
    await mount(
      tester,
      _device(
        channels: [
          _channel('a', name: 'Left', tilt: true),
          _channel('b', name: 'Right', tilt: true),
        ],
      ),
    );
    AppSlider slider() => tester.widget<AppSlider>(
      find.byKey(const ValueKey('cover-hero-slider')),
    );

    slider().onChanged!(0.8);
    await tester.tap(find.byKey(const ValueKey('cover-channel-b')));
    await tester.pump(const Duration(milliseconds: 200));
    expect(writes, contains(('a-position', 80)));
    expect(writes.where((w) => w.$1 == 'b-position'), isEmpty);

    // The tilt too.
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('cover-property')),
        matching: find.text('Tilt'),
      ),
    );
    await tester.pump();
    slider().onChanged!(1);
    await tester.tap(find.byKey(const ValueKey('cover-channel-a')));
    await tester.pump(const Duration(milliseconds: 200));
    expect(writes, contains(('b-tilt', 90)));
    expect(writes.where((w) => w.$1 == 'a-tilt'), isEmpty);
    await settleCommands(tester);
  });

  testWidgets('an offline cover covers the body', (tester) async {
    await mount(tester, _device(online: false));

    expect(find.byType(DeviceOfflineState), findsOneWidget);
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
                _channel('a', name: 'Left', tilt: true, obstruction: false),
                _channel('b', name: 'Right', type: 'curtain'),
              ],
            ),
            size: size,
            brightness: brightness,
          );

          expect(tester.takeException(), isNull);
          expect(find.byKey(const ValueKey('cover-hero')), findsOneWidget);
        });
      }
    }
  });
}
