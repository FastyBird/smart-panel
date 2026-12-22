// Throwaway shots; not committed.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/types/system_view_type.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/plugins/spaces-synthetic-master/presentation/system_pages/master_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';
import '../plugins/spaces_synthetic_master/master_fixtures.dart';
final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';
Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) { l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer))); }
    await l.load();
  }
  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', ['${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
}
void main() {
  setUpAll(_fonts);
  tearDown(() async => locator.reset());
  const boards = {'XS': Size(400, 240), 'S': Size(480, 320), 'M': Size(533, 320), 'Mplus': Size(640, 400), 'L': Size(960, 540), 'M-portrait': Size(360, 640), 'L-portrait': Size(540, 960), 'compact208': Size(208, 400), 'square': Size(240, 240)};
  final only = Platform.environment['SHOTS_ONLY'];
  final state = Platform.environment['SHOTS_STATE'];
  for (final e in boards.entries) {
    for (final dark in [false, true]) {
      final name = 'master-${state ?? 'ok'}-${e.key}-${dark ? 'dark' : 'light'}';
      if (only != null && !RegExp(only).hasMatch(name)) continue;
      testWidgets(name, (tester) async {
        final canvas = e.value;
        final home = MasterHome()..fill();
        if (state == 'alerts') home.alerts(2);
        if (state == 'error') home.spaces.all = [];
        if (state == 'loading') { home.spaces.all = []; home.repository.loading = true; }
        if (state == 'norooms') home.spaces.all = [space('m', 'Home', room: false)];
        home.register();
        locator.registerSingleton<ScreenService>(ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2));
        tester.view.physicalSize = canvas * 2;
        tester.view.devicePixelRatio = 2;
        addTearDown(tester.view.reset);
        final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
        final root = GlobalKey();
        await tester.pumpWidget(RepaintBoundary(key: root, child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: Locale(Platform.environment['SHOTS_LANG'] ?? 'en'),
          home: const MasterOverviewPage(viewItem: SystemViewItem(id: 'm', viewType: SystemViewType.master, title: 'Home')),
          builder: (context, child) => ChangeNotifierProvider<EnergyRepository>.value(value: home.energy, child: child),
        )));
        await tester.pump(const Duration(milliseconds: 500));
        if (state == 'scenes') { await tester.tap(find.byIcon(MdiIcons.movieOpenPlay).first); await tester.pump(); await tester.pump(const Duration(seconds: 1)); }
        if (state == 'room') { await tester.tap(find.text('Living room')); await tester.pump(); await tester.pump(const Duration(seconds: 1)); }
        while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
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
