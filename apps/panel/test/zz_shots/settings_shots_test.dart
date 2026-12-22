import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
// Throwaway shots; not committed.
import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/about.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/audio_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/display_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/general_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/language_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/maintenance.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/voice_activation_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/weather_settings.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:fastybird_smart_panel/modules/system/export.dart';
import 'package:fastybird_smart_panel/modules/system/module.dart';
import 'package:fastybird_smart_panel/modules/system/views/system_info/view.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

import '../modules/displays/display_fixtures.dart';

final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer)));
    }
    await l.load();
  }

  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  final cache = '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev';
  await load('packages/material_design_icons_flutter/Material Design Icons', ['$cache/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
}

class _Prefs extends ChangeNotifier implements LocalPreferencesService {
  _Prefs(this.accent);
  @override
  final AppAccent accent;
  @override
  bool get screenPowerOff => false;
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _Display extends ChangeNotifier implements DisplayRepository {
  _Display({this.out = true, this.inp = true, this.mic = true, required this.dark});
  final bool out, inp, mic, dark;
  @override
  final SettingChoices choices = SettingChoices();
  final DisplayModel _d = DisplayModel.fromJson(displayJson());
  @override
  DisplayModel get display => _d;
  @override
  bool get hasDarkMode => dark;
  @override
  int get brightness => 70;
  @override
  int get screenLockDuration => 300;
  @override
  bool get hasScreenSaver => true;
  @override
  bool get hasDoorbellOverlay => true;
  @override
  bool get audioOutputSupported => out;
  @override
  bool get audioInputSupported => inp;
  @override
  bool get hasSpeakerEnabled => true;
  @override
  bool get hasMicrophoneEnabled => mic;
  @override
  int get speakerVolume => 60;
  @override
  int get microphoneVolume => 45;
  @override
  dynamic noSuchMethod(Invocation i) => i.isGetter ? null : super.noSuchMethod(i);
}

class _Weather extends ChangeNotifier implements WeatherService {
  _Weather({this.loaded = true, this.none = false});
  final bool loaded, none;
  @override
  List<WeatherLocationModel> get locations => none
      ? []
      : [
          for (final n in ['Prague', 'Brno', 'Mountain cottage'])
            WeatherLocationModel(id: n.toLowerCase(), name: n, type: 'weather', createdAt: DateTime(2026)),
        ];
  @override
  bool get hasLoadedLocations => loaded;
  @override
  WeatherLocationModel? get primaryLocation => none ? null : locations.first;
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _Info implements SystemInfoView {
  @override
  double get cpuLoad => 31;
  @override
  int get memoryUsed => 412 * 1024 * 1024;
  @override
  int get memoryTotal => 1880 * 1024 * 1024;
  @override
  String get ipAddress => '10.0.4.37';
  @override
  String get macAddress => '';
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _System extends ChangeNotifier implements SystemService {
  _System(this.info);
  final SystemInfoView? info;
  @override
  SystemInfoView? get systemInfo => info;
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _InfoRepo extends Mock implements SystemInfoRepository {}

class _Voice extends ChangeNotifier implements VoiceActivationService {
  @override
  VoiceActivationConfig get config => const VoiceActivationConfig(enabled: true, wakeWord: 'Hey panel');
  @override
  VoiceActivationState get state => VoiceActivationState.listening;
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _Config extends Mock implements ConfigModuleService {}

class _SysConfig extends Mock implements ModuleConfigRepository<SystemConfigModel> {}

class _Displays extends Mock implements DisplaysModuleService {}

class _SysModule extends Mock implements SystemModuleService {}

class _DeviceControl extends Mock implements DeviceControlService {}

void main() {
  setUpAll(_fonts);
  tearDown(() async => locator.reset());
  const boards = {
    'XS': Size(400, 240), 'S': Size(480, 320), 'Mplus': Size(640, 400), 'L': Size(960, 540),
    'M-portrait': Size(360, 640), 'XS-portrait': Size(240, 400), 'compact208': Size(208, 400), 'square': Size(240, 240),
  };
  final only = Platform.environment['SHOTS_ONLY'];
  final accent = AppAccent.values.byName(Platform.environment['SHOTS_ACCENT'] ?? 'blue');
  const pages = [
    'general', 'display', 'language', 'audio', 'audiospk', 'voice', 'voiceoff', 'voicemicoff', 'weather', 'weathernone',
    'weatherloading', 'about', 'aboutloading', 'abouterror', 'maintenance', 'restart', 'reset', 'select',
  ];
  for (final kind in pages) {
    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = '$kind-${e.key}-${dark ? 'dark' : 'light'}';
        if (only != null && !RegExp(only).hasMatch(name)) continue;
        testWidgets(name, (tester) async {
          final canvas = e.value;
          final screen = ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2);
          final config = _Config();
          final sys = _SysConfig();
          when(() => config.getModuleRepository<SystemConfigModel>('system-module')).thenReturn(sys);
          when(() => sys.data).thenReturn(null);
          when(() => sys.fetchConfiguration()).thenAnswer((_) async {});
          final infoRepo = _InfoRepo();
          when(() => infoRepo.refresh()).thenAnswer((_) => kind == 'aboutloading' ? Completer<bool>().future : Future.value(false));
          final displays = _Displays();
          when(() => displays.isGatewayMode).thenReturn(true);
          locator
            ..registerSingleton<ScreenService>(screen)
            ..registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2))
            ..registerSingleton<LocalPreferencesService>(_Prefs(accent))
            ..registerSingleton<DisplayRepository>(_Display(
              dark: dark,
              inp: kind != 'audiospk' && kind != 'voiceoff',
              mic: kind != 'voicemicoff',
            ))
            ..registerSingleton<DeviceControlService>(_DeviceControl())
            ..registerSingleton<ConfigModuleService>(config)
            ..registerSingleton<WeatherService>(_Weather(loaded: kind != 'weatherloading', none: kind == 'weathernone'))
            ..registerSingleton<SystemService>(_System(kind.startsWith('about') && kind != 'about' ? null : _Info()))
            ..registerSingleton<SystemInfoRepository>(infoRepo)
            ..registerSingleton<VoiceActivationService>(_Voice())
            ..registerSingleton<DisplaysModuleService>(displays)
            ..registerSingleton<SystemModuleService>(_SysModule());
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark ? AppTheme.darkThemeFor(accent) : AppTheme.lightThemeFor(accent);
          final root = GlobalKey();
          final Widget page = switch (kind) {
            'general' => GeneralSettingsPage(),
            'display' || 'select' => const DisplaySettingsPage(),
            'language' => const LanguageSettingsPage(),
            'audio' || 'audiospk' => const AudioSettingsPage(),
            'voice' || 'voiceoff' || 'voicemicoff' => const VoiceActivationSettingsPage(),
            'weather' || 'weathernone' || 'weatherloading' => const WeatherSettingsPage(),
            'about' || 'aboutloading' || 'abouterror' => const AboutPage(),
            _ => MaintenancePage(),
          };
          await tester.pumpWidget(RepaintBoundary(
            key: root,
            child: ChangeNotifierProvider<ScreenService>.value(
              value: screen,
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                supportedLocales: AppLocalizations.supportedLocales,
                locale: Locale(Platform.environment['SHOTS_LANG'] ?? 'en'),
                home: page,
              ),
            ),
          ));
          await tester.pump(const Duration(milliseconds: 600));
          if (kind == 'restart' || kind == 'reset') {
            await tester.tap(find.text(kind == 'restart' ? 'Restart' : 'Reset').first);
            await tester.pump(const Duration(milliseconds: 600));
            await tester.pump(const Duration(milliseconds: 600));
          }
          if (kind == 'select') {
            await tester.scrollUntilVisible(find.text('Screen lock delay'), 40, scrollable: find.byType(Scrollable).first);
            await tester.tap(find.text('Screen lock delay'));
            await tester.pump(const Duration(milliseconds: 600));
            await tester.pump(const Duration(milliseconds: 600));
          }
          while (true) {
            final x = tester.takeException();
            if (x == null) break;
            print('EXCEPTION $name: ${x.toString().split('\n').first}');
          }
          await tester.runAsync(() async {
            final b = root.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final data = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
          });
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 7));
        });
      }
    }
  }
}
