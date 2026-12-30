import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/wall_panel_probe/inventory.dart';
import 'package:fastybird_smart_panel/features/wall_panel_probe/probe.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

/// Separate installer target. Do not initialize pairing, storage, error
/// reporting, audio, immersive mode or the regular application services.
void main() {
  final view =
      WidgetsFlutterBinding.ensureInitialized().platformDispatcher.views.first;
  final density = VisualDensityService(
    pixelRatio: view.devicePixelRatio,
    ppiPerDpr: VisualDensityService.androidPpiPerDpr,
    envDensity: const String.fromEnvironment('FB_DISPLAY_DENSITY'),
  );
  locator.registerSingleton(density);
  locator.registerSingleton(
    ScreenService(
      screenWidth: view.physicalSize.width,
      screenHeight: view.physicalSize.height,
      pixelRatio: view.devicePixelRatio,
      density: density.density,
    ),
    dispose: (screen) => screen.dispose(),
  );
  runApp(
    MaterialApp(
      debugShowCheckedModeBanner: false,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      home: const _InventoryPage(),
    ),
  );
}

class _InventoryPage extends StatefulWidget {
  const _InventoryPage();

  @override
  State<_InventoryPage> createState() => _InventoryPageState();
}

class _InventoryPageState extends State<_InventoryPage> {
  WallPanelInventory? _report;
  bool _busy = false;

  Future<void> _capture() async {
    if (_busy) return;
    setState(() => _busy = true);
    final report = await WallPanelProbe.capture(View.of(context));
    if (!mounted) return;
    setState(() {
      _report = report;
      _busy = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final labels = AppLocalizations.of(context)!;
    final sizeClass = locator<ScreenService>().sizeClass;
    final padding = AppSpacings.scale(BaseCard.paddingFor(sizeClass));
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            PageHeader(
              title: labels.device_details,
              subtitle: labels.thermostat_details_installers,
              icon: Icons.developer_board,
            ),
            Expanded(
              child: ListView(
                padding: EdgeInsets.all(padding),
                children: [
                  AppListRow(
                    title: _report == null
                        ? labels.thermostat_details_show
                        : labels.media_check_again,
                    subtitle: _busy
                        ? labels.state_loading
                        : labels.domain_sensors,
                    icon: Icons.sensors,
                    enabled: !_busy,
                    onTap: _capture,
                  ),
                  SizedBox(height: padding),
                  if (_busy)
                    SkeletonBlock(height: AppSpacings.scale(48))
                  else if (_report != null)
                    BaseCard(
                      child: Text(
                        _report!.format(),
                        style: TextStyle(
                          fontSize: AppFontSize.small,
                          fontWeight: FontWeight.w500,
                          color: Theme.of(context).neutrals.textPrimary,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
