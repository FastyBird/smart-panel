// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get value_not_available => 'N/A';

  @override
  String get value_not_set => 'Not Set';

  @override
  String get value_loading => 'Loading';

  @override
  String get information => 'Information';

  @override
  String get warning => 'Warning';

  @override
  String get error => 'Error';

  @override
  String get action_failed => 'Action could not be processed';

  @override
  String get action_retry => 'Retry';

  @override
  String domain_data_load_failed(String domain) {
    return 'Failed to load $domain';
  }

  @override
  String get domain_data_load_failed_description =>
      'Unable to retrieve data. Please check your connection and try again.';

  @override
  String get domain_not_configured_subtitle => 'Not configured';

  @override
  String get services_not_available => 'Services not available';

  @override
  String get button_ok => 'Ok';

  @override
  String get button_cancel => 'Cancel';

  @override
  String get button_close => 'Close';

  @override
  String get button_confirm => 'Confirm';

  @override
  String get button_done => 'Done';

  @override
  String get unit_system_default => 'System default';

  @override
  String get unit_celsius => 'Celsius (°C)';

  @override
  String get unit_fahrenheit => 'Fahrenheit (°F)';

  @override
  String get unit_wind_speed_ms => 'Meters per second (m/s)';

  @override
  String get unit_wind_speed_kmh => 'Kilometers per hour (km/h)';

  @override
  String get unit_wind_speed_mph => 'Miles per hour (mph)';

  @override
  String get unit_wind_speed_knots => 'Knots (kn)';

  @override
  String get unit_pressure_hpa => 'Hectopascal (hPa)';

  @override
  String get unit_pressure_mbar => 'Millibar (mbar)';

  @override
  String get unit_pressure_inhg => 'Inches of mercury (inHg)';

  @override
  String get unit_pressure_mmhg => 'Millimeters of mercury (mmHg)';

  @override
  String get unit_precipitation_mm => 'Millimeters (mm)';

  @override
  String get unit_precipitation_inches => 'Inches (in)';

  @override
  String get unit_distance_km => 'Kilometers (km)';

  @override
  String get unit_distance_miles => 'Miles (mi)';

  @override
  String get unit_distance_meters => 'Meters (m)';

  @override
  String get unit_distance_feet => 'Feet (ft)';

  @override
  String get time_format_12h => '12-hour';

  @override
  String get time_format_24h => '24-hour';

  @override
  String get day_monday => 'Monday';

  @override
  String get day_tuesday => 'Tuesday';

  @override
  String get day_wednesday => 'Wednesday';

  @override
  String get day_thursday => 'Thursday';

  @override
  String get day_friday => 'Friday';

  @override
  String get day_saturday => 'Saturday';

  @override
  String get day_sunday => 'Sunday';

  @override
  String get day_monday_short => 'Mon';

  @override
  String get day_tuesday_short => 'Tue';

  @override
  String get day_wednesday_short => 'Wed';

  @override
  String get day_thursday_short => 'Thu';

  @override
  String get day_friday_short => 'Fri';

  @override
  String get day_saturday_short => 'Sat';

  @override
  String get day_sunday_short => 'Sun';

  @override
  String get message_error_device_not_found_title => 'Device Not Found!';

  @override
  String get message_error_device_not_found_description =>
      'Requested device could not be found in the application.';

  @override
  String get device_status_offline => 'Offline';

  @override
  String get device_offline_message => 'Device is offline';

  @override
  String get device_offline_title => 'Device Offline';

  @override
  String get device_offline_description =>
      'Unable to communicate with this device. Check if the device is powered on and connected to your network.';

  @override
  String get device_offline_retry => 'Retry Connection';

  @override
  String device_offline_last_seen(String time) {
    return 'Last seen $time';
  }

  @override
  String device_offline_line(String time) {
    return 'Offline · last seen $time';
  }

  @override
  String get device_offline_paused =>
      'Controls are paused until the device is back';

  @override
  String get device_offline_paused_short => 'Controls paused';

  @override
  String get device_channels => 'Channels';

  @override
  String get device_detail_no_controls => 'No controls for this device';

  @override
  String get lighting_group_command => 'Group command';

  @override
  String get media_status_paused => 'Paused';

  @override
  String get media_status_stopped => 'Stopped';

  @override
  String get media_muted => 'Muted';

  @override
  String get media_brightness => 'Brightness';

  @override
  String get control_decrease => 'Decrease';

  @override
  String get control_increase => 'Increase';

  @override
  String mode_chip_label(String title, String mode) {
    return '$title: $mode';
  }

  @override
  String get mode_title_lights => 'Lights mode';

  @override
  String get mode_title_climate => 'Climate mode';

  @override
  String get mode_title_shading => 'Shading mode';

  @override
  String get mode_title_energy => 'Energy range';

  @override
  String dial_now(String value) {
    return 'Now $value';
  }

  @override
  String get dial_heat_setpoint => 'Heating setpoint';

  @override
  String get dial_cool_setpoint => 'Cooling setpoint';

  @override
  String get dial_target_temperature => 'Target temperature';

  @override
  String get dial_target_value => 'Target value';

  @override
  String get control_state_pending => 'Sending';

  @override
  String get control_state_unconfirmed => 'Not confirmed';

  @override
  String devices_offline_skipped(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Skipped $count offline devices',
      one: 'Skipped 1 offline device',
    );
    return '$_temp0';
  }

  @override
  String get all_devices_offline => 'All devices are offline';

  @override
  String get time_ago_just_now => 'just now';

  @override
  String time_ago_minutes(int count) {
    return '$count min ago';
  }

  @override
  String time_ago_hours(int count) {
    return '$count h ago';
  }

  @override
  String time_ago_days(int count) {
    return '$count d ago';
  }

  @override
  String time_ago_medium_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minutes ago',
      one: '1 minute ago',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count hours ago',
      one: '1 hour ago',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count days ago',
      one: '1 day ago',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minutes ago',
      one: '1 minute ago',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_hours_minutes(int hours, int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours hours',
      one: '1 hour',
    );
    String _temp1 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: '$minutes minutes',
      one: '1 minute',
    );
    return '$_temp0 $_temp1 ago';
  }

  @override
  String time_ago_full_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count hours ago',
      one: '1 hour ago',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_days_hours(int days, int hours) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days',
      one: '1 day',
    );
    String _temp1 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours hours',
      one: '1 hour',
    );
    return '$_temp0 $_temp1 ago';
  }

  @override
  String time_ago_full_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count days ago',
      one: '1 day ago',
    );
    return '$_temp0';
  }

  @override
  String get device_config_issue => 'Configuration issue';

  @override
  String get device_details => 'Device Details';

  @override
  String get electrical_energy_consumption_title => 'Energy Consumption';

  @override
  String get electrical_energy_consumption_description =>
      'Total energy consumed over time';

  @override
  String get electrical_energy_average_power_title => 'Average Power';

  @override
  String get electrical_energy_average_power_description =>
      'Average power draw over the last reporting interval';

  @override
  String get electrical_generation_production_title => 'Energy Production';

  @override
  String get electrical_generation_production_description =>
      'Total energy produced by the generation source';

  @override
  String get electrical_generation_power_title => 'Generation Power';

  @override
  String get electrical_generation_power_description =>
      'Current power output from the generation source';

  @override
  String get electrical_power_current_title => 'Current';

  @override
  String get electrical_power_current_description =>
      'How much electricity is flowing';

  @override
  String get electrical_power_voltage_title => 'Voltage';

  @override
  String get electrical_power_voltage_description =>
      'The strength of the electricity';

  @override
  String get electrical_power_power_title => 'Power';

  @override
  String get electrical_power_power_description =>
      'How much energy is being used';

  @override
  String get electrical_power_frequency_title => 'Frequency';

  @override
  String get electrical_power_frequency_description =>
      'How steady the electricity is';

  @override
  String get electrical_power_over_current_title => 'Over Current';

  @override
  String get electrical_power_over_current_description =>
      'Warning: Too much electricity is flowing';

  @override
  String get electrical_power_over_voltage_title => 'Over Voltage';

  @override
  String get electrical_power_over_voltage_description =>
      'Warning: Electricity is too strong';

  @override
  String get electrical_power_over_power_title => 'Over Power';

  @override
  String get electrical_power_over_power_description =>
      'Warning: Power consumption is too high';

  @override
  String get light_state_on => 'On';

  @override
  String get light_state_on_description => 'Light is on';

  @override
  String get light_state_off => 'Off';

  @override
  String get light_state_failed => 'Failed';

  @override
  String get light_state_off_description => 'Light is off';

  @override
  String get light_state_brightness_description => 'Current brightness';

  @override
  String get light_state_mixed_description => 'Devices have different values';

  @override
  String get light_state_syncing_description => 'Syncing devices...';

  @override
  String get light_state_not_synced_description => 'Devices are not synced';

  @override
  String get light_role_main => 'Main';

  @override
  String get light_role_task => 'Task';

  @override
  String get light_role_ambient => 'Ambient';

  @override
  String get light_role_accent => 'Accent';

  @override
  String get light_role_night => 'Night';

  @override
  String get light_role_other => 'Other';

  @override
  String get light_role_hidden => 'Hidden';

  @override
  String get light_role_on_description => 'Lights are on';

  @override
  String get light_role_off_description => 'Lights are off';

  @override
  String get light_role_not_synced_description => 'Lights failed to sync';

  @override
  String get light_role_syncing_description => 'Lights are syncing';

  @override
  String get light_role_mixed_description => 'Lights have different values';

  @override
  String get light_state_out_of_sync => 'Out of sync';

  @override
  String get light_mode_off => 'Off';

  @override
  String get light_mode_on => 'On';

  @override
  String get light_mode_brightness => 'Brightness';

  @override
  String get light_mode_color => 'Color';

  @override
  String get light_mode_temperature => 'Temperature';

  @override
  String get light_mode_saturation => 'Saturation';

  @override
  String get light_mode_white => 'White';

  @override
  String get light_mode_swatches => 'Swatches';

  @override
  String get lights_more_scenes => 'More scenes';

  @override
  String get thermostat_state_title => 'Thermostat state';

  @override
  String get thermostat_state_configured_temperature_description =>
      'Configured temperature';

  @override
  String get thermostat_state_current_temperature_description =>
      'Current temperature';

  @override
  String get thermostat_state_current_humidity_description =>
      'Current humidity';

  @override
  String get thermostat_child_lock_title => 'Child lock';

  @override
  String get thermostat_openings_state_title => 'Window is opened';

  @override
  String get thermostat_openings_state_description => 'Thermostat is disabled';

  @override
  String get contact_sensor_window => 'Window';

  @override
  String get contact_sensor_open => 'Open';

  @override
  String get contact_sensor_closed => 'Closed';

  @override
  String get leak_sensor_detected => 'Detected';

  @override
  String get leak_sensor_dry => 'Dry';

  @override
  String get thermostat_lock_locked => 'Locked';

  @override
  String get thermostat_lock_unlocked => 'Unlocked';

  @override
  String get thermostat_mode_label => 'Mode';

  @override
  String get thermostat_mode_off => 'Off';

  @override
  String get thermostat_mode_heat => 'Heat';

  @override
  String get thermostat_mode_cool => 'Cool';

  @override
  String get thermostat_mode_auto => 'Auto';

  @override
  String get thermostat_mode_manual => 'Manual';

  @override
  String get thermostat_min => 'min';

  @override
  String get thermostat_max => 'max';

  @override
  String get thermostat_target_label => 'Target';

  @override
  String get thermostat_state_off => 'Off';

  @override
  String get thermostat_state_heating => 'Heating';

  @override
  String thermostat_state_heating_to(String temperature) {
    return 'Heating to $temperature';
  }

  @override
  String get thermostat_state_cooling => 'Cooling';

  @override
  String thermostat_state_cooling_to(String temperature) {
    return 'Cooling to $temperature';
  }

  @override
  String get thermostat_state_idling => 'Idling';

  @override
  String thermostat_state_idle_at(String temperature) {
    return 'Idle at $temperature';
  }

  @override
  String get thermostat_with_invalid_configuration =>
      'This thermostat device is wrongly configured.';

  @override
  String get on_state_on => 'On';

  @override
  String get on_state_off => 'Off';

  @override
  String get power_hint_tap_to_turn_on => 'Tap to turn on';

  @override
  String get power_hint_tap_to_turn_off => 'Tap to turn off';

  @override
  String get settings_general_settings_title => 'Settings';

  @override
  String get settings_general_settings_button_display_settings => 'Display';

  @override
  String get settings_general_settings_button_language_settings => 'Language';

  @override
  String get settings_general_settings_button_audio_settings => 'Audio';

  @override
  String get settings_general_settings_button_weather_settings => 'Weather';

  @override
  String get settings_general_settings_button_about => 'About';

  @override
  String get settings_general_settings_button_maintenance => 'Maintenance';

  @override
  String get settings_general_settings_button_voice_activation =>
      'Voice activation';

  @override
  String get settings_voice_activation_settings_title => 'Voice activation';

  @override
  String get settings_voice_activation_enable_label => 'Wake phrase';

  @override
  String get settings_voice_activation_enable_description =>
      'Sends speech after this phrase';

  @override
  String get settings_voice_activation_manual => 'Use the mic in Buddy to talk';

  @override
  String get settings_voice_activation_model_failed =>
      'Model failed. Use the mic in Buddy';

  @override
  String get settings_voice_activation_input_failed =>
      'Check microphone access';

  @override
  String get settings_voice_activation_status_label => 'Status';

  @override
  String get settings_voice_activation_status_stopped => 'Stopped';

  @override
  String get settings_voice_activation_status_listening => 'Listening';

  @override
  String get settings_voice_activation_status_recording => 'Recording';

  @override
  String get settings_voice_activation_status_processing => 'Processing';

  @override
  String get settings_weather_settings_title => 'Weather';

  @override
  String get settings_maintenance_title => 'Maintenance';

  @override
  String get settings_maintenance_restart_title => 'Restart panel';

  @override
  String get settings_maintenance_restart_description =>
      'The gateway on it restarts too';

  @override
  String get settings_maintenance_restart_confirm_title =>
      'Restart this panel?';

  @override
  String get settings_maintenance_restart_confirm_description =>
      'The gateway on it restarts too, so the house can’t be controlled for about a minute.';

  @override
  String get settings_maintenance_power_off_title => 'Power off';

  @override
  String get settings_maintenance_power_off_description =>
      'The gateway stops too. Needs a power cycle to start again';

  @override
  String get settings_maintenance_power_off_confirm_title =>
      'Power off this panel?';

  @override
  String get settings_maintenance_power_off_confirm_description =>
      'The gateway on it stops too, so the house can’t be controlled until it is back on. It needs a power cycle to start again.';

  @override
  String get settings_maintenance_factory_reset_title => 'Factory reset';

  @override
  String get settings_maintenance_factory_reset_description =>
      'Erases the panel and its gateway';

  @override
  String get settings_maintenance_factory_reset_confirm_title =>
      'Reset this panel?';

  @override
  String get settings_maintenance_factory_reset_confirm_description =>
      'It erases all data on this panel and on its gateway. This can’t be undone.';

  @override
  String get android_home_title => 'Android Home';

  @override
  String get android_home_choose => 'Choose';

  @override
  String get android_home_offer =>
      'Offer Smart Panel as a Home app? Choose it in Android to use it. To switch back, choose the original launcher here.';

  @override
  String get android_home_locked => 'Android Home after unlock';

  @override
  String get android_home_unavailable => 'Home settings unavailable';

  @override
  String get startup_retry_message =>
      'The panel will keep trying. Check the network and gateway.';

  @override
  String get startup_gateway_changed =>
      'The saved gateway address is missing or has changed. Pair this panel again.';

  @override
  String get startup_forget_failed =>
      'Could not clear the pairing. Try setup again.';

  @override
  String get startup_registration_closed =>
      'Turn on “Permit join” in the admin app, then try again.';

  @override
  String get startup_registration_conflict =>
      'This panel is already registered. Ask the administrator to check its registration.';

  @override
  String get startup_forget_gateway =>
      'Forget this gateway and pair again? This also resets language, theme, accent color and screen-off settings.';

  @override
  String get settings_maintenance_system_heading => 'System';

  @override
  String get settings_maintenance_danger_heading => 'Danger';

  @override
  String get settings_maintenance_restart_display_description =>
      'Only this display restarts';

  @override
  String get settings_maintenance_restart_display_confirm_title =>
      'Restart this panel?';

  @override
  String get settings_maintenance_restart_display_confirm_description =>
      'Only this display restarts. It takes about a minute.';

  @override
  String get settings_maintenance_power_off_display_description =>
      'Needs a power cycle to start again';

  @override
  String get settings_maintenance_power_off_display_confirm_title =>
      'Power off this panel?';

  @override
  String get settings_maintenance_power_off_display_confirm_description =>
      'It needs a power cycle to start again. The rest of the house keeps working.';

  @override
  String get settings_maintenance_factory_reset_display_description =>
      'Leaves the gateway and forgets the room';

  @override
  String get settings_maintenance_factory_reset_display_confirm_title =>
      'Reset this panel?';

  @override
  String get settings_maintenance_factory_reset_display_confirm_description =>
      'It leaves the gateway, forgets its room and erases all data on this panel. Devices are not affected. This can’t be undone.';

  @override
  String get settings_language_settings_title => 'Language';

  @override
  String get settings_language_settings_language_title => 'Language';

  @override
  String get settings_language_settings_timezone_title => 'Timezone';

  @override
  String get settings_language_settings_time_format_title => 'Time format';

  @override
  String get settings_language_settings_number_format_title => 'Number format';

  @override
  String get number_format_comma_dot => '1,234.56';

  @override
  String get number_format_dot_comma => '1.234,56';

  @override
  String get number_format_space_comma => '1 234,56';

  @override
  String get number_format_none => '1234.56';

  @override
  String get settings_display_settings_title => 'Display';

  @override
  String get settings_display_settings_theme_mode_title => 'Theme';

  @override
  String get settings_display_settings_accent_title => 'Accent color';

  @override
  String get settings_display_settings_accent_preview => 'Preview';

  @override
  String get settings_display_settings_accent_preview_button => 'Confirm';

  @override
  String get settings_display_settings_accent_preview_chip => 'Selected';

  @override
  String get accent_blue => 'Blue';

  @override
  String get accent_teal => 'Teal';

  @override
  String get accent_sage => 'Sage';

  @override
  String get accent_terracotta => 'Terracotta';

  @override
  String get accent_rose => 'Rose';

  @override
  String get accent_violet => 'Violet';

  @override
  String get accent_sand => 'Sand';

  @override
  String get accent_graphite => 'Graphite';

  @override
  String get settings_display_settings_brightness_title => 'Brightness';

  @override
  String get settings_display_settings_screen_lock_title => 'Screen lock delay';

  @override
  String get settings_display_settings_screen_saver_title => 'Screen saver';

  @override
  String get settings_display_settings_screen_saver_description =>
      'Flip clock after the lock delay';

  @override
  String get settings_display_settings_doorbell_overlay_title =>
      'Show doorbell rings';

  @override
  String get settings_display_settings_doorbell_overlay_description =>
      'Wake this display and show the doorbell\'s camera when someone rings.';

  @override
  String get settings_display_settings_screen_power_off_title =>
      'Screen power off';

  @override
  String get settings_display_settings_screen_power_off_description =>
      'Turn off the display when screen is locked.';

  @override
  String get settings_display_settings_unit_overrides_section => 'Units';

  @override
  String get settings_display_settings_temperature_unit_title => 'Temperature';

  @override
  String get settings_display_settings_wind_speed_unit_title => 'Wind';

  @override
  String get settings_display_settings_pressure_unit_title => 'Pressure';

  @override
  String get settings_display_settings_precipitation_unit_title =>
      'Precipitation';

  @override
  String get settings_display_settings_distance_unit_title => 'Distance';

  @override
  String get settings_audio_settings_title => 'Audio';

  @override
  String get settings_audio_settings_speaker_title => 'Speaker';

  @override
  String get settings_audio_settings_speaker_volume_title => 'Volume';

  @override
  String get settings_audio_settings_microphone_title => 'Microphone';

  @override
  String get settings_audio_settings_microphone_volume_title => 'Input level';

  @override
  String get settings_audio_settings_no_support =>
      'This display does not support audio input or output.';

  @override
  String get settings_about_title => 'About';

  @override
  String get settings_about_developed_by_heading => 'Developer';

  @override
  String get settings_about_license_heading => 'License';

  @override
  String get settings_about_show_license_button => 'View';

  @override
  String get settings_about_ip_address_title => 'IP address';

  @override
  String get settings_about_mac_address_title => 'MAC address';

  @override
  String get settings_about_cpu_usage_title => 'CPU';

  @override
  String get settings_about_memory_usage_title => 'Memory';

  @override
  String get weather_forecast_title => 'Weather forecast';

  @override
  String get weather_forecast_feels_like => 'Feels like:';

  @override
  String get weather_forecast_humidity => 'Humidity:';

  @override
  String get weather_detail_rain => 'Rain';

  @override
  String get weather_detail_snow => 'Snow';

  @override
  String get weather_detail_sunrise => 'Sunrise';

  @override
  String get weather_detail_sunset => 'Sunset';

  @override
  String get weather_detail_forecast => 'Forecast';

  @override
  String get weather_detail_not_configured => 'Weather is not set up';

  @override
  String get weather_detail_today => 'Today';

  @override
  String get weather_detail_hourly_forecast => 'Hourly forecast';

  @override
  String get weather_condition_thunderstorm_with_light_rain =>
      'Thunderstorm with light rain';

  @override
  String get weather_condition_thunderstorm_with_rain =>
      'Thunderstorm with rain';

  @override
  String get weather_condition_thunderstorm_with_heavy_rain =>
      'Thunderstorm with heavy rain';

  @override
  String get weather_condition_light_thunderstorm => 'Light thunderstorm';

  @override
  String get weather_condition_thunderstorm => 'Thunderstorm';

  @override
  String get weather_condition_heavy_thunderstorm => 'Heavy thunderstorm';

  @override
  String get weather_condition_ragged_thunderstorm => 'Ragged thunderstorm';

  @override
  String get weather_condition_thunderstorm_with_light_drizzle =>
      'Thunderstorm with light drizzle';

  @override
  String get weather_condition_thunderstorm_with_drizzle =>
      'Thunderstorm with drizzle';

  @override
  String get weather_condition_thunderstorm_with_heavy_drizzle =>
      'Thunderstorm with heavy drizzle';

  @override
  String get weather_condition_light_intensity_drizzle =>
      'Light intensity drizzle';

  @override
  String get weather_condition_drizzle => 'Drizzle';

  @override
  String get weather_condition_heavy_intensity_drizzle =>
      'Heavy intensity drizzle';

  @override
  String get weather_condition_light_intensity_drizzle_rain =>
      'Light intensity drizzle rain';

  @override
  String get weather_condition_drizzle_rain => 'Drizzle rain';

  @override
  String get weather_condition_heavy_intensity_drizzle_rain =>
      'Heavy intensity drizzle rain';

  @override
  String get weather_condition_shower_rain_and_drizzle =>
      'Shower rain and drizzle';

  @override
  String get weather_condition_heavy_shower_rain_and_drizzle =>
      'Heavy shower rain and drizzle';

  @override
  String get weather_condition_shower_drizzle => 'Shower drizzle';

  @override
  String get weather_condition_light_rain => 'Light rain';

  @override
  String get weather_condition_moderate_rain => 'Moderate rain';

  @override
  String get weather_condition_heavy_intensity_rain => 'Heavy intensity rain';

  @override
  String get weather_condition_very_heavy_rain => 'Very heavy rain';

  @override
  String get weather_condition_extreme_rain => 'Extreme rain';

  @override
  String get weather_condition_freezing_rain => 'Freezing rain';

  @override
  String get weather_condition_light_intensity_shower_rain =>
      'Light intensity shower rain';

  @override
  String get weather_condition_shower_rain => 'Shower rain';

  @override
  String get weather_condition_heavy_intensity_shower_rain =>
      'Heavy intensity shower rain';

  @override
  String get weather_condition_ragged_shower_rain => 'Ragged shower rain';

  @override
  String get weather_condition_light_snow => 'Light snow';

  @override
  String get weather_condition_snow => 'Snow';

  @override
  String get weather_condition_heavy_snow => 'Heavy snow';

  @override
  String get weather_condition_sleet => 'Sleet';

  @override
  String get weather_condition_light_shower_sleet => 'Light shower sleet';

  @override
  String get weather_condition_shower_sleet => 'Shower sleet';

  @override
  String get weather_condition_light_rain_and_snow => 'Light rain and snow';

  @override
  String get weather_condition_rain_and_snow => 'Rain and snow';

  @override
  String get weather_condition_light_shower_snow => 'Light shower snow';

  @override
  String get weather_condition_shower_snow => 'Shower snow';

  @override
  String get weather_condition_heavy_shower_snow => 'Heavy shower snow';

  @override
  String get weather_condition_mist => 'Mist';

  @override
  String get weather_condition_smoke => 'Smoke';

  @override
  String get weather_condition_haze => 'Haze';

  @override
  String get weather_condition_fog => 'Fog';

  @override
  String get weather_condition_sand => 'Sand';

  @override
  String get weather_condition_dust => 'Dust';

  @override
  String get weather_condition_volcanic_ash => 'Volcanic ash';

  @override
  String get weather_condition_squalls => 'Squalls';

  @override
  String get weather_condition_tornado => 'Tornado';

  @override
  String get weather_condition_clear_sky => 'Clear sky';

  @override
  String get weather_condition_few_clouds => 'Few clouds';

  @override
  String get weather_condition_scattered_clouds => 'Scattered clouds';

  @override
  String get weather_condition_broken_clouds => 'Broken clouds';

  @override
  String get weather_condition_overcast_clouds => 'Overcast clouds';

  @override
  String get weather_condition_unknown => 'Unknown';

  @override
  String get discovery_searching_title => 'Looking for your gateway';

  @override
  String discovery_found_count(int count) {
    return '$count found so far';
  }

  @override
  String get discovery_select_title => 'Choose your gateway';

  @override
  String get discovery_not_found_title => 'No gateway found';

  @override
  String get discovery_not_found_description =>
      'Check that the gateway is on and on the same network as this panel.';

  @override
  String get discovery_error_title => 'The search did not finish';

  @override
  String get discovery_error_description =>
      'Check the panel\'s network connection, then try again.';

  @override
  String get discovery_connecting_title => 'Connecting';

  @override
  String get discovery_manual_entry_title => 'Enter the gateway address';

  @override
  String get discovery_manual_entry_hint => '192.168.1.100:3000';

  @override
  String get discovery_manual_entry_label => 'Gateway address';

  @override
  String get discovery_manual_entry_help =>
      'For example 192.168.1.100:3000 or gateway.local.';

  @override
  String get discovery_validation_empty => 'Please enter a gateway address';

  @override
  String get discovery_validation_invalid =>
      'Invalid address. Enter a valid IP address or hostname.';

  @override
  String get discovery_button_back => 'Back';

  @override
  String get discovery_button_connect => 'Connect';

  @override
  String get discovery_button_rescan => 'Search again';

  @override
  String get discovery_button_try_again => 'Try again';

  @override
  String get discovery_button_manual => 'Enter address';

  @override
  String get discovery_button_cancel => 'Cancel';

  @override
  String get room_selection_title => 'Which room is this panel in?';

  @override
  String get room_selection_button_confirm => 'Confirm';

  @override
  String get room_selection_saving => 'Saving';

  @override
  String get room_selection_error => 'The room was not saved. Try again.';

  @override
  String get room_selection_empty_title => 'No rooms yet';

  @override
  String get room_selection_empty_description =>
      'Create a room in the admin app, then check again.';

  @override
  String get action_success => 'Action completed successfully';

  @override
  String get space_lighting_controls_title => 'Lighting Controls';

  @override
  String get space_lighting_mode_off => 'Off';

  @override
  String get space_lighting_mode_work => 'Work';

  @override
  String get space_lighting_mode_relax => 'Relax';

  @override
  String get space_lighting_mode_night => 'Night';

  @override
  String get space_devices_title => 'Devices';

  @override
  String get space_devices_placeholder =>
      'Devices in this space will be displayed here';

  @override
  String get space_climate_controls_title => 'Climate';

  @override
  String get space_climate_current_label => 'Current';

  @override
  String get space_climate_target_label => 'Target';

  @override
  String get climate_role_auxiliary => 'Auxiliary';

  @override
  String get climate_tap_for_details => 'Tap for details';

  @override
  String get climate_role_ventilation => 'Ventilation';

  @override
  String get climate_role_humidity => 'Humidity Control';

  @override
  String get climate_role_other => 'Other Devices';

  @override
  String get space_suggestion_applied => 'Suggestion applied';

  @override
  String get space_suggestion_dismissed => 'Suggestion dismissed';

  @override
  String get space_undo_success => 'Action undone';

  @override
  String get space_undo_button => 'Undo';

  @override
  String get space_empty_state_title => 'Display Is Ready';

  @override
  String space_empty_state_description(String spaceName) {
    return 'To add devices and controls, set up \"$spaceName\" through the administration.';
  }

  @override
  String get space_sensors_only_title => 'Sensors Only';

  @override
  String get space_sensors_only_description =>
      'This space only has sensors — no controllable devices';

  @override
  String get house_overview_no_spaces_title => 'No Spaces Configured';

  @override
  String get house_overview_no_spaces_description =>
      'Create spaces through the administration to see them here';

  @override
  String get house_overview_no_space_page =>
      'No room page configured for this space';

  @override
  String get house_overview_tap_to_view => 'Tap to view';

  @override
  String get house_modes_home => 'Home';

  @override
  String get house_modes_home_description => 'Normal home operation';

  @override
  String get house_modes_away => 'Away';

  @override
  String get house_modes_away_description => 'Away from home';

  @override
  String get house_modes_night => 'Night';

  @override
  String get house_modes_night_description => 'Night time settings';

  @override
  String get house_modes_changed_success => 'House mode changed successfully';

  @override
  String get house_modes_changed_error => 'Failed to change house mode';

  @override
  String get house_modes_confirm_title => 'Confirm Mode Change';

  @override
  String get house_modes_confirm_away_description =>
      'Are you sure you want to set the house to Away mode? This may affect automation rules and security settings.';

  @override
  String get space_scenes_title => 'Quick Scenes';

  @override
  String get space_scene_triggered => 'Scene activated';

  @override
  String get space_scene_partial_success => 'Scene partially activated';

  @override
  String get space_scene_unconfirmed =>
      'Scene not confirmed. It may still be running, check before trying again.';

  @override
  String get window_covering_status_open => 'Open';

  @override
  String get window_covering_status_closed => 'Closed';

  @override
  String get window_covering_status_opening => 'Opening';

  @override
  String get window_covering_status_closing => 'Closing';

  @override
  String get window_covering_status_stopped => 'Stopped';

  @override
  String get window_covering_type_curtain => 'Curtain';

  @override
  String get window_covering_type_blind => 'Blind';

  @override
  String get window_covering_type_roller => 'Roller';

  @override
  String get window_covering_type_outdoor_blind => 'Outdoor Blind';

  @override
  String get window_covering_type_venetian_blind => 'Venetian Blind';

  @override
  String get window_covering_type_vertical_blind => 'Vertical Blind';

  @override
  String get window_covering_type_shutter => 'Shutter';

  @override
  String get window_covering_type_awning => 'Awning';

  @override
  String get window_covering_command_open => 'Open';

  @override
  String get window_covering_command_close => 'Close';

  @override
  String get window_covering_command_stop => 'Stop';

  @override
  String get window_covering_position_label => 'Position';

  @override
  String get window_covering_position_description => 'Current position';

  @override
  String get window_covering_tilt_label => 'Tilt';

  @override
  String get window_covering_tilt_description => 'Adjust slat angle';

  @override
  String get window_covering_obstruction_warning => 'Obstruction detected';

  @override
  String get window_covering_fault_warning => 'Fault detected';

  @override
  String get window_covering_preset_morning => 'Morning';

  @override
  String get window_covering_preset_day => 'Day';

  @override
  String get window_covering_preset_evening => 'Evening';

  @override
  String get window_covering_preset_night => 'Night';

  @override
  String get window_covering_preset_privacy => 'Privacy';

  @override
  String get window_covering_preset_away => 'Away';

  @override
  String get window_covering_presets_label => 'Presets';

  @override
  String get window_covering_channels_label => 'Blinds';

  @override
  String get window_covering_info_status => 'Status';

  @override
  String get window_covering_info_obstruction => 'Obstruction';

  @override
  String get window_covering_obstruction_detected => 'Detected';

  @override
  String get window_covering_obstruction_clear => 'Clear';

  @override
  String window_covering_position_open_percent(int position) {
    return '$position% Open';
  }

  @override
  String get battery_title => 'Battery';

  @override
  String get button_retry => 'Retry';

  @override
  String get button_sync_all => 'Sync All';

  @override
  String get system_view_room => 'Room';

  @override
  String get system_view_master => 'Home';

  @override
  String get deck_nav_more => 'More';

  @override
  String get deck_all_pages => 'All pages';

  @override
  String get deck_settings => 'Settings';

  @override
  String get deck_open_settings => 'Open settings';

  @override
  String get system_view_entry => 'Entry';

  @override
  String get domain_lights => 'Lights';

  @override
  String get domain_lights_other => 'Other Lights';

  @override
  String get domain_lights_empty_title => 'Lighting Not Configured';

  @override
  String get domain_lights_empty_description =>
      'Lighting roles have not been set up for this room. Configure roles in the administration to control your lights.';

  @override
  String domain_lights_count_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count lights on',
      one: '1 light on',
    );
    return '$_temp0';
  }

  @override
  String get domain_lights_all_off => 'all off';

  @override
  String get domain_lights_all_on => 'all on';

  @override
  String get domain_lights_button_all_off => 'All Off';

  @override
  String get domain_lights_button_all_on => 'All On';

  @override
  String get domain_lights_syncing => 'syncing';

  @override
  String get domain_lights_unsynced => 'unsynced';

  @override
  String get domain_lights_mixed => 'mixed';

  @override
  String get domain_climate => 'Climate';

  @override
  String get domain_climate_empty_title => 'Climate Not Configured';

  @override
  String get domain_climate_empty_description =>
      'No thermostats or climate actuators are set up for this room. Add climate devices in the administration.';

  @override
  String get domain_media => 'Media';

  @override
  String media_devices_summary(Object count) {
    return '$count devices';
  }

  @override
  String media_devices_summary_on(Object count, Object on) {
    return '$count devices • $on on';
  }

  @override
  String get media_modes_title => 'Modes';

  @override
  String get media_action_power_on => 'Power on';

  @override
  String get media_action_power_off => 'Power off';

  @override
  String get media_action_mute => 'Mute';

  @override
  String get media_action_unmute => 'Unmute';

  @override
  String get media_mode_background => 'Background';

  @override
  String get media_mode_focused => 'Focused';

  @override
  String get media_mode_party => 'Party';

  @override
  String get media_roles_title => 'Roles';

  @override
  String media_role_summary(Object on, Object total) {
    return '$on of $total on';
  }

  @override
  String get media_roles_unassigned => 'Unassigned devices';

  @override
  String get media_role_primary => 'Primary';

  @override
  String get media_role_secondary => 'Secondary';

  @override
  String get media_role_background => 'Background';

  @override
  String get media_role_gaming => 'Gaming';

  @override
  String get media_role_hidden => 'Hidden';

  @override
  String get media_capability_power => 'Power';

  @override
  String get media_capability_volume => 'Volume';

  @override
  String get media_capability_mute => 'Mute';

  @override
  String get media_capability_none => 'No capabilities';

  @override
  String get media_no_endpoints_title => 'No media devices in this room';

  @override
  String get media_no_endpoints_description =>
      'Add a TV or a speaker to this room in the admin app.';

  @override
  String get media_ws_offline_title => 'Media needs a live connection';

  @override
  String get media_ws_offline_description =>
      'The panel is reconnecting to the gateway. Playback on your devices is not affected.';

  @override
  String get domain_sensors => 'Sensors';

  @override
  String get domain_energy => 'Energy';

  @override
  String get energy_consumption => 'Consumption';

  @override
  String get energy_production => 'Production';

  @override
  String get energy_net => 'Net';

  @override
  String get energy_range_today => 'Today';

  @override
  String get energy_range_week => 'Week';

  @override
  String get energy_range_month => 'Month';

  @override
  String get energy_top_consumers => 'Top consumers';

  @override
  String get energy_chart_title => 'Usage over time';

  @override
  String get energy_summary_title => 'Summary';

  @override
  String get energy_unit_kwh => 'kWh';

  @override
  String get energy_empty_title => 'No Energy Data';

  @override
  String get energy_empty_description =>
      'No energy monitoring devices found in this space';

  @override
  String get energy_load_failed => 'Failed to load energy data';

  @override
  String get energy_consumed_today => 'Total energy consumed today';

  @override
  String get energy_consumed_week => 'Total energy consumed this week';

  @override
  String get energy_consumed_month => 'Total energy consumed this month';

  @override
  String get energy_comparison_vs_yesterday => 'vs yesterday';

  @override
  String get energy_comparison_vs_last_week => 'vs last week';

  @override
  String get energy_comparison_vs_last_month => 'vs last month';

  @override
  String energy_comparison_same(String period) {
    return 'Same as $period';
  }

  @override
  String get energy_period_yesterday => 'yesterday';

  @override
  String get energy_period_last_week => 'last week';

  @override
  String get energy_period_last_month => 'last month';

  @override
  String energy_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices',
      one: '1 device',
    );
    return '$_temp0';
  }

  @override
  String get device_category_lighting => 'Lights';

  @override
  String get device_category_climate => 'Climate';

  @override
  String get device_category_sensors => 'Sensors';

  @override
  String get device_category_media => 'Media';

  @override
  String get master_rooms => 'Rooms';

  @override
  String get master_scenes => 'Scenes';

  @override
  String get entry_mode_activated => 'Mode activated';

  @override
  String get entry_house_modes => 'House modes';

  @override
  String get entry_mode_home => 'Home';

  @override
  String get entry_mode_away => 'Away';

  @override
  String get entry_mode_night => 'Night';

  @override
  String get entry_mode_movie => 'Movie';

  @override
  String get entry_security => 'Security';

  @override
  String get entry_no_security_devices => 'No security devices configured';

  @override
  String get entry_locks => 'Locks';

  @override
  String get entry_cameras => 'Cameras';

  @override
  String get air_quality_level_excellent => 'Excellent';

  @override
  String get air_quality_level_good => 'Good';

  @override
  String get air_quality_level_fair => 'Fair';

  @override
  String get air_quality_level_inferior => 'Inferior';

  @override
  String get air_quality_level_poor => 'Poor';

  @override
  String get air_quality_level_unknown => 'Unknown';

  @override
  String get aqi_label_good => 'Good';

  @override
  String get aqi_label_moderate => 'Moderate';

  @override
  String get aqi_label_unhealthy_sensitive => 'Unhealthy (Sensitive)';

  @override
  String get aqi_label_unhealthy => 'Unhealthy';

  @override
  String get aqi_label_very_unhealthy => 'Very Unhealthy';

  @override
  String get aqi_label_hazardous => 'Hazardous';

  @override
  String get particulate_label_pm1 => 'PM1';

  @override
  String get particulate_label_pm25 => 'PM2.5';

  @override
  String get particulate_label_pm10 => 'PM10';

  @override
  String get sensor_enum_voc_level_low => 'Low';

  @override
  String get sensor_enum_voc_level_low_long => 'Low VOC';

  @override
  String get sensor_enum_voc_level_medium => 'Med';

  @override
  String get sensor_enum_voc_level_medium_long => 'Medium VOC';

  @override
  String get sensor_enum_voc_level_high => 'High';

  @override
  String get sensor_enum_voc_level_high_long => 'High VOC';

  @override
  String get fan_mode_auto => 'Auto';

  @override
  String get fan_mode_manual => 'Manual';

  @override
  String get fan_mode_eco => 'Eco';

  @override
  String get fan_mode_sleep => 'Sleep';

  @override
  String get fan_mode_natural => 'Natural';

  @override
  String get fan_mode_turbo => 'Turbo';

  @override
  String get fan_speed_off => 'Off';

  @override
  String get fan_speed_low => 'Low';

  @override
  String get fan_speed_medium => 'Med';

  @override
  String get fan_speed_high => 'High';

  @override
  String get fan_speed_turbo => 'Turbo';

  @override
  String get fan_speed_auto => 'Auto';

  @override
  String get fan_timer_off => 'Off';

  @override
  String get fan_timer_30m => '30m';

  @override
  String get fan_timer_1h => '1h';

  @override
  String get fan_timer_2h => '2h';

  @override
  String get fan_timer_4h => '4h';

  @override
  String get fan_timer_8h => '8h';

  @override
  String get fan_timer_12h => '12h';

  @override
  String get fan_direction_clockwise => 'Clockwise';

  @override
  String get fan_direction_counter_clockwise => 'Counter-Clockwise';

  @override
  String get filter_status_good => 'Good';

  @override
  String get filter_status_replace_soon => 'Due Soon';

  @override
  String get filter_status_replace_now => 'Replace';

  @override
  String get filter_status_unknown => 'Unknown';

  @override
  String get dehumidifier_mode_auto => 'Auto';

  @override
  String get dehumidifier_mode_manual => 'Manual';

  @override
  String get dehumidifier_mode_continuous => 'Continuous';

  @override
  String get dehumidifier_mode_laundry => 'Laundry';

  @override
  String get dehumidifier_mode_quiet => 'Quiet';

  @override
  String get dehumidifier_status_idle => 'Idle';

  @override
  String get dehumidifier_status_dehumidifying => 'Dehumidifying';

  @override
  String get dehumidifier_status_defrosting => 'Defrosting';

  @override
  String get dehumidifier_defrost => 'Defrost';

  @override
  String get dehumidifier_defrost_active => 'Defrosting';

  @override
  String get humidifier_mode_auto => 'Auto';

  @override
  String get humidifier_mode_manual => 'Manual';

  @override
  String get humidifier_mode_sleep => 'Sleep';

  @override
  String get humidifier_mode_baby => 'Baby';

  @override
  String get humidifier_status_humidifying => 'Humidifying';

  @override
  String get humidifier_mist_level => 'Mist Level';

  @override
  String get humidifier_mist_level_off => 'Off';

  @override
  String get humidifier_mist_level_low => 'Low';

  @override
  String get humidifier_mist_level_medium => 'Medium';

  @override
  String get humidifier_mist_level_high => 'High';

  @override
  String get humidifier_water_tank => 'Water Tank';

  @override
  String get humidifier_warm_mist => 'Warm Mist';

  @override
  String get device_current_humidity => 'Current';

  @override
  String get device_current_temperature => 'Temperature';

  @override
  String get device_fan_speed => 'Fan Speed';

  @override
  String get device_fan_mode => 'Fan Mode';

  @override
  String get device_fan_timer => 'Fan Timer';

  @override
  String get device_fan_lock => 'Fan Lock';

  @override
  String get device_timer => 'Timer';

  @override
  String get device_timer_other => 'Other time';

  @override
  String get device_child_lock => 'Child Lock';

  @override
  String get device_oscillation => 'Oscillation';

  @override
  String get device_direction => 'Direction';

  @override
  String get device_natural_breeze => 'Natural Breeze';

  @override
  String get air_quality_healthy => 'Healthy';

  @override
  String get air_quality_unhealthy => 'Unhealthy';

  @override
  String get gas_detected => 'Detected';

  @override
  String get gas_clear => 'Clear';

  @override
  String get gas_level_low => 'Low';

  @override
  String get gas_level_medium => 'Medium';

  @override
  String get gas_level_high => 'High';

  @override
  String get device_humidity => 'Humidity';

  @override
  String get device_air_quality_index => 'Air Quality Index';

  @override
  String get device_temperature => 'Temp';

  @override
  String get device_sensors => 'Sensors';

  @override
  String get device_controls => 'Controls';

  @override
  String duration_format_hours_minutes(int hours, int minutes) {
    return '${hours}h ${minutes}m';
  }

  @override
  String duration_format_hours(int hours) {
    return '${hours}h';
  }

  @override
  String duration_format_minutes(int minutes) {
    return '${minutes}m';
  }

  @override
  String get media_playing => 'Playing';

  @override
  String get media_idle => 'Idle';

  @override
  String get media_standby => 'Standby';

  @override
  String get media_volume => 'Volume';

  @override
  String get media_source => 'Source';

  @override
  String get media_queue => 'Queue';

  @override
  String get media_up_next => 'Up Next';

  @override
  String get media_other_devices => 'Other Devices';

  @override
  String get device_status_standby => 'Standby';

  @override
  String get device_status_active => 'Active';

  @override
  String get device_status_inactive => 'Inactive';

  @override
  String get climate_devices_section => 'Climate Devices';

  @override
  String get climate_more_sensors => 'More sensors';

  @override
  String get domain_shading => 'Shading';

  @override
  String get domain_shading_empty_title => 'Shading Not Configured';

  @override
  String get domain_shading_empty_description =>
      'Window covering roles have not been set up for this room. Configure roles in the administration to control your shades.';

  @override
  String get shading_modes_title => 'Modes';

  @override
  String get shading_devices_title => 'Devices';

  @override
  String shading_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices',
      one: '1 device',
    );
    return '$_temp0';
  }

  @override
  String get shading_action_open => 'Open';

  @override
  String get shading_action_close => 'Close';

  @override
  String get shading_action_stop => 'Stop';

  @override
  String get shading_state_open => 'Open';

  @override
  String get shading_state_closed => 'Closed';

  @override
  String shading_state_partial(int position) {
    return '$position% open';
  }

  @override
  String get shading_position => 'Position';

  @override
  String get shading_tap_for_controls => 'Tap for controls';

  @override
  String get shading_hide_controls => 'Hide controls';

  @override
  String get covers_mode_open => 'Open';

  @override
  String get covers_mode_closed => 'Closed';

  @override
  String get covers_mode_privacy => 'Privacy';

  @override
  String get covers_mode_daylight => 'Daylight';

  @override
  String get domain_mode_custom => 'Custom';

  @override
  String get covers_role_primary => 'Primary';

  @override
  String get covers_role_blackout => 'Blackout';

  @override
  String get covers_role_sheer => 'Sheer';

  @override
  String get covers_role_outdoor => 'Outdoor';

  @override
  String get covers_role_hidden => 'Hidden';

  @override
  String get cover_type_curtain => 'Curtain';

  @override
  String get cover_type_blind => 'Blind';

  @override
  String get cover_type_roller => 'Roller';

  @override
  String get cover_type_outdoor_blind => 'Outdoor Blind';

  @override
  String get cover_type_cover => 'Cover';

  @override
  String get light_preset_candle => 'Candle';

  @override
  String get light_preset_warm => 'Warm';

  @override
  String get light_preset_daylight => 'Daylight';

  @override
  String get light_preset_cool => 'Cool';

  @override
  String get light_preset_warm_white => 'Warm White';

  @override
  String get light_preset_neutral => 'Neutral';

  @override
  String get light_preset_cool_white => 'Cool White';

  @override
  String get light_color_red => 'Red';

  @override
  String get light_color_orange => 'Orange';

  @override
  String get light_color_yellow => 'Yellow';

  @override
  String get light_color_green => 'Green';

  @override
  String get light_color_cyan => 'Cyan';

  @override
  String get light_color_blue => 'Blue';

  @override
  String get light_color_purple => 'Purple';

  @override
  String get light_color_pink => 'Pink';

  @override
  String get light_color_violet => 'Violet';

  @override
  String get light_color_white => 'White';

  @override
  String get light_cap_brightness => 'Bright';

  @override
  String get light_cap_color_temp => 'Temp';

  @override
  String get light_cap_hue => 'Hue';

  @override
  String get light_cap_saturation => 'Sat';

  @override
  String get light_cap_white => 'White';

  @override
  String light_header_mode_count(String mode, int count) {
    return '$mode • $count on';
  }

  @override
  String light_header_count_of_total(int count, int total) {
    return '$count of $total on';
  }

  @override
  String get popup_label_mode => 'Mode';

  @override
  String get connection_recovery_connected => 'Connected';

  @override
  String get sensor_enum_illuminance_bright => 'Bright';

  @override
  String get sensor_enum_illuminance_bright_long => 'Bright';

  @override
  String get sensor_enum_illuminance_moderate => 'Moderate';

  @override
  String get sensor_enum_illuminance_moderate_long => 'Moderate';

  @override
  String get sensor_enum_illuminance_dusky => 'Dusky';

  @override
  String get sensor_enum_illuminance_dusky_long => 'Dusky';

  @override
  String get sensor_enum_illuminance_dark => 'Dark';

  @override
  String get sensor_enum_illuminance_dark_long => 'Dark';

  @override
  String get sensor_enum_gas_status_normal => 'OK';

  @override
  String get sensor_enum_gas_status_normal_long => 'Normal';

  @override
  String get sensor_enum_gas_status_warning => 'Warn';

  @override
  String get sensor_enum_gas_status_warning_long => 'Warning';

  @override
  String get sensor_enum_gas_status_alarm => 'Alarm';

  @override
  String get sensor_enum_gas_status_alarm_long => 'Gas Alarm';

  @override
  String get sensor_enum_leak_level_low => 'Low';

  @override
  String get sensor_enum_leak_level_low_long => 'Low Leak';

  @override
  String get sensor_enum_leak_level_medium => 'Med';

  @override
  String get sensor_enum_leak_level_medium_long => 'Medium Leak';

  @override
  String get sensor_enum_leak_level_high => 'High';

  @override
  String get sensor_enum_leak_level_high_long => 'Severe Leak';

  @override
  String get sensor_enum_battery_level_critical => 'Crit';

  @override
  String get sensor_enum_battery_level_critical_long => 'Critical';

  @override
  String get sensor_enum_battery_level_low => 'Low';

  @override
  String get sensor_enum_battery_level_low_long => 'Low';

  @override
  String get sensor_enum_battery_level_medium => 'Med';

  @override
  String get sensor_enum_battery_level_medium_long => 'Medium';

  @override
  String get sensor_enum_battery_level_high => 'High';

  @override
  String get sensor_enum_battery_level_high_long => 'High';

  @override
  String get sensor_enum_battery_level_full => 'Full';

  @override
  String get sensor_enum_battery_level_full_long => 'Full';

  @override
  String get sensor_enum_battery_status_ok => 'OK';

  @override
  String get sensor_enum_battery_status_ok_long => 'Battery OK';

  @override
  String get sensor_enum_battery_status_low => 'Low';

  @override
  String get sensor_enum_battery_status_low_long => 'Low Battery';

  @override
  String get sensor_enum_battery_status_charging => 'Chrg';

  @override
  String get sensor_enum_battery_status_charging_long => 'Charging';

  @override
  String get sensor_enum_alarm_alarm_idle => 'Idle';

  @override
  String get sensor_enum_alarm_alarm_idle_long => 'Alarm Idle';

  @override
  String get sensor_enum_alarm_alarm_pending => 'Pend';

  @override
  String get sensor_enum_alarm_alarm_pending_long => 'Alarm Pending';

  @override
  String get sensor_enum_alarm_alarm_triggered => 'Trig';

  @override
  String get sensor_enum_alarm_alarm_triggered_long => 'Alarm Triggered';

  @override
  String get sensor_enum_alarm_alarm_silenced => 'Muted';

  @override
  String get sensor_enum_alarm_alarm_silenced_long => 'Alarm Silenced';

  @override
  String get sensor_enum_alarm_disarmed => 'Off';

  @override
  String get sensor_enum_alarm_disarmed_long => 'Disarmed';

  @override
  String get sensor_enum_alarm_armed_home => 'Home';

  @override
  String get sensor_enum_alarm_armed_home_long => 'Armed Home';

  @override
  String get sensor_enum_alarm_armed_away => 'Away';

  @override
  String get sensor_enum_alarm_armed_away_long => 'Armed Away';

  @override
  String get sensor_enum_alarm_armed_night => 'Night';

  @override
  String get sensor_enum_alarm_armed_night_long => 'Armed Night';

  @override
  String get sensor_enum_filter_good => 'Good';

  @override
  String get sensor_enum_filter_good_long => 'Filter Good';

  @override
  String get sensor_enum_filter_replace_soon => 'Soon';

  @override
  String get sensor_enum_filter_replace_soon_long => 'Replace Soon';

  @override
  String get sensor_enum_filter_replace_now => 'Now!';

  @override
  String get sensor_enum_filter_replace_now_long => 'Replace Now';

  @override
  String get sensor_enum_door_opened => 'Open';

  @override
  String get sensor_enum_door_opened_long => 'Door Opened';

  @override
  String get sensor_enum_door_closed => 'Closed';

  @override
  String get sensor_enum_door_closed_long => 'Door Closed';

  @override
  String get sensor_enum_door_opening => 'Opening';

  @override
  String get sensor_enum_door_opening_long => 'Door Opening';

  @override
  String get sensor_enum_door_closing => 'Closing';

  @override
  String get sensor_enum_door_closing_long => 'Door Closing';

  @override
  String get sensor_enum_door_stopped => 'Stopped';

  @override
  String get sensor_enum_door_stopped_long => 'Door Stopped';

  @override
  String get sensor_enum_lock_locked => 'Locked';

  @override
  String get sensor_enum_lock_locked_long => 'Lock Locked';

  @override
  String get sensor_enum_lock_unlocked => 'Open';

  @override
  String get sensor_enum_lock_unlocked_long => 'Lock Unlocked';

  @override
  String get sensor_enum_camera_available => 'On';

  @override
  String get sensor_enum_camera_available_long => 'Camera Available';

  @override
  String get sensor_enum_camera_in_use => 'In Use';

  @override
  String get sensor_enum_camera_in_use_long => 'Camera In Use';

  @override
  String get sensor_enum_camera_unavailable => 'N/A';

  @override
  String get sensor_enum_camera_unavailable_long => 'Camera Unavailable';

  @override
  String get sensor_enum_camera_offline => 'Off';

  @override
  String get sensor_enum_camera_offline_long => 'Camera Offline';

  @override
  String get sensor_enum_camera_initializing => 'Init';

  @override
  String get sensor_enum_camera_initializing_long => 'Camera Initializing';

  @override
  String get sensor_enum_camera_error => 'Err';

  @override
  String get sensor_enum_camera_error_long => 'Camera Error';

  @override
  String get sensor_enum_device_info_connected => 'On';

  @override
  String get sensor_enum_device_info_connected_long => 'Connected';

  @override
  String get sensor_enum_device_info_disconnected => 'Off';

  @override
  String get sensor_enum_device_info_disconnected_long => 'Disconnected';

  @override
  String get sensor_enum_device_info_init => 'Init';

  @override
  String get sensor_enum_device_info_init_long => 'Initializing';

  @override
  String get sensor_enum_device_info_ready => 'Ready';

  @override
  String get sensor_enum_device_info_ready_long => 'Ready';

  @override
  String get sensor_enum_device_info_running => 'Run';

  @override
  String get sensor_enum_device_info_running_long => 'Running';

  @override
  String get sensor_enum_device_info_sleeping => 'Sleep';

  @override
  String get sensor_enum_device_info_sleeping_long => 'Sleeping';

  @override
  String get sensor_enum_device_info_stopped => 'Stop';

  @override
  String get sensor_enum_device_info_stopped_long => 'Stopped';

  @override
  String get sensor_enum_device_info_lost => 'Lost';

  @override
  String get sensor_enum_device_info_lost_long => 'Connection Lost';

  @override
  String get sensor_enum_device_info_alert => 'Alert';

  @override
  String get sensor_enum_device_info_alert_long => 'Alert';

  @override
  String get sensor_enum_device_info_unknown => 'N/A';

  @override
  String get sensor_enum_device_info_unknown_long => 'Unknown';

  @override
  String get sensor_freshness_live => 'Live';

  @override
  String get sensor_freshness_stale => 'Stale';

  @override
  String get sensor_freshness_offline => 'Offline';

  @override
  String get media_input_hdmi1 => 'HDMI 1';

  @override
  String get media_input_hdmi2 => 'HDMI 2';

  @override
  String get media_input_hdmi3 => 'HDMI 3';

  @override
  String get media_input_hdmi4 => 'HDMI 4';

  @override
  String get media_input_hdmi5 => 'HDMI 5';

  @override
  String get media_input_hdmi6 => 'HDMI 6';

  @override
  String get media_input_arc => 'ARC';

  @override
  String get media_input_earc => 'eARC';

  @override
  String get media_input_tv => 'TV';

  @override
  String get media_input_cable => 'Cable';

  @override
  String get media_input_satellite => 'Satellite';

  @override
  String get media_input_antenna => 'Antenna';

  @override
  String get media_input_av1 => 'AV 1';

  @override
  String get media_input_av2 => 'AV 2';

  @override
  String get media_input_component => 'Component';

  @override
  String get media_input_vga => 'VGA';

  @override
  String get media_input_dvi => 'DVI';

  @override
  String get media_input_usb => 'USB';

  @override
  String get media_input_bluetooth => 'Bluetooth';

  @override
  String get media_input_wifi => 'Wi-Fi';

  @override
  String get media_input_airplay => 'AirPlay';

  @override
  String get media_input_cast => 'Chromecast';

  @override
  String get media_input_dlna => 'DLNA';

  @override
  String get media_input_miracast => 'Miracast';

  @override
  String get media_input_app_netflix => 'Netflix';

  @override
  String get media_input_app_youtube => 'YouTube';

  @override
  String get media_input_app_spotify => 'Spotify';

  @override
  String get media_input_app_prime_video => 'Prime Video';

  @override
  String get media_input_app_disney_plus => 'Disney+';

  @override
  String get media_input_app_hbo_max => 'HBO Max';

  @override
  String get media_input_app_apple_tv => 'Apple TV';

  @override
  String get media_input_app_plex => 'Plex';

  @override
  String get media_input_app_kodi => 'Kodi';

  @override
  String get media_input_other => 'Other';

  @override
  String get media_off_subtitle => 'Nothing is playing. Pick an activity.';

  @override
  String get media_not_configured_title => 'Media is not set up';

  @override
  String get media_not_configured_description =>
      'Choose which devices each activity uses in the admin app.';

  @override
  String media_starting_activity(String activityName) {
    return 'Starting $activityName';
  }

  @override
  String media_activity_failed(String activityName) {
    return '$activityName started with a problem';
  }

  @override
  String get media_activity_retry => 'Retry';

  @override
  String get media_warning_steps_had_issues => 'Some steps had issues';

  @override
  String get media_remote => 'Remote';

  @override
  String get media_remote_control => 'Remote Control';

  @override
  String media_volume_percent(int volume) {
    return '$volume%';
  }

  @override
  String get media_activity_watch => 'Watch';

  @override
  String get media_activity_listen => 'Listen';

  @override
  String get media_activity_gaming => 'Gaming';

  @override
  String get media_activity_background => 'Background';

  @override
  String get media_activity_off => 'Off';

  @override
  String get media_status_stopping => 'Turning off';

  @override
  String get media_remote_up => 'Up';

  @override
  String get media_remote_down => 'Down';

  @override
  String get media_remote_left => 'Left';

  @override
  String get media_remote_right => 'Right';

  @override
  String get media_remote_ok => 'OK';

  @override
  String get media_remote_back => 'Back';

  @override
  String get media_remote_exit => 'Exit';

  @override
  String get media_remote_info => 'Info';

  @override
  String get media_remote_rewind => 'Rewind';

  @override
  String get media_remote_fast_forward => 'Forward';

  @override
  String get media_remote_play => 'Play';

  @override
  String get media_remote_pause => 'Pause';

  @override
  String get media_remote_next => 'Next';

  @override
  String get media_remote_prev => 'Previous';

  @override
  String get media_detail_connection_lost => 'Connection lost';

  @override
  String get media_detail_connection_lost_description =>
      'Media controls require a live WebSocket connection.';

  @override
  String get media_detail_go_back => 'Go back';

  @override
  String get media_detail_section_display => 'Display';

  @override
  String get media_detail_section_audio => 'Audio';

  @override
  String get media_detail_section_source => 'Source';

  @override
  String get media_detail_section_remote => 'Remote';

  @override
  String get media_detail_input => 'Input';

  @override
  String get media_detail_select => 'Select';

  @override
  String get media_detail_now_playing => 'Now Playing';

  @override
  String get media_detail_no_track_info => 'No track information available';

  @override
  String get media_detail_home => 'Home';

  @override
  String get media_detail_menu => 'Menu';

  @override
  String get media_playback => 'Playback';

  @override
  String get filter_all => 'All';

  @override
  String get sensor_state_detected => 'Detected';

  @override
  String get sensor_state_not_detected => 'Not Detected';

  @override
  String get sensor_state_clear => 'Clear';

  @override
  String get sensor_state_open => 'Open';

  @override
  String get sensor_state_closed => 'Closed';

  @override
  String get sensor_state_active => 'Active';

  @override
  String get sensor_state_inactive => 'Inactive';

  @override
  String get sensor_state_occupied => 'Occupied';

  @override
  String get sensor_state_unoccupied => 'Unoccupied';

  @override
  String get sensor_state_smoke_detected => 'Smoke detected';

  @override
  String get sensor_state_gas_detected => 'Gas detected';

  @override
  String get sensor_state_leak_detected => 'Leak detected';

  @override
  String get sensor_state_co_detected => 'CO detected';

  @override
  String get sensor_label_temperature => 'Temperature';

  @override
  String get sensor_label_humidity => 'Humidity';

  @override
  String get sensor_label_pressure => 'Pressure';

  @override
  String get sensor_label_illuminance => 'Illuminance';

  @override
  String get sensor_label_carbon_dioxide => 'Carbon Dioxide';

  @override
  String get sensor_label_carbon_monoxide => 'Carbon Monoxide';

  @override
  String get sensor_label_ozone => 'Ozone';

  @override
  String get sensor_label_nitrogen_dioxide => 'Nitrogen Dioxide';

  @override
  String get sensor_label_sulphur_dioxide => 'Sulphur Dioxide';

  @override
  String get sensor_label_voc => 'VOC';

  @override
  String get sensor_label_particulate_matter => 'Particulate Matter';

  @override
  String get sensor_label_motion => 'Motion';

  @override
  String get sensor_label_object_detection => 'Object detection';

  @override
  String get sensor_label_sound_detection => 'Sound detection';

  @override
  String get sensor_label_occupancy => 'Occupancy';

  @override
  String get sensor_label_contact => 'Contact';

  @override
  String get sensor_label_leak => 'Leak';

  @override
  String get sensor_label_smoke => 'Smoke';

  @override
  String get sensor_label_battery => 'Battery';

  @override
  String get sensor_label_alarm => 'Alarm';

  @override
  String get sensor_label_door => 'Door';

  @override
  String get sensor_label_lock => 'Lock';

  @override
  String get sensor_label_camera => 'Camera';

  @override
  String get sensor_label_filter => 'Filter';

  @override
  String get sensor_label_device_info => 'Device Info';

  @override
  String get sensor_label_gas => 'Gas';

  @override
  String get sensor_label_electrical_energy => 'Energy';

  @override
  String get sensor_label_electrical_generation => 'Generation';

  @override
  String get sensor_label_electrical_power => 'Power';

  @override
  String get sensor_alert_high_level => 'High Level';

  @override
  String get sensor_alert_low_battery => 'Low Battery';

  @override
  String get sensor_alert_charging => 'Charging';

  @override
  String get sensor_category_temperature => 'Temperature';

  @override
  String get sensor_category_humidity => 'Humidity';

  @override
  String get sensor_category_air_quality => 'Air Quality';

  @override
  String get sensor_category_motion => 'Motion';

  @override
  String get sensor_category_safety => 'Safety';

  @override
  String get sensor_category_light => 'Light';

  @override
  String get sensor_category_energy => 'Energy';

  @override
  String get sensor_ui_event_log => 'Event Log';

  @override
  String get sensor_ui_current => 'Current';

  @override
  String get sensor_ui_min => 'Min';

  @override
  String get sensor_ui_max => 'Max';

  @override
  String get sensor_ui_avg => 'Avg';

  @override
  String get sensor_ui_online => 'Online';

  @override
  String get sensor_ui_offline => 'Offline';

  @override
  String get sensor_ui_period_1h => '1H';

  @override
  String get sensor_ui_period_24h => '24H';

  @override
  String get sensor_ui_period_7d => '7D';

  @override
  String get sensor_ui_period_30d => '30D';

  @override
  String get sensor_empty_no_data => 'No data available';

  @override
  String get sensor_status_loading => 'Loading data...';

  @override
  String get sensor_status_failed => 'Failed to load data';

  @override
  String get sensor_status_retry => 'Retry';

  @override
  String get sensors_domain_empty_title => 'Sensors Not Configured';

  @override
  String get sensors_domain_empty_description =>
      'Sensor roles have not been set up for this room. Configure sensor assignments in the administration.';

  @override
  String get sensors_domain_all_sensors => 'All sensors';

  @override
  String get domain_security => 'Security';

  @override
  String get security_tab_entry_points => 'Entry points';

  @override
  String get security_tab_alerts => 'Alerts';

  @override
  String get security_tab_events => 'Events';

  @override
  String get security_events_load_failed => 'Failed to load events';

  @override
  String get security_alert_type_intrusion => 'Intrusion detected';

  @override
  String get security_alert_type_entry_open => 'Entry open';

  @override
  String get security_alert_type_smoke => 'Smoke detected';

  @override
  String get security_alert_type_co => 'CO detected';

  @override
  String get security_alert_type_water_leak => 'Water leak';

  @override
  String get security_alert_type_gas => 'Gas detected';

  @override
  String get security_alert_type_tamper => 'Tamper detected';

  @override
  String get security_alert_type_fault => 'System fault';

  @override
  String get security_alert_type_device_offline => 'Device offline';

  @override
  String get security_alert_type_unknown => 'Unknown';

  @override
  String get security_event_alert_raised => 'Alert Raised';

  @override
  String get security_event_alert_resolved => 'Alert Resolved';

  @override
  String get security_event_alert_acknowledged => 'Alert Acknowledged';

  @override
  String get security_event_alarm_state_changed => 'Alarm State Changed';

  @override
  String get security_event_arming_mode_changed => 'Arming Mode Changed';

  @override
  String security_event_title_alert_raised(String alertType) {
    return 'Alert raised: $alertType';
  }

  @override
  String security_event_title_alert_resolved(String alertType) {
    return 'Alert resolved: $alertType';
  }

  @override
  String security_event_title_alert_acknowledged(String alertType) {
    return 'Alert acknowledged: $alertType';
  }

  @override
  String security_event_title_alarm_state_changed(String from, String to) {
    return 'Alarm state changed: $from → $to';
  }

  @override
  String security_event_title_arming_mode_changed(String from, String to) {
    return 'Arming mode changed: $from → $to';
  }

  @override
  String security_state_transition(String from, String to) {
    return '$from → $to';
  }

  @override
  String get security_overlay_alarm_triggered => 'Alarm triggered';

  @override
  String get security_overlay_default_title => 'Security alert';

  @override
  String get security_overlay_acknowledge => 'Acknowledge';

  @override
  String get security_overlay_open_security => 'Open security';

  @override
  String get room_overview_no_room => 'No room assigned to this display';

  @override
  String get room_overview_display_not_configured => 'Display not configured';

  @override
  String get room_overview_load_failed => 'Failed to load room data';

  @override
  String room_overview_lights_active(int lightsOn, int totalLights) {
    return '$lightsOn of $totalLights active';
  }

  @override
  String room_overview_light_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count lights',
      one: '1 light',
    );
    return '$_temp0';
  }

  @override
  String room_overview_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices',
      one: '1 device',
    );
    return '$_temp0';
  }

  @override
  String room_overview_reading_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count readings',
      one: '1 reading',
    );
    return '$_temp0';
  }

  @override
  String get room_overview_action_failed => 'Action failed';

  @override
  String get suggested_action_turn_off_lights => 'Turn off lights';

  @override
  String get suggested_action_movie_mode => 'Movie mode';

  @override
  String get suggested_action_night_mode => 'Night mode';

  @override
  String get shading_fully_closed => 'Fully closed';

  @override
  String get shading_fully_open => 'Fully open';

  @override
  String get sensor_label_light => 'Light';

  @override
  String get settings_save_failed => 'Save settings failed.';

  @override
  String get app_error_failed_to_start => 'The panel could not start';

  @override
  String get app_error_unexpected =>
      'Restarting usually fixes this. If it keeps happening, check the gateway.';

  @override
  String get app_error_restart_button => 'Restart';

  @override
  String get app_error_permit_join_hint =>
      'Ask the administrator to turn on \"Permit join\" in the admin app, then restart the panel.';

  @override
  String get app_error_connection_failed_stored =>
      'Could not connect to the stored backend server.';

  @override
  String app_error_connection_failed_backend(String name, String address) {
    return 'Could not connect to $name at $address';
  }

  @override
  String get app_error_snapshot_unsupported =>
      'Update the gateway to load this display.';

  @override
  String get app_error_initialization_failed =>
      'Failed to initialize connection to backend.';

  @override
  String app_error_connection_failed_url(String url) {
    return 'Could not connect to $url';
  }

  @override
  String get deck_empty_title => 'No pages configured';

  @override
  String get deck_empty_description =>
      'Please configure your dashboard in the administration.';

  @override
  String get alert_banner_view_button => 'View';

  @override
  String get sensor_chart_label_now => 'Now';

  @override
  String get room_name_fallback => 'Room';

  @override
  String get weather_tile_not_configured => 'Not configured';

  @override
  String entry_cameras_status_active(int count) {
    return '$count active';
  }

  @override
  String get buddy_dismiss => 'Dismiss';

  @override
  String get buddy_apply => 'Apply';

  @override
  String get buddy_got_it => 'Got it';

  @override
  String get buddy_empty_state_message =>
      'Buddy can tell you what is on and change it for you.';

  @override
  String get buddy_init_failed_message => 'Buddy could not start.';

  @override
  String get buddy_provider_not_configured_description =>
      'The assistant is not set up yet. Choose a provider in the admin app.';

  @override
  String get buddy_thinking => 'Thinking';

  @override
  String get buddy_hint_default => 'Ask Buddy';

  @override
  String get buddy_error_load_conversations => 'Failed to load conversations';

  @override
  String get buddy_error_create_conversation => 'Failed to create conversation';

  @override
  String get buddy_error_load_messages => 'Failed to load messages';

  @override
  String get buddy_error_send_message => 'Failed to send message';

  @override
  String get buddy_error_provider_not_configured =>
      'AI provider not configured';

  @override
  String get buddy_error_request_timeout =>
      'Request timed out. Please try again.';

  @override
  String get buddy_error_connection_error =>
      'Connection error. Please check your network.';

  @override
  String get buddy_error_already_answered =>
      'Buddy already answered this message. Send it again to run it once more.';

  @override
  String get buddy_error_actions_may_have_run =>
      'Some actions may already have run. Check the state before sending again.';

  @override
  String get buddy_error_generic => 'Something went wrong. Please try again.';

  @override
  String get buddy_recording_too_short =>
      'Recording too short. Hold longer to record.';

  @override
  String get buddy_recording_permission_error =>
      'Could not start recording. Check microphone permissions.';

  @override
  String get buddy_voice_listening => 'Listening';

  @override
  String buddy_voice_recording_progress(String time) {
    return 'Recording $time';
  }

  @override
  String get buddy_voice_processing => 'Processing';

  @override
  String get buddy_voice_transcribing => 'Transcribing audio...';

  @override
  String get buddy_state_ready => 'Ready';

  @override
  String get buddy_state_thinking => 'Thinking';

  @override
  String get buddy_state_loading => 'Loading';

  @override
  String get buddy_state_not_set_up => 'Not set up';

  @override
  String get buddy_state_not_available => 'Not available';

  @override
  String get buddy_state_connection_problem => 'Connection problem';

  @override
  String get buddy_new_conversation => 'New conversation';

  @override
  String get buddy_loading_conversation => 'Loading the conversation';

  @override
  String get buddy_not_sent => 'Buddy did not answer.';

  @override
  String get buddy_conversation_label => 'Conversation';

  @override
  String get buddy_hint_unavailable => 'Unavailable';

  @override
  String get buddy_speak => 'Speak';

  @override
  String get buddy_send => 'Send';

  @override
  String get buddy_starter_whats_on => 'What is on right now?';

  @override
  String get buddy_starter_windows => 'Is any window open?';

  @override
  String get buddy_starter_temperature => 'How warm is it inside?';

  @override
  String get buddy_empty_title => 'Ask about your home';

  @override
  String get buddy_open => 'Open Buddy';

  @override
  String get buddy_read_aloud => 'Read aloud';

  @override
  String get buddy_stop_reading => 'Stop reading';

  @override
  String get buddy_voice_send_now => 'Send now';

  @override
  String get buddy_voice_working => 'Working on it';

  @override
  String buddy_voice_stops_in(String time) {
    return 'Stops by itself in $time';
  }

  @override
  String get buddy_voice_one_moment => 'One moment';

  @override
  String get security_events_error_unexpected_response => 'Unexpected response';

  @override
  String media_activation_step_fallback(int index) {
    return 'Step $index';
  }

  @override
  String get intent_error_deck_not_initialized => 'Deck not initialized';

  @override
  String get intent_error_deck_item_not_found => 'Deck item not found';

  @override
  String get intent_error_no_home_item => 'No home item available';

  @override
  String get intent_error_scenes_not_available =>
      'Scenes service not available';

  @override
  String get intent_error_scene_activation_failed => 'Failed to activate scene';

  @override
  String get intent_error_scene_activation_error => 'Error activating scene';

  @override
  String get intent_error_device_repo_not_available =>
      'Device properties repository not available';

  @override
  String get intent_error_set_property_failed => 'Failed to set property value';

  @override
  String get intent_error_set_property_error => 'Error setting property value';

  @override
  String get intent_error_toggle_device_failed => 'Failed to toggle device';

  @override
  String get intent_error_toggle_device_error => 'Error toggling device';

  @override
  String get settings_display_screen_lock_never => 'Never';

  @override
  String virtual_measurement_quality(String quality) {
    return 'Quality: $quality';
  }

  @override
  String get virtual_measurement_members => 'Sources';

  @override
  String get virtual_measurement_conversion => 'Source';

  @override
  String get virtual_measurement_state_good => 'Good';

  @override
  String get virtual_measurement_state_degraded => 'Reduced quality';

  @override
  String get virtual_measurement_state_input_degraded => 'Reduced quality';

  @override
  String get virtual_measurement_state_unavailable => 'Unavailable';

  @override
  String get virtual_measurement_state_runtime_unavailable => 'Unavailable';

  @override
  String get virtual_measurement_state_ready => 'Ready';

  @override
  String get virtual_measurement_state_configured => 'Ready';

  @override
  String get virtual_measurement_state_missing => 'Source missing';

  @override
  String get virtual_measurement_state_incompatible =>
      'Incompatible measurement';

  @override
  String get virtual_measurement_state_incompatible_source =>
      'Incompatible measurement';

  @override
  String get virtual_measurement_state_incompatible_output =>
      'Incompatible measurement';

  @override
  String get virtual_measurement_state_incompatible_ntc_semantics =>
      'Incompatible measurement';

  @override
  String get virtual_measurement_state_offline => 'Source offline';

  @override
  String get virtual_measurement_state_invalid => 'Invalid value';

  @override
  String get virtual_measurement_state_invalid_input => 'Invalid value';

  @override
  String get virtual_measurement_state_invalid_result => 'Invalid value';

  @override
  String get virtual_measurement_state_nonfinite_output => 'Invalid value';

  @override
  String get virtual_measurement_state_stale => 'Sample expired';

  @override
  String get virtual_measurement_state_expired => 'Sample expired';

  @override
  String get virtual_measurement_state_disabled => 'Disabled';

  @override
  String get virtual_measurement_state_output_disabled => 'Disabled';

  @override
  String get virtual_measurement_state_quorum_lost => 'Not enough valid inputs';

  @override
  String get virtual_measurement_state_invalid_policy =>
      'Invalid configuration';

  @override
  String get virtual_measurement_state_invalid_configuration =>
      'Invalid configuration';

  @override
  String get virtual_measurement_state_awaiting_fresh_sample =>
      'Waiting for a fresh sample';

  @override
  String get virtual_measurement_state_runtime_error => 'Runtime error';

  @override
  String get virtual_measurement_state_graph_quarantined =>
      'Dependency graph quarantined';

  @override
  String get virtual_measurement_state_input_out_of_range =>
      'Value outside range';

  @override
  String get virtual_measurement_state_output_out_of_range =>
      'Value outside range';

  @override
  String get virtual_measurement_state_invalid_domain =>
      'Outside mathematical domain';

  @override
  String get virtual_measurement_state_producer_disposed => 'Producer stopped';

  @override
  String get virtual_measurement_state_unknown => 'Unknown diagnostic';

  @override
  String get climate_temperature_coverage_conflict =>
      'Room temperature sensors overlap. Select one representative using room climate participation settings.';

  @override
  String get climate_temperature_coverage_unavailable =>
      'Room temperature is unavailable. Check sensor configuration and availability.';

  @override
  String get virtual_measurement_state_outlier => 'Outlier excluded';

  @override
  String get virtual_measurement_state_insufficient_comparison_cohort =>
      'Not enough sources for comparison';

  @override
  String get virtual_measurement_state_unknown_members =>
      'Unknown members prevent a result';

  @override
  String virtual_measurement_weight(String weight) {
    return 'Weight $weight';
  }

  @override
  String get virtual_measurement_true => 'Detected';

  @override
  String get virtual_measurement_false => 'Not detected';

  @override
  String get groupActualFeedback => 'Reported physical feedback';

  @override
  String get groupReload => 'Reload / reconnect';

  @override
  String get groupUncertain =>
      'Command result uncertain. Reload actual feedback before another attempt.';

  @override
  String get groupUnknown => 'Unknown';

  @override
  String get groupMixed => 'Mixed';

  @override
  String get groupOn => 'On';

  @override
  String get groupOff => 'Off';

  @override
  String get groupUnavailable => 'Unavailable';

  @override
  String get groupOpen => 'Open';

  @override
  String get groupClose => 'Close';

  @override
  String get groupStop => 'Stop';

  @override
  String get groupReadinessUnavailable => 'Command readiness unavailable';

  @override
  String get groupCoverMeaning =>
      'OPEN/CLOSE confirms motion begun or an already reached endpoint, not full travel. STOP requires qualified stopped feedback.';

  @override
  String groupCommandOutcome(String status) {
    return 'Group command: $status';
  }

  @override
  String get groupPending => 'Pending';

  @override
  String get groupConfirmed => 'Confirmed';

  @override
  String get groupPartial => 'Partial';

  @override
  String get groupFailed => 'Failed';

  @override
  String get groupSuperseded => 'Superseded';

  @override
  String get groupTimedOut => 'Timed out';

  @override
  String get groupFieldOn => 'Power';

  @override
  String get groupFieldSpeed => 'Speed';

  @override
  String get groupFieldSwing => 'Swing';

  @override
  String get groupFieldDirection => 'Direction';

  @override
  String get groupFieldMode => 'Mode';

  @override
  String get groupFieldPosition => 'Position';

  @override
  String get groupFieldTilt => 'Tilt';

  @override
  String get groupFieldType => 'Type';

  @override
  String get groupFieldStatus => 'Status';

  @override
  String get groupFieldInUse => 'In use';

  @override
  String get groupFieldBrightness => 'Brightness';

  @override
  String get groupFieldSaturation => 'Saturation';

  @override
  String get groupOpenAll => 'Open all';

  @override
  String get groupCloseAll => 'Close all';

  @override
  String get groupStopAll => 'Stop all';

  @override
  String get thermostatComfortComfort => 'Comfort';

  @override
  String get thermostatComfortEco => 'Eco';

  @override
  String get thermostatComfortAway => 'Away';

  @override
  String get space_activity_title => 'Modes';

  @override
  String get space_activity_work => 'Work';

  @override
  String get space_activity_relax => 'Relax';

  @override
  String get space_activity_sleep => 'Sleep';

  @override
  String get space_activity_entertainment => 'Entertainment';

  @override
  String get space_activity_away => 'Away';

  @override
  String get space_activity_manual => 'Manual';

  @override
  String get space_activity_active => 'Selected · commands completed';

  @override
  String get space_activity_partial =>
      'Selected · some commands could not complete';

  @override
  String get space_activity_failed => 'Selected · commands failed';

  @override
  String get space_activity_interrupted => 'Selected · interrupted';

  @override
  String get space_activity_pending => 'Sending';

  @override
  String get space_activity_details => 'Mode details';

  @override
  String get space_activity_security => 'Security';

  @override
  String get space_activity_commands_sent => 'Commands completed';

  @override
  String get space_activity_disabled => 'Disabled';

  @override
  String get space_activity_no_targets => 'No matching devices';

  @override
  String get space_activity_unsupported => 'Not supported';

  @override
  String get space_activity_unconfirmed =>
      'Request unconfirmed. Check the current selection before trying again.';

  @override
  String get space_activity_conflict =>
      'The mode changed elsewhere. Review the refreshed selection and try again.';

  @override
  String get space_activity_unavailable =>
      'Modes could not be loaded. Refresh to continue.';

  @override
  String get space_activity_outcome_notice =>
      'These are command outcomes. Device state may differ. Manual clears the selection without restoring previous settings.';

  @override
  String get dewPointTitle => 'Dew point';

  @override
  String get dewPointBoundary =>
      'Both readings are needed. This is not the room\'s or the floor\'s temperature.';

  @override
  String get space_schedule_title => 'Schedule';

  @override
  String get space_schedule_loading => 'Loading schedule…';

  @override
  String get space_schedule_clock_uncertain =>
      'Clock changed; automatic triggers are paused.';

  @override
  String get space_schedule_unavailable => 'Schedule unavailable or stopped.';

  @override
  String get space_schedule_manual => 'Manual selection until the next trigger';

  @override
  String get space_schedule_current => 'Planned current mode';

  @override
  String get space_schedule_next => 'Next change';

  @override
  String get space_schedule_empty => 'No upcoming entry.';

  @override
  String get space_schedule_last_failed =>
      'The last scheduled attempt failed or was interrupted. Check activity results.';

  @override
  String get space_schedule_plan_only =>
      'Planned times are not confirmation of device state.';

  @override
  String get space_occupancy_title => 'Room occupancy';

  @override
  String get space_occupancy_occupied => 'Occupied';

  @override
  String get space_occupancy_vacant => 'Vacant';

  @override
  String get space_occupancy_unknown => 'Occupancy unknown or unavailable';

  @override
  String get space_occupancy_manual =>
      'Manual mode: occupancy automation paused';

  @override
  String get space_occupancy_automatic => 'Occupancy automation enabled';

  @override
  String get space_automations_title => 'Automations';

  @override
  String get space_automations_on => 'On';

  @override
  String get space_automations_off => 'Off';

  @override
  String get space_automations_suspended =>
      'Suspended: it was triggered too often';

  @override
  String get space_automations_invalid => 'Needs attention in the admin';

  @override
  String get space_automations_last_failed => 'Last run failed';

  @override
  String get space_automations_toggle_failed =>
      'The automation could not be switched. Try again.';

  @override
  String get space_automations_toggle_incomplete =>
      'This automation is not complete and cannot be switched on.';

  @override
  String get space_automations_toggle_not_found =>
      'This automation no longer exists.';

  @override
  String get state_loading => 'Loading';

  @override
  String get state_not_configured_hint => 'Set it up in the admin app.';

  @override
  String get outcome_setting => 'Setting';

  @override
  String get outcome_sent => 'Sent';

  @override
  String get outcome_completed => 'Completed';

  @override
  String get outcome_partial => 'Partial';

  @override
  String get outcome_failed => 'Failed';

  @override
  String get outcome_refused => 'Refused';

  @override
  String get outcome_superseded => 'Replaced by a newer request';

  @override
  String get outcome_not_confirmed => 'Not confirmed';

  @override
  String get outcome_timed_out => 'Timed out';

  @override
  String get outcome_refresh_before_retry => 'refresh before retrying';

  @override
  String get outcome_conflict => 'Changed elsewhere';

  @override
  String get outcome_mixed => 'Mixed';

  @override
  String get outcome_no_data => 'No data';

  @override
  String get outcome_not_reporting => 'Not reporting';

  @override
  String outcome_last_update(String age) {
    return 'Last update $age ago';
  }

  @override
  String get outcome_no_devices => 'No devices';

  @override
  String get outcome_not_supported => 'Not supported';

  @override
  String outcome_show_details(String label) {
    return '$label. Show details';
  }

  @override
  String get outcome_details_note =>
      'Results of the commands sent, not what the devices are doing now.';

  @override
  String sky_weather_open(String condition) {
    return 'Weather, $condition. Open forecast';
  }

  @override
  String room_card_open(String title, String value) {
    return '$title, $value. Open $title';
  }

  @override
  String get room_card_lower_target => 'Lower the target temperature';

  @override
  String get room_card_raise_target => 'Raise the target temperature';

  @override
  String room_card_climate_mode(String mode) {
    return 'Climate mode $mode. Change';
  }

  @override
  String get room_card_open_shading => 'Open shading';

  @override
  String get room_card_close_shading => 'Close shading';

  @override
  String get room_card_media_play => 'Play';

  @override
  String get room_card_media_pause => 'Pause';

  @override
  String get room_card_media_stop => 'Stop';

  @override
  String get room_mode_title => 'Room mode';

  @override
  String get room_mode_unavailable => 'Modes are unavailable';

  @override
  String room_mode_part_unfinished(String domain) {
    return '$domain did not finish';
  }

  @override
  String room_mode_button(String mode) {
    return 'Room mode $mode. Change room mode';
  }

  @override
  String room_mode_details_title(String mode) {
    return 'Room mode: $mode';
  }

  @override
  String room_mode_retry(String mode) {
    return 'Retry $mode';
  }

  @override
  String get room_schedule_paused => 'Schedule paused · clock not set';

  @override
  String room_schedule_failed(String mode, String time) {
    return '$mode at $time failed';
  }

  @override
  String room_schedule_at(String mode, String time) {
    return '$mode at $time';
  }

  @override
  String get room_occupancy_unknown => 'Occupancy unknown';

  @override
  String get room_occupancy_manual => 'Manual · automation paused';

  @override
  String get room_occupancy_automation_on => 'automation on';

  @override
  String room_scene_run(String name) {
    return 'Run scene $name';
  }

  @override
  String room_energy_open(String value) {
    return 'Energy, $value. Open energy';
  }

  @override
  String room_card_idling_target(String temperature) {
    return 'Idling, target $temperature';
  }

  @override
  String get room_overview_error_title => 'This room did not load';

  @override
  String get room_overview_error_message =>
      'The gateway answered with an error. The clock and weather still work.';

  @override
  String get room_overview_try_again => 'Try again';

  @override
  String get room_overview_empty_title => 'Nothing to control here';

  @override
  String get room_overview_empty_message =>
      'Lights, climate, shading and media appear here once they are in this room.';

  @override
  String get room_overview_not_set_up_title => 'This room is not set up yet';

  @override
  String get room_overview_not_set_up_message =>
      'Add devices to this room in the admin app and give them a role, and they will show up here.';

  @override
  String sky_room_readings(String readings) {
    return 'In the room: $readings';
  }

  @override
  String get lights_scenes_label => 'Lighting scenes';

  @override
  String get lights_roles_title => 'Light roles';

  @override
  String lights_role_turn_on(String role) {
    return 'Turn $role on';
  }

  @override
  String lights_role_turn_off(String role) {
    return 'Turn $role off';
  }

  @override
  String lights_scene_run(String scene) {
    return 'Run scene $scene';
  }

  @override
  String get lights_property_title => 'Light property';

  @override
  String lights_property_choose(String property) {
    return '$property. Choose what to set';
  }

  @override
  String get climate_aux_only_title => 'No heating or cooling in this room';

  @override
  String get climate_aux_only_message => 'Air devices here work on their own.';

  @override
  String climate_aux_on_count(int on, int total) {
    return '$on of $total on';
  }

  @override
  String climate_aux_power(String name) {
    return '$name power';
  }

  @override
  String climate_target_lower(String step) {
    return 'Lower target by $step';
  }

  @override
  String climate_target_raise(String step) {
    return 'Raise target by $step';
  }

  @override
  String get shading_roles_title => 'Cover roles';

  @override
  String shading_role_open(String role) {
    return 'Open $role';
  }

  @override
  String shading_role_close(String role) {
    return 'Close $role';
  }

  @override
  String get shading_group_label => 'Cover group';

  @override
  String get shading_group_positions_differ => 'positions differ';

  @override
  String lights_role_lights(String role) {
    return 'Show $role lights';
  }

  @override
  String domain_offline_count(int count) {
    return '$count offline';
  }

  @override
  String get deck_mode_status_matches => 'Matches the room';

  @override
  String get deck_mode_status_last_applied => 'Last applied';

  @override
  String climate_open_device(String device) {
    return 'Open $device';
  }

  @override
  String overlay_more_rows(int count) {
    return '+$count more';
  }

  @override
  String get overlay_try_again => 'Try again';

  @override
  String get overlay_trying => 'Trying…';

  @override
  String get overlay_close => 'Close';

  @override
  String get overlay_continue => 'Continue';

  @override
  String get connection_banner_lost => 'Connection lost. Reconnecting';

  @override
  String get connection_reconnecting_title => 'Reconnecting to the gateway';

  @override
  String get connection_still_trying_title => 'Still trying to reconnect';

  @override
  String get connection_paused_message =>
      'Controls are paused. Values on screen may be out of date.';

  @override
  String get connection_offline_title => 'Can’t reach the gateway';

  @override
  String connection_offline_message(String time) {
    return 'No connection for over a minute. Last connected at $time. The panel keeps trying in the background.';
  }

  @override
  String get connection_offline_message_unknown =>
      'No connection for over a minute. The panel keeps trying in the background.';

  @override
  String get connection_gateway_setup => 'Gateway setup';

  @override
  String get connection_auth_title =>
      'The gateway no longer accepts this panel';

  @override
  String get connection_auth_message =>
      'Its access was removed or the gateway was reset. Set the panel up again to reconnect.';

  @override
  String get connection_auth_setup => 'Set up gateway';

  @override
  String get connection_network_title => 'Can’t connect to the gateway';

  @override
  String get connection_network_message =>
      'The connection to the gateway failed. Check the panel’s network and that the gateway is on.';

  @override
  String get connection_server_title => 'The gateway is unavailable';

  @override
  String get connection_server_message =>
      'The gateway service can’t serve the panel right now. It may be restarting or under maintenance.';

  @override
  String get system_restart_running_title => 'Restarting the panel';

  @override
  String get system_gateway_restart_running_title => 'Restarting the gateway';

  @override
  String get system_restart_running_message =>
      'This takes about a minute. The rest of the house keeps working.';

  @override
  String get system_all_in_one_restart_running_message =>
      'This takes about a minute. The panel also runs the gateway, so the house can’t be controlled until it is back.';

  @override
  String get system_gateway_restart_running_message =>
      'The panel can’t control the house until the gateway is back. It reconnects by itself.';

  @override
  String get system_power_off_running_title => 'Turning off';

  @override
  String get system_gateway_power_off_running_title =>
      'Turning off the gateway';

  @override
  String get system_power_off_running_message =>
      'The screen goes dark in a few seconds. The rest of the house keeps working.';

  @override
  String get system_all_in_one_power_off_running_message =>
      'The screen goes dark in a few seconds. The panel also runs the gateway, so the house can’t be controlled until it is turned on again.';

  @override
  String get system_gateway_power_off_running_message =>
      'The panel can’t control the house until the gateway is turned on again.';

  @override
  String get system_reset_running_title => 'Resetting the panel';

  @override
  String get system_gateway_reset_running_title => 'Resetting the gateway';

  @override
  String get system_reset_running_message =>
      'Settings on this panel are being erased. Keep it powered. This takes about two minutes.';

  @override
  String get system_all_in_one_reset_running_message =>
      'Settings on this panel and on the gateway it runs are being erased. Keep it powered. This takes about two minutes.';

  @override
  String get system_gateway_reset_running_message =>
      'The gateway’s settings are being erased. Keep it powered.';

  @override
  String get system_reset_done_title => 'Panel reset';

  @override
  String get system_gateway_reset_done_title => 'Gateway reset';

  @override
  String get system_reset_done_message =>
      'It will ask for its gateway and room again.';

  @override
  String get system_all_in_one_reset_done_message =>
      'The panel and the gateway it runs are back to factory settings. Set them up again to control the house.';

  @override
  String get system_gateway_reset_done_message =>
      'The gateway is back to its factory settings. Connect this panel to it again once it is set up.';

  @override
  String get system_restart_failed_title => 'The panel restart failed';

  @override
  String get system_gateway_restart_failed_title =>
      'The gateway restart failed';

  @override
  String get system_power_off_failed_title => 'Turning off the panel failed';

  @override
  String get system_gateway_power_off_failed_title =>
      'Turning off the gateway failed';

  @override
  String get system_action_failed_message =>
      'It stopped with an error before it finished.';

  @override
  String get system_reset_failed_title => 'The panel reset did not finish';

  @override
  String get system_gateway_reset_failed_title =>
      'The gateway reset did not finish';

  @override
  String get system_reset_failed_message =>
      'Some settings may already be cleared. Check them before you go on.';

  @override
  String get system_gateway_reset_failed_message =>
      'Some of the gateway’s settings may already be cleared. Check them before you go on.';

  @override
  String get suggestion_dismiss => 'Dismiss';

  @override
  String get suggestion_apply_failed => 'Couldn’t apply it';

  @override
  String get suggestion_try_again => 'Try again';

  @override
  String get security_ring_alarm => 'Alarm';

  @override
  String get security_ring_entry_delay => 'Entry delay';

  @override
  String get security_ring_silenced => 'Alarm silenced';

  @override
  String get security_ring_armed_home => 'Armed home';

  @override
  String get security_ring_armed_away => 'Armed away';

  @override
  String get security_ring_armed_night => 'Armed night';

  @override
  String get security_ring_disarmed => 'Disarmed';

  @override
  String get security_ring_no_data => 'No data';

  @override
  String security_ring_points_open(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count entry points are open',
      one: '1 entry point is open',
    );
    return '$_temp0';
  }

  @override
  String security_ring_points_closed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'All $count entry points closed',
      one: 'The entry point is closed',
    );
    return '$_temp0';
  }

  @override
  String security_tab_alerts_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Alerts, $count new',
      one: 'Alerts, 1 new',
    );
    return '$_temp0';
  }

  @override
  String get security_point_open => 'Open';

  @override
  String get security_point_closed => 'Closed';

  @override
  String get security_point_locked => 'Locked';

  @override
  String get security_point_unlocked => 'Unlocked';

  @override
  String get security_point_offline => 'Offline';

  @override
  String get security_point_no_data => 'No data';

  @override
  String get security_points_empty_title => 'No doors or windows here';

  @override
  String get security_points_empty_message =>
      'Entry points appear when this space has door or window sensors.';

  @override
  String get security_alerts_empty_title => 'No alerts';

  @override
  String get security_alerts_empty_message => 'Nothing needs your attention.';

  @override
  String get security_events_empty_title => 'Nothing has happened yet';

  @override
  String get security_events_empty_message =>
      'Arming changes, alarms and alerts are listed here.';

  @override
  String get security_list_failed_title => 'This list did not load';

  @override
  String get security_acknowledge => 'Acknowledge';

  @override
  String get security_acknowledge_all => 'Acknowledge all';

  @override
  String get security_acknowledged => 'Acknowledged';

  @override
  String security_acknowledge_alert(String alert) {
    return 'Acknowledge $alert';
  }

  @override
  String get security_events_refresh => 'Refresh events';

  @override
  String get security_back_to_alarm => 'Back to the alarm status';

  @override
  String entry_locks_count(int locked, int total) {
    return '$locked of $total locked';
  }

  @override
  String get entry_house_modes_not_set => 'House modes: set up in admin';

  @override
  String get thermostat_details => 'Details';

  @override
  String get thermostat_details_show => 'Show details';

  @override
  String get thermostat_details_hide => 'Hide details';

  @override
  String get thermostat_details_now => 'Now';

  @override
  String get thermostat_details_last_command => 'Last command';

  @override
  String get thermostat_details_installers => 'For installers';

  @override
  String get thermostat_details_doing => 'Doing';

  @override
  String get thermostat_details_target => 'Target';

  @override
  String get thermostat_details_mode => 'Mode';

  @override
  String get thermostat_details_room => 'Room temperature';

  @override
  String get thermostat_details_reported_mode => 'Mode on the thermostat';

  @override
  String get thermostat_details_reported_heating =>
      'Heating target on the thermostat';

  @override
  String get thermostat_details_reported_cooling =>
      'Cooling target on the thermostat';

  @override
  String get thermostat_details_last_report => 'Last report';

  @override
  String get thermostat_details_request => 'Request';

  @override
  String get thermostat_details_link => 'Link';

  @override
  String get thermostat_details_integration => 'Integration';

  @override
  String get thermostat_details_regulation => 'Regulation';

  @override
  String get thermostat_details_reported => 'Reported';

  @override
  String get thermostat_regulation_native => 'By the thermostat itself, in °C';

  @override
  String get thermostat_link_bound => 'Linked';

  @override
  String get thermostat_link_releasing => 'Being released';

  @override
  String get thermostat_link_released => 'Released';

  @override
  String get thermostat_request_answered => 'Answered';

  @override
  String get thermostat_request_interrupted => 'Interrupted';

  @override
  String get thermostat_answer_accepted => 'Accepted';

  @override
  String get thermostat_answer_unknown => 'No answer';

  @override
  String get thermostat_heating_target => 'Heating target';

  @override
  String get thermostat_cooling_target => 'Cooling target';

  @override
  String get thermostat_activity_idle => 'Idle';

  @override
  String get thermostat_inside_range => 'Inside the range · nothing to do';

  @override
  String thermostat_keeping_range(String low, String high) {
    return 'Keeping $low–$high';
  }

  @override
  String get thermostat_sent_waiting => 'Sent · waiting for the thermostat';

  @override
  String get thermostat_result_unknown => 'Result unknown';

  @override
  String get thermostat_note_stale =>
      'No data from the thermostat. Controls are paused.';

  @override
  String get thermostat_note_unknown =>
      'The thermostat did not answer. The change may or may not be set.';

  @override
  String get thermostat_note_refused => 'The thermostat refused the change.';

  @override
  String get thermostat_note_changed => 'Changed outside the panel';

  @override
  String get thermostat_note_crossed =>
      'The heating target needs to be below the cooling target. Change it to set a range.';

  @override
  String get thermostat_note_start_range =>
      'Set both the heating and the cooling target to start a range.';

  @override
  String get thermostat_reason_offline => 'The thermostat is offline';

  @override
  String get thermostat_reason_link => 'The link to the unit is not ready';

  @override
  String get thermostat_reason_stale => 'Its last report is too old';

  @override
  String get thermostat_reason_no_data => 'The thermostat sends no data';

  @override
  String get thermostat_reason_busy => 'An earlier command is still running';

  @override
  String get thermostat_note_unlinked =>
      'This thermostat is not linked to its unit. Check it in the admin.';

  @override
  String get thermostat_check_again => 'Check again';

  @override
  String get thermostat_turn_on => 'Turn on';

  @override
  String thermostat_off_latch(String time) {
    return 'Turned off here at $time. Stays off until someone turns it on.';
  }

  @override
  String get thermostat_presets_label => 'Comfort preset';

  @override
  String get thermostat_override_label => 'Override';

  @override
  String thermostat_override_holding(String temperature, String time) {
    return 'Holding $temperature until $time';
  }

  @override
  String thermostat_override_change(String label) {
    return '$label. Change duration';
  }

  @override
  String thermostat_keep_for(String temperature) {
    return 'Keep $temperature for';
  }

  @override
  String thermostat_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minutes',
      one: '1 minute',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count hours',
      one: '1 hour',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_until(String duration, String time) {
    return '$duration · until $time';
  }

  @override
  String get thermostat_back => 'Back';

  @override
  String get thermostat_keep => 'Keep';

  @override
  String thermostat_rail_mode(String mode) {
    return 'Mode: $mode';
  }

  @override
  String thermostat_child_lock_state(String state) {
    return 'Child lock: $state';
  }

  @override
  String get thermostat_off_latch_held =>
      'Turned off. Stays off until someone turns it on.';

  @override
  String get thermostat_presets_paused => 'Presets are paused';

  @override
  String thermostat_members_on(String activity, int on, int total) {
    return '$activity · $on of $total on';
  }

  @override
  String thermostat_override_short(String temperature, String time) {
    return '$temperature until $time';
  }

  @override
  String thermostat_override_uncertain(String temperature) {
    return 'Holding $temperature · end time not confirmed';
  }

  @override
  String thermostat_rail_presets(String preset) {
    return 'Comfort preset: $preset';
  }

  @override
  String get thermostat_note_floor =>
      'The floor is too warm. Heating is held off.';

  @override
  String get thermostat_note_locked =>
      'The controls are locked. Unlock them to make changes.';

  @override
  String thermostat_paused_because(String reason) {
    return 'Paused · $reason';
  }

  @override
  String get thermostat_details_why => 'Why';

  @override
  String get thermostat_details_controller => 'Controller';

  @override
  String get thermostat_details_floor => 'Floor temperature';

  @override
  String thermostat_details_member_floor(String name) {
    return '$name · floor';
  }

  @override
  String thermostat_details_member_dew(String name) {
    return '$name · dew point';
  }

  @override
  String get thermostat_details_sensor_room => 'Room sensor';

  @override
  String get thermostat_details_sensor_floor => 'Floor sensor';

  @override
  String get thermostat_details_sensor_contact => 'Window contact';

  @override
  String get thermostat_controller_ready => 'Ready';

  @override
  String get thermostat_controller_paused => 'Paused';

  @override
  String get thermostat_controller_draft => 'Not set up';

  @override
  String get thermostat_controller_not_ready => 'Not ready';

  @override
  String get thermostat_member_on => 'On';

  @override
  String get thermostat_member_off => 'Off';

  @override
  String get thermostat_member_missing => 'Missing';

  @override
  String get thermostat_member_unchecked => 'not checked';

  @override
  String get thermostat_guard_floor => 'floor guard';

  @override
  String get thermostat_guard_dew => 'dew point guard';

  @override
  String thermostat_sensor_fresh(int seconds) {
    return 'Fresh, $seconds s ago';
  }

  @override
  String get thermostat_sensor_fresh_now => 'Fresh';

  @override
  String get thermostat_sensor_stale => 'Too old';

  @override
  String get thermostat_sensor_missing => 'Missing';

  @override
  String get thermostat_sensor_unusable => 'Not usable';

  @override
  String get thermostat_why_off => 'Turned off';

  @override
  String get thermostat_why_window => 'A window is open';

  @override
  String get thermostat_why_dew => 'Dew point guard';

  @override
  String get thermostat_why_floor => 'Floor too warm';

  @override
  String get thermostat_why_sensor => 'A sensor sends no data';

  @override
  String get thermostat_why_starting => 'Waiting for the system to start';

  @override
  String get thermostat_why_setup => 'Needs setup in the admin';

  @override
  String climate_comfort_badge(String preset) {
    return 'Comfort preset: $preset. Change';
  }

  @override
  String get thermostat_details_relay => 'Relay';

  @override
  String get thermostat_override_end => 'End override';

  @override
  String get thermostat_guard_sensor => 'no sensor data';

  @override
  String get thermostat_guard_setup => 'needs setup';

  @override
  String get energy_whole_home => 'Whole-home energy';

  @override
  String get energy_used_today => 'Used today';

  @override
  String get energy_used_week => 'Used this week';

  @override
  String get energy_used_month => 'Used this month';

  @override
  String energy_state_used(String value) {
    return '$value used';
  }

  @override
  String energy_net_exported(String value) {
    return '$value exported';
  }

  @override
  String energy_net_imported(String value) {
    return '$value imported';
  }

  @override
  String get energy_loading_today => 'Loading today';

  @override
  String get energy_loading_week => 'Loading this week';

  @override
  String get energy_loading_month => 'Loading this month';

  @override
  String get energy_no_data_today => 'No data for today';

  @override
  String get energy_no_data_week => 'No data for this week';

  @override
  String get energy_no_data_month => 'No data for this month';

  @override
  String get energy_state_failed => 'Could not load';

  @override
  String get energy_load_failed_title => 'Energy did not load';

  @override
  String get energy_produced => 'Produced';

  @override
  String get energy_legend_used => 'Used';

  @override
  String get energy_comparison_same_short => 'Same';

  @override
  String get energy_no_data_title => 'No energy data yet';

  @override
  String get energy_no_data_message =>
      'Nothing has been recorded for this range.';

  @override
  String energy_range_change(String range) {
    return 'Range: $range. Change';
  }

  @override
  String get energy_load_failed_message =>
      'Check the connection and try again.';

  @override
  String energy_net_surplus(String value) {
    return '$value surplus';
  }

  @override
  String energy_net_deficit(String value) {
    return '$value deficit';
  }

  @override
  String get energy_legend_imported => 'Imported';

  @override
  String get energy_legend_exported => 'Exported';

  @override
  String sensors_state_all_reporting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sensors',
      one: '1 sensor',
    );
    return '$_temp0 · all reporting';
  }

  @override
  String sensors_state_not_reporting(int count, int silent) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sensors',
      one: '1 sensor',
    );
    return '$_temp0 · $silent not reporting';
  }

  @override
  String sensors_state_alerts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count alerts',
      one: '1 alert',
    );
    return '$_temp0';
  }

  @override
  String get sensors_filter_title => 'Show';

  @override
  String sensors_filter_change(String category) {
    return 'Filter by category: $category';
  }

  @override
  String get sensors_filter_air_quality => 'Air quality';

  @override
  String get sensors_filter_presence => 'Presence';

  @override
  String get sensors_load_failed_title => 'Sensors did not load';

  @override
  String get media_check_again => 'Check again';

  @override
  String get media_load_failed_title => 'Media did not load';

  @override
  String get media_state_reconnecting => 'Reconnecting';

  @override
  String get media_state_unavailable => 'Not available';

  @override
  String media_names_and(String names, String last) {
    return '$names and $last';
  }

  @override
  String media_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices did not answer',
      one: '1 device did not answer',
    );
    return '$_temp0';
  }

  @override
  String media_offline_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices offline',
      one: '1 device offline',
    );
    return '$_temp0';
  }

  @override
  String get media_turn_off_failed => 'Media did not turn off';

  @override
  String get media_turn_everything_off => 'Turn everything off';

  @override
  String get media_room_devices => 'Media in this room';

  @override
  String media_room_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices',
      one: '1 device',
    );
    return '$_temp0';
  }

  @override
  String get media_activity_title => 'Activity';

  @override
  String media_activity_change(String activity) {
    return 'Activity: $activity. Change';
  }

  @override
  String get media_playing_on => 'Playing on';

  @override
  String media_source_named(String source) {
    return 'Source $source';
  }

  @override
  String get media_step_done => 'Done';

  @override
  String get media_step_working => 'Working';

  @override
  String get media_step_waiting => 'Waiting';

  @override
  String get media_step_no_answer => 'No answer';

  @override
  String get media_step_skipped => 'Skipped';

  @override
  String media_step_power_on(String device) {
    return 'Turn on $device';
  }

  @override
  String media_step_input(String input) {
    return 'Set the input to $input';
  }

  @override
  String media_step_volume(String volume) {
    return 'Set the volume to $volume %';
  }

  @override
  String get media_details => 'Details';

  @override
  String get media_role_display => 'Display';

  @override
  String get media_role_audio => 'Sound';

  @override
  String get media_role_source => 'Source';

  @override
  String get media_progress => 'Playback position';

  @override
  String media_progress_value(String position, String duration) {
    return '$position of $duration';
  }

  @override
  String get media_stop => 'Stop';

  @override
  String media_remote_for(String device) {
    return 'Remote for $device';
  }

  @override
  String media_activity_not_started(String activityName) {
    return '$activityName did not start';
  }

  @override
  String media_activity_unconfirmed(String activityName) {
    return '$activityName: start not confirmed';
  }

  @override
  String get media_turn_off_unconfirmed => 'Turning off not confirmed';

  @override
  String get media_gateway_error => 'The gateway could not finish';

  @override
  String get sensor_detail_reporting => 'Reporting';

  @override
  String sensor_detail_last_update(String time) {
    return 'Last update $time';
  }

  @override
  String sensor_detail_up_hour(String change) {
    return 'Up $change in the last hour';
  }

  @override
  String sensor_detail_down_hour(String change) {
    return 'Down $change in the last hour';
  }

  @override
  String get sensor_detail_steady_hour => 'Steady for the last hour';

  @override
  String sensor_detail_since(String time) {
    return 'Since $time';
  }

  @override
  String get sensor_range_hour => 'Last hour';

  @override
  String get sensor_range_day => 'Last 24 hours';

  @override
  String get sensor_range_week => 'Last 7 days';

  @override
  String get sensor_range_month => 'Last 30 days';

  @override
  String get sensor_events_all => 'All events';

  @override
  String get sensor_event_first => 'First known reading';

  @override
  String get sensor_history_unchanged => 'No changes in this period';

  @override
  String get sensor_history_empty => 'No history for this period';

  @override
  String get sensor_history_failed => 'History did not load';

  @override
  String get device_state_running => 'Running';

  @override
  String get device_state_idle => 'Idle';

  @override
  String get device_state_power_now => 'Power now';

  @override
  String device_state_channels_count(int on, int total) {
    return '$on of $total';
  }

  @override
  String get device_state_channels_on => 'Channels on';

  @override
  String device_state_channels_line(int on, int total) {
    return '$on of $total on';
  }

  @override
  String device_state_now(String value) {
    return 'Now $value';
  }

  @override
  String get device_state_fault => 'Fault';

  @override
  String get device_state_none => 'None';

  @override
  String get device_state_tamper => 'Tamper';

  @override
  String get device_state_tampered => 'Tampered';

  @override
  String get device_state_siren => 'Siren';

  @override
  String get device_state_microphone => 'Microphone';

  @override
  String get device_state_last_event => 'Last event';

  @override
  String get device_state_last_ring => 'Last ring';

  @override
  String get device_state_properties => 'Properties';

  @override
  String get device_state_manufacturer => 'Manufacturer';

  @override
  String get device_state_model => 'Model';

  @override
  String get device_state_serial => 'Serial number';

  @override
  String get device_state_firmware => 'Firmware';

  @override
  String get device_state_hardware => 'Hardware';

  @override
  String get device_state_signal => 'Signal';

  @override
  String get device_state_connection => 'Connection';

  @override
  String get device_state_connection_wired => 'Wired';

  @override
  String get device_state_mode_auto => 'Auto';

  @override
  String get device_state_mode_spot => 'Spot';

  @override
  String get device_state_mode_manual => 'Manual';

  @override
  String get device_state_mode_scheduled => 'Scheduled';

  @override
  String get input_event_pressed => 'Pressed';

  @override
  String get input_event_long => 'Long press';

  @override
  String get input_event_double => 'Double press';

  @override
  String get input_event_triple => 'Triple press';

  @override
  String get input_event_down => 'Held';

  @override
  String get input_event_up => 'Released';

  @override
  String get input_list => 'Inputs';

  @override
  String input_read_only(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count inputs',
      one: '1 input',
    );
    return 'Read only · $_temp0';
  }

  @override
  String get valve_open_action => 'Open valve';

  @override
  String get valve_close_action => 'Close valve';

  @override
  String valve_open_confirm_title(String name) {
    return 'Open $name?';
  }

  @override
  String get valve_open_confirm_message =>
      'Water flows as soon as the valve opens.';

  @override
  String get sprinkler_run => 'Run';

  @override
  String sprinkler_run_minutes(int minutes) {
    return 'Run $minutes min';
  }

  @override
  String sprinkler_run_confirm_title(String name) {
    return 'Run $name?';
  }

  @override
  String get sprinkler_run_confirm_message => 'It runs until you stop it.';

  @override
  String sprinkler_remaining(int minutes) {
    return '$minutes min left';
  }

  @override
  String get vacuum_start => 'Start';

  @override
  String get vacuum_cleaning => 'Cleaning';

  @override
  String get vacuum_vacuuming => 'Vacuuming';

  @override
  String get vacuum_mopping => 'Mopping';

  @override
  String get vacuum_docking => 'Going to the dock';

  @override
  String input_number(int number) {
    return 'Input $number';
  }

  @override
  String device_state_channel_number(int number) {
    return 'Channel $number';
  }

  @override
  String get camera_state_available => 'Available';

  @override
  String get camera_state_in_use => 'In use';

  @override
  String get camera_state_unavailable => 'Unavailable';

  @override
  String get camera_state_starting => 'Starting';

  @override
  String get camera_no_image => 'No image';

  @override
  String get camera_under_a_minute_ago => 'under 1 min ago';

  @override
  String get camera_detection_person => 'Person';

  @override
  String get camera_detection_vehicle => 'Vehicle';

  @override
  String get camera_detection_animal => 'Animal';

  @override
  String get camera_detection_package => 'Package';

  @override
  String get camera_detection_license_plate => 'License plate';

  @override
  String get camera_detection_face => 'Face';

  @override
  String get camera_detection_object => 'Object';

  @override
  String get camera_full_screen => 'Full screen';

  @override
  String doorbell_ringing(String time) {
    return 'Ringing · $time';
  }

  @override
  String get doorbell_details => 'Details';

  @override
  String get doorbell_dismiss => 'Dismiss';

  @override
  String get sensor_label_flow => 'Flow';

  @override
  String get sensor_label_air_quality => 'Air quality';

  @override
  String input_age_minutes(int count) {
    return '$count min';
  }

  @override
  String input_age_hours(int count) {
    return '$count h';
  }

  @override
  String input_age_days(int count) {
    return '$count d';
  }

  @override
  String get group_refresh => 'Refresh';

  @override
  String get group_members => 'Members';

  @override
  String get group_options => 'Options';

  @override
  String group_count(int count) {
    return 'Group of $count';
  }

  @override
  String group_line_on(int count) {
    return 'Group of $count · on';
  }

  @override
  String group_line_off(int count) {
    return 'Group of $count · off';
  }

  @override
  String group_line_some_on(int count, int total) {
    return 'Group · $count of $total on';
  }

  @override
  String group_line_reporting(int count, int total) {
    return 'Group · $count of $total reporting';
  }

  @override
  String group_value_for_all(String value) {
    return '$value for all';
  }

  @override
  String get group_average => 'Average of the lights that are on';

  @override
  String get group_turn_on => 'Turn on';

  @override
  String get group_turn_off => 'Turn off';

  @override
  String group_lights_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count lights did not answer',
      one: '1 light did not answer',
    );
    return '$_temp0';
  }

  @override
  String group_devices_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count devices did not answer',
      one: '1 device did not answer',
    );
    return '$_temp0';
  }

  @override
  String group_not_completed(int count, int total) {
    return '$count of $total did not complete';
  }

  @override
  String get group_moving => 'Moving';

  @override
  String get group_member_removed => 'Removed device';

  @override
  String get group_member_unknown => 'Unknown device';

  @override
  String get group_reason_missing => 'Device no longer exists';

  @override
  String get group_reason_power_unknown => 'Does not say whether it is on';

  @override
  String get group_reason_no_report => 'No recent report';

  @override
  String get group_reason_incompatible => 'Does not fit the group';

  @override
  String get group_reason_not_calibrated => 'Not calibrated';

  @override
  String get group_reason_repair => 'Needs repair in the admin';

  @override
  String get group_commands_some_off => 'Some commands are not available';

  @override
  String get group_commands_off => 'Commands are not available';

  @override
  String get group_changed_note =>
      'The group was changed. Refresh to see it as it is now.';

  @override
  String get group_load_failed => 'The group could not be loaded';

  @override
  String get group_yes => 'Yes';

  @override
  String get group_no => 'No';

  @override
  String get virtual_measurement_quality_label => 'Quality';

  @override
  String get virtual_measurement_result => 'Result';

  @override
  String get virtual_measurement_rounded => 'Rounded to';

  @override
  String device_mode_named(String mode) {
    return '$mode mode';
  }

  @override
  String get device_target_humidity => 'Target humidity';

  @override
  String get device_water_tank_empty => 'Empty';

  @override
  String get device_water_tank_full => 'Full';

  @override
  String get device_water_tank_empty_warning => 'Water tank empty';

  @override
  String get device_water_tank_full_warning => 'Water tank full';

  @override
  String get device_filter_warning => 'Replace the filter';

  @override
  String get thermostat_fan_speed => 'Fan speed';

  @override
  String thermostat_fan_state(String speed) {
    return 'fan $speed';
  }

  @override
  String thermostat_rail_fan(String speed) {
    return 'Fan speed: $speed';
  }

  @override
  String get heating_unit_output => 'Output';

  @override
  String get lock_unlock_action => 'Unlock';

  @override
  String lock_unlock_confirm_title(String name) {
    return 'Unlock $name?';
  }

  @override
  String lock_unlock_named(String name) {
    return 'Unlock $name';
  }

  @override
  String master_rooms_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count rooms',
      one: '1 room',
    );
    return '$_temp0';
  }

  @override
  String master_devices_online_of(int online, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: '$total devices',
      one: '1 device',
    );
    return '$online of $_temp0 online';
  }

  @override
  String get master_devices_online => 'Devices online';

  @override
  String master_room_online(int online, int total) {
    return '$online/$total online';
  }

  @override
  String get master_error_title => 'The home did not load';

  @override
  String get master_error_message =>
      'The gateway answered with an error. Try again, or swipe to Security.';

  @override
  String get master_no_rooms_title => 'No rooms yet';

  @override
  String get master_no_rooms_message =>
      'Add rooms in the admin app, and they will show up here.';

  @override
  String get dashboard_empty_title => 'No tiles on this page yet';

  @override
  String get dashboard_empty_message =>
      'Add tiles to this page in the admin app.';

  @override
  String get dashboard_cards_empty_title => 'No cards on this page yet';

  @override
  String get dashboard_cards_empty_message =>
      'Add cards to this page in the admin app.';

  @override
  String get dashboard_missing_title => 'This page no longer exists';

  @override
  String get dashboard_missing_message =>
      'It was removed in the admin app. Swipe to another page.';

  @override
  String get tile_device_missing => 'Device not found';

  @override
  String get tile_scene_missing => 'Scene not found';

  @override
  String get tile_unsupported => 'Unknown tile';

  @override
  String get tile_check_admin => 'Check it in the admin app';

  @override
  String get tile_scene_run => 'Run';

  @override
  String get tile_scene_running => 'Running…';

  @override
  String get tile_scene_active => 'Active';

  @override
  String get tile_scene_off => 'Turned off';

  @override
  String get tile_open_details => 'open the details';

  @override
  String tile_weather_open(String condition, String temperature) {
    return 'Weather, $condition, $temperature. Open forecast';
  }

  @override
  String get tile_weather_no_data => 'No weather data';

  @override
  String tile_weather_range(String high, String low) {
    return 'High $high · low $low';
  }

  @override
  String get tile_forecast_open => 'Forecast. Open forecast';

  @override
  String get settings_close => 'Close settings';

  @override
  String get settings_display_settings_theme_light => 'Light';

  @override
  String get settings_display_settings_theme_dark => 'Dark';

  @override
  String settings_duration_seconds(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count seconds',
      one: '1 second',
    );
    return '$_temp0';
  }

  @override
  String settings_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minutes',
      one: '1 minute',
    );
    return '$_temp0';
  }

  @override
  String get settings_voice_activation_no_microphone =>
      'This panel has no microphone';

  @override
  String get settings_voice_activation_microphone_off =>
      'The microphone is off. Turn it on in Audio';

  @override
  String get settings_voice_activation_status_unavailable => 'Unavailable';

  @override
  String get settings_voice_activation_status_paused => 'Paused';

  @override
  String get settings_weather_settings_no_locations_title =>
      'No weather locations';

  @override
  String get settings_weather_settings_no_locations_message =>
      'Add a location in the admin app to choose it here.';

  @override
  String get settings_weather_settings_error_title =>
      'Weather locations did not load';

  @override
  String get settings_weather_settings_error_message =>
      'The list could not be loaded. Try again.';

  @override
  String get settings_about_version => 'Version';

  @override
  String settings_about_memory_value(String used, String total) {
    return '$used of $total MB';
  }

  @override
  String get settings_about_error_title => 'Panel details did not load';

  @override
  String get settings_about_error_message =>
      'They could not be loaded. The panel itself keeps working.';

  @override
  String get settings_maintenance_restart_button => 'Restart';

  @override
  String get settings_maintenance_factory_reset_button => 'Reset';

  @override
  String get settings_maintenance_factory_reset_confirm => 'Reset panel';

  @override
  String get weather_detail_title => 'Weather';

  @override
  String get weather_detail_not_configured_message =>
      'Add a weather location in the admin app.';

  @override
  String get weather_detail_error_title => 'Weather did not load';

  @override
  String get weather_detail_error_message =>
      'It could not be loaded. Try again.';

  @override
  String get weather_detail_no_data_message =>
      'It shows here once the gateway sends it.';

  @override
  String get weather_detail_feels_like => 'Feels like';

  @override
  String get weather_detail_wind => 'Wind';

  @override
  String get weather_detail_humidity => 'Humidity';

  @override
  String weather_detail_sunrise_at(String time) {
    return 'Sunrise $time';
  }

  @override
  String weather_detail_sunset_at(String time) {
    return 'Sunset $time';
  }

  @override
  String get startup_loading_title => 'Starting';

  @override
  String get discovery_select_found => 'These were found on your network.';

  @override
  String get discovery_list_label => 'Gateways';

  @override
  String get room_selection_hint =>
      'Zones and whole-home panels are assigned in the admin app.';

  @override
  String get room_selection_list_label => 'Rooms';

  @override
  String get room_selection_check_again => 'Check again';

  @override
  String get room_selection_check_failed =>
      'The rooms did not load. Try again.';

  @override
  String get signage_default_title => 'Information board';

  @override
  String get signage_announcements => 'Announcements';

  @override
  String get signage_announcements_empty => 'No active announcements';

  @override
  String get signage_announcements_empty_hint =>
      'New announcements will appear here.';

  @override
  String get signage_announcements_not_set_up => 'Announcements are not set up';
}
