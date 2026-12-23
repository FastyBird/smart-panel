import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/system/export.dart';
import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// The project's name, licence and its text: names, not translated.
const String _developer = 'FastyBird';
const String _licenseName = 'Apache License 2.0';
const String _licenseText =
    'Copyright 2025 Studio81 Labs s.r.o.\n\n'
    'Licensed under the Apache License, Version 2.0 (the "License"); '
    'you may not use this file except in compliance with the License. '
    'You may obtain a copy of the License at\n\n'
    '    http://www.apache.org/licenses/LICENSE-2.0\n\n'
    'Unless required by applicable law or agreed to in writing, software '
    'distributed under the License is distributed on an "AS IS" BASIS, '
    'WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. '
    'See the License for the specific language governing permissions and '
    'limitations under the License.';

/// The panel's version, its network and load, who makes it and the licence
/// (design canvas, "Settings").
///
/// The details come from the gateway. Until they have loaded the page shows
/// the skeleton; when the gateway does not answer, the error template with
/// Retry.
class AboutPage extends StatefulWidget {
  const AboutPage({super.key});

  @override
  State<AboutPage> createState() => _AboutPageState();
}

class _AboutPageState extends State<AboutPage> {
  final SystemService _systemService = locator<SystemService>();

  String? _appVersion;
  bool _versionError = false;

  /// Whether asking the gateway for the details failed, and whether it is
  /// being asked.
  bool _infoFailed = false;
  bool _infoLoading = false;

  @override
  void initState() {
    super.initState();

    _systemService.addListener(_onSystemInfo);
    _fetchVersion();

    if (_systemService.systemInfo == null) _fetchSystemInfo();
  }

  @override
  void dispose() {
    _systemService.removeListener(_onSystemInfo);

    super.dispose();
  }

  void _onSystemInfo() => setState(() {});

  Future<void> _fetchVersion() async {
    try {
      final packageInfo = await PackageInfo.fromPlatform();
      if (!mounted) return;

      setState(() {
        _appVersion = packageInfo.version;
        _versionError = false;
      });
    } catch (e) {
      if (!mounted) return;

      setState(() {
        _appVersion = null;
        _versionError = true;
      });
    }
  }

  Future<void> _fetchSystemInfo() async {
    if (_infoLoading) return;

    setState(() {
      _infoLoading = true;
      _infoFailed = false;
    });

    final loaded = await locator<SystemInfoRepository>().refresh();
    if (!mounted) return;

    setState(() {
      _infoLoading = false;
      _infoFailed = !loaded;
    });
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final title = localizations.settings_about_title;
    final info = _systemService.systemInfo;

    if (info == null) {
      return SettingsPage(
        title: title,
        body: _infoFailed && !_infoLoading
            ? SettingsStateBody(
                child: StateTemplate(
                  state: AppScreenState.error,
                  title: localizations.settings_about_error_title,
                  message: localizations.settings_about_error_message,
                  onAction: _fetchSystemInfo,
                ),
              )
            : const SettingsSkeleton(),
      );
    }

    final notAvailable = localizations.value_not_available;
    final cpuLoad = info.cpuLoad;
    final memoryUsed = info.memoryUsed;
    final memoryTotal = info.memoryTotal;

    return SettingsPage(
      title: title,
      entries: [
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_about_version,
            value:
                _appVersion ??
                (_versionError ? notAvailable : localizations.value_loading),
          ),
        ),
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_about_ip_address_title,
            value: info.ipAddress.isEmpty ? notAvailable : info.ipAddress,
          ),
        ),
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_about_mac_address_title,
            value: info.macAddress.isEmpty ? notAvailable : info.macAddress,
          ),
        ),
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_about_cpu_usage_title,
            value: '${NumberUtils.formatNumber(cpuLoad, 0)} %',
          ),
        ),
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_about_memory_usage_title,
            value: localizations.settings_about_memory_value(
              NumberUtils.formatNumber(memoryUsed / 1024 / 1024, 0),
              NumberUtils.formatNumber(memoryTotal / 1024 / 1024, 0),
            ),
          ),
        ),
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_about_developed_by_heading,
            value: _developer,
          ),
        ),
        SettingsItem(
          SettingsValueRow(
            label: localizations.settings_about_license_heading,
            value: localizations.settings_about_show_license_button,
            onTap: () => showAppDialog<void>(
              context: context,
              builder: (_) => const AppDialog(
                title: _licenseName,
                message: _licenseText,
                showCloseButton: true,
              ),
            ),
          ),
        ),
      ],
    );
  }
}
