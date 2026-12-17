import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:flutter/material.dart';

/// A detail whose device is gone (docs/display-ui-design-spec.md §7, the
/// error state). [onBack] leaves it; a dashboard page has nowhere to go.
class DeviceNotFound extends StatelessWidget {
  const DeviceNotFound({super.key, this.onBack});

  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: AppSpacings.paddingMd,
            child: StateTemplate(
              key: const ValueKey('device-not-found'),
              state: AppScreenState.error,
              title: localizations.message_error_device_not_found_title,
              message: localizations.message_error_device_not_found_description,
              actionLabel: onBack == null
                  ? null
                  : MaterialLocalizations.of(context).backButtonTooltip,
              onAction: onBack,
            ),
          ),
        ),
      ),
    );
  }
}
