import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/app.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/android_home.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';

class AppError extends StatelessWidget {
  final Function() _onRestart;
  final AppErrorInfo? _errorInfo;

  const AppError({
    required Function() onRestart,
    AppErrorInfo? errorInfo,
    super.key,
  }) : _onRestart = onRestart,
       _errorInfo = errorInfo;

  @override
  Widget build(BuildContext context) {
    final prefs = locator.isRegistered<LocalPreferencesService>()
        ? locator<LocalPreferencesService>()
        : null;
    final language = prefs?.language ?? Language.english;

    return MaterialApp(
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: prefs != null
          ? (prefs.darkMode ? ThemeMode.dark : ThemeMode.light)
          : ThemeMode.system,
      debugShowCheckedModeBanner: false,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        ...GlobalMaterialLocalizations.delegates,
      ],
      supportedLocales: Language.values.map(
        (item) => Locale(item.value.split('_')[0], item.value.split('_')[1]),
      ),
      locale: Locale(
        language.value.split('_')[0],
        language.value.split('_')[1],
      ),
      home: Builder(
        builder: (innerContext) {
          final localizations = AppLocalizations.of(innerContext)!;
          final errorMsg = _errorInfo?.toLocalizedMessage(localizations);
          final hasPermitJoinError =
              errorMsg != null &&
              errorMsg.toLowerCase().contains('permit join');

          return Scaffold(
            backgroundColor: Theme.of(innerContext).neutrals.surfacePage,
            body: StartupLayout(
              title: localizations.app_error_failed_to_start,
              text: hasPermitJoinError
                  ? localizations.app_error_permit_join_hint
                  : localizations.app_error_unexpected,
              visual: StartupVisual(
                icon: MdiIcons.alertOutline,
                tone: StartupTone.danger,
              ),
              detail: errorMsg,
              actions: [
                StartupAction(
                  label: localizations.app_error_restart_button,
                  icon: MdiIcons.refresh,
                  primary: true,
                  onPressed: _onRestart,
                ),
                if (AndroidHome.isAndroid) AndroidHome.recovery(innerContext),
              ],
            ),
          );
        },
      ),
    );
  }
}
