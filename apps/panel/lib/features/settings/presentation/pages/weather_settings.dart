import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/setting_saver.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Picks the weather location this display shows: "System default" (the
/// primary location) or one of the others, as one radio row each.
class WeatherSettingsPage extends StatefulWidget {
  const WeatherSettingsPage({super.key});

  @override
  State<WeatherSettingsPage> createState() => _WeatherSettingsPageState();
}

class _WeatherSettingsPageState extends State<WeatherSettingsPage>
    with SettingSaver {
  final WeatherService _weatherService = locator<WeatherService>();
  final DisplayRepository _displayRepository = locator<DisplayRepository>();

  static const _weatherLocation = 'weather_location';

  String? get _weatherLocationId =>
      shown(_weatherLocation, _displayRepository.weatherLocationId);

  @override
  void initState() {
    super.initState();

    _weatherService.addListener(_syncState);
    _displayRepository.addListener(_syncState);
    if (!_weatherService.hasLoadedLocations && !_weatherService.hasLocationsLoadFailed) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_weatherService.hasLoadedLocations) _retry();
      });
    }
  }

  @override
  void dispose() {
    _weatherService.removeListener(_syncState);
    _displayRepository.removeListener(_syncState);

    super.dispose();
  }

  /// Whether Retry is fetching the locations again.
  bool _retrying = false;

  void _syncState() => setState(() {});

  Future<void> _retry() async {
    if (_retrying) return;

    setState(() => _retrying = true);

    await _weatherService.reloadLocations();

    if (!mounted) return;

    setState(() => _retrying = false);
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final title = localizations.settings_weather_settings_title;
    final locations = _weatherService.locations;

    if (!_weatherService.hasLoadedLocations) {
      // Without Retry the list waits for the next refresh, minutes away.
      if (_weatherService.hasLocationsLoadFailed && !_retrying) {
        return SettingsPage(
          title: title,
          body: SettingsStateBody(
            child: StateTemplate(
              state: AppScreenState.error,
              title: localizations.settings_weather_settings_error_title,
              message: localizations.settings_weather_settings_error_message,
              onAction: _retry,
            ),
          ),
        );
      }

      return SettingsPage(title: title, body: const SettingsSkeleton());
    }

    if (locations.isEmpty) {
      return SettingsPage(
        title: title,
        body: SettingsStateBody(
          child: StateTemplate(
            state: AppScreenState.notConfigured,
            icon: MdiIcons.mapMarkerOffOutline,
            title: localizations.settings_weather_settings_no_locations_title,
            message:
                localizations.settings_weather_settings_no_locations_message,
          ),
        ),
      );
    }

    // A stored location that was removed since matches no row.
    final selectedId = _weatherLocationId;

    return SettingsPage(
      title: title,
      entries: [
        SettingsItem(
          SettingsRadioRow(
            label: localizations.unit_system_default,
            subtitle: _weatherService.primaryLocation?.name,
            selected: selectedId == null,
            onTap: () => _handleLocationChange(null),
          ),
        ),
        for (final location in locations)
          SettingsItem(
            SettingsRadioRow(
              label: location.name,
              selected: selectedId == location.id,
              onTap: () => _handleLocationChange(location.id),
            ),
          ),
      ],
    );
  }

  Future<void> _handleLocationChange(String? locationId) async {
    if (locationId == _weatherLocationId) return;

    HapticFeedback.lightImpact();

    await saveSetting(
      _weatherLocation,
      locationId,
      save: _displayRepository.setWeatherLocationId,
      failureMessage: (localizations) => localizations.action_failed,
    );
  }
}
