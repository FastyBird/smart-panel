import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/android_home.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/system/module.dart';
import 'package:flutter/material.dart';

/// Restart, power off and factory reset, each asked first (design canvas,
/// "Settings"). Restart and power off confirm in the accent; the reset in the
/// danger look.
///
/// The words depend on what the action reaches: this display alone (a panel
/// of a gateway), or the gateway too (a panel that runs it).
class MaintenancePage extends StatelessWidget {
  final SystemModuleService _systemModuleService =
      locator<SystemModuleService>();

  MaintenancePage({super.key});

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final isGateway = _isGatewayMode();

    return SettingsPage(
      title: localizations.settings_maintenance_title,
      entries: [
        SettingsSection(localizations.settings_maintenance_system_heading),
        if (AndroidHome.isAndroid) const SettingsItem(AndroidHomeRow()),
        SettingsItem(
          SettingsButtonRow(
            label: localizations.settings_maintenance_restart_title,
            subtitle: isGateway
                ? localizations.settings_maintenance_restart_display_description
                : localizations.settings_maintenance_restart_description,
            buttonLabel: localizations.settings_maintenance_restart_button,
            onTap: () => _confirm(
              context,
              title: isGateway
                  ? localizations
                        .settings_maintenance_restart_display_confirm_title
                  : localizations.settings_maintenance_restart_confirm_title,
              message: isGateway
                  ? localizations
                        .settings_maintenance_restart_display_confirm_description
                  : localizations
                        .settings_maintenance_restart_confirm_description,
              confirmLabel: localizations.settings_maintenance_restart_button,
              action: _systemModuleService.rebootDevice,
            ),
          ),
        ),
        SettingsItem(
          SettingsButtonRow(
            label: localizations.settings_maintenance_power_off_title,
            subtitle: isGateway
                ? localizations
                      .settings_maintenance_power_off_display_description
                : localizations.settings_maintenance_power_off_description,
            buttonLabel: localizations.settings_maintenance_power_off_title,
            onTap: () => _confirm(
              context,
              title: isGateway
                  ? localizations
                        .settings_maintenance_power_off_display_confirm_title
                  : localizations.settings_maintenance_power_off_confirm_title,
              message: isGateway
                  ? localizations
                        .settings_maintenance_power_off_display_confirm_description
                  : localizations
                        .settings_maintenance_power_off_confirm_description,
              confirmLabel: localizations.settings_maintenance_power_off_title,
              action: _systemModuleService.powerOffDevice,
            ),
          ),
        ),
        SettingsSection(localizations.settings_maintenance_danger_heading),
        SettingsItem(
          SettingsButtonRow(
            label: localizations.settings_maintenance_factory_reset_title,
            subtitle: isGateway
                ? localizations
                      .settings_maintenance_factory_reset_display_description
                : localizations.settings_maintenance_factory_reset_description,
            buttonLabel:
                localizations.settings_maintenance_factory_reset_button,
            danger: true,
            onTap: () => _confirm(
              context,
              title: isGateway
                  ? localizations
                        .settings_maintenance_factory_reset_display_confirm_title
                  : localizations
                        .settings_maintenance_factory_reset_confirm_title,
              message: isGateway
                  ? localizations
                        .settings_maintenance_factory_reset_display_confirm_description
                  : localizations
                        .settings_maintenance_factory_reset_confirm_description,
              confirmLabel:
                  localizations.settings_maintenance_factory_reset_confirm,
              danger: true,
              action: _systemModuleService.factoryResetDevice,
            ),
          ),
        ),
      ],
    );
  }

  /// Asks first; once confirmed, runs [action] and says when it fails.
  Future<void> _confirm(
    BuildContext context, {
    required String title,
    required String message,
    required String confirmLabel,
    required Future<bool> Function() action,
    bool danger = false,
  }) async {
    final confirmed = await showAppConfirmDialog(
      context: context,
      title: title,
      message: message,
      confirmLabel: confirmLabel,
      danger: danger,
    );

    if (!confirmed) return;

    final result = await action();

    if (!result && context.mounted) {
      Toast.showError(
        context,
        message: AppLocalizations.of(context)!.action_failed,
      );
    }
  }

  bool _isGatewayMode() {
    try {
      final displaysModule = locator<DisplaysModuleService>();
      return displaysModule.isGatewayMode;
    } catch (_) {
      return false;
    }
  }
}
