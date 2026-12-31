import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/audio_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_slider.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_toggle.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../helpers/screen_service.dart';
import '../../modules/displays/display_fixtures.dart';

class _DeviceControl extends Mock implements DeviceControlService {}

/// The audio settings of a display; the test answers what is saved.
class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  final SettingChoices choices = SettingChoices();

  DisplayModel _display = DisplayModel.fromJson(
    displayJson({
      'audio_output_supported': true,
      'audio_input_supported': true,
      'speaker': true,
      'microphone': true,
    }),
  );
  final List<(String, int, Completer<bool>)> saved = [];

  void set(DisplayModel Function(DisplayModel display) change) {
    _display = change(_display);
    notifyListeners();
  }

  Future<bool> _save(
    String name,
    int volume,
    DisplayModel Function(DisplayModel display) change,
  ) async {
    final answer = Completer<bool>();
    saved.add((name, volume, answer));
    final success = await answer.future;
    if (success) set(change);

    return success;
  }

  @override
  bool get audioOutputSupported => _display.audioOutputSupported;

  @override
  bool get audioInputSupported => _display.audioInputSupported;

  @override
  bool get hasSpeakerEnabled => _display.speaker;

  @override
  int get speakerVolume => _display.speakerVolume;

  @override
  bool get hasMicrophoneEnabled => _display.microphone;

  @override
  int get microphoneVolume => _display.microphoneVolume;

  @override
  Future<bool> setSpeakerVolume(int volume) =>
      _save('speaker', volume, (d) => d.copyWith(speakerVolume: volume));

  @override
  Future<bool> setMicrophoneVolume(int volume) =>
      _save('microphone', volume, (d) => d.copyWith(microphoneVolume: volume));

  @override
  Future<bool> setSpeakerState(bool speaker) =>
      _save('speaker on', speaker ? 1 : 0, (d) => d.copyWith(speaker: speaker));

  @override
  Future<bool> setMicrophoneState(bool microphone) => _save(
    'microphone on',
    microphone ? 1 : 0,
    (d) => d.copyWith(microphone: microphone),
  );

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _Display display;
  late _DeviceControl device;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    display = _Display();
    device = _DeviceControl();
    when(() => device.setSpeakerVolume(any())).thenAnswer((_) async => true);
    when(() => device.setMicrophoneVolume(any())).thenAnswer((_) async => true);
    when(() => device.setSpeakerMute(any())).thenAnswer((_) async => true);
    when(() => device.setMicrophoneMute(any())).thenAnswer((_) async => true);
    locator
      ..registerSingleton<DisplayRepository>(display)
      ..registerSingleton<DeviceControlService>(device);
  });

  tearDown(() {
    locator
      ..unregister<DisplayRepository>()
      ..unregister<DeviceControlService>();
  });

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1280, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const AudioSettingsPage(),
      ),
    );
  }

  SettingsSlider slider(WidgetTester tester, int index) => tester
      .widgetList<SettingsSlider>(find.byType(SettingsSlider))
      .elementAt(index);
  List<int> shown(WidgetTester tester) => [
    for (final index in [0, 1]) (slider(tester, index).value * 100).round(),
  ];

  testWidgets(
    'command mode shares mute choices with Buddy without bypassing the repository',
    (tester) async {
      display.choices.usesHardwareCommands = true;
      await pump(tester);
      for (final toggle in tester.widgetList<SettingsToggle>(
        find.byType(SettingsToggle),
      )) {
        toggle.onChanged!(false);
      }
      await tester.pump();
      expect(display.choices.shown(SettingChoices.speaker, true), isFalse);
      expect(display.choices.shown(SettingChoices.microphone, true), isFalse);
      for (final (_, _, answer) in display.saved) {
        answer.complete(true);
      }
      await tester.pump();
      expect(display.choices.shown(SettingChoices.speaker, true), isTrue);
      expect(display.choices.shown(SettingChoices.microphone, true), isTrue);
      expect(display.hasMicrophoneEnabled, isFalse);
      verifyZeroInteractions(device);
    },
  );

  testWidgets('keeps both volumes changed right after each other', (
    tester,
  ) async {
    await pump(tester);
    expect(shown(tester), [50, 50]);

    slider(tester, 0).onChanged!(0.30);
    await tester.pump(const Duration(milliseconds: 300));
    slider(tester, 1).onChanged!(0.80);
    await tester.pump(const Duration(milliseconds: 200));
    // Saved while the other one still waits for the finger to rest.
    display.saved.single.$3.complete(true);
    await tester.pump();
    expect(shown(tester), [30, 80]);

    await tester.pump(const Duration(milliseconds: 300));
    expect(display.saved.map((save) => (save.$1, save.$2)), [
      ('speaker', 30),
      ('microphone', 80),
    ]);
    display.saved.last.$3.complete(true);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), [30, 80]);

    display.set((d) => d.copyWith(speakerVolume: 10, microphoneVolume: 20));
    await tester.pump();
    expect(shown(tester), [10, 20]);
  });

  testWidgets('goes back to the stored volume when saving fails', (
    tester,
  ) async {
    await pump(tester);
    slider(tester, 0).onChanged!(0.30);
    slider(tester, 1).onChanged!(0.80);
    await tester.pump(const Duration(milliseconds: 500));
    for (final (_, _, answer) in display.saved) {
      answer.complete(false);
    }
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), [50, 50]);
    verify(() => device.setSpeakerVolume(50)).called(1);
    verify(() => device.setMicrophoneVolume(50)).called(1);
    expect(find.text('Save settings failed.'), findsWidgets);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('Buddy sees a local microphone mute before the save returns', (tester) async {
    await pump(tester);
    tester.widget<SettingsToggle>(find.byType(SettingsToggle).last).onChanged!(false);
    expect(display.hasMicrophoneEnabled, isTrue);
    expect(display.choices.shown(SettingChoices.microphone, true), isFalse);

    display.saved.single.$3.complete(true);
    await tester.pump();
    expect(display.hasMicrophoneEnabled, isFalse);
  });

  testWidgets('stays muted when saving a volume fails', (tester) async {
    await pump(tester);
    slider(tester, 0).onChanged!(0.30);
    slider(tester, 1).onChanged!(0.80);
    await tester.pump(const Duration(milliseconds: 500));
    // The admin switches both off while the volumes are saved.
    display.set((d) => d.copyWith(speaker: false, microphone: false));
    clearInteractions(device);
    for (final (_, _, answer) in display.saved) {
      answer.complete(false);
    }
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), [50, 50]);
    // Android ends the mute when a volume is set.
    verifyZeroInteractions(device);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('unmutes at the stored volume after saving one failed', (
    tester,
  ) async {
    await pump(tester);
    slider(tester, 0).onChanged!(0.30);
    slider(tester, 1).onChanged!(0.80);
    await tester.pump(const Duration(milliseconds: 500));
    display.set((d) => d.copyWith(speaker: false, microphone: false));
    for (final (_, _, answer) in display.saved) {
      answer.complete(false);
    }
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    clearInteractions(device);

    for (final index in [0, 1]) {
      tester
          .widgetList<SettingsToggle>(find.byType(SettingsToggle))
          .elementAt(index)
          .onChanged!(true);
    }
    await tester.pump();
    verifyInOrder([
      () => device.setSpeakerVolume(50),
      () => device.setSpeakerMute(false),
    ]);
    verifyNever(() => device.setMicrophoneMute(false));
    verifyNever(() => device.setMicrophoneVolume(any()));
    for (final (_, _, answer) in display.saved.skip(2)) {
      answer.complete(true);
    }
    await tester.pump();
    verifyInOrder([
      () => device.setMicrophoneVolume(50),
      () => device.setMicrophoneMute(false),
    ]);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('a failed legacy enable never unmutes or changes input gain', (
    tester,
  ) async {
    display.set((d) => d.copyWith(microphone: false));
    await pump(tester);
    tester.widget<SettingsToggle>(find.byType(SettingsToggle).last).onChanged!(
      true,
    );
    await tester.pump();
    verifyZeroInteractions(device);
    display.saved.single.$3.complete(false);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    verifyNever(() => device.setMicrophoneMute(false));
    verifyNever(() => device.setMicrophoneVolume(any()));
    verify(() => device.setMicrophoneMute(true)).called(1);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('an earlier switch that fails leaves the last one alone', (
    tester,
  ) async {
    await pump(tester);
    SettingsToggle speaker() =>
        tester.widget<SettingsToggle>(find.byType(SettingsToggle).first);
    for (final state in [false, true, false]) {
      speaker().onChanged!(state);
      await tester.pump();
    }
    clearInteractions(device);

    display.saved.first.$3.complete(false);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(speaker().value, isFalse);
    verifyZeroInteractions(device);
    expect(find.text('Save settings failed.'), findsNothing);

    display.saved[1].$3.complete(true);
    display.saved[2].$3.complete(true);
    await tester.pump();
    expect(speaker().value, isFalse);
  });

  testWidgets('a mute from the admin outlasts a switch that is still saved', (
    tester,
  ) async {
    display.set((d) => d.copyWith(microphone: false, microphoneVolume: 0));
    await pump(tester);
    SettingsToggle microphone() =>
        tester.widget<SettingsToggle>(find.byType(SettingsToggle).last);
    microphone().onChanged!(true);
    await tester.pump();
    slider(tester, 1).onChanged!(0.80);
    await tester.pump(const Duration(milliseconds: 500));
    // The switch was stored, then the admin switched it off again. The answer
    // to the switch is still on its way, and saving the volume fails.
    display
      ..set((d) => d.copyWith(microphone: true))
      ..set((d) => d.copyWith(microphone: false, microphoneVolume: 60));
    clearInteractions(device);
    display.saved[1].$3.complete(false);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    verifyNever(() => device.setMicrophoneVolume(any()));
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('a moved slider does not end a mute from the admin', (
    tester,
  ) async {
    display.set((d) => d.copyWith(speaker: false, microphone: false));
    await pump(tester);
    for (final index in [0, 1]) {
      tester
          .widgetList<SettingsToggle>(find.byType(SettingsToggle))
          .elementAt(index)
          .onChanged!(true);
    }
    await tester.pump();
    // The switches were stored, then the admin switched them off again. The
    // page still shows its own choice, so the sliders can be moved.
    display
      ..set((d) => d.copyWith(speaker: true, microphone: true))
      ..set((d) => d.copyWith(speaker: false, microphone: false));
    await tester.pump();
    clearInteractions(device);
    slider(tester, 0).onChanged!(0.30);
    slider(tester, 1).onChanged!(0.80);
    await tester.pump();
    verifyZeroInteractions(device);
    expect(shown(tester), [30, 80]);

    // A switch that stays on sets the volume chosen meanwhile.
    display.set((d) => d.copyWith(speaker: true, microphone: true));
    for (final (_, _, answer) in display.saved.take(2).toList()) {
      answer.complete(true);
    }
    await tester.pump();
    verifyInOrder([
      () => device.setSpeakerVolume(30),
      () => device.setSpeakerMute(false),
      () => device.setMicrophoneVolume(80),
      () => device.setMicrophoneMute(false),
    ]);
    await tester.pump(const Duration(seconds: 1));
  });
}
