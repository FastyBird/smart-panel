import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Only Maintenance may offer the panel. Recovery only opens Android's picker.
abstract final class AndroidHome {
  static const _channel = MethodChannel('com.fastybird.smartpanel/home');

  static bool get isAndroid =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  static void setLaunchHandler(VoidCallback? onLaunch) {
    if (!isAndroid) return;
    _channel.setMethodCallHandler(
      onLaunch == null
          ? null
          : (call) async {
              if (call.method == 'launch') onLaunch();
            },
    );
  }

  static Future<void> open(BuildContext context, {bool offer = false}) async {
    final l = AppLocalizations.of(context)!;
    if (offer) {
      final confirmed = await showAppConfirmDialog(
        context: context,
        title: l.android_home_title,
        message: l.android_home_offer,
        confirmLabel: l.android_home_choose,
      );
      if (!confirmed || !context.mounted) return;
    }

    if (!await _showPicker(offer: offer) && context.mounted) {
      Toast.showError(context, message: l.android_home_unavailable);
    }
  }

  static Future<bool> restore() => _showPicker(offer: false);

  static Future<bool> _showPicker({required bool offer}) async {
    try {
      return await _channel.invokeMethod<bool>(offer ? 'offer' : 'restore') ==
          true;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  static StartupAction recovery(BuildContext context) => StartupAction(
    label: AppLocalizations.of(context)!.android_home_title,
    icon: MdiIcons.homeOutline,
    onPressed: () => open(context),
  );
}

class AndroidHomeRow extends StatelessWidget {
  const AndroidHomeRow({super.key});

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return SettingsButtonRow(
      label: l.android_home_title,
      buttonLabel: l.android_home_choose,
      onTap: () => AndroidHome.open(context, offer: true),
    );
  }
}
