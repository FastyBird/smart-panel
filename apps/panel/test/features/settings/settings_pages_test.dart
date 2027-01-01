import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/about.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/audio_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/general_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/maintenance.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/voice_activation_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/weather_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:fastybird_smart_panel/modules/system/export.dart';
import 'package:fastybird_smart_panel/modules/system/module.dart';
import 'package:fastybird_smart_panel/modules/system/views/system_info/view.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/wake_word.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

/// A display with the hardware a test gives it.
class _Display extends ChangeNotifier implements DisplayRepository {
  _Display({
    this.audioOutputSupported = true,
    this.audioInputSupported = true,
    bool hasMicrophoneEnabled = true,
    this.weatherLocationId,
  }) : _microphone = hasMicrophoneEnabled;

  @override
  final SettingChoices choices = SettingChoices();

  @override
  final bool audioOutputSupported;

  @override
  final bool audioInputSupported;

  bool _microphone;

  @override
  bool get hasMicrophoneEnabled => _microphone;

  /// Turns the microphone on or off, as Audio does.
  set microphone(bool on) {
    _microphone = on;
    notifyListeners();
  }

  @override
  final String? weatherLocationId;

  @override
  bool get hasSpeakerEnabled => true;

  @override
  int get speakerVolume => 60;

  @override
  int get microphoneVolume => 40;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      invocation.isGetter ? null : super.noSuchMethod(invocation);
}

class _Weather extends ChangeNotifier implements WeatherService {
  _Weather({
    this.hasLoadedLocations = true,
    this.hasLocationsLoadFailed = false,
    this.names = const [],
  });

  @override
  final bool hasLoadedLocations;

  @override
  final bool hasLocationsLoadFailed;

  /// One per Retry, answered by the test.
  final List<Completer<bool>> reloads = [];

  @override
  Future<bool> reloadLocations() {
    final answer = Completer<bool>();
    reloads.add(answer);

    return answer.future;
  }

  final List<String> names;

  @override
  List<WeatherLocationModel> get locations => [
    for (final name in names)
      WeatherLocationModel(
        id: name.toLowerCase(),
        name: name,
        type: 'weather',
        createdAt: DateTime(2026),
      ),
  ];

  @override
  WeatherLocationModel? get primaryLocation => locations.firstOrNull;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _System extends ChangeNotifier implements SystemService {
  @override
  SystemInfoView? get systemInfo => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Voice extends ChangeNotifier implements VoiceActivationService {
  _Voice([this.state = VoiceActivationState.listening, this.enabled = true]);

  @override
  WakeWordModel? supportedModel = WakeWordModel.okayNabuV2;

  @override
  VoiceActivationFailure? failure;

  /// Whether wake phrase activation is configured on.
  bool enabled;

  @override
  final VoiceActivationState state;

  /// The configs the page asked for.
  final List<VoiceActivationConfig> updates = [];

  @override
  Future<void> updateConfig(VoiceActivationConfig newConfig) async {
    updates.add(newConfig);
    enabled = newConfig.enabled;
    notifyListeners();
  }

  @override
  VoiceActivationConfig get config => VoiceActivationConfig(
    enabled: enabled,
    model: enabled ? supportedModel : null,
  );

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _InfoRepository extends Mock implements SystemInfoRepository {}

class _SystemModule extends Mock implements SystemModuleService {}

class _DeviceControl extends Mock implements DeviceControlService {}

class _Displays extends Mock implements DisplaysModuleService {}

void main() {
  tearDown(() async {
    Toast.dismiss();
    await locator.reset();
  });

  /// Shows [home] on a [size] screen; one design px is one logical px.
  Future<void> mount(
    WidgetTester tester,
    Widget home, {
    Size size = const Size(640, 400),
    Locale? locale,
  }) async {
    if (locator.isRegistered<ScreenService>()) {
      await locator.unregister<ScreenService>();
    }
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
    );
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        key: UniqueKey(),
        locale: locale,
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: home,
      ),
    );
    await tester.pump();
  }

  group('maintenance', () {
    late _SystemModule system;

    setUp(() {
      system = _SystemModule();
      when(() => system.rebootDevice()).thenAnswer((_) async => true);
      when(() => system.powerOffDevice()).thenAnswer((_) async => false);
      when(() => system.factoryResetDevice()).thenAnswer((_) async => true);
      locator.registerSingleton<SystemModuleService>(system);
    });

    testWidgets('Android Home requires consent even on the square', (
      tester,
    ) async {
      const channel = MethodChannel('com.fastybird.smartpanel/home');
      final calls = <String>[];
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        calls.add(call.method);
        return false;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      await mount(tester, MaintenancePage(), size: const Size(240, 240));
      expect(calls, isEmpty);
      await tester.tap(find.text('Choose'));
      await tester.pumpAndSettle();
      expect(find.textContaining('original launcher'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(calls, isEmpty);
      await tester.tap(find.text('Choose'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AppDialog),
          matching: find.text('Choose'),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(calls, ['offer']);
      expect(find.text('Home settings unavailable'), findsOneWidget);
      await tester.pump(const Duration(seconds: 10));
    });

    testWidgets(
      'other platforms have no Android Home action',
      (tester) async {
        await mount(tester, MaintenancePage());
        expect(find.text('Android Home'), findsNothing);
      },
      variant: const TargetPlatformVariant({
        TargetPlatform.linux,
        TargetPlatform.iOS,
      }),
    );

    testWidgets('a factory reset asks first, in the danger colour', (
      tester,
    ) async {
      await mount(tester, MaintenancePage());

      await tester.tap(find.text('Reset'));
      await tester.pumpAndSettle();
      expect(find.text('Reset this panel?'), findsOneWidget);
      expect(tester.widget<AppDialog>(find.byType(AppDialog)).danger, isTrue);

      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsNothing);
      verifyNever(() => system.factoryResetDevice());

      await tester.tap(find.text('Reset'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Reset panel'));
      await tester.pumpAndSettle();
      verify(() => system.factoryResetDevice()).called(1);
    });

    testWidgets('a gateway display warns that its data is erased', (
      tester,
    ) async {
      final displays = _Displays();
      when(() => displays.isGatewayMode).thenReturn(true);
      locator.registerSingleton<DisplaysModuleService>(displays);
      await mount(tester, MaintenancePage());

      await tester.tap(find.text('Reset'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('erases all data on this panel'),
        findsOneWidget,
      );
    });

    testWidgets('a restart asks in the accent', (tester) async {
      await mount(tester, MaintenancePage());

      await tester.tap(find.widgetWithText(AppDialogButton, 'Restart'));
      await tester.pumpAndSettle();
      expect(find.text('Restart this panel?'), findsOneWidget);
      expect(tester.widget<AppDialog>(find.byType(AppDialog)).danger, isFalse);
      verifyNever(() => system.rebootDevice());

      await tester.tap(
        find.descendant(
          of: find.byType(AppDialog),
          matching: find.widgetWithText(AppDialogButton, 'Restart'),
        ),
      );
      await tester.pumpAndSettle();
      verify(() => system.rebootDevice()).called(1);
    });

    testWidgets('power off says how to start it again', (tester) async {
      // Compact drops the row's subtitle, so the question says it.
      await mount(tester, MaintenancePage(), size: const Size(400, 240));

      await tester.tap(find.widgetWithText(AppDialogButton, 'Power off'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('needs a power cycle to start again'),
        findsOneWidget,
      );
    });

    testWidgets('says when the gateway refuses', (tester) async {
      await mount(tester, MaintenancePage());

      await tester.tap(find.widgetWithText(AppDialogButton, 'Power off'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AppDialog),
          matching: find.widgetWithText(AppDialogButton, 'Power off'),
        ),
      );
      await tester.pump();
      await tester.pump();
      verify(() => system.powerOffDevice()).called(1);
      expect(find.text('Action could not be processed'), findsOneWidget);
      await tester.pump(const Duration(seconds: 10));
    });
  });

  group('weather', () {
    void register({required _Weather weather, String? stored}) {
      locator
        ..registerSingleton<WeatherService>(weather)
        ..registerSingleton<DisplayRepository>(
          _Display(weatherLocationId: stored),
        );
    }

    testWidgets('shows the skeleton until the locations have loaded', (
      tester,
    ) async {
      register(weather: _Weather(hasLoadedLocations: false));
      await mount(tester, const WeatherSettingsPage());

      expect(find.byType(SettingsSkeleton), findsOneWidget);
      expect(find.byType(StateTemplate), findsNothing);
    });

    testWidgets('offers Retry when the locations did not load', (tester) async {
      final weather = _Weather(
        hasLoadedLocations: false,
        hasLocationsLoadFailed: true,
      );
      register(weather: weather);
      await mount(tester, const WeatherSettingsPage());

      expect(
        tester.widget<StateTemplate>(find.byType(StateTemplate)).state,
        AppScreenState.error,
      );
      expect(find.text('Weather locations did not load'), findsOneWidget);

      await tester.tap(find.text('Retry'));
      await tester.pump();
      expect(weather.reloads, hasLength(1));
      expect(find.byType(SettingsSkeleton), findsOneWidget);

      weather.reloads.single.complete(false);
      await tester.pump();
      await tester.pump();
      expect(find.text('Weather locations did not load'), findsOneWidget);
    });

    testWidgets('without locations it is not set up', (tester) async {
      register(weather: _Weather());
      await mount(tester, const WeatherSettingsPage());

      final template = tester.widget<StateTemplate>(find.byType(StateTemplate));
      expect(template.state, AppScreenState.notConfigured);
      expect(find.text('No weather locations'), findsOneWidget);
    });

    testWidgets('the system default names the primary location', (
      tester,
    ) async {
      register(weather: _Weather(names: ['Prague', 'Brno']));
      await mount(tester, const WeatherSettingsPage());

      final rows = tester
          .widgetList<SettingsRadioRow>(find.byType(SettingsRadioRow))
          .toList();
      expect(rows.map((row) => row.label), [
        'System default',
        'Prague',
        'Brno',
      ]);
      expect(rows.first.subtitle, 'Prague');
      expect(rows.where((row) => row.selected).single.label, 'System default');
    });

    testWidgets('a removed location matches no row', (tester) async {
      register(
        weather: _Weather(names: ['Prague', 'Brno']),
        stored: 'cottage',
      );
      await mount(tester, const WeatherSettingsPage());

      expect(
        tester
            .widgetList<SettingsRadioRow>(find.byType(SettingsRadioRow))
            .where((row) => row.selected),
        isEmpty,
      );
    });
  });

  group('about', () {
    late _InfoRepository repository;
    late List<Completer<bool>> answers;

    setUp(() {
      repository = _InfoRepository();
      answers = [];
      when(() => repository.refresh()).thenAnswer((_) {
        final answer = Completer<bool>();
        answers.add(answer);

        return answer.future;
      });
      locator
        ..registerSingleton<SystemService>(_System())
        ..registerSingleton<SystemInfoRepository>(repository);
    });

    testWidgets('loads the details, and offers Retry when they fail', (
      tester,
    ) async {
      await mount(tester, const AboutPage());

      expect(answers, hasLength(1));
      expect(find.byType(SettingsSkeleton), findsOneWidget);

      answers.single.complete(false);
      await tester.pump();
      await tester.pump();
      expect(find.byType(SettingsSkeleton), findsNothing);
      expect(
        tester.widget<StateTemplate>(find.byType(StateTemplate)).state,
        AppScreenState.error,
      );
      expect(find.text('Panel details did not load'), findsOneWidget);

      await tester.tap(find.text('Retry'));
      await tester.pump();
      expect(answers, hasLength(2));
      expect(find.byType(SettingsSkeleton), findsOneWidget);
    });
  });

  group('voice activation', () {
    _Voice register([
      VoiceActivationState state = VoiceActivationState.listening,
      bool enabled = true,
    ]) {
      final voice = _Voice(state, enabled);
      locator.registerSingleton<VoiceActivationService>(voice);

      return voice;
    }

    SettingsSwitchRow phraseSwitch(WidgetTester tester) =>
        tester.widget<SettingsSwitchRow>(find.byType(SettingsSwitchRow));

    testWidgets(
      'unqualified target offers only manual Buddy input on the square',
      (tester) async {
        final voice = register(VoiceActivationState.stopped, false)
          ..supportedModel = null;
        locator.registerSingleton<DisplayRepository>(_Display());
        await mount(
          tester,
          const VoiceActivationSettingsPage(),
          size: const Size(240, 240),
        );
        expect(phraseSwitch(tester).onChanged, isNull);
        expect(find.text('Wake phrase'), findsOneWidget);
        expect(find.text('Use the mic in Buddy to talk'), findsOneWidget);
        expect(find.text('Okay Nabu'), findsNothing);
        expect(find.text('Unavailable'), findsOneWidget);
        expect(voice.updates, isEmpty);
      },
    );

    for (final locale in AppLocalizations.supportedLocales) {
      testWidgets(
        'manual fallback and opt-in are localized in ${locale.languageCode}',
        (tester) async {
          final voice = register(VoiceActivationState.stopped, false)
            ..supportedModel = null;
          locator.registerSingleton<DisplayRepository>(_Display());
          await mount(
            tester,
            const VoiceActivationSettingsPage(),
            locale: locale,
            size: const Size(208, 400),
          );
          final labels = AppLocalizations.of(
            tester.element(find.byType(VoiceActivationSettingsPage)),
          )!;
          expect(labels.localeName, locale.languageCode);
          expect(
            find.text(labels.settings_voice_activation_manual),
            findsOneWidget,
          );
          expect(phraseSwitch(tester).onChanged, isNull);
          voice.supportedModel = WakeWordModel.okayNabuV2;
          await mount(
            tester,
            const VoiceActivationSettingsPage(),
            locale: locale,
            size: const Size(240, 240),
          );
          expect(find.text('Okay Nabu'), findsOneWidget);
          expect(
            find.text(labels.settings_voice_activation_enable_description),
            findsOneWidget,
          );
          expect(phraseSwitch(tester).value, isFalse);
          expect(voice.updates, isEmpty);
        },
      );
    }

    testWidgets('model and input failures remain off and show their cause', (
      tester,
    ) async {
      final voice = register(VoiceActivationState.stopped, false)
        ..failure = VoiceActivationFailure.model;
      locator.registerSingleton<DisplayRepository>(_Display());
      await mount(
        tester,
        const VoiceActivationSettingsPage(),
        size: const Size(208, 400),
      );
      expect(phraseSwitch(tester).value, isFalse);
      expect(find.text('Model failed. Use the mic in Buddy'), findsOneWidget);
      voice.failure = VoiceActivationFailure.microphone;
      await mount(tester, const VoiceActivationSettingsPage());
      expect(find.text('Check microphone access'), findsOneWidget);
      expect(voice.updates, isEmpty);
    });

    testWidgets('without a microphone the switch is off and says why', (
      tester,
    ) async {
      register();
      locator.registerSingleton<DisplayRepository>(
        _Display(audioInputSupported: false),
      );
      // Compact keeps the reason.
      await mount(
        tester,
        const VoiceActivationSettingsPage(),
        size: const Size(400, 240),
      );

      expect(phraseSwitch(tester).value, isFalse);
      expect(phraseSwitch(tester).onChanged, isNull);
      expect(find.text('This panel has no microphone'), findsOneWidget);
      expect(find.byType(SettingsSliderRow), findsNothing);
      expect(find.text('Unavailable'), findsOneWidget);
    });

    testWidgets('with the microphone off it points to Audio', (tester) async {
      register(VoiceActivationState.stopped, false);
      locator.registerSingleton<DisplayRepository>(
        _Display(hasMicrophoneEnabled: false),
      );
      await mount(tester, const VoiceActivationSettingsPage());

      expect(phraseSwitch(tester).value, isFalse);
      expect(phraseSwitch(tester).onChanged, isNull);
      expect(
        find.text('The microphone is off. Turn it on in Audio'),
        findsOneWidget,
      );
      expect(find.byType(SettingsSliderRow), findsNothing);
      expect(find.text('Paused'), findsOneWidget);
    });

    testWidgets('with the microphone off enabled wake phrase activation can be '
        'turned off', (tester) async {
      // The engine stopped, e.g. it failed to resume, but wake phrase activation
      // stays configured on.
      final voice = register(VoiceActivationState.stopped);
      locator.registerSingleton<DisplayRepository>(
        _Display(hasMicrophoneEnabled: false),
      );
      await mount(tester, const VoiceActivationSettingsPage());

      expect(find.text('Paused'), findsOneWidget);
      expect(
        find.text('The microphone is off. Turn it on in Audio'),
        findsOneWidget,
      );
      expect(phraseSwitch(tester).value, isTrue);
      expect(phraseSwitch(tester).onChanged, isNotNull);
      phraseSwitch(tester).onChanged!(false);
      await tester.pump();
      expect(voice.updates.single.enabled, isFalse);
    });

    testWidgets('with the microphone off a running engine still shows', (
      tester,
    ) async {
      // The indicator must reflect the actual engine during a state change.
      final voice = register();
      locator.registerSingleton<DisplayRepository>(
        _Display(hasMicrophoneEnabled: false),
      );
      await mount(tester, const VoiceActivationSettingsPage());

      expect(find.text('Paused'), findsNothing);
      expect(find.text('Listening'), findsOneWidget);

      // So the switch stays on, and turns the engine off.
      expect(phraseSwitch(tester).value, isTrue);
      expect(phraseSwitch(tester).onChanged, isNotNull);
      phraseSwitch(tester).onChanged!(false);
      await tester.pump();
      expect(voice.updates.single.enabled, isFalse);
    });

    testWidgets('follows the microphone while open', (tester) async {
      register(VoiceActivationState.stopped, false);
      final display = _Display();
      locator.registerSingleton<DisplayRepository>(display);
      await mount(tester, const VoiceActivationSettingsPage());

      expect(phraseSwitch(tester).onChanged, isNotNull);
      expect(find.text('Stopped'), findsOneWidget);

      display.microphone = false;
      await tester.pump();
      expect(phraseSwitch(tester).onChanged, isNull);
      expect(find.text('Paused'), findsOneWidget);
      expect(
        find.text('The microphone is off. Turn it on in Audio'),
        findsOneWidget,
      );

      display.microphone = true;
      await tester.pump();
      expect(phraseSwitch(tester).onChanged, isNotNull);
      expect(find.text('Stopped'), findsOneWidget);
    });

    testWidgets('a pending local mute blocks opt-in immediately on Compact', (
      tester,
    ) async {
      register(VoiceActivationState.stopped, false);
      final display = _Display();
      locator.registerSingleton<DisplayRepository>(display);
      await mount(
        tester,
        const VoiceActivationSettingsPage(),
        size: const Size(400, 240),
      );
      expect(find.text('Sends speech after this phrase'), findsOneWidget);
      display.choices.choose(SettingChoices.microphone, false);
      await tester.pump();
      expect(phraseSwitch(tester).onChanged, isNull);
      expect(find.text('Paused'), findsOneWidget);
    });

    testWidgets('the switch explicitly opts into the supported model', (
      tester,
    ) async {
      final voice = register();
      locator.registerSingleton<DisplayRepository>(_Display());
      await mount(tester, const VoiceActivationSettingsPage());
      expect(phraseSwitch(tester).value, isTrue);

      phraseSwitch(tester).onChanged!(false);
      await tester.pump();
      expect(phraseSwitch(tester).value, isFalse);
      expect(voice.updates.last.model, isNull);

      phraseSwitch(tester).onChanged!(true);
      expect(voice.updates.last.model, WakeWordModel.okayNabuV2);
      await tester.pump();
      expect(phraseSwitch(tester).value, isTrue);
    });

    testWidgets(
      'an opted-in listener paused for playback can still be disabled',
      (tester) async {
        final voice = register(VoiceActivationState.stopped);
        locator.registerSingleton<DisplayRepository>(_Display());
        await mount(tester, const VoiceActivationSettingsPage());

        expect(find.text('Paused'), findsOneWidget);
        expect(phraseSwitch(tester).value, isTrue);
        phraseSwitch(tester).onChanged!(false);
        await tester.pump();
        expect(voice.updates.single.enabled, isFalse);
        expect(find.text('Stopped'), findsOneWidget);
      },
    );

    testWidgets('with the microphone on it listens', (tester) async {
      register();
      locator.registerSingleton<DisplayRepository>(_Display());
      await mount(tester, const VoiceActivationSettingsPage());

      expect(phraseSwitch(tester).value, isTrue);
      expect(phraseSwitch(tester).onChanged, isNotNull);
      expect(find.text('Okay Nabu'), findsOneWidget);
      expect(find.text('Sends speech after this phrase'), findsOneWidget);
      expect(find.textContaining('Hey panel'), findsNothing);
      expect(find.byType(SettingsSliderRow), findsNothing);
      expect(find.text('Listening'), findsOneWidget);
    });
  });

  group('audio', () {
    setUp(() {
      locator.registerSingleton<DeviceControlService>(_DeviceControl());
    });

    testWidgets('shows only the hardware the panel has', (tester) async {
      locator.registerSingleton<DisplayRepository>(
        _Display(audioInputSupported: false),
      );
      await mount(tester, const AudioSettingsPage());

      expect(find.text('SPEAKER'), findsOneWidget);
      expect(find.text('MICROPHONE'), findsNothing);
      expect(find.byType(SettingsSwitchRow), findsOneWidget);
      expect(find.byType(SettingsSliderRow), findsOneWidget);
    });

    testWidgets('without audio it is empty', (tester) async {
      locator.registerSingleton<DisplayRepository>(
        _Display(audioInputSupported: false, audioOutputSupported: false),
      );
      await mount(tester, const AudioSettingsPage());

      expect(
        tester.widget<StateTemplate>(find.byType(StateTemplate)).state,
        AppScreenState.empty,
      );
      expect(find.byType(SettingsSwitchRow), findsNothing);
    });
  });

  group('landing grid', () {
    setUp(() {
      locator.registerSingleton<DisplayRepository>(_Display());
    });

    double top(WidgetTester tester, String label) =>
        tester.getTopLeft(find.widgetWithText(SettingsTile, label)).dy;

    testWidgets('three columns in landscape', (tester) async {
      await mount(tester, GeneralSettingsPage());

      expect(top(tester, 'Language'), top(tester, 'Display'));
      expect(top(tester, 'Audio'), top(tester, 'Display'));
      // The landing page closes settings; there is nothing to go back to.
      expect(
        find.byWidgetPredicate(
          (widget) =>
              widget is HeaderIconButton &&
              widget.semanticLabel == 'Close settings',
        ),
        findsOneWidget,
      );
      expect(find.byType(HeaderBackButton), findsNothing);
    });

    for (final size in const [Size(240, 240), Size(360, 640)]) {
      testWidgets('two columns at ${size.width.toInt()} × '
          '${size.height.toInt()}', (tester) async {
        await mount(tester, GeneralSettingsPage(), size: size);

        expect(top(tester, 'Language'), top(tester, 'Display'));
        expect(top(tester, 'Audio'), greaterThan(top(tester, 'Display')));
      });
    }

    testWidgets('the tiles fill a short page without scrolling', (
      tester,
    ) async {
      await mount(tester, GeneralSettingsPage(), size: const Size(400, 240));

      final last = tester.getRect(find.byType(SettingsTile).last);
      expect(last.bottom, lessThanOrEqualTo(240));
      // Taller than the shortest tile: they share the height.
      expect(last.height, greaterThan(SettingsGridMetrics.minTileHeight));
    });
  });
}
