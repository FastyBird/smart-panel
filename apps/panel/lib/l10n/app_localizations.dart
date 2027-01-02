import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_cs.dart';
import 'app_localizations_de.dart';
import 'app_localizations_en.dart';
import 'app_localizations_es.dart';
import 'app_localizations_pl.dart';
import 'app_localizations_sk.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations? of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations);
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('cs'),
    Locale('de'),
    Locale('en'),
    Locale('es'),
    Locale('pl'),
    Locale('sk'),
  ];

  /// Displayed when no value is available for a property
  ///
  /// In en, this message translates to:
  /// **'N/A'**
  String get value_not_available;

  /// Displayed when a value has not been configured or assigned.
  ///
  /// In en, this message translates to:
  /// **'Not Set'**
  String get value_not_set;

  /// Displayed when a value is not available and loading from backend.
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get value_loading;

  /// General informational message
  ///
  /// In en, this message translates to:
  /// **'Information'**
  String get information;

  /// A message indicating a potential issue or caution
  ///
  /// In en, this message translates to:
  /// **'Warning'**
  String get warning;

  /// A message indicating an error occurred
  ///
  /// In en, this message translates to:
  /// **'Error'**
  String get error;

  /// Error message when an action fails
  ///
  /// In en, this message translates to:
  /// **'Action could not be processed'**
  String get action_failed;

  /// Label for retry button
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get action_retry;

  /// Error message when domain data fails to load
  ///
  /// In en, this message translates to:
  /// **'Failed to load {domain}'**
  String domain_data_load_failed(String domain);

  /// Description for domain data load failure
  ///
  /// In en, this message translates to:
  /// **'Unable to retrieve data. Please check your connection and try again.'**
  String get domain_data_load_failed_description;

  /// Subtitle shown in domain page header when domain is not configured
  ///
  /// In en, this message translates to:
  /// **'Not configured'**
  String get domain_not_configured_subtitle;

  /// Displayed when required services are not initialized
  ///
  /// In en, this message translates to:
  /// **'Services not available'**
  String get services_not_available;

  /// Text for OK button
  ///
  /// In en, this message translates to:
  /// **'Ok'**
  String get button_ok;

  /// Text for Cancel button
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get button_cancel;

  /// Text for Close button
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get button_close;

  /// Text for Confirm button
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get button_confirm;

  /// Text for Done button
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get button_done;

  /// Short label for system default unit option.
  ///
  /// In en, this message translates to:
  /// **'System default'**
  String get unit_system_default;

  /// Label for Celsius temperature unit.
  ///
  /// In en, this message translates to:
  /// **'Celsius (°C)'**
  String get unit_celsius;

  /// Label for Fahrenheit temperature unit.
  ///
  /// In en, this message translates to:
  /// **'Fahrenheit (°F)'**
  String get unit_fahrenheit;

  /// Label for meters per second wind speed unit.
  ///
  /// In en, this message translates to:
  /// **'Meters per second (m/s)'**
  String get unit_wind_speed_ms;

  /// Label for kilometers per hour wind speed unit.
  ///
  /// In en, this message translates to:
  /// **'Kilometers per hour (km/h)'**
  String get unit_wind_speed_kmh;

  /// Label for miles per hour wind speed unit.
  ///
  /// In en, this message translates to:
  /// **'Miles per hour (mph)'**
  String get unit_wind_speed_mph;

  /// Label for knots wind speed unit.
  ///
  /// In en, this message translates to:
  /// **'Knots (kn)'**
  String get unit_wind_speed_knots;

  /// Label for hectopascal pressure unit.
  ///
  /// In en, this message translates to:
  /// **'Hectopascal (hPa)'**
  String get unit_pressure_hpa;

  /// Label for millibar pressure unit.
  ///
  /// In en, this message translates to:
  /// **'Millibar (mbar)'**
  String get unit_pressure_mbar;

  /// Label for inches of mercury pressure unit.
  ///
  /// In en, this message translates to:
  /// **'Inches of mercury (inHg)'**
  String get unit_pressure_inhg;

  /// Label for millimeters of mercury pressure unit.
  ///
  /// In en, this message translates to:
  /// **'Millimeters of mercury (mmHg)'**
  String get unit_pressure_mmhg;

  /// Label for millimeters precipitation unit.
  ///
  /// In en, this message translates to:
  /// **'Millimeters (mm)'**
  String get unit_precipitation_mm;

  /// Label for inches precipitation unit.
  ///
  /// In en, this message translates to:
  /// **'Inches (in)'**
  String get unit_precipitation_inches;

  /// Label for kilometers distance unit.
  ///
  /// In en, this message translates to:
  /// **'Kilometers (km)'**
  String get unit_distance_km;

  /// Label for miles distance unit.
  ///
  /// In en, this message translates to:
  /// **'Miles (mi)'**
  String get unit_distance_miles;

  /// Label for meters distance unit.
  ///
  /// In en, this message translates to:
  /// **'Meters (m)'**
  String get unit_distance_meters;

  /// Label for feet distance unit.
  ///
  /// In en, this message translates to:
  /// **'Feet (ft)'**
  String get unit_distance_feet;

  /// Label for 12-hour time format, commonly used in English-speaking countries.
  ///
  /// In en, this message translates to:
  /// **'12-hour'**
  String get time_format_12h;

  /// Label for 24-hour time format, commonly used internationally.
  ///
  /// In en, this message translates to:
  /// **'24-hour'**
  String get time_format_24h;

  /// Full name for Monday in English.
  ///
  /// In en, this message translates to:
  /// **'Monday'**
  String get day_monday;

  /// Full name for Tuesday in English.
  ///
  /// In en, this message translates to:
  /// **'Tuesday'**
  String get day_tuesday;

  /// Full name for Wednesday in English.
  ///
  /// In en, this message translates to:
  /// **'Wednesday'**
  String get day_wednesday;

  /// Full name for Thursday in English.
  ///
  /// In en, this message translates to:
  /// **'Thursday'**
  String get day_thursday;

  /// Full name for Friday in English.
  ///
  /// In en, this message translates to:
  /// **'Friday'**
  String get day_friday;

  /// Full name for Saturday in English.
  ///
  /// In en, this message translates to:
  /// **'Saturday'**
  String get day_saturday;

  /// Full name for Sunday in English.
  ///
  /// In en, this message translates to:
  /// **'Sunday'**
  String get day_sunday;

  /// Short abbreviation for Monday in English.
  ///
  /// In en, this message translates to:
  /// **'Mon'**
  String get day_monday_short;

  /// Short abbreviation for Tuesday in English.
  ///
  /// In en, this message translates to:
  /// **'Tue'**
  String get day_tuesday_short;

  /// Short abbreviation for Wednesday in English.
  ///
  /// In en, this message translates to:
  /// **'Wed'**
  String get day_wednesday_short;

  /// Short abbreviation for Thursday in English.
  ///
  /// In en, this message translates to:
  /// **'Thu'**
  String get day_thursday_short;

  /// Short abbreviation for Friday in English.
  ///
  /// In en, this message translates to:
  /// **'Fri'**
  String get day_friday_short;

  /// Short abbreviation for Saturday in English.
  ///
  /// In en, this message translates to:
  /// **'Sat'**
  String get day_saturday_short;

  /// Short abbreviation for Sunday in English.
  ///
  /// In en, this message translates to:
  /// **'Sun'**
  String get day_sunday_short;

  /// Title for error when a requested device cannot be found
  ///
  /// In en, this message translates to:
  /// **'Device Not Found!'**
  String get message_error_device_not_found_title;

  /// Indicates that the requested device is unavailable in the system
  ///
  /// In en, this message translates to:
  /// **'Requested device could not be found in the application.'**
  String get message_error_device_not_found_description;

  /// Label shown when a device is offline/disconnected
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get device_status_offline;

  /// Message shown when a device is not connected
  ///
  /// In en, this message translates to:
  /// **'Device is offline'**
  String get device_offline_message;

  /// Title shown on device offline overlay
  ///
  /// In en, this message translates to:
  /// **'Device Offline'**
  String get device_offline_title;

  /// Description shown on device offline overlay
  ///
  /// In en, this message translates to:
  /// **'Unable to communicate with this device. Check if the device is powered on and connected to your network.'**
  String get device_offline_description;

  /// Button label to retry connection to offline device
  ///
  /// In en, this message translates to:
  /// **'Retry Connection'**
  String get device_offline_retry;

  /// Shows when device was last online
  ///
  /// In en, this message translates to:
  /// **'Last seen {time}'**
  String device_offline_last_seen(String time);

  /// Offline state line on tiles, heroes and device details (docs/display-ui-design-spec.md §7)
  ///
  /// In en, this message translates to:
  /// **'Offline · last seen {time}'**
  String device_offline_line(String time);

  /// Offline note on a device hero or detail: the controls do nothing until the device is back
  ///
  /// In en, this message translates to:
  /// **'Controls are paused until the device is back'**
  String get device_offline_paused;

  /// Short offline note on Compact panels
  ///
  /// In en, this message translates to:
  /// **'Controls paused'**
  String get device_offline_paused_short;

  /// Label of a device detail's list of channels
  ///
  /// In en, this message translates to:
  /// **'Channels'**
  String get device_channels;

  /// Empty state of a device detail with no controllable channel
  ///
  /// In en, this message translates to:
  /// **'No controls for this device'**
  String get device_detail_no_controls;

  /// Label of a light group's last command outcome
  ///
  /// In en, this message translates to:
  /// **'Group command'**
  String get lighting_group_command;

  /// Playback state of a media device: paused
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get media_status_paused;

  /// Playback state of a media device: stopped
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get media_status_stopped;

  /// Hero line of a media device detail while its sound is muted
  ///
  /// In en, this message translates to:
  /// **'Muted'**
  String get media_muted;

  /// Brightness of a TV or projector picture in the media device detail
  ///
  /// In en, this message translates to:
  /// **'Brightness'**
  String get media_brightness;

  /// Minus button of a stepper or the thermostat dial, for screen readers
  ///
  /// In en, this message translates to:
  /// **'Decrease'**
  String get control_decrease;

  /// Plus button of a stepper or the thermostat dial, for screen readers
  ///
  /// In en, this message translates to:
  /// **'Increase'**
  String get control_increase;

  /// Mode chip label that names its domain, e.g. Lights mode: Relax
  ///
  /// In en, this message translates to:
  /// **'{title}: {mode}'**
  String mode_chip_label(String title, String mode);

  /// Title of the lighting mode chip and popup
  ///
  /// In en, this message translates to:
  /// **'Lights mode'**
  String get mode_title_lights;

  /// Title of the climate mode chip and popup
  ///
  /// In en, this message translates to:
  /// **'Climate mode'**
  String get mode_title_climate;

  /// Title of the shading mode chip and popup
  ///
  /// In en, this message translates to:
  /// **'Shading mode'**
  String get mode_title_shading;

  /// Title of the energy range chip and popup
  ///
  /// In en, this message translates to:
  /// **'Energy range'**
  String get mode_title_energy;

  /// Current reading under the thermostat dial target, e.g. Now 21.4°
  ///
  /// In en, this message translates to:
  /// **'Now {value}'**
  String dial_now(String value);

  /// Screen-reader label of the heat (first) thumb on a two-setpoint thermostat dial
  ///
  /// In en, this message translates to:
  /// **'Heating setpoint'**
  String get dial_heat_setpoint;

  /// Screen-reader label of the cool (second) thumb on a two-setpoint thermostat dial
  ///
  /// In en, this message translates to:
  /// **'Cooling setpoint'**
  String get dial_cool_setpoint;

  /// Screen-reader label of a temperature dial when its screen gives none
  ///
  /// In en, this message translates to:
  /// **'Target temperature'**
  String get dial_target_temperature;

  /// Screen-reader label of a non-temperature dial when its screen gives none
  ///
  /// In en, this message translates to:
  /// **'Target value'**
  String get dial_target_value;

  /// Screen-reader state of a control whose command is still being sent
  ///
  /// In en, this message translates to:
  /// **'Sending'**
  String get control_state_pending;

  /// Screen-reader state of a control whose command was never confirmed
  ///
  /// In en, this message translates to:
  /// **'Not confirmed'**
  String get control_state_unconfirmed;

  /// Message shown when devices are skipped due to being offline
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Skipped 1 offline device} other{Skipped {count} offline devices}}'**
  String devices_offline_skipped(int count);

  /// Message shown when all targeted devices are offline
  ///
  /// In en, this message translates to:
  /// **'All devices are offline'**
  String get all_devices_offline;

  /// Time ago label for less than a minute
  ///
  /// In en, this message translates to:
  /// **'just now'**
  String get time_ago_just_now;

  /// Time ago label for minutes
  ///
  /// In en, this message translates to:
  /// **'{count} min ago'**
  String time_ago_minutes(int count);

  /// Time ago label for hours
  ///
  /// In en, this message translates to:
  /// **'{count} h ago'**
  String time_ago_hours(int count);

  /// Time ago label for days
  ///
  /// In en, this message translates to:
  /// **'{count} d ago'**
  String time_ago_days(int count);

  /// Medium time ago label for minutes
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 minute ago} other{{count} minutes ago}}'**
  String time_ago_medium_minutes(int count);

  /// Medium time ago label for hours
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 hour ago} other{{count} hours ago}}'**
  String time_ago_medium_hours(int count);

  /// Medium time ago label for days
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day ago} other{{count} days ago}}'**
  String time_ago_medium_days(int count);

  /// Full time ago label for minutes (same as medium, no sub-unit)
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 minute ago} other{{count} minutes ago}}'**
  String time_ago_full_minutes(int count);

  /// Full time ago label for hours and minutes
  ///
  /// In en, this message translates to:
  /// **'{hours, plural, =1{1 hour} other{{hours} hours}} {minutes, plural, =1{1 minute} other{{minutes} minutes}} ago'**
  String time_ago_full_hours_minutes(int hours, int minutes);

  /// Full time ago label for hours only (no remaining minutes)
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 hour ago} other{{count} hours ago}}'**
  String time_ago_full_hours(int count);

  /// Full time ago label for days and hours
  ///
  /// In en, this message translates to:
  /// **'{days, plural, =1{1 day} other{{days} days}} {hours, plural, =1{1 hour} other{{hours} hours}} ago'**
  String time_ago_full_days_hours(int days, int hours);

  /// Full time ago label for days only (no remaining hours)
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day ago} other{{count} days ago}}'**
  String time_ago_full_days(int count);

  /// Message shown when a device has configuration problems
  ///
  /// In en, this message translates to:
  /// **'Configuration issue'**
  String get device_config_issue;

  /// Button label to open device details
  ///
  /// In en, this message translates to:
  /// **'Device Details'**
  String get device_details;

  /// Title for total energy consumption
  ///
  /// In en, this message translates to:
  /// **'Energy Consumption'**
  String get electrical_energy_consumption_title;

  /// Detailed description of energy consumption measurement
  ///
  /// In en, this message translates to:
  /// **'Total energy consumed over time'**
  String get electrical_energy_consumption_description;

  /// Title for the average power draw over last reporting interval
  ///
  /// In en, this message translates to:
  /// **'Average Power'**
  String get electrical_energy_average_power_title;

  /// Detailed description of average power measurement in watts
  ///
  /// In en, this message translates to:
  /// **'Average power draw over the last reporting interval'**
  String get electrical_energy_average_power_description;

  /// Title for cumulative PV energy production
  ///
  /// In en, this message translates to:
  /// **'Energy Production'**
  String get electrical_generation_production_title;

  /// Detailed description of cumulative energy production measurement
  ///
  /// In en, this message translates to:
  /// **'Total energy produced by the generation source'**
  String get electrical_generation_production_description;

  /// Title for instantaneous generation power output
  ///
  /// In en, this message translates to:
  /// **'Generation Power'**
  String get electrical_generation_power_title;

  /// Detailed description of instantaneous generation power output in watts
  ///
  /// In en, this message translates to:
  /// **'Current power output from the generation source'**
  String get electrical_generation_power_description;

  /// Title for the current flow measurement
  ///
  /// In en, this message translates to:
  /// **'Current'**
  String get electrical_power_current_title;

  /// Detailed description of current measurement in amperes
  ///
  /// In en, this message translates to:
  /// **'How much electricity is flowing'**
  String get electrical_power_current_description;

  /// Title for voltage measurement
  ///
  /// In en, this message translates to:
  /// **'Voltage'**
  String get electrical_power_voltage_title;

  /// Detailed description of voltage measurement in volts
  ///
  /// In en, this message translates to:
  /// **'The strength of the electricity'**
  String get electrical_power_voltage_description;

  /// Title for power measurement
  ///
  /// In en, this message translates to:
  /// **'Power'**
  String get electrical_power_power_title;

  /// Detailed description of power measurement in watts
  ///
  /// In en, this message translates to:
  /// **'How much energy is being used'**
  String get electrical_power_power_description;

  /// Title for electrical frequency
  ///
  /// In en, this message translates to:
  /// **'Frequency'**
  String get electrical_power_frequency_title;

  /// Detailed description of frequency measurement in hertz
  ///
  /// In en, this message translates to:
  /// **'How steady the electricity is'**
  String get electrical_power_frequency_description;

  /// Title for over current warning
  ///
  /// In en, this message translates to:
  /// **'Over Current'**
  String get electrical_power_over_current_title;

  /// Detailed description of over current warning
  ///
  /// In en, this message translates to:
  /// **'Warning: Too much electricity is flowing'**
  String get electrical_power_over_current_description;

  /// Title for over voltage warning
  ///
  /// In en, this message translates to:
  /// **'Over Voltage'**
  String get electrical_power_over_voltage_title;

  /// Detailed description of over voltage warning
  ///
  /// In en, this message translates to:
  /// **'Warning: Electricity is too strong'**
  String get electrical_power_over_voltage_description;

  /// Title for over power warning
  ///
  /// In en, this message translates to:
  /// **'Over Power'**
  String get electrical_power_over_power_title;

  /// Detailed description of over power warning
  ///
  /// In en, this message translates to:
  /// **'Warning: Power consumption is too high'**
  String get electrical_power_over_power_description;

  /// State when the light is turned on
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get light_state_on;

  /// Detailed description of the light being turned on
  ///
  /// In en, this message translates to:
  /// **'Light is on'**
  String get light_state_on_description;

  /// State when the light is turned off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get light_state_off;

  /// State when the light command failed
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get light_state_failed;

  /// Detailed description of the light being off (singular)
  ///
  /// In en, this message translates to:
  /// **'Light is off'**
  String get light_state_off_description;

  /// Description of the current brightness level
  ///
  /// In en, this message translates to:
  /// **'Current brightness'**
  String get light_state_brightness_description;

  /// Description when devices in a group have different brightness values
  ///
  /// In en, this message translates to:
  /// **'Devices have different values'**
  String get light_state_mixed_description;

  /// Description shown while waiting for devices to sync after a command
  ///
  /// In en, this message translates to:
  /// **'Syncing devices...'**
  String get light_state_syncing_description;

  /// Description shown when devices in a group are initially out of sync
  ///
  /// In en, this message translates to:
  /// **'Devices are not synced'**
  String get light_state_not_synced_description;

  /// Name for main lighting role (ceiling lights, primary illumination)
  ///
  /// In en, this message translates to:
  /// **'Main'**
  String get light_role_main;

  /// Name for task lighting role (desk lamps, reading lights)
  ///
  /// In en, this message translates to:
  /// **'Task'**
  String get light_role_task;

  /// Name for ambient lighting role (wall sconces, mood lighting)
  ///
  /// In en, this message translates to:
  /// **'Ambient'**
  String get light_role_ambient;

  /// Name for accent lighting role (floor lamps, decorative lights)
  ///
  /// In en, this message translates to:
  /// **'Accent'**
  String get light_role_accent;

  /// Name for night lighting role (nightlights, low-level lighting)
  ///
  /// In en, this message translates to:
  /// **'Night'**
  String get light_role_night;

  /// Name for other/uncategorized lighting role
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get light_role_other;

  /// Name for hidden lighting role (excluded from UI)
  ///
  /// In en, this message translates to:
  /// **'Hidden'**
  String get light_role_hidden;

  /// Description for role detail when lights are on (plural)
  ///
  /// In en, this message translates to:
  /// **'Lights are on'**
  String get light_role_on_description;

  /// Description for role detail when all lights are off (plural)
  ///
  /// In en, this message translates to:
  /// **'Lights are off'**
  String get light_role_off_description;

  /// Description for role detail when lights failed to sync after a command
  ///
  /// In en, this message translates to:
  /// **'Lights failed to sync'**
  String get light_role_not_synced_description;

  /// Description for role detail when lights are actively syncing
  ///
  /// In en, this message translates to:
  /// **'Lights are syncing'**
  String get light_role_syncing_description;

  /// Description for role detail when lights intentionally have different values
  ///
  /// In en, this message translates to:
  /// **'Lights have different values'**
  String get light_role_mixed_description;

  /// Short label for a device that is out of sync with the target value
  ///
  /// In en, this message translates to:
  /// **'Out of sync'**
  String get light_state_out_of_sync;

  /// Mode when the light is off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get light_mode_off;

  /// Mode when the light is on
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get light_mode_on;

  /// Mode for adjusting brightness
  ///
  /// In en, this message translates to:
  /// **'Brightness'**
  String get light_mode_brightness;

  /// Mode for adjusting color
  ///
  /// In en, this message translates to:
  /// **'Color'**
  String get light_mode_color;

  /// Mode for adjusting color temperature
  ///
  /// In en, this message translates to:
  /// **'Temperature'**
  String get light_mode_temperature;

  /// Mode for adjusting color saturation
  ///
  /// In en, this message translates to:
  /// **'Saturation'**
  String get light_mode_saturation;

  /// Mode for adjusting white color
  ///
  /// In en, this message translates to:
  /// **'White'**
  String get light_mode_white;

  /// Mode for selecting predefined color swatches
  ///
  /// In en, this message translates to:
  /// **'Swatches'**
  String get light_mode_swatches;

  /// Status label on the 'more' tile when scenes overflow the grid in landscape
  ///
  /// In en, this message translates to:
  /// **'More scenes'**
  String get lights_more_scenes;

  /// Title displayed for the thermostat state section
  ///
  /// In en, this message translates to:
  /// **'Thermostat state'**
  String get thermostat_state_title;

  /// Displays the user-configured target temperature
  ///
  /// In en, this message translates to:
  /// **'Configured temperature'**
  String get thermostat_state_configured_temperature_description;

  /// Displays the current room temperature
  ///
  /// In en, this message translates to:
  /// **'Current temperature'**
  String get thermostat_state_current_temperature_description;

  /// Displays the current room humidity level
  ///
  /// In en, this message translates to:
  /// **'Current humidity'**
  String get thermostat_state_current_humidity_description;

  /// Indicates whether the child lock is active
  ///
  /// In en, this message translates to:
  /// **'Child lock'**
  String get thermostat_child_lock_title;

  /// Indicates an open window detected near the thermostat
  ///
  /// In en, this message translates to:
  /// **'Window is opened'**
  String get thermostat_openings_state_title;

  /// Displays that the thermostat is disabled due to an open window
  ///
  /// In en, this message translates to:
  /// **'Thermostat is disabled'**
  String get thermostat_openings_state_description;

  /// Label for window contact sensor
  ///
  /// In en, this message translates to:
  /// **'Window'**
  String get contact_sensor_window;

  /// Contact sensor state when window/door is open
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get contact_sensor_open;

  /// Contact sensor state when window/door is closed
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get contact_sensor_closed;

  /// Leak sensor state when water is detected
  ///
  /// In en, this message translates to:
  /// **'Detected'**
  String get leak_sensor_detected;

  /// Leak sensor state when no water is detected
  ///
  /// In en, this message translates to:
  /// **'Dry'**
  String get leak_sensor_dry;

  /// Indicates the child lock is active
  ///
  /// In en, this message translates to:
  /// **'Locked'**
  String get thermostat_lock_locked;

  /// Indicates the child lock is not active
  ///
  /// In en, this message translates to:
  /// **'Unlocked'**
  String get thermostat_lock_unlocked;

  /// Section label for climate mode selection
  ///
  /// In en, this message translates to:
  /// **'Mode'**
  String get thermostat_mode_label;

  /// Thermostat is turned off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get thermostat_mode_off;

  /// Thermostat is set to heating mode
  ///
  /// In en, this message translates to:
  /// **'Heat'**
  String get thermostat_mode_heat;

  /// Thermostat is set to cooling mode
  ///
  /// In en, this message translates to:
  /// **'Cool'**
  String get thermostat_mode_cool;

  /// Thermostat automatically adjusts between heating and cooling
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get thermostat_mode_auto;

  /// Thermostat is set to manual adjustment mode
  ///
  /// In en, this message translates to:
  /// **'Manual'**
  String get thermostat_mode_manual;

  /// Represents the minimum adjustable temperature
  ///
  /// In en, this message translates to:
  /// **'min'**
  String get thermostat_min;

  /// Represents the maximum adjustable temperature
  ///
  /// In en, this message translates to:
  /// **'max'**
  String get thermostat_max;

  /// Label for the target temperature in the climate hero card
  ///
  /// In en, this message translates to:
  /// **'Target'**
  String get thermostat_target_label;

  /// Indicates the thermostat is turned off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get thermostat_state_off;

  /// Indicates the thermostat is actively heating the space
  ///
  /// In en, this message translates to:
  /// **'Heating'**
  String get thermostat_state_heating;

  /// Indicates the thermostat is actively heating to a target temperature
  ///
  /// In en, this message translates to:
  /// **'Heating to {temperature}'**
  String thermostat_state_heating_to(String temperature);

  /// Indicates the thermostat is actively cooling the space
  ///
  /// In en, this message translates to:
  /// **'Cooling'**
  String get thermostat_state_cooling;

  /// Indicates the thermostat is actively cooling to a target temperature
  ///
  /// In en, this message translates to:
  /// **'Cooling to {temperature}'**
  String thermostat_state_cooling_to(String temperature);

  /// Indicates the thermostat is in idle state
  ///
  /// In en, this message translates to:
  /// **'Idling'**
  String get thermostat_state_idling;

  /// Indicates the thermostat is idle at a target temperature
  ///
  /// In en, this message translates to:
  /// **'Idle at {temperature}'**
  String thermostat_state_idle_at(String temperature);

  /// Displays an error when the thermostat configuration is invalid
  ///
  /// In en, this message translates to:
  /// **'This thermostat device is wrongly configured.'**
  String get thermostat_with_invalid_configuration;

  /// Indicates that a device or feature is turned on
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get on_state_on;

  /// Indicates that a device or feature is turned off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get on_state_off;

  /// Hint text shown on power button when device is off
  ///
  /// In en, this message translates to:
  /// **'Tap to turn on'**
  String get power_hint_tap_to_turn_on;

  /// Hint text shown on power button when device is on
  ///
  /// In en, this message translates to:
  /// **'Tap to turn off'**
  String get power_hint_tap_to_turn_off;

  /// Title for the General Settings section.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get settings_general_settings_title;

  /// Button label for navigating to Display Settings.
  ///
  /// In en, this message translates to:
  /// **'Display'**
  String get settings_general_settings_button_display_settings;

  /// Button label for navigating to Language Settings.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get settings_general_settings_button_language_settings;

  /// Button label for navigating to Audio Settings.
  ///
  /// In en, this message translates to:
  /// **'Audio'**
  String get settings_general_settings_button_audio_settings;

  /// Button label for navigating to Weather Settings.
  ///
  /// In en, this message translates to:
  /// **'Weather'**
  String get settings_general_settings_button_weather_settings;

  /// Button label for navigating to About Application section.
  ///
  /// In en, this message translates to:
  /// **'About'**
  String get settings_general_settings_button_about;

  /// Button label for navigating to Maintenance section.
  ///
  /// In en, this message translates to:
  /// **'Maintenance'**
  String get settings_general_settings_button_maintenance;

  /// Button label for navigating to Voice Activation settings section.
  ///
  /// In en, this message translates to:
  /// **'Voice activation'**
  String get settings_general_settings_button_voice_activation;

  /// Subtitle for the Voice Activation settings tile.
  ///
  /// In en, this message translates to:
  /// **'Voice activation'**
  String get settings_voice_activation_settings_title;

  /// Switch label when no qualified wake phrase exists.
  ///
  /// In en, this message translates to:
  /// **'Wake phrase'**
  String get settings_voice_activation_enable_label;

  /// Describe the command upload before opting in to local detection.
  ///
  /// In en, this message translates to:
  /// **'Sends speech after this phrase'**
  String get settings_voice_activation_enable_description;

  /// Manual voice alternative on an unsupported target.
  ///
  /// In en, this message translates to:
  /// **'Use the mic in Buddy to talk'**
  String get settings_voice_activation_manual;

  /// Keyword loading or inference failed and automatic capture stopped.
  ///
  /// In en, this message translates to:
  /// **'Model failed. Use the mic in Buddy'**
  String get settings_voice_activation_model_failed;

  /// Permission denied or microphone stream unavailable.
  ///
  /// In en, this message translates to:
  /// **'Check microphone access'**
  String get settings_voice_activation_input_failed;

  /// Label for the engine status indicator.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get settings_voice_activation_status_label;

  /// Status text when voice activation is stopped.
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get settings_voice_activation_status_stopped;

  /// Status text when listening for sound.
  ///
  /// In en, this message translates to:
  /// **'Listening'**
  String get settings_voice_activation_status_listening;

  /// Status text when recording after activation.
  ///
  /// In en, this message translates to:
  /// **'Recording'**
  String get settings_voice_activation_status_recording;

  /// Status text when processing recorded audio.
  ///
  /// In en, this message translates to:
  /// **'Processing'**
  String get settings_voice_activation_status_processing;

  /// Title for the Weather Settings section.
  ///
  /// In en, this message translates to:
  /// **'Weather'**
  String get settings_weather_settings_title;

  /// Title for the Maintenance section.
  ///
  /// In en, this message translates to:
  /// **'Maintenance'**
  String get settings_maintenance_title;

  /// Label for the restart action in Maintenance settings.
  ///
  /// In en, this message translates to:
  /// **'Restart panel'**
  String get settings_maintenance_restart_title;

  /// Description for the restart action, explaining its purpose.
  ///
  /// In en, this message translates to:
  /// **'The gateway on it restarts too'**
  String get settings_maintenance_restart_description;

  /// Title for the confirmation dialog when restarting the device.
  ///
  /// In en, this message translates to:
  /// **'Restart this panel?'**
  String get settings_maintenance_restart_confirm_title;

  /// Message displayed in the confirmation dialog for restarting the device.
  ///
  /// In en, this message translates to:
  /// **'The gateway on it restarts too, so the house can’t be controlled for about a minute.'**
  String get settings_maintenance_restart_confirm_description;

  /// Label for the power off action in Maintenance settings.
  ///
  /// In en, this message translates to:
  /// **'Power off'**
  String get settings_maintenance_power_off_title;

  /// Description for the power off action, explaining its purpose.
  ///
  /// In en, this message translates to:
  /// **'The gateway stops too. Needs a power cycle to start again'**
  String get settings_maintenance_power_off_description;

  /// Title for the confirmation dialog when powering off the device.
  ///
  /// In en, this message translates to:
  /// **'Power off this panel?'**
  String get settings_maintenance_power_off_confirm_title;

  /// Message displayed in the confirmation dialog for powering off the device.
  ///
  /// In en, this message translates to:
  /// **'The gateway on it stops too, so the house can’t be controlled until it is back on. It needs a power cycle to start again.'**
  String get settings_maintenance_power_off_confirm_description;

  /// Label for the factory reset action in Maintenance settings.
  ///
  /// In en, this message translates to:
  /// **'Factory reset'**
  String get settings_maintenance_factory_reset_title;

  /// Description for the factory reset action, explaining its purpose.
  ///
  /// In en, this message translates to:
  /// **'Erases the panel and its gateway'**
  String get settings_maintenance_factory_reset_description;

  /// Title for the confirmation dialog when performing a factory reset.
  ///
  /// In en, this message translates to:
  /// **'Reset this panel?'**
  String get settings_maintenance_factory_reset_confirm_title;

  /// Message displayed in the confirmation dialog for performing a factory reset.
  ///
  /// In en, this message translates to:
  /// **'It erases all data on this panel and on its gateway. This can’t be undone.'**
  String get settings_maintenance_factory_reset_confirm_description;

  /// Opens the Android Home app picker.
  ///
  /// In en, this message translates to:
  /// **'Android Home'**
  String get android_home_title;

  /// Button to offer the panel in Android Home settings.
  ///
  /// In en, this message translates to:
  /// **'Choose'**
  String get android_home_choose;

  /// Confirm before making Smart Panel an eligible Home app.
  ///
  /// In en, this message translates to:
  /// **'Offer Smart Panel as a Home app? Choose it in Android to use it. To switch back, choose the original launcher here.'**
  String get android_home_offer;

  /// Disabled Home action when a connection error covers the inactivity lock.
  ///
  /// In en, this message translates to:
  /// **'Android Home after unlock'**
  String get android_home_locked;

  /// Android cannot offer a safe Home picker.
  ///
  /// In en, this message translates to:
  /// **'Home settings unavailable'**
  String get android_home_unavailable;

  /// Unavailable gateway during startup. Retries continue automatically.
  ///
  /// In en, this message translates to:
  /// **'The panel will keep trying. Check the network and gateway.'**
  String get startup_retry_message;

  /// A new configured gateway cannot use the saved pairing.
  ///
  /// In en, this message translates to:
  /// **'The saved gateway address is missing or has changed. Pair this panel again.'**
  String get startup_gateway_changed;

  /// The panel could not read or remove its pairing. Setup can be retried locally.
  ///
  /// In en, this message translates to:
  /// **'Could not clear the pairing. Try setup again.'**
  String get startup_forget_failed;

  /// Registration is closed. Automatic retries are paused.
  ///
  /// In en, this message translates to:
  /// **'Turn on “Permit join” in the admin app, then try again.'**
  String get startup_registration_closed;

  /// The gateway rejected a duplicate registration.
  ///
  /// In en, this message translates to:
  /// **'This panel is already registered. Ask the administrator to check its registration.'**
  String get startup_registration_conflict;

  /// Confirm clearing the current pairing to discover a different gateway.
  ///
  /// In en, this message translates to:
  /// **'Forget this gateway and pair again? This also resets language, theme, accent color and screen-off settings.'**
  String get startup_forget_gateway;

  /// Section heading for system maintenance actions.
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get settings_maintenance_system_heading;

  /// Section heading for dangerous maintenance actions.
  ///
  /// In en, this message translates to:
  /// **'Danger'**
  String get settings_maintenance_danger_heading;

  /// Description for the restart action in gateway mode, targeting the display only.
  ///
  /// In en, this message translates to:
  /// **'Only this display restarts'**
  String get settings_maintenance_restart_display_description;

  /// Title for the confirmation dialog when restarting the display in gateway mode.
  ///
  /// In en, this message translates to:
  /// **'Restart this panel?'**
  String get settings_maintenance_restart_display_confirm_title;

  /// Message displayed in the confirmation dialog for restarting the display in gateway mode.
  ///
  /// In en, this message translates to:
  /// **'Only this display restarts. It takes about a minute.'**
  String get settings_maintenance_restart_display_confirm_description;

  /// Description for the power off action in gateway mode, targeting the display only.
  ///
  /// In en, this message translates to:
  /// **'Needs a power cycle to start again'**
  String get settings_maintenance_power_off_display_description;

  /// Title for the confirmation dialog when powering off the display in gateway mode.
  ///
  /// In en, this message translates to:
  /// **'Power off this panel?'**
  String get settings_maintenance_power_off_display_confirm_title;

  /// Message displayed in the confirmation dialog for powering off the display in gateway mode.
  ///
  /// In en, this message translates to:
  /// **'It needs a power cycle to start again. The rest of the house keeps working.'**
  String get settings_maintenance_power_off_display_confirm_description;

  /// Description for the factory reset action in gateway mode, targeting the display only.
  ///
  /// In en, this message translates to:
  /// **'Leaves the gateway and forgets the room'**
  String get settings_maintenance_factory_reset_display_description;

  /// Title for the confirmation dialog when performing a factory reset on the display in gateway mode.
  ///
  /// In en, this message translates to:
  /// **'Reset this panel?'**
  String get settings_maintenance_factory_reset_display_confirm_title;

  /// Message displayed in the confirmation dialog for performing a factory reset on the display in gateway mode.
  ///
  /// In en, this message translates to:
  /// **'It leaves the gateway, forgets its room and erases all data on this panel. Devices are not affected. This can’t be undone.'**
  String get settings_maintenance_factory_reset_display_confirm_description;

  /// Title for the Language Settings section.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get settings_language_settings_title;

  /// Label for selecting the preferred language.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get settings_language_settings_language_title;

  /// Label for selecting the timezone.
  ///
  /// In en, this message translates to:
  /// **'Timezone'**
  String get settings_language_settings_timezone_title;

  /// Label for selecting the time format.
  ///
  /// In en, this message translates to:
  /// **'Time format'**
  String get settings_language_settings_time_format_title;

  /// Title for the number format setting.
  ///
  /// In en, this message translates to:
  /// **'Number format'**
  String get settings_language_settings_number_format_title;

  /// Label for comma-dot number format (US/UK style).
  ///
  /// In en, this message translates to:
  /// **'1,234.56'**
  String get number_format_comma_dot;

  /// Label for dot-comma number format (German style).
  ///
  /// In en, this message translates to:
  /// **'1.234,56'**
  String get number_format_dot_comma;

  /// Label for space-comma number format (French/Czech style).
  ///
  /// In en, this message translates to:
  /// **'1 234,56'**
  String get number_format_space_comma;

  /// Label for no-grouping number format.
  ///
  /// In en, this message translates to:
  /// **'1234.56'**
  String get number_format_none;

  /// Title for the Display Settings section.
  ///
  /// In en, this message translates to:
  /// **'Display'**
  String get settings_display_settings_title;

  /// Label for selecting the theme mode.
  ///
  /// In en, this message translates to:
  /// **'Theme'**
  String get settings_display_settings_theme_mode_title;

  /// Label for the accent colour picker in display settings.
  ///
  /// In en, this message translates to:
  /// **'Accent color'**
  String get settings_display_settings_accent_title;

  /// Caption of the accent preview row.
  ///
  /// In en, this message translates to:
  /// **'Preview'**
  String get settings_display_settings_accent_preview;

  /// Sample button label in the accent preview.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get settings_display_settings_accent_preview_button;

  /// Sample selected-chip label in the accent preview.
  ///
  /// In en, this message translates to:
  /// **'Selected'**
  String get settings_display_settings_accent_preview_chip;

  /// Name of the blue accent colour.
  ///
  /// In en, this message translates to:
  /// **'Blue'**
  String get accent_blue;

  /// Name of the teal accent colour.
  ///
  /// In en, this message translates to:
  /// **'Teal'**
  String get accent_teal;

  /// Name of the sage accent colour.
  ///
  /// In en, this message translates to:
  /// **'Sage'**
  String get accent_sage;

  /// Name of the terracotta accent colour.
  ///
  /// In en, this message translates to:
  /// **'Terracotta'**
  String get accent_terracotta;

  /// Name of the rose accent colour.
  ///
  /// In en, this message translates to:
  /// **'Rose'**
  String get accent_rose;

  /// Name of the violet accent colour.
  ///
  /// In en, this message translates to:
  /// **'Violet'**
  String get accent_violet;

  /// Name of the sand accent colour.
  ///
  /// In en, this message translates to:
  /// **'Sand'**
  String get accent_sand;

  /// Name of the graphite accent colour.
  ///
  /// In en, this message translates to:
  /// **'Graphite'**
  String get accent_graphite;

  /// Label for adjusting the display brightness.
  ///
  /// In en, this message translates to:
  /// **'Brightness'**
  String get settings_display_settings_brightness_title;

  /// Label for setting the screen lock delay.
  ///
  /// In en, this message translates to:
  /// **'Screen lock delay'**
  String get settings_display_settings_screen_lock_title;

  /// Label for enabling or disabling the screen saver.
  ///
  /// In en, this message translates to:
  /// **'Screen saver'**
  String get settings_display_settings_screen_saver_title;

  /// Description explaining the screen saver setting.
  ///
  /// In en, this message translates to:
  /// **'Flip clock after the lock delay'**
  String get settings_display_settings_screen_saver_description;

  /// Title of the switch that shows a doorbell's ring on this panel
  ///
  /// In en, this message translates to:
  /// **'Show doorbell rings'**
  String get settings_display_settings_doorbell_overlay_title;

  /// What the switch for doorbell rings does
  ///
  /// In en, this message translates to:
  /// **'Wake this display and show the doorbell\'s camera when someone rings.'**
  String get settings_display_settings_doorbell_overlay_description;

  /// Label for enabling physical screen power off when idle.
  ///
  /// In en, this message translates to:
  /// **'Screen power off'**
  String get settings_display_settings_screen_power_off_title;

  /// Description explaining the screen power off setting.
  ///
  /// In en, this message translates to:
  /// **'Turn off the display when screen is locked.'**
  String get settings_display_settings_screen_power_off_description;

  /// Section heading for display-level unit override settings.
  ///
  /// In en, this message translates to:
  /// **'Units'**
  String get settings_display_settings_unit_overrides_section;

  /// Label for temperature unit override on display.
  ///
  /// In en, this message translates to:
  /// **'Temperature'**
  String get settings_display_settings_temperature_unit_title;

  /// Label for wind speed unit override on display.
  ///
  /// In en, this message translates to:
  /// **'Wind'**
  String get settings_display_settings_wind_speed_unit_title;

  /// Label for pressure unit override on display.
  ///
  /// In en, this message translates to:
  /// **'Pressure'**
  String get settings_display_settings_pressure_unit_title;

  /// Label for precipitation unit override on display.
  ///
  /// In en, this message translates to:
  /// **'Precipitation'**
  String get settings_display_settings_precipitation_unit_title;

  /// Label for distance unit override on display.
  ///
  /// In en, this message translates to:
  /// **'Distance'**
  String get settings_display_settings_distance_unit_title;

  /// Title for the Audio Settings section.
  ///
  /// In en, this message translates to:
  /// **'Audio'**
  String get settings_audio_settings_title;

  /// Label for enabling or disabling the speaker.
  ///
  /// In en, this message translates to:
  /// **'Speaker'**
  String get settings_audio_settings_speaker_title;

  /// Label for adjusting the speaker volume.
  ///
  /// In en, this message translates to:
  /// **'Volume'**
  String get settings_audio_settings_speaker_volume_title;

  /// Label for enabling or disabling the microphone.
  ///
  /// In en, this message translates to:
  /// **'Microphone'**
  String get settings_audio_settings_microphone_title;

  /// Label for adjusting the microphone volume.
  ///
  /// In en, this message translates to:
  /// **'Input level'**
  String get settings_audio_settings_microphone_volume_title;

  /// Message shown when the display doesn't support audio.
  ///
  /// In en, this message translates to:
  /// **'This display does not support audio input or output.'**
  String get settings_audio_settings_no_support;

  /// Title for the About Application section.
  ///
  /// In en, this message translates to:
  /// **'About'**
  String get settings_about_title;

  /// Heading for the developer information section.
  ///
  /// In en, this message translates to:
  /// **'Developer'**
  String get settings_about_developed_by_heading;

  /// Heading for the license information section.
  ///
  /// In en, this message translates to:
  /// **'License'**
  String get settings_about_license_heading;

  /// Button label for viewing license details.
  ///
  /// In en, this message translates to:
  /// **'View'**
  String get settings_about_show_license_button;

  /// Label for displaying the device's IP address.
  ///
  /// In en, this message translates to:
  /// **'IP address'**
  String get settings_about_ip_address_title;

  /// Label for displaying the device's MAC address.
  ///
  /// In en, this message translates to:
  /// **'MAC address'**
  String get settings_about_mac_address_title;

  /// Label for displaying the device's CPU usage.
  ///
  /// In en, this message translates to:
  /// **'CPU'**
  String get settings_about_cpu_usage_title;

  /// Label for displaying the device's memory usage.
  ///
  /// In en, this message translates to:
  /// **'Memory'**
  String get settings_about_memory_usage_title;

  ///
  ///
  /// In en, this message translates to:
  /// **'Weather forecast'**
  String get weather_forecast_title;

  ///
  ///
  /// In en, this message translates to:
  /// **'Feels like:'**
  String get weather_forecast_feels_like;

  ///
  ///
  /// In en, this message translates to:
  /// **'Humidity:'**
  String get weather_forecast_humidity;

  /// Label for rain section
  ///
  /// In en, this message translates to:
  /// **'Rain'**
  String get weather_detail_rain;

  /// Label for snow section
  ///
  /// In en, this message translates to:
  /// **'Snow'**
  String get weather_detail_snow;

  /// Label for sunrise time
  ///
  /// In en, this message translates to:
  /// **'Sunrise'**
  String get weather_detail_sunrise;

  /// Label for sunset time
  ///
  /// In en, this message translates to:
  /// **'Sunset'**
  String get weather_detail_sunset;

  /// Section heading for weather forecast
  ///
  /// In en, this message translates to:
  /// **'Forecast'**
  String get weather_detail_forecast;

  /// Message shown when weather is not configured
  ///
  /// In en, this message translates to:
  /// **'Weather is not set up'**
  String get weather_detail_not_configured;

  /// Label for today in forecast
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get weather_detail_today;

  /// Section heading for hourly forecast
  ///
  /// In en, this message translates to:
  /// **'Hourly forecast'**
  String get weather_detail_hourly_forecast;

  /// A thunderstorm accompanied by light rain.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm with light rain'**
  String get weather_condition_thunderstorm_with_light_rain;

  /// A thunderstorm with moderate rainfall.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm with rain'**
  String get weather_condition_thunderstorm_with_rain;

  /// A thunderstorm with intense rainfall.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm with heavy rain'**
  String get weather_condition_thunderstorm_with_heavy_rain;

  /// A weak thunderstorm with little or no precipitation.
  ///
  /// In en, this message translates to:
  /// **'Light thunderstorm'**
  String get weather_condition_light_thunderstorm;

  /// A storm with thunder, lightning, and rain.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm'**
  String get weather_condition_thunderstorm;

  /// A strong thunderstorm with intense lightning and rain.
  ///
  /// In en, this message translates to:
  /// **'Heavy thunderstorm'**
  String get weather_condition_heavy_thunderstorm;

  /// A thunderstorm with irregular cloud formations.
  ///
  /// In en, this message translates to:
  /// **'Ragged thunderstorm'**
  String get weather_condition_ragged_thunderstorm;

  /// A thunderstorm with very light drizzle.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm with light drizzle'**
  String get weather_condition_thunderstorm_with_light_drizzle;

  /// A thunderstorm with light rain showers.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm with drizzle'**
  String get weather_condition_thunderstorm_with_drizzle;

  /// A thunderstorm with steady, misty rain.
  ///
  /// In en, this message translates to:
  /// **'Thunderstorm with heavy drizzle'**
  String get weather_condition_thunderstorm_with_heavy_drizzle;

  /// A light and misty drizzle.
  ///
  /// In en, this message translates to:
  /// **'Light intensity drizzle'**
  String get weather_condition_light_intensity_drizzle;

  /// A light rain shower with fine drops.
  ///
  /// In en, this message translates to:
  /// **'Drizzle'**
  String get weather_condition_drizzle;

  /// A heavy drizzle with continuous light rain.
  ///
  /// In en, this message translates to:
  /// **'Heavy intensity drizzle'**
  String get weather_condition_heavy_intensity_drizzle;

  /// Light drizzle transitioning to rain.
  ///
  /// In en, this message translates to:
  /// **'Light intensity drizzle rain'**
  String get weather_condition_light_intensity_drizzle_rain;

  /// Drizzle mixed with light rain.
  ///
  /// In en, this message translates to:
  /// **'Drizzle rain'**
  String get weather_condition_drizzle_rain;

  /// Heavy drizzle transitioning to steady rain.
  ///
  /// In en, this message translates to:
  /// **'Heavy intensity drizzle rain'**
  String get weather_condition_heavy_intensity_drizzle_rain;

  /// Intermittent rain showers mixed with drizzle.
  ///
  /// In en, this message translates to:
  /// **'Shower rain and drizzle'**
  String get weather_condition_shower_rain_and_drizzle;

  /// Heavy rain showers mixed with drizzle.
  ///
  /// In en, this message translates to:
  /// **'Heavy shower rain and drizzle'**
  String get weather_condition_heavy_shower_rain_and_drizzle;

  /// Intermittent drizzle showers.
  ///
  /// In en, this message translates to:
  /// **'Shower drizzle'**
  String get weather_condition_shower_drizzle;

  /// A light rainfall.
  ///
  /// In en, this message translates to:
  /// **'Light rain'**
  String get weather_condition_light_rain;

  /// A steady rainfall of moderate intensity.
  ///
  /// In en, this message translates to:
  /// **'Moderate rain'**
  String get weather_condition_moderate_rain;

  /// A strong and continuous rain shower.
  ///
  /// In en, this message translates to:
  /// **'Heavy intensity rain'**
  String get weather_condition_heavy_intensity_rain;

  /// Intense, heavy rain with possible flooding.
  ///
  /// In en, this message translates to:
  /// **'Very heavy rain'**
  String get weather_condition_very_heavy_rain;

  /// Exceptionally heavy rainfall.
  ///
  /// In en, this message translates to:
  /// **'Extreme rain'**
  String get weather_condition_extreme_rain;

  /// Rain that freezes upon impact.
  ///
  /// In en, this message translates to:
  /// **'Freezing rain'**
  String get weather_condition_freezing_rain;

  /// Intermittent light rain showers.
  ///
  /// In en, this message translates to:
  /// **'Light intensity shower rain'**
  String get weather_condition_light_intensity_shower_rain;

  /// A rain shower that comes and goes.
  ///
  /// In en, this message translates to:
  /// **'Shower rain'**
  String get weather_condition_shower_rain;

  /// Heavy and intermittent rain showers.
  ///
  /// In en, this message translates to:
  /// **'Heavy intensity shower rain'**
  String get weather_condition_heavy_intensity_shower_rain;

  /// Irregular and scattered rain showers.
  ///
  /// In en, this message translates to:
  /// **'Ragged shower rain'**
  String get weather_condition_ragged_shower_rain;

  /// A light snowfall.
  ///
  /// In en, this message translates to:
  /// **'Light snow'**
  String get weather_condition_light_snow;

  /// A steady snowfall.
  ///
  /// In en, this message translates to:
  /// **'Snow'**
  String get weather_condition_snow;

  /// A heavy snowfall with accumulation.
  ///
  /// In en, this message translates to:
  /// **'Heavy snow'**
  String get weather_condition_heavy_snow;

  /// Frozen raindrops mixed with snow.
  ///
  /// In en, this message translates to:
  /// **'Sleet'**
  String get weather_condition_sleet;

  /// Light sleet in intermittent showers.
  ///
  /// In en, this message translates to:
  /// **'Light shower sleet'**
  String get weather_condition_light_shower_sleet;

  /// Sleet in intermittent showers.
  ///
  /// In en, this message translates to:
  /// **'Shower sleet'**
  String get weather_condition_shower_sleet;

  /// A mix of light rain and snow.
  ///
  /// In en, this message translates to:
  /// **'Light rain and snow'**
  String get weather_condition_light_rain_and_snow;

  /// Rain mixed with snow, typically seen in transition seasons.
  ///
  /// In en, this message translates to:
  /// **'Rain and snow'**
  String get weather_condition_rain_and_snow;

  /// Light snow showers occurring intermittently.
  ///
  /// In en, this message translates to:
  /// **'Light shower snow'**
  String get weather_condition_light_shower_snow;

  /// Intermittent snow showers.
  ///
  /// In en, this message translates to:
  /// **'Shower snow'**
  String get weather_condition_shower_snow;

  /// Heavy snow showers occurring in bursts.
  ///
  /// In en, this message translates to:
  /// **'Heavy shower snow'**
  String get weather_condition_heavy_shower_snow;

  /// A thin fog reducing visibility.
  ///
  /// In en, this message translates to:
  /// **'Mist'**
  String get weather_condition_mist;

  /// Smoke in the air reducing visibility.
  ///
  /// In en, this message translates to:
  /// **'Smoke'**
  String get weather_condition_smoke;

  /// Light atmospheric dust or pollution.
  ///
  /// In en, this message translates to:
  /// **'Haze'**
  String get weather_condition_haze;

  /// Thick mist reducing visibility.
  ///
  /// In en, this message translates to:
  /// **'Fog'**
  String get weather_condition_fog;

  /// Dust or sand in the air reducing visibility.
  ///
  /// In en, this message translates to:
  /// **'Sand'**
  String get weather_condition_sand;

  /// Fine dust particles in the air.
  ///
  /// In en, this message translates to:
  /// **'Dust'**
  String get weather_condition_dust;

  /// Fine particles of volcanic ash in the air.
  ///
  /// In en, this message translates to:
  /// **'Volcanic ash'**
  String get weather_condition_volcanic_ash;

  /// Sudden, strong gusts of wind with rain or snow.
  ///
  /// In en, this message translates to:
  /// **'Squalls'**
  String get weather_condition_squalls;

  /// A powerful rotating storm.
  ///
  /// In en, this message translates to:
  /// **'Tornado'**
  String get weather_condition_tornado;

  /// No clouds in the sky.
  ///
  /// In en, this message translates to:
  /// **'Clear sky'**
  String get weather_condition_clear_sky;

  /// A few scattered clouds.
  ///
  /// In en, this message translates to:
  /// **'Few clouds'**
  String get weather_condition_few_clouds;

  /// Clouds scattered throughout the sky.
  ///
  /// In en, this message translates to:
  /// **'Scattered clouds'**
  String get weather_condition_scattered_clouds;

  /// Mostly cloudy with some breaks of sun.
  ///
  /// In en, this message translates to:
  /// **'Broken clouds'**
  String get weather_condition_broken_clouds;

  /// Completely covered sky with clouds.
  ///
  /// In en, this message translates to:
  /// **'Overcast clouds'**
  String get weather_condition_overcast_clouds;

  ///
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get weather_condition_unknown;

  /// Title displayed while searching for gateways
  ///
  /// In en, this message translates to:
  /// **'Looking for your gateway'**
  String get discovery_searching_title;

  /// Message showing how many gateways were found during search
  ///
  /// In en, this message translates to:
  /// **'{count} found so far'**
  String discovery_found_count(int count);

  /// Title when gateways are found and user needs to select one
  ///
  /// In en, this message translates to:
  /// **'Choose your gateway'**
  String get discovery_select_title;

  /// Title when no gateways are found
  ///
  /// In en, this message translates to:
  /// **'No gateway found'**
  String get discovery_not_found_title;

  /// Description when no gateways are found
  ///
  /// In en, this message translates to:
  /// **'Check that the gateway is on and on the same network as this panel.'**
  String get discovery_not_found_description;

  /// Title when discovery fails with an error
  ///
  /// In en, this message translates to:
  /// **'The search did not finish'**
  String get discovery_error_title;

  /// Description when discovery fails with an error
  ///
  /// In en, this message translates to:
  /// **'Check the panel\'s network connection, then try again.'**
  String get discovery_error_description;

  /// Title when connecting to a gateway
  ///
  /// In en, this message translates to:
  /// **'Connecting'**
  String get discovery_connecting_title;

  /// Title for manual gateway address entry
  ///
  /// In en, this message translates to:
  /// **'Enter the gateway address'**
  String get discovery_manual_entry_title;

  /// Hint text for gateway address input field
  ///
  /// In en, this message translates to:
  /// **'192.168.1.100:3000'**
  String get discovery_manual_entry_hint;

  /// Label for gateway address input field
  ///
  /// In en, this message translates to:
  /// **'Gateway address'**
  String get discovery_manual_entry_label;

  /// Help text for manual gateway address entry
  ///
  /// In en, this message translates to:
  /// **'For example 192.168.1.100:3000 or gateway.local.'**
  String get discovery_manual_entry_help;

  /// Warning message when gateway address is empty
  ///
  /// In en, this message translates to:
  /// **'Please enter a gateway address'**
  String get discovery_validation_empty;

  /// Error message when gateway address is invalid
  ///
  /// In en, this message translates to:
  /// **'Invalid address. Enter a valid IP address or hostname.'**
  String get discovery_validation_invalid;

  /// Back button text
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get discovery_button_back;

  /// Connect button text
  ///
  /// In en, this message translates to:
  /// **'Connect'**
  String get discovery_button_connect;

  /// Label for rescan button in discovery screen
  ///
  /// In en, this message translates to:
  /// **'Search again'**
  String get discovery_button_rescan;

  /// Rescan button text
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get discovery_button_try_again;

  /// Manual entry button text
  ///
  /// In en, this message translates to:
  /// **'Enter address'**
  String get discovery_button_manual;

  /// Cancel search button text
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get discovery_button_cancel;

  /// Title for room selection screen during onboarding
  ///
  /// In en, this message translates to:
  /// **'Which room is this panel in?'**
  String get room_selection_title;

  /// Confirm room selection button text
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get room_selection_button_confirm;

  /// Loading text while saving room assignment
  ///
  /// In en, this message translates to:
  /// **'Saving'**
  String get room_selection_saving;

  /// Error message when room assignment fails
  ///
  /// In en, this message translates to:
  /// **'The room was not saved. Try again.'**
  String get room_selection_error;

  /// Title shown when no rooms exist in the backend
  ///
  /// In en, this message translates to:
  /// **'No rooms yet'**
  String get room_selection_empty_title;

  /// Description shown when no rooms exist in the backend
  ///
  /// In en, this message translates to:
  /// **'Create a room in the admin app, then check again.'**
  String get room_selection_empty_description;

  /// Success message when an action completes
  ///
  /// In en, this message translates to:
  /// **'Action completed successfully'**
  String get action_success;

  /// Title for the lighting controls section on space page
  ///
  /// In en, this message translates to:
  /// **'Lighting Controls'**
  String get space_lighting_controls_title;

  /// Label for the off lighting mode button
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get space_lighting_mode_off;

  /// Label for the work lighting mode button
  ///
  /// In en, this message translates to:
  /// **'Work'**
  String get space_lighting_mode_work;

  /// Label for the relax lighting mode button
  ///
  /// In en, this message translates to:
  /// **'Relax'**
  String get space_lighting_mode_relax;

  /// Label for the night lighting mode button
  ///
  /// In en, this message translates to:
  /// **'Night'**
  String get space_lighting_mode_night;

  /// Title for the devices section on space page
  ///
  /// In en, this message translates to:
  /// **'Devices'**
  String get space_devices_title;

  /// Placeholder text when no devices are displayed
  ///
  /// In en, this message translates to:
  /// **'Devices in this space will be displayed here'**
  String get space_devices_placeholder;

  /// Title for the climate controls section on space page
  ///
  /// In en, this message translates to:
  /// **'Climate'**
  String get space_climate_controls_title;

  /// Label for current temperature display
  ///
  /// In en, this message translates to:
  /// **'Current'**
  String get space_climate_current_label;

  /// Label for target temperature display
  ///
  /// In en, this message translates to:
  /// **'Target'**
  String get space_climate_target_label;

  /// Section header for auxiliary climate devices
  ///
  /// In en, this message translates to:
  /// **'Auxiliary'**
  String get climate_role_auxiliary;

  /// Hint text for tapping on climate dial
  ///
  /// In en, this message translates to:
  /// **'Tap for details'**
  String get climate_tap_for_details;

  /// Section header for ventilation devices (fans, purifiers)
  ///
  /// In en, this message translates to:
  /// **'Ventilation'**
  String get climate_role_ventilation;

  /// Section header for humidity control devices
  ///
  /// In en, this message translates to:
  /// **'Humidity Control'**
  String get climate_role_humidity;

  /// Section header for other climate devices
  ///
  /// In en, this message translates to:
  /// **'Other Devices'**
  String get climate_role_other;

  /// Message shown when a suggestion is applied
  ///
  /// In en, this message translates to:
  /// **'Suggestion applied'**
  String get space_suggestion_applied;

  /// Message shown when a suggestion is dismissed
  ///
  /// In en, this message translates to:
  /// **'Suggestion dismissed'**
  String get space_suggestion_dismissed;

  /// Message shown when an action is undone
  ///
  /// In en, this message translates to:
  /// **'Action undone'**
  String get space_undo_success;

  /// Label for the undo button
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get space_undo_button;

  /// Title shown when space has no controllable devices
  ///
  /// In en, this message translates to:
  /// **'Display Is Ready'**
  String get space_empty_state_title;

  /// Description shown when space has no controllable devices
  ///
  /// In en, this message translates to:
  /// **'To add devices and controls, set up \"{spaceName}\" through the administration.'**
  String space_empty_state_description(String spaceName);

  /// Title shown when space only has sensors
  ///
  /// In en, this message translates to:
  /// **'Sensors Only'**
  String get space_sensors_only_title;

  /// Description shown when space only has sensors
  ///
  /// In en, this message translates to:
  /// **'This space only has sensors — no controllable devices'**
  String get space_sensors_only_description;

  /// Title shown when house overview has no spaces
  ///
  /// In en, this message translates to:
  /// **'No Spaces Configured'**
  String get house_overview_no_spaces_title;

  /// Description shown when house overview has no spaces
  ///
  /// In en, this message translates to:
  /// **'Create spaces through the administration to see them here'**
  String get house_overview_no_spaces_description;

  /// Message shown when trying to navigate to a space without a page
  ///
  /// In en, this message translates to:
  /// **'No room page configured for this space'**
  String get house_overview_no_space_page;

  /// Hint text on space cards in house overview
  ///
  /// In en, this message translates to:
  /// **'Tap to view'**
  String get house_overview_tap_to_view;

  /// Label for home mode
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get house_modes_home;

  /// Description for home mode
  ///
  /// In en, this message translates to:
  /// **'Normal home operation'**
  String get house_modes_home_description;

  /// Label for away mode
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get house_modes_away;

  /// Description for away mode
  ///
  /// In en, this message translates to:
  /// **'Away from home'**
  String get house_modes_away_description;

  /// Label for night mode
  ///
  /// In en, this message translates to:
  /// **'Night'**
  String get house_modes_night;

  /// Description for night mode
  ///
  /// In en, this message translates to:
  /// **'Night time settings'**
  String get house_modes_night_description;

  /// Success message when house mode is changed
  ///
  /// In en, this message translates to:
  /// **'House mode changed successfully'**
  String get house_modes_changed_success;

  /// Error message when house mode change fails
  ///
  /// In en, this message translates to:
  /// **'Failed to change house mode'**
  String get house_modes_changed_error;

  /// Title for confirmation dialog when changing to away mode
  ///
  /// In en, this message translates to:
  /// **'Confirm Mode Change'**
  String get house_modes_confirm_title;

  /// Confirmation message for away mode
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to set the house to Away mode? This may affect automation rules and security settings.'**
  String get house_modes_confirm_away_description;

  /// Title for the quick scenes section on space page
  ///
  /// In en, this message translates to:
  /// **'Quick Scenes'**
  String get space_scenes_title;

  /// Success message when a scene is triggered
  ///
  /// In en, this message translates to:
  /// **'Scene activated'**
  String get space_scene_triggered;

  /// Message when a scene is partially activated (some actions failed)
  ///
  /// In en, this message translates to:
  /// **'Scene partially activated'**
  String get space_scene_partial_success;

  /// Warning when the server got the request to run a scene but did not answer in time
  ///
  /// In en, this message translates to:
  /// **'Scene not confirmed. It may still be running, check before trying again.'**
  String get space_scene_unconfirmed;

  /// Status when the window covering is fully open
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get window_covering_status_open;

  /// Status when the window covering is fully closed
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get window_covering_status_closed;

  /// Status when the window covering is opening
  ///
  /// In en, this message translates to:
  /// **'Opening'**
  String get window_covering_status_opening;

  /// Status when the window covering is closing
  ///
  /// In en, this message translates to:
  /// **'Closing'**
  String get window_covering_status_closing;

  /// Status when the window covering is stopped mid-way
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get window_covering_status_stopped;

  /// Type label for curtain window covering
  ///
  /// In en, this message translates to:
  /// **'Curtain'**
  String get window_covering_type_curtain;

  /// Type label for blind window covering
  ///
  /// In en, this message translates to:
  /// **'Blind'**
  String get window_covering_type_blind;

  /// Type label for roller window covering
  ///
  /// In en, this message translates to:
  /// **'Roller'**
  String get window_covering_type_roller;

  /// Type label for outdoor blind window covering
  ///
  /// In en, this message translates to:
  /// **'Outdoor Blind'**
  String get window_covering_type_outdoor_blind;

  /// Type label for venetian blind window covering
  ///
  /// In en, this message translates to:
  /// **'Venetian Blind'**
  String get window_covering_type_venetian_blind;

  /// Type label for vertical blind window covering
  ///
  /// In en, this message translates to:
  /// **'Vertical Blind'**
  String get window_covering_type_vertical_blind;

  /// Type label for shutter window covering
  ///
  /// In en, this message translates to:
  /// **'Shutter'**
  String get window_covering_type_shutter;

  /// Type label for awning window covering
  ///
  /// In en, this message translates to:
  /// **'Awning'**
  String get window_covering_type_awning;

  /// Button label to open the window covering
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get window_covering_command_open;

  /// Button label to close the window covering
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get window_covering_command_close;

  /// Button label to stop the window covering
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get window_covering_command_stop;

  /// Label for position control
  ///
  /// In en, this message translates to:
  /// **'Position'**
  String get window_covering_position_label;

  /// Description for the current position value
  ///
  /// In en, this message translates to:
  /// **'Current position'**
  String get window_covering_position_description;

  /// Label for tilt control
  ///
  /// In en, this message translates to:
  /// **'Tilt'**
  String get window_covering_tilt_label;

  /// Description for the tilt control
  ///
  /// In en, this message translates to:
  /// **'Adjust slat angle'**
  String get window_covering_tilt_description;

  /// Warning message when obstruction is detected
  ///
  /// In en, this message translates to:
  /// **'Obstruction detected'**
  String get window_covering_obstruction_warning;

  /// Warning message when a fault is detected
  ///
  /// In en, this message translates to:
  /// **'Fault detected'**
  String get window_covering_fault_warning;

  /// Morning preset name for window covering
  ///
  /// In en, this message translates to:
  /// **'Morning'**
  String get window_covering_preset_morning;

  /// Day preset name for window covering
  ///
  /// In en, this message translates to:
  /// **'Day'**
  String get window_covering_preset_day;

  /// Evening preset name for window covering
  ///
  /// In en, this message translates to:
  /// **'Evening'**
  String get window_covering_preset_evening;

  /// Night preset name for window covering
  ///
  /// In en, this message translates to:
  /// **'Night'**
  String get window_covering_preset_night;

  /// Privacy preset name for window covering
  ///
  /// In en, this message translates to:
  /// **'Privacy'**
  String get window_covering_preset_privacy;

  /// Away preset name for window covering
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get window_covering_preset_away;

  /// Section label for window covering presets
  ///
  /// In en, this message translates to:
  /// **'Presets'**
  String get window_covering_presets_label;

  /// Section label for window covering channels list
  ///
  /// In en, this message translates to:
  /// **'Blinds'**
  String get window_covering_channels_label;

  /// Status label in window covering info card
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get window_covering_info_status;

  /// Obstruction label in window covering info card
  ///
  /// In en, this message translates to:
  /// **'Obstruction'**
  String get window_covering_info_obstruction;

  /// Obstruction detected status
  ///
  /// In en, this message translates to:
  /// **'Detected'**
  String get window_covering_obstruction_detected;

  /// No obstruction status
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get window_covering_obstruction_clear;

  /// Position display showing percentage open
  ///
  /// In en, this message translates to:
  /// **'{position}% Open'**
  String window_covering_position_open_percent(int position);

  /// Title label for battery level display
  ///
  /// In en, this message translates to:
  /// **'Battery'**
  String get battery_title;

  /// Text for Retry button
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get button_retry;

  /// Text for Sync All button when devices are out of sync
  ///
  /// In en, this message translates to:
  /// **'Sync All'**
  String get button_sync_all;

  /// Title for room system view in deck navigation
  ///
  /// In en, this message translates to:
  /// **'Room'**
  String get system_view_room;

  /// Title for master/home system view in deck navigation
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get system_view_master;

  /// Label for the more/dashboard pages button in deck navigation
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get deck_nav_more;

  /// Title for the more sheet listing all navigable pages
  ///
  /// In en, this message translates to:
  /// **'All pages'**
  String get deck_all_pages;

  /// The Settings entry in the deck: the gear in the dock or bar and the tile in All pages
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get deck_settings;

  /// What screen readers hear on the pull handle at the top edge of the deck
  ///
  /// In en, this message translates to:
  /// **'Open settings'**
  String get deck_open_settings;

  /// Title for entry system view in deck navigation
  ///
  /// In en, this message translates to:
  /// **'Entry'**
  String get system_view_entry;

  /// Title for lights domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Lights'**
  String get domain_lights;

  /// Section header for uncategorized lights in lights domain view
  ///
  /// In en, this message translates to:
  /// **'Other Lights'**
  String get domain_lights_other;

  /// Title shown when lighting roles are not configured for this room
  ///
  /// In en, this message translates to:
  /// **'Lighting Not Configured'**
  String get domain_lights_empty_title;

  /// Description shown when lighting roles are not configured for this room
  ///
  /// In en, this message translates to:
  /// **'Lighting roles have not been set up for this room. Configure roles in the administration to control your lights.'**
  String get domain_lights_empty_description;

  /// Count of lights that are on in a role group
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 light on} other{{count} lights on}}'**
  String domain_lights_count_on(int count);

  /// Text shown when all lights in a role group are off
  ///
  /// In en, this message translates to:
  /// **'all off'**
  String get domain_lights_all_off;

  /// Text shown when all lights in a role group are on
  ///
  /// In en, this message translates to:
  /// **'all on'**
  String get domain_lights_all_on;

  /// Button label to turn all lights off
  ///
  /// In en, this message translates to:
  /// **'All Off'**
  String get domain_lights_button_all_off;

  /// Button label to turn all lights on
  ///
  /// In en, this message translates to:
  /// **'All On'**
  String get domain_lights_button_all_on;

  /// Text shown when lights are syncing after a command
  ///
  /// In en, this message translates to:
  /// **'syncing'**
  String get domain_lights_syncing;

  /// Text shown when lights failed to sync after a command
  ///
  /// In en, this message translates to:
  /// **'unsynced'**
  String get domain_lights_unsynced;

  /// Text shown when lights intentionally have different values
  ///
  /// In en, this message translates to:
  /// **'mixed'**
  String get domain_lights_mixed;

  /// Title for climate domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Climate'**
  String get domain_climate;

  /// Title shown when climate control is not configured for this room
  ///
  /// In en, this message translates to:
  /// **'Climate Not Configured'**
  String get domain_climate_empty_title;

  /// Description shown when climate control is not configured for this room
  ///
  /// In en, this message translates to:
  /// **'No thermostats or climate actuators are set up for this room. Add climate devices in the administration.'**
  String get domain_climate_empty_description;

  /// Title for media domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Media'**
  String get domain_media;

  /// Summary showing total media devices
  ///
  /// In en, this message translates to:
  /// **'{count} devices'**
  String media_devices_summary(Object count);

  /// Summary showing total/on media devices
  ///
  /// In en, this message translates to:
  /// **'{count} devices • {on} on'**
  String media_devices_summary_on(Object count, Object on);

  /// Section heading for media modes
  ///
  /// In en, this message translates to:
  /// **'Modes'**
  String get media_modes_title;

  /// Button label to power on media devices
  ///
  /// In en, this message translates to:
  /// **'Power on'**
  String get media_action_power_on;

  /// Button label to power off media devices
  ///
  /// In en, this message translates to:
  /// **'Power off'**
  String get media_action_power_off;

  /// Button label to mute media devices
  ///
  /// In en, this message translates to:
  /// **'Mute'**
  String get media_action_mute;

  /// Button label to unmute media devices
  ///
  /// In en, this message translates to:
  /// **'Unmute'**
  String get media_action_unmute;

  /// Media mode Background
  ///
  /// In en, this message translates to:
  /// **'Background'**
  String get media_mode_background;

  /// Media mode Focused
  ///
  /// In en, this message translates to:
  /// **'Focused'**
  String get media_mode_focused;

  /// Media mode Party
  ///
  /// In en, this message translates to:
  /// **'Party'**
  String get media_mode_party;

  /// Section heading for media roles
  ///
  /// In en, this message translates to:
  /// **'Roles'**
  String get media_roles_title;

  /// Summary for a media role
  ///
  /// In en, this message translates to:
  /// **'{on} of {total} on'**
  String media_role_summary(Object on, Object total);

  /// Label for unassigned media devices
  ///
  /// In en, this message translates to:
  /// **'Unassigned devices'**
  String get media_roles_unassigned;

  /// Label for primary media role
  ///
  /// In en, this message translates to:
  /// **'Primary'**
  String get media_role_primary;

  /// Label for secondary media role
  ///
  /// In en, this message translates to:
  /// **'Secondary'**
  String get media_role_secondary;

  /// Label for background media role
  ///
  /// In en, this message translates to:
  /// **'Background'**
  String get media_role_background;

  /// Label for gaming media role
  ///
  /// In en, this message translates to:
  /// **'Gaming'**
  String get media_role_gaming;

  /// Label for hidden media role
  ///
  /// In en, this message translates to:
  /// **'Hidden'**
  String get media_role_hidden;

  /// Capability label - power
  ///
  /// In en, this message translates to:
  /// **'Power'**
  String get media_capability_power;

  /// Capability label - volume
  ///
  /// In en, this message translates to:
  /// **'Volume'**
  String get media_capability_volume;

  /// Capability label - mute
  ///
  /// In en, this message translates to:
  /// **'Mute'**
  String get media_capability_mute;

  /// Shown when device has no media capabilities
  ///
  /// In en, this message translates to:
  /// **'No capabilities'**
  String get media_capability_none;

  /// Title shown when space has no media-capable devices
  ///
  /// In en, this message translates to:
  /// **'No media devices in this room'**
  String get media_no_endpoints_title;

  /// Description shown when space has no media-capable devices
  ///
  /// In en, this message translates to:
  /// **'Add a TV or a speaker to this room in the admin app.'**
  String get media_no_endpoints_description;

  /// Title shown when WebSocket connection is unavailable
  ///
  /// In en, this message translates to:
  /// **'Media needs a live connection'**
  String get media_ws_offline_title;

  /// Description shown when WebSocket connection is unavailable
  ///
  /// In en, this message translates to:
  /// **'The panel is reconnecting to the gateway. Playback on your devices is not affected.'**
  String get media_ws_offline_description;

  /// Title for sensors domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Sensors'**
  String get domain_sensors;

  /// Title for energy domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Energy'**
  String get domain_energy;

  /// Label for energy consumption
  ///
  /// In en, this message translates to:
  /// **'Consumption'**
  String get energy_consumption;

  /// Label for energy production
  ///
  /// In en, this message translates to:
  /// **'Production'**
  String get energy_production;

  /// Label for net energy (consumption minus production)
  ///
  /// In en, this message translates to:
  /// **'Net'**
  String get energy_net;

  /// Label for today energy range
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get energy_range_today;

  /// Label for week energy range
  ///
  /// In en, this message translates to:
  /// **'Week'**
  String get energy_range_week;

  /// Label for month energy range
  ///
  /// In en, this message translates to:
  /// **'Month'**
  String get energy_range_month;

  /// Section title for top energy consuming devices
  ///
  /// In en, this message translates to:
  /// **'Top consumers'**
  String get energy_top_consumers;

  /// Section title for energy timeseries chart
  ///
  /// In en, this message translates to:
  /// **'Usage over time'**
  String get energy_chart_title;

  /// Section title for energy summary
  ///
  /// In en, this message translates to:
  /// **'Summary'**
  String get energy_summary_title;

  /// Unit label for kilowatt-hours
  ///
  /// In en, this message translates to:
  /// **'kWh'**
  String get energy_unit_kwh;

  /// Title shown when no energy data is available
  ///
  /// In en, this message translates to:
  /// **'No Energy Data'**
  String get energy_empty_title;

  /// Description shown when no energy data is available
  ///
  /// In en, this message translates to:
  /// **'No energy monitoring devices found in this space'**
  String get energy_empty_description;

  /// Message shown when energy data fetch fails due to network or server error
  ///
  /// In en, this message translates to:
  /// **'Failed to load energy data'**
  String get energy_load_failed;

  /// Description under consumption value for today range
  ///
  /// In en, this message translates to:
  /// **'Total energy consumed today'**
  String get energy_consumed_today;

  /// Description under consumption value for week range
  ///
  /// In en, this message translates to:
  /// **'Total energy consumed this week'**
  String get energy_consumed_week;

  /// Description under consumption value for month range
  ///
  /// In en, this message translates to:
  /// **'Total energy consumed this month'**
  String get energy_consumed_month;

  /// Comparison label for today range
  ///
  /// In en, this message translates to:
  /// **'vs yesterday'**
  String get energy_comparison_vs_yesterday;

  /// Comparison label for week range
  ///
  /// In en, this message translates to:
  /// **'vs last week'**
  String get energy_comparison_vs_last_week;

  /// Comparison label for month range
  ///
  /// In en, this message translates to:
  /// **'vs last month'**
  String get energy_comparison_vs_last_month;

  /// Comparison text when change is 0%. Period should be a bare noun (yesterday, not vs yesterday).
  ///
  /// In en, this message translates to:
  /// **'Same as {period}'**
  String energy_comparison_same(String period);

  /// Bare period name for zero-change comparison (Same as yesterday)
  ///
  /// In en, this message translates to:
  /// **'yesterday'**
  String get energy_period_yesterday;

  /// Bare period name for zero-change comparison (Same as last week)
  ///
  /// In en, this message translates to:
  /// **'last week'**
  String get energy_period_last_week;

  /// Bare period name for zero-change comparison (Same as last month)
  ///
  /// In en, this message translates to:
  /// **'last month'**
  String get energy_period_last_month;

  /// Count of energy devices
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device} other{{count} devices}}'**
  String energy_device_count(int count);

  /// Label for lighting device category
  ///
  /// In en, this message translates to:
  /// **'Lights'**
  String get device_category_lighting;

  /// Label for climate device category
  ///
  /// In en, this message translates to:
  /// **'Climate'**
  String get device_category_climate;

  /// Label for sensors device category
  ///
  /// In en, this message translates to:
  /// **'Sensors'**
  String get device_category_sensors;

  /// Label for media device category
  ///
  /// In en, this message translates to:
  /// **'Media'**
  String get device_category_media;

  /// Label for rooms in master overview
  ///
  /// In en, this message translates to:
  /// **'Rooms'**
  String get master_rooms;

  /// Label for scenes in master overview
  ///
  /// In en, this message translates to:
  /// **'Scenes'**
  String get master_scenes;

  /// Success message when house mode is activated
  ///
  /// In en, this message translates to:
  /// **'Mode activated'**
  String get entry_mode_activated;

  /// Title for house modes section in entry overview
  ///
  /// In en, this message translates to:
  /// **'House modes'**
  String get entry_house_modes;

  /// Label for home mode
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get entry_mode_home;

  /// Label for away mode
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get entry_mode_away;

  /// Label for night mode
  ///
  /// In en, this message translates to:
  /// **'Night'**
  String get entry_mode_night;

  /// Label for movie mode
  ///
  /// In en, this message translates to:
  /// **'Movie'**
  String get entry_mode_movie;

  /// Title for security section in entry overview
  ///
  /// In en, this message translates to:
  /// **'Security'**
  String get entry_security;

  /// Message when no security devices are available
  ///
  /// In en, this message translates to:
  /// **'No security devices configured'**
  String get entry_no_security_devices;

  /// Label for locks in security section
  ///
  /// In en, this message translates to:
  /// **'Locks'**
  String get entry_locks;

  /// Label for cameras in security section
  ///
  /// In en, this message translates to:
  /// **'Cameras'**
  String get entry_cameras;

  /// Air quality level - excellent
  ///
  /// In en, this message translates to:
  /// **'Excellent'**
  String get air_quality_level_excellent;

  /// Air quality level - good
  ///
  /// In en, this message translates to:
  /// **'Good'**
  String get air_quality_level_good;

  /// Air quality level - fair
  ///
  /// In en, this message translates to:
  /// **'Fair'**
  String get air_quality_level_fair;

  /// Air quality level - inferior
  ///
  /// In en, this message translates to:
  /// **'Inferior'**
  String get air_quality_level_inferior;

  /// Air quality level - poor
  ///
  /// In en, this message translates to:
  /// **'Poor'**
  String get air_quality_level_poor;

  /// Air quality level - unknown
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get air_quality_level_unknown;

  /// AQI label for good air quality (0-50)
  ///
  /// In en, this message translates to:
  /// **'Good'**
  String get aqi_label_good;

  /// AQI label for moderate air quality (51-100)
  ///
  /// In en, this message translates to:
  /// **'Moderate'**
  String get aqi_label_moderate;

  /// AQI label for unhealthy for sensitive groups (101-150)
  ///
  /// In en, this message translates to:
  /// **'Unhealthy (Sensitive)'**
  String get aqi_label_unhealthy_sensitive;

  /// AQI label for unhealthy air quality (151-200)
  ///
  /// In en, this message translates to:
  /// **'Unhealthy'**
  String get aqi_label_unhealthy;

  /// AQI label for very unhealthy air quality (201-300)
  ///
  /// In en, this message translates to:
  /// **'Very Unhealthy'**
  String get aqi_label_very_unhealthy;

  /// AQI label for hazardous air quality (301+)
  ///
  /// In en, this message translates to:
  /// **'Hazardous'**
  String get aqi_label_hazardous;

  /// Label for PM1 particulate matter
  ///
  /// In en, this message translates to:
  /// **'PM1'**
  String get particulate_label_pm1;

  /// Label for PM2.5 particulate matter
  ///
  /// In en, this message translates to:
  /// **'PM2.5'**
  String get particulate_label_pm25;

  /// Label for PM10 particulate matter
  ///
  /// In en, this message translates to:
  /// **'PM10'**
  String get particulate_label_pm10;

  /// VOC level - low (short)
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get sensor_enum_voc_level_low;

  /// VOC level - low (long)
  ///
  /// In en, this message translates to:
  /// **'Low VOC'**
  String get sensor_enum_voc_level_low_long;

  /// VOC level - medium (short)
  ///
  /// In en, this message translates to:
  /// **'Med'**
  String get sensor_enum_voc_level_medium;

  /// VOC level - medium (long)
  ///
  /// In en, this message translates to:
  /// **'Medium VOC'**
  String get sensor_enum_voc_level_medium_long;

  /// VOC level - high (short)
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get sensor_enum_voc_level_high;

  /// VOC level - high (long)
  ///
  /// In en, this message translates to:
  /// **'High VOC'**
  String get sensor_enum_voc_level_high_long;

  /// Fan mode - automatic
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get fan_mode_auto;

  /// Fan mode - manual
  ///
  /// In en, this message translates to:
  /// **'Manual'**
  String get fan_mode_manual;

  /// Fan mode - eco/energy saving
  ///
  /// In en, this message translates to:
  /// **'Eco'**
  String get fan_mode_eco;

  /// Fan mode - sleep/quiet
  ///
  /// In en, this message translates to:
  /// **'Sleep'**
  String get fan_mode_sleep;

  /// Fan mode - natural breeze
  ///
  /// In en, this message translates to:
  /// **'Natural'**
  String get fan_mode_natural;

  /// Fan mode - turbo/high power
  ///
  /// In en, this message translates to:
  /// **'Turbo'**
  String get fan_mode_turbo;

  /// Fan speed level - off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get fan_speed_off;

  /// Fan speed level - low
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get fan_speed_low;

  /// Fan speed level - medium
  ///
  /// In en, this message translates to:
  /// **'Med'**
  String get fan_speed_medium;

  /// Fan speed level - high
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get fan_speed_high;

  /// Fan speed level - turbo
  ///
  /// In en, this message translates to:
  /// **'Turbo'**
  String get fan_speed_turbo;

  /// Fan speed level - auto
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get fan_speed_auto;

  /// Fan timer - off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get fan_timer_off;

  /// Fan timer - 30 minutes
  ///
  /// In en, this message translates to:
  /// **'30m'**
  String get fan_timer_30m;

  /// Fan timer - 1 hour
  ///
  /// In en, this message translates to:
  /// **'1h'**
  String get fan_timer_1h;

  /// Fan timer - 2 hours
  ///
  /// In en, this message translates to:
  /// **'2h'**
  String get fan_timer_2h;

  /// Fan timer - 4 hours
  ///
  /// In en, this message translates to:
  /// **'4h'**
  String get fan_timer_4h;

  /// Fan timer - 8 hours
  ///
  /// In en, this message translates to:
  /// **'8h'**
  String get fan_timer_8h;

  /// Fan timer - 12 hours
  ///
  /// In en, this message translates to:
  /// **'12h'**
  String get fan_timer_12h;

  /// Fan direction - clockwise
  ///
  /// In en, this message translates to:
  /// **'Clockwise'**
  String get fan_direction_clockwise;

  /// Fan direction - counter-clockwise
  ///
  /// In en, this message translates to:
  /// **'Counter-Clockwise'**
  String get fan_direction_counter_clockwise;

  /// Filter status - good condition
  ///
  /// In en, this message translates to:
  /// **'Good'**
  String get filter_status_good;

  /// Filter status - needs replacement soon
  ///
  /// In en, this message translates to:
  /// **'Due Soon'**
  String get filter_status_replace_soon;

  /// Filter status - needs immediate replacement
  ///
  /// In en, this message translates to:
  /// **'Replace'**
  String get filter_status_replace_now;

  /// Filter status - unknown or unavailable
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get filter_status_unknown;

  /// Dehumidifier mode - automatic
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get dehumidifier_mode_auto;

  /// Dehumidifier mode - manual
  ///
  /// In en, this message translates to:
  /// **'Manual'**
  String get dehumidifier_mode_manual;

  /// Dehumidifier mode - continuous operation
  ///
  /// In en, this message translates to:
  /// **'Continuous'**
  String get dehumidifier_mode_continuous;

  /// Dehumidifier mode - laundry drying
  ///
  /// In en, this message translates to:
  /// **'Laundry'**
  String get dehumidifier_mode_laundry;

  /// Dehumidifier mode - quiet/silent operation
  ///
  /// In en, this message translates to:
  /// **'Quiet'**
  String get dehumidifier_mode_quiet;

  /// Dehumidifier status - idle
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get dehumidifier_status_idle;

  /// Dehumidifier status - actively dehumidifying
  ///
  /// In en, this message translates to:
  /// **'Dehumidifying'**
  String get dehumidifier_status_dehumidifying;

  /// Dehumidifier status - defrost cycle active
  ///
  /// In en, this message translates to:
  /// **'Defrosting'**
  String get dehumidifier_status_defrosting;

  /// Dehumidifier defrost cycle label
  ///
  /// In en, this message translates to:
  /// **'Defrost'**
  String get dehumidifier_defrost;

  /// Dehumidifier defrost cycle is active
  ///
  /// In en, this message translates to:
  /// **'Defrosting'**
  String get dehumidifier_defrost_active;

  /// Humidifier mode - automatic
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get humidifier_mode_auto;

  /// Humidifier mode - manual
  ///
  /// In en, this message translates to:
  /// **'Manual'**
  String get humidifier_mode_manual;

  /// Humidifier mode - sleep mode
  ///
  /// In en, this message translates to:
  /// **'Sleep'**
  String get humidifier_mode_sleep;

  /// Humidifier mode - baby safe mode
  ///
  /// In en, this message translates to:
  /// **'Baby'**
  String get humidifier_mode_baby;

  /// Humidifier status - actively humidifying
  ///
  /// In en, this message translates to:
  /// **'Humidifying'**
  String get humidifier_status_humidifying;

  /// Mist level control label
  ///
  /// In en, this message translates to:
  /// **'Mist Level'**
  String get humidifier_mist_level;

  /// Humidifier mist level - off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get humidifier_mist_level_off;

  /// Humidifier mist level - low
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get humidifier_mist_level_low;

  /// Humidifier mist level - medium
  ///
  /// In en, this message translates to:
  /// **'Medium'**
  String get humidifier_mist_level_medium;

  /// Humidifier mist level - high
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get humidifier_mist_level_high;

  /// Humidifier water tank label
  ///
  /// In en, this message translates to:
  /// **'Water Tank'**
  String get humidifier_water_tank;

  /// Humidifier warm mist feature label
  ///
  /// In en, this message translates to:
  /// **'Warm Mist'**
  String get humidifier_warm_mist;

  /// Current humidity label
  ///
  /// In en, this message translates to:
  /// **'Current'**
  String get device_current_humidity;

  /// Current temperature label
  ///
  /// In en, this message translates to:
  /// **'Temperature'**
  String get device_current_temperature;

  /// Fan speed label
  ///
  /// In en, this message translates to:
  /// **'Fan Speed'**
  String get device_fan_speed;

  /// Fan mode label
  ///
  /// In en, this message translates to:
  /// **'Fan Mode'**
  String get device_fan_mode;

  /// Timer of the fan, on a device that has a timer of its own as well
  ///
  /// In en, this message translates to:
  /// **'Fan Timer'**
  String get device_fan_timer;

  /// Child lock of the fan, on a device that has a child lock of its own as well
  ///
  /// In en, this message translates to:
  /// **'Fan Lock'**
  String get device_fan_lock;

  /// Timer label
  ///
  /// In en, this message translates to:
  /// **'Timer'**
  String get device_timer;

  /// Last timer option: opens a slider for a time between the presets
  ///
  /// In en, this message translates to:
  /// **'Other time'**
  String get device_timer_other;

  /// Child lock label
  ///
  /// In en, this message translates to:
  /// **'Child Lock'**
  String get device_child_lock;

  /// Fan oscillation/swing label
  ///
  /// In en, this message translates to:
  /// **'Oscillation'**
  String get device_oscillation;

  /// Fan direction label
  ///
  /// In en, this message translates to:
  /// **'Direction'**
  String get device_direction;

  /// Natural breeze mode label
  ///
  /// In en, this message translates to:
  /// **'Natural Breeze'**
  String get device_natural_breeze;

  /// Air quality status when healthy
  ///
  /// In en, this message translates to:
  /// **'Healthy'**
  String get air_quality_healthy;

  /// Air quality status when unhealthy
  ///
  /// In en, this message translates to:
  /// **'Unhealthy'**
  String get air_quality_unhealthy;

  /// Gas detected status
  ///
  /// In en, this message translates to:
  /// **'Detected'**
  String get gas_detected;

  /// No gas detected status
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get gas_clear;

  /// Low gas level
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get gas_level_low;

  /// Medium gas level
  ///
  /// In en, this message translates to:
  /// **'Medium'**
  String get gas_level_medium;

  /// High gas level
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get gas_level_high;

  /// Humidity short label
  ///
  /// In en, this message translates to:
  /// **'Humidity'**
  String get device_humidity;

  /// Air quality index label
  ///
  /// In en, this message translates to:
  /// **'Air Quality Index'**
  String get device_air_quality_index;

  /// Temperature short label
  ///
  /// In en, this message translates to:
  /// **'Temp'**
  String get device_temperature;

  /// Sensors section label
  ///
  /// In en, this message translates to:
  /// **'Sensors'**
  String get device_sensors;

  /// Controls section label
  ///
  /// In en, this message translates to:
  /// **'Controls'**
  String get device_controls;

  /// Duration format with hours and minutes
  ///
  /// In en, this message translates to:
  /// **'{hours}h {minutes}m'**
  String duration_format_hours_minutes(int hours, int minutes);

  /// Duration format with hours only
  ///
  /// In en, this message translates to:
  /// **'{hours}h'**
  String duration_format_hours(int hours);

  /// Duration format with minutes only
  ///
  /// In en, this message translates to:
  /// **'{minutes}m'**
  String duration_format_minutes(int minutes);

  /// Media player status - playing
  ///
  /// In en, this message translates to:
  /// **'Playing'**
  String get media_playing;

  /// Media player status - idle
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get media_idle;

  /// Media player status - standby
  ///
  /// In en, this message translates to:
  /// **'Standby'**
  String get media_standby;

  /// Media player volume label
  ///
  /// In en, this message translates to:
  /// **'Volume'**
  String get media_volume;

  /// Media player source label
  ///
  /// In en, this message translates to:
  /// **'Source'**
  String get media_source;

  /// Media player queue label
  ///
  /// In en, this message translates to:
  /// **'Queue'**
  String get media_queue;

  /// Media player up next section label
  ///
  /// In en, this message translates to:
  /// **'Up Next'**
  String get media_up_next;

  /// Media player other devices section label
  ///
  /// In en, this message translates to:
  /// **'Other Devices'**
  String get media_other_devices;

  /// Device status - standby (on but not actively working)
  ///
  /// In en, this message translates to:
  /// **'Standby'**
  String get device_status_standby;

  /// Device status - active
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get device_status_active;

  /// Device status - inactive
  ///
  /// In en, this message translates to:
  /// **'Inactive'**
  String get device_status_inactive;

  /// Section header for climate devices list
  ///
  /// In en, this message translates to:
  /// **'Climate Devices'**
  String get climate_devices_section;

  /// Status label on the 'more' tile when sensors overflow the grid
  ///
  /// In en, this message translates to:
  /// **'More sensors'**
  String get climate_more_sensors;

  /// Title for shading domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Shading'**
  String get domain_shading;

  /// Title shown when shading roles are not configured for this room
  ///
  /// In en, this message translates to:
  /// **'Shading Not Configured'**
  String get domain_shading_empty_title;

  /// Description shown when shading roles are not configured for this room
  ///
  /// In en, this message translates to:
  /// **'Window covering roles have not been set up for this room. Configure roles in the administration to control your shades.'**
  String get domain_shading_empty_description;

  /// Title for modes section in shading domain
  ///
  /// In en, this message translates to:
  /// **'Modes'**
  String get shading_modes_title;

  /// Title for devices section in shading domain
  ///
  /// In en, this message translates to:
  /// **'Devices'**
  String get shading_devices_title;

  /// Count of devices in a role group
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device} other{{count} devices}}'**
  String shading_devices_count(int count);

  /// Button label for open action
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get shading_action_open;

  /// Button label for close action
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get shading_action_close;

  /// Button label for stop action
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get shading_action_stop;

  /// State label when covering is fully open
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get shading_state_open;

  /// State label when covering is fully closed
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get shading_state_closed;

  /// State label when covering is partially open
  ///
  /// In en, this message translates to:
  /// **'{position}% open'**
  String shading_state_partial(int position);

  /// Label for the position slider
  ///
  /// In en, this message translates to:
  /// **'Position'**
  String get shading_position;

  /// Text to show expandable controls on role card
  ///
  /// In en, this message translates to:
  /// **'Tap for controls'**
  String get shading_tap_for_controls;

  /// Text to hide expanded controls on role card
  ///
  /// In en, this message translates to:
  /// **'Hide controls'**
  String get shading_hide_controls;

  /// Covers mode for fully open blinds
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get covers_mode_open;

  /// Covers mode for fully closed blinds
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get covers_mode_closed;

  /// Covers mode for privacy (partial close)
  ///
  /// In en, this message translates to:
  /// **'Privacy'**
  String get covers_mode_privacy;

  /// Covers mode optimized for natural daylight
  ///
  /// In en, this message translates to:
  /// **'Daylight'**
  String get covers_mode_daylight;

  /// Shown when device state does not match any intent
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get domain_mode_custom;

  /// Label for primary covers role
  ///
  /// In en, this message translates to:
  /// **'Primary'**
  String get covers_role_primary;

  /// Label for blackout covers role
  ///
  /// In en, this message translates to:
  /// **'Blackout'**
  String get covers_role_blackout;

  /// Label for sheer covers role
  ///
  /// In en, this message translates to:
  /// **'Sheer'**
  String get covers_role_sheer;

  /// Label for outdoor covers role
  ///
  /// In en, this message translates to:
  /// **'Outdoor'**
  String get covers_role_outdoor;

  /// Label for hidden covers role
  ///
  /// In en, this message translates to:
  /// **'Hidden'**
  String get covers_role_hidden;

  /// Cover type label for curtain
  ///
  /// In en, this message translates to:
  /// **'Curtain'**
  String get cover_type_curtain;

  /// Cover type label for blind
  ///
  /// In en, this message translates to:
  /// **'Blind'**
  String get cover_type_blind;

  /// Cover type label for roller shade
  ///
  /// In en, this message translates to:
  /// **'Roller'**
  String get cover_type_roller;

  /// Cover type label for outdoor blind
  ///
  /// In en, this message translates to:
  /// **'Outdoor Blind'**
  String get cover_type_outdoor_blind;

  /// Generic cover type label
  ///
  /// In en, this message translates to:
  /// **'Cover'**
  String get cover_type_cover;

  /// Candle color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Candle'**
  String get light_preset_candle;

  /// Warm color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Warm'**
  String get light_preset_warm;

  /// Daylight color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Daylight'**
  String get light_preset_daylight;

  /// Cool color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Cool'**
  String get light_preset_cool;

  /// Warm white color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Warm White'**
  String get light_preset_warm_white;

  /// Neutral color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Neutral'**
  String get light_preset_neutral;

  /// Cool white color temperature preset label
  ///
  /// In en, this message translates to:
  /// **'Cool White'**
  String get light_preset_cool_white;

  /// Red color preset label
  ///
  /// In en, this message translates to:
  /// **'Red'**
  String get light_color_red;

  /// Orange color preset label
  ///
  /// In en, this message translates to:
  /// **'Orange'**
  String get light_color_orange;

  /// Yellow color preset label
  ///
  /// In en, this message translates to:
  /// **'Yellow'**
  String get light_color_yellow;

  /// Green color preset label
  ///
  /// In en, this message translates to:
  /// **'Green'**
  String get light_color_green;

  /// Cyan color preset label
  ///
  /// In en, this message translates to:
  /// **'Cyan'**
  String get light_color_cyan;

  /// Blue color preset label
  ///
  /// In en, this message translates to:
  /// **'Blue'**
  String get light_color_blue;

  /// Purple color preset label
  ///
  /// In en, this message translates to:
  /// **'Purple'**
  String get light_color_purple;

  /// Pink color preset label
  ///
  /// In en, this message translates to:
  /// **'Pink'**
  String get light_color_pink;

  /// Violet color preset label
  ///
  /// In en, this message translates to:
  /// **'Violet'**
  String get light_color_violet;

  /// White color preset label
  ///
  /// In en, this message translates to:
  /// **'White'**
  String get light_color_white;

  /// Brightness capability short label
  ///
  /// In en, this message translates to:
  /// **'Bright'**
  String get light_cap_brightness;

  /// Color temperature capability short label
  ///
  /// In en, this message translates to:
  /// **'Temp'**
  String get light_cap_color_temp;

  /// Hue capability short label
  ///
  /// In en, this message translates to:
  /// **'Hue'**
  String get light_cap_hue;

  /// Saturation capability short label
  ///
  /// In en, this message translates to:
  /// **'Sat'**
  String get light_cap_saturation;

  /// White channel capability short label
  ///
  /// In en, this message translates to:
  /// **'White'**
  String get light_cap_white;

  /// Lights header subtitle showing mode name and count of lights on
  ///
  /// In en, this message translates to:
  /// **'{mode} • {count} on'**
  String light_header_mode_count(String mode, int count);

  /// Lights header subtitle showing count of lights on out of total
  ///
  /// In en, this message translates to:
  /// **'{count} of {total} on'**
  String light_header_count_of_total(int count, int total);

  /// Label shown at top of mode selection popup
  ///
  /// In en, this message translates to:
  /// **'Mode'**
  String get popup_label_mode;

  /// Toast message shown when connection is restored
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get connection_recovery_connected;

  /// No description provided for @sensor_enum_illuminance_bright.
  ///
  /// In en, this message translates to:
  /// **'Bright'**
  String get sensor_enum_illuminance_bright;

  /// No description provided for @sensor_enum_illuminance_bright_long.
  ///
  /// In en, this message translates to:
  /// **'Bright'**
  String get sensor_enum_illuminance_bright_long;

  /// No description provided for @sensor_enum_illuminance_moderate.
  ///
  /// In en, this message translates to:
  /// **'Moderate'**
  String get sensor_enum_illuminance_moderate;

  /// No description provided for @sensor_enum_illuminance_moderate_long.
  ///
  /// In en, this message translates to:
  /// **'Moderate'**
  String get sensor_enum_illuminance_moderate_long;

  /// No description provided for @sensor_enum_illuminance_dusky.
  ///
  /// In en, this message translates to:
  /// **'Dusky'**
  String get sensor_enum_illuminance_dusky;

  /// No description provided for @sensor_enum_illuminance_dusky_long.
  ///
  /// In en, this message translates to:
  /// **'Dusky'**
  String get sensor_enum_illuminance_dusky_long;

  /// No description provided for @sensor_enum_illuminance_dark.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get sensor_enum_illuminance_dark;

  /// No description provided for @sensor_enum_illuminance_dark_long.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get sensor_enum_illuminance_dark_long;

  /// No description provided for @sensor_enum_gas_status_normal.
  ///
  /// In en, this message translates to:
  /// **'OK'**
  String get sensor_enum_gas_status_normal;

  /// No description provided for @sensor_enum_gas_status_normal_long.
  ///
  /// In en, this message translates to:
  /// **'Normal'**
  String get sensor_enum_gas_status_normal_long;

  /// No description provided for @sensor_enum_gas_status_warning.
  ///
  /// In en, this message translates to:
  /// **'Warn'**
  String get sensor_enum_gas_status_warning;

  /// No description provided for @sensor_enum_gas_status_warning_long.
  ///
  /// In en, this message translates to:
  /// **'Warning'**
  String get sensor_enum_gas_status_warning_long;

  /// No description provided for @sensor_enum_gas_status_alarm.
  ///
  /// In en, this message translates to:
  /// **'Alarm'**
  String get sensor_enum_gas_status_alarm;

  /// No description provided for @sensor_enum_gas_status_alarm_long.
  ///
  /// In en, this message translates to:
  /// **'Gas Alarm'**
  String get sensor_enum_gas_status_alarm_long;

  /// No description provided for @sensor_enum_leak_level_low.
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get sensor_enum_leak_level_low;

  /// No description provided for @sensor_enum_leak_level_low_long.
  ///
  /// In en, this message translates to:
  /// **'Low Leak'**
  String get sensor_enum_leak_level_low_long;

  /// No description provided for @sensor_enum_leak_level_medium.
  ///
  /// In en, this message translates to:
  /// **'Med'**
  String get sensor_enum_leak_level_medium;

  /// No description provided for @sensor_enum_leak_level_medium_long.
  ///
  /// In en, this message translates to:
  /// **'Medium Leak'**
  String get sensor_enum_leak_level_medium_long;

  /// No description provided for @sensor_enum_leak_level_high.
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get sensor_enum_leak_level_high;

  /// No description provided for @sensor_enum_leak_level_high_long.
  ///
  /// In en, this message translates to:
  /// **'Severe Leak'**
  String get sensor_enum_leak_level_high_long;

  /// No description provided for @sensor_enum_battery_level_critical.
  ///
  /// In en, this message translates to:
  /// **'Crit'**
  String get sensor_enum_battery_level_critical;

  /// No description provided for @sensor_enum_battery_level_critical_long.
  ///
  /// In en, this message translates to:
  /// **'Critical'**
  String get sensor_enum_battery_level_critical_long;

  /// No description provided for @sensor_enum_battery_level_low.
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get sensor_enum_battery_level_low;

  /// No description provided for @sensor_enum_battery_level_low_long.
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get sensor_enum_battery_level_low_long;

  /// No description provided for @sensor_enum_battery_level_medium.
  ///
  /// In en, this message translates to:
  /// **'Med'**
  String get sensor_enum_battery_level_medium;

  /// No description provided for @sensor_enum_battery_level_medium_long.
  ///
  /// In en, this message translates to:
  /// **'Medium'**
  String get sensor_enum_battery_level_medium_long;

  /// No description provided for @sensor_enum_battery_level_high.
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get sensor_enum_battery_level_high;

  /// No description provided for @sensor_enum_battery_level_high_long.
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get sensor_enum_battery_level_high_long;

  /// No description provided for @sensor_enum_battery_level_full.
  ///
  /// In en, this message translates to:
  /// **'Full'**
  String get sensor_enum_battery_level_full;

  /// No description provided for @sensor_enum_battery_level_full_long.
  ///
  /// In en, this message translates to:
  /// **'Full'**
  String get sensor_enum_battery_level_full_long;

  /// No description provided for @sensor_enum_battery_status_ok.
  ///
  /// In en, this message translates to:
  /// **'OK'**
  String get sensor_enum_battery_status_ok;

  /// No description provided for @sensor_enum_battery_status_ok_long.
  ///
  /// In en, this message translates to:
  /// **'Battery OK'**
  String get sensor_enum_battery_status_ok_long;

  /// No description provided for @sensor_enum_battery_status_low.
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get sensor_enum_battery_status_low;

  /// No description provided for @sensor_enum_battery_status_low_long.
  ///
  /// In en, this message translates to:
  /// **'Low Battery'**
  String get sensor_enum_battery_status_low_long;

  /// No description provided for @sensor_enum_battery_status_charging.
  ///
  /// In en, this message translates to:
  /// **'Chrg'**
  String get sensor_enum_battery_status_charging;

  /// No description provided for @sensor_enum_battery_status_charging_long.
  ///
  /// In en, this message translates to:
  /// **'Charging'**
  String get sensor_enum_battery_status_charging_long;

  /// No description provided for @sensor_enum_alarm_alarm_idle.
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get sensor_enum_alarm_alarm_idle;

  /// No description provided for @sensor_enum_alarm_alarm_idle_long.
  ///
  /// In en, this message translates to:
  /// **'Alarm Idle'**
  String get sensor_enum_alarm_alarm_idle_long;

  /// No description provided for @sensor_enum_alarm_alarm_pending.
  ///
  /// In en, this message translates to:
  /// **'Pend'**
  String get sensor_enum_alarm_alarm_pending;

  /// No description provided for @sensor_enum_alarm_alarm_pending_long.
  ///
  /// In en, this message translates to:
  /// **'Alarm Pending'**
  String get sensor_enum_alarm_alarm_pending_long;

  /// No description provided for @sensor_enum_alarm_alarm_triggered.
  ///
  /// In en, this message translates to:
  /// **'Trig'**
  String get sensor_enum_alarm_alarm_triggered;

  /// No description provided for @sensor_enum_alarm_alarm_triggered_long.
  ///
  /// In en, this message translates to:
  /// **'Alarm Triggered'**
  String get sensor_enum_alarm_alarm_triggered_long;

  /// No description provided for @sensor_enum_alarm_alarm_silenced.
  ///
  /// In en, this message translates to:
  /// **'Muted'**
  String get sensor_enum_alarm_alarm_silenced;

  /// No description provided for @sensor_enum_alarm_alarm_silenced_long.
  ///
  /// In en, this message translates to:
  /// **'Alarm Silenced'**
  String get sensor_enum_alarm_alarm_silenced_long;

  /// No description provided for @sensor_enum_alarm_disarmed.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get sensor_enum_alarm_disarmed;

  /// No description provided for @sensor_enum_alarm_disarmed_long.
  ///
  /// In en, this message translates to:
  /// **'Disarmed'**
  String get sensor_enum_alarm_disarmed_long;

  /// No description provided for @sensor_enum_alarm_armed_home.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get sensor_enum_alarm_armed_home;

  /// No description provided for @sensor_enum_alarm_armed_home_long.
  ///
  /// In en, this message translates to:
  /// **'Armed Home'**
  String get sensor_enum_alarm_armed_home_long;

  /// No description provided for @sensor_enum_alarm_armed_away.
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get sensor_enum_alarm_armed_away;

  /// No description provided for @sensor_enum_alarm_armed_away_long.
  ///
  /// In en, this message translates to:
  /// **'Armed Away'**
  String get sensor_enum_alarm_armed_away_long;

  /// No description provided for @sensor_enum_alarm_armed_night.
  ///
  /// In en, this message translates to:
  /// **'Night'**
  String get sensor_enum_alarm_armed_night;

  /// No description provided for @sensor_enum_alarm_armed_night_long.
  ///
  /// In en, this message translates to:
  /// **'Armed Night'**
  String get sensor_enum_alarm_armed_night_long;

  /// No description provided for @sensor_enum_filter_good.
  ///
  /// In en, this message translates to:
  /// **'Good'**
  String get sensor_enum_filter_good;

  /// No description provided for @sensor_enum_filter_good_long.
  ///
  /// In en, this message translates to:
  /// **'Filter Good'**
  String get sensor_enum_filter_good_long;

  /// No description provided for @sensor_enum_filter_replace_soon.
  ///
  /// In en, this message translates to:
  /// **'Soon'**
  String get sensor_enum_filter_replace_soon;

  /// No description provided for @sensor_enum_filter_replace_soon_long.
  ///
  /// In en, this message translates to:
  /// **'Replace Soon'**
  String get sensor_enum_filter_replace_soon_long;

  /// No description provided for @sensor_enum_filter_replace_now.
  ///
  /// In en, this message translates to:
  /// **'Now!'**
  String get sensor_enum_filter_replace_now;

  /// No description provided for @sensor_enum_filter_replace_now_long.
  ///
  /// In en, this message translates to:
  /// **'Replace Now'**
  String get sensor_enum_filter_replace_now_long;

  /// No description provided for @sensor_enum_door_opened.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get sensor_enum_door_opened;

  /// No description provided for @sensor_enum_door_opened_long.
  ///
  /// In en, this message translates to:
  /// **'Door Opened'**
  String get sensor_enum_door_opened_long;

  /// No description provided for @sensor_enum_door_closed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get sensor_enum_door_closed;

  /// No description provided for @sensor_enum_door_closed_long.
  ///
  /// In en, this message translates to:
  /// **'Door Closed'**
  String get sensor_enum_door_closed_long;

  /// No description provided for @sensor_enum_door_opening.
  ///
  /// In en, this message translates to:
  /// **'Opening'**
  String get sensor_enum_door_opening;

  /// No description provided for @sensor_enum_door_opening_long.
  ///
  /// In en, this message translates to:
  /// **'Door Opening'**
  String get sensor_enum_door_opening_long;

  /// No description provided for @sensor_enum_door_closing.
  ///
  /// In en, this message translates to:
  /// **'Closing'**
  String get sensor_enum_door_closing;

  /// No description provided for @sensor_enum_door_closing_long.
  ///
  /// In en, this message translates to:
  /// **'Door Closing'**
  String get sensor_enum_door_closing_long;

  /// No description provided for @sensor_enum_door_stopped.
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get sensor_enum_door_stopped;

  /// No description provided for @sensor_enum_door_stopped_long.
  ///
  /// In en, this message translates to:
  /// **'Door Stopped'**
  String get sensor_enum_door_stopped_long;

  /// No description provided for @sensor_enum_lock_locked.
  ///
  /// In en, this message translates to:
  /// **'Locked'**
  String get sensor_enum_lock_locked;

  /// No description provided for @sensor_enum_lock_locked_long.
  ///
  /// In en, this message translates to:
  /// **'Lock Locked'**
  String get sensor_enum_lock_locked_long;

  /// No description provided for @sensor_enum_lock_unlocked.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get sensor_enum_lock_unlocked;

  /// No description provided for @sensor_enum_lock_unlocked_long.
  ///
  /// In en, this message translates to:
  /// **'Lock Unlocked'**
  String get sensor_enum_lock_unlocked_long;

  /// No description provided for @sensor_enum_camera_available.
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get sensor_enum_camera_available;

  /// No description provided for @sensor_enum_camera_available_long.
  ///
  /// In en, this message translates to:
  /// **'Camera Available'**
  String get sensor_enum_camera_available_long;

  /// No description provided for @sensor_enum_camera_in_use.
  ///
  /// In en, this message translates to:
  /// **'In Use'**
  String get sensor_enum_camera_in_use;

  /// No description provided for @sensor_enum_camera_in_use_long.
  ///
  /// In en, this message translates to:
  /// **'Camera In Use'**
  String get sensor_enum_camera_in_use_long;

  /// No description provided for @sensor_enum_camera_unavailable.
  ///
  /// In en, this message translates to:
  /// **'N/A'**
  String get sensor_enum_camera_unavailable;

  /// No description provided for @sensor_enum_camera_unavailable_long.
  ///
  /// In en, this message translates to:
  /// **'Camera Unavailable'**
  String get sensor_enum_camera_unavailable_long;

  /// No description provided for @sensor_enum_camera_offline.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get sensor_enum_camera_offline;

  /// No description provided for @sensor_enum_camera_offline_long.
  ///
  /// In en, this message translates to:
  /// **'Camera Offline'**
  String get sensor_enum_camera_offline_long;

  /// No description provided for @sensor_enum_camera_initializing.
  ///
  /// In en, this message translates to:
  /// **'Init'**
  String get sensor_enum_camera_initializing;

  /// No description provided for @sensor_enum_camera_initializing_long.
  ///
  /// In en, this message translates to:
  /// **'Camera Initializing'**
  String get sensor_enum_camera_initializing_long;

  /// No description provided for @sensor_enum_camera_error.
  ///
  /// In en, this message translates to:
  /// **'Err'**
  String get sensor_enum_camera_error;

  /// No description provided for @sensor_enum_camera_error_long.
  ///
  /// In en, this message translates to:
  /// **'Camera Error'**
  String get sensor_enum_camera_error_long;

  /// No description provided for @sensor_enum_device_info_connected.
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get sensor_enum_device_info_connected;

  /// No description provided for @sensor_enum_device_info_connected_long.
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get sensor_enum_device_info_connected_long;

  /// No description provided for @sensor_enum_device_info_disconnected.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get sensor_enum_device_info_disconnected;

  /// No description provided for @sensor_enum_device_info_disconnected_long.
  ///
  /// In en, this message translates to:
  /// **'Disconnected'**
  String get sensor_enum_device_info_disconnected_long;

  /// No description provided for @sensor_enum_device_info_init.
  ///
  /// In en, this message translates to:
  /// **'Init'**
  String get sensor_enum_device_info_init;

  /// No description provided for @sensor_enum_device_info_init_long.
  ///
  /// In en, this message translates to:
  /// **'Initializing'**
  String get sensor_enum_device_info_init_long;

  /// No description provided for @sensor_enum_device_info_ready.
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get sensor_enum_device_info_ready;

  /// No description provided for @sensor_enum_device_info_ready_long.
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get sensor_enum_device_info_ready_long;

  /// No description provided for @sensor_enum_device_info_running.
  ///
  /// In en, this message translates to:
  /// **'Run'**
  String get sensor_enum_device_info_running;

  /// No description provided for @sensor_enum_device_info_running_long.
  ///
  /// In en, this message translates to:
  /// **'Running'**
  String get sensor_enum_device_info_running_long;

  /// No description provided for @sensor_enum_device_info_sleeping.
  ///
  /// In en, this message translates to:
  /// **'Sleep'**
  String get sensor_enum_device_info_sleeping;

  /// No description provided for @sensor_enum_device_info_sleeping_long.
  ///
  /// In en, this message translates to:
  /// **'Sleeping'**
  String get sensor_enum_device_info_sleeping_long;

  /// No description provided for @sensor_enum_device_info_stopped.
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get sensor_enum_device_info_stopped;

  /// No description provided for @sensor_enum_device_info_stopped_long.
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get sensor_enum_device_info_stopped_long;

  /// No description provided for @sensor_enum_device_info_lost.
  ///
  /// In en, this message translates to:
  /// **'Lost'**
  String get sensor_enum_device_info_lost;

  /// No description provided for @sensor_enum_device_info_lost_long.
  ///
  /// In en, this message translates to:
  /// **'Connection Lost'**
  String get sensor_enum_device_info_lost_long;

  /// No description provided for @sensor_enum_device_info_alert.
  ///
  /// In en, this message translates to:
  /// **'Alert'**
  String get sensor_enum_device_info_alert;

  /// No description provided for @sensor_enum_device_info_alert_long.
  ///
  /// In en, this message translates to:
  /// **'Alert'**
  String get sensor_enum_device_info_alert_long;

  /// No description provided for @sensor_enum_device_info_unknown.
  ///
  /// In en, this message translates to:
  /// **'N/A'**
  String get sensor_enum_device_info_unknown;

  /// No description provided for @sensor_enum_device_info_unknown_long.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get sensor_enum_device_info_unknown_long;

  /// Label shown when sensor data is fresh/live
  ///
  /// In en, this message translates to:
  /// **'Live'**
  String get sensor_freshness_live;

  /// Label prefix shown when sensor data is stale
  ///
  /// In en, this message translates to:
  /// **'Stale'**
  String get sensor_freshness_stale;

  /// Label shown when sensor device is offline
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get sensor_freshness_offline;

  /// Label for HDMI 1 input source
  ///
  /// In en, this message translates to:
  /// **'HDMI 1'**
  String get media_input_hdmi1;

  /// Label for HDMI 2 input source
  ///
  /// In en, this message translates to:
  /// **'HDMI 2'**
  String get media_input_hdmi2;

  /// Label for HDMI 3 input source
  ///
  /// In en, this message translates to:
  /// **'HDMI 3'**
  String get media_input_hdmi3;

  /// Label for HDMI 4 input source
  ///
  /// In en, this message translates to:
  /// **'HDMI 4'**
  String get media_input_hdmi4;

  /// Label for HDMI 5 input source
  ///
  /// In en, this message translates to:
  /// **'HDMI 5'**
  String get media_input_hdmi5;

  /// Label for HDMI 6 input source
  ///
  /// In en, this message translates to:
  /// **'HDMI 6'**
  String get media_input_hdmi6;

  /// Label for ARC (Audio Return Channel) input source
  ///
  /// In en, this message translates to:
  /// **'ARC'**
  String get media_input_arc;

  /// Label for eARC (Enhanced Audio Return Channel) input source
  ///
  /// In en, this message translates to:
  /// **'eARC'**
  String get media_input_earc;

  /// Label for TV tuner input source
  ///
  /// In en, this message translates to:
  /// **'TV'**
  String get media_input_tv;

  /// Label for cable TV input source
  ///
  /// In en, this message translates to:
  /// **'Cable'**
  String get media_input_cable;

  /// Label for satellite TV input source
  ///
  /// In en, this message translates to:
  /// **'Satellite'**
  String get media_input_satellite;

  /// Label for antenna/OTA input source
  ///
  /// In en, this message translates to:
  /// **'Antenna'**
  String get media_input_antenna;

  /// Label for AV 1 (composite) input source
  ///
  /// In en, this message translates to:
  /// **'AV 1'**
  String get media_input_av1;

  /// Label for AV 2 (composite) input source
  ///
  /// In en, this message translates to:
  /// **'AV 2'**
  String get media_input_av2;

  /// Label for component video input source
  ///
  /// In en, this message translates to:
  /// **'Component'**
  String get media_input_component;

  /// Label for VGA input source
  ///
  /// In en, this message translates to:
  /// **'VGA'**
  String get media_input_vga;

  /// Label for DVI input source
  ///
  /// In en, this message translates to:
  /// **'DVI'**
  String get media_input_dvi;

  /// Label for USB input source
  ///
  /// In en, this message translates to:
  /// **'USB'**
  String get media_input_usb;

  /// Label for Bluetooth input source
  ///
  /// In en, this message translates to:
  /// **'Bluetooth'**
  String get media_input_bluetooth;

  /// Label for Wi-Fi input source
  ///
  /// In en, this message translates to:
  /// **'Wi-Fi'**
  String get media_input_wifi;

  /// Label for Apple AirPlay input source
  ///
  /// In en, this message translates to:
  /// **'AirPlay'**
  String get media_input_airplay;

  /// Label for Google Cast input source
  ///
  /// In en, this message translates to:
  /// **'Chromecast'**
  String get media_input_cast;

  /// Label for DLNA input source
  ///
  /// In en, this message translates to:
  /// **'DLNA'**
  String get media_input_dlna;

  /// Label for Miracast input source
  ///
  /// In en, this message translates to:
  /// **'Miracast'**
  String get media_input_miracast;

  /// Label for Netflix app input source
  ///
  /// In en, this message translates to:
  /// **'Netflix'**
  String get media_input_app_netflix;

  /// Label for YouTube app input source
  ///
  /// In en, this message translates to:
  /// **'YouTube'**
  String get media_input_app_youtube;

  /// Label for Spotify app input source
  ///
  /// In en, this message translates to:
  /// **'Spotify'**
  String get media_input_app_spotify;

  /// Label for Amazon Prime Video app input source
  ///
  /// In en, this message translates to:
  /// **'Prime Video'**
  String get media_input_app_prime_video;

  /// Label for Disney+ app input source
  ///
  /// In en, this message translates to:
  /// **'Disney+'**
  String get media_input_app_disney_plus;

  /// Label for HBO Max app input source
  ///
  /// In en, this message translates to:
  /// **'HBO Max'**
  String get media_input_app_hbo_max;

  /// Label for Apple TV app input source
  ///
  /// In en, this message translates to:
  /// **'Apple TV'**
  String get media_input_app_apple_tv;

  /// Label for Plex app input source
  ///
  /// In en, this message translates to:
  /// **'Plex'**
  String get media_input_app_plex;

  /// Label for Kodi app input source
  ///
  /// In en, this message translates to:
  /// **'Kodi'**
  String get media_input_app_kodi;

  /// Label for unknown/other input source
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get media_input_other;

  /// Subtitle shown when media is off
  ///
  /// In en, this message translates to:
  /// **'Nothing is playing. Pick an activity.'**
  String get media_off_subtitle;

  /// Title shown when no media activity bindings are configured for this room
  ///
  /// In en, this message translates to:
  /// **'Media is not set up'**
  String get media_not_configured_title;

  /// Description shown when no media activity bindings are configured for this room
  ///
  /// In en, this message translates to:
  /// **'Choose which devices each activity uses in the admin app.'**
  String get media_not_configured_description;

  /// Shown when an activity is being activated
  ///
  /// In en, this message translates to:
  /// **'Starting {activityName}'**
  String media_starting_activity(String activityName);

  /// Shown when an activity failed to apply
  ///
  /// In en, this message translates to:
  /// **'{activityName} started with a problem'**
  String media_activity_failed(String activityName);

  /// Retry button label
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get media_activity_retry;

  /// Generic warning about step issues
  ///
  /// In en, this message translates to:
  /// **'Some steps had issues'**
  String get media_warning_steps_had_issues;

  /// Remote label for device detail card
  ///
  /// In en, this message translates to:
  /// **'Remote'**
  String get media_remote;

  /// Remote control button and sheet title
  ///
  /// In en, this message translates to:
  /// **'Remote Control'**
  String get media_remote_control;

  /// Volume percentage display
  ///
  /// In en, this message translates to:
  /// **'{volume}%'**
  String media_volume_percent(int volume);

  /// Watch activity label
  ///
  /// In en, this message translates to:
  /// **'Watch'**
  String get media_activity_watch;

  /// Listen activity label
  ///
  /// In en, this message translates to:
  /// **'Listen'**
  String get media_activity_listen;

  /// Gaming activity label
  ///
  /// In en, this message translates to:
  /// **'Gaming'**
  String get media_activity_gaming;

  /// Background activity label
  ///
  /// In en, this message translates to:
  /// **'Background'**
  String get media_activity_background;

  /// Off activity label
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get media_activity_off;

  /// Device status: stopping
  ///
  /// In en, this message translates to:
  /// **'Turning off'**
  String get media_status_stopping;

  /// Remote D-pad up label
  ///
  /// In en, this message translates to:
  /// **'Up'**
  String get media_remote_up;

  /// Remote D-pad down label
  ///
  /// In en, this message translates to:
  /// **'Down'**
  String get media_remote_down;

  /// Remote D-pad left label
  ///
  /// In en, this message translates to:
  /// **'Left'**
  String get media_remote_left;

  /// Remote D-pad right label
  ///
  /// In en, this message translates to:
  /// **'Right'**
  String get media_remote_right;

  /// Remote D-pad OK/select label
  ///
  /// In en, this message translates to:
  /// **'OK'**
  String get media_remote_ok;

  /// Remote back button label
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get media_remote_back;

  /// Remote exit button label
  ///
  /// In en, this message translates to:
  /// **'Exit'**
  String get media_remote_exit;

  /// Remote info button label
  ///
  /// In en, this message translates to:
  /// **'Info'**
  String get media_remote_info;

  /// Remote rewind button label
  ///
  /// In en, this message translates to:
  /// **'Rewind'**
  String get media_remote_rewind;

  /// Remote fast forward button label
  ///
  /// In en, this message translates to:
  /// **'Forward'**
  String get media_remote_fast_forward;

  /// Remote play button label
  ///
  /// In en, this message translates to:
  /// **'Play'**
  String get media_remote_play;

  /// Remote pause button label
  ///
  /// In en, this message translates to:
  /// **'Pause'**
  String get media_remote_pause;

  /// Remote next button label
  ///
  /// In en, this message translates to:
  /// **'Next'**
  String get media_remote_next;

  /// Remote previous button label
  ///
  /// In en, this message translates to:
  /// **'Previous'**
  String get media_remote_prev;

  /// Title when WebSocket connection is lost on detail page
  ///
  /// In en, this message translates to:
  /// **'Connection lost'**
  String get media_detail_connection_lost;

  /// Description when WebSocket connection is lost
  ///
  /// In en, this message translates to:
  /// **'Media controls require a live WebSocket connection.'**
  String get media_detail_connection_lost_description;

  /// Button to go back from device detail
  ///
  /// In en, this message translates to:
  /// **'Go back'**
  String get media_detail_go_back;

  /// Display section title in device detail
  ///
  /// In en, this message translates to:
  /// **'Display'**
  String get media_detail_section_display;

  /// Audio section title in device detail
  ///
  /// In en, this message translates to:
  /// **'Audio'**
  String get media_detail_section_audio;

  /// Source section title in device detail
  ///
  /// In en, this message translates to:
  /// **'Source'**
  String get media_detail_section_source;

  /// Remote section title in device detail
  ///
  /// In en, this message translates to:
  /// **'Remote'**
  String get media_detail_section_remote;

  /// Input row label in device detail
  ///
  /// In en, this message translates to:
  /// **'Input'**
  String get media_detail_input;

  /// Select button label in device detail
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get media_detail_select;

  /// Now playing section label
  ///
  /// In en, this message translates to:
  /// **'Now Playing'**
  String get media_detail_now_playing;

  /// Shown when no track metadata is available
  ///
  /// In en, this message translates to:
  /// **'No track information available'**
  String get media_detail_no_track_info;

  /// Home button label on remote
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get media_detail_home;

  /// Menu button label on remote
  ///
  /// In en, this message translates to:
  /// **'Menu'**
  String get media_detail_menu;

  /// Label for media playback control tile/sheet
  ///
  /// In en, this message translates to:
  /// **'Playback'**
  String get media_playback;

  /// Label for 'All' filter option
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get filter_all;

  /// No description provided for @sensor_state_detected.
  ///
  /// In en, this message translates to:
  /// **'Detected'**
  String get sensor_state_detected;

  /// No description provided for @sensor_state_not_detected.
  ///
  /// In en, this message translates to:
  /// **'Not Detected'**
  String get sensor_state_not_detected;

  /// No description provided for @sensor_state_clear.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get sensor_state_clear;

  /// No description provided for @sensor_state_open.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get sensor_state_open;

  /// No description provided for @sensor_state_closed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get sensor_state_closed;

  /// No description provided for @sensor_state_active.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get sensor_state_active;

  /// No description provided for @sensor_state_inactive.
  ///
  /// In en, this message translates to:
  /// **'Inactive'**
  String get sensor_state_inactive;

  /// No description provided for @sensor_state_occupied.
  ///
  /// In en, this message translates to:
  /// **'Occupied'**
  String get sensor_state_occupied;

  /// No description provided for @sensor_state_unoccupied.
  ///
  /// In en, this message translates to:
  /// **'Unoccupied'**
  String get sensor_state_unoccupied;

  /// No description provided for @sensor_state_smoke_detected.
  ///
  /// In en, this message translates to:
  /// **'Smoke detected'**
  String get sensor_state_smoke_detected;

  /// No description provided for @sensor_state_gas_detected.
  ///
  /// In en, this message translates to:
  /// **'Gas detected'**
  String get sensor_state_gas_detected;

  /// No description provided for @sensor_state_leak_detected.
  ///
  /// In en, this message translates to:
  /// **'Leak detected'**
  String get sensor_state_leak_detected;

  /// No description provided for @sensor_state_co_detected.
  ///
  /// In en, this message translates to:
  /// **'CO detected'**
  String get sensor_state_co_detected;

  /// No description provided for @sensor_label_temperature.
  ///
  /// In en, this message translates to:
  /// **'Temperature'**
  String get sensor_label_temperature;

  /// No description provided for @sensor_label_humidity.
  ///
  /// In en, this message translates to:
  /// **'Humidity'**
  String get sensor_label_humidity;

  /// No description provided for @sensor_label_pressure.
  ///
  /// In en, this message translates to:
  /// **'Pressure'**
  String get sensor_label_pressure;

  /// No description provided for @sensor_label_illuminance.
  ///
  /// In en, this message translates to:
  /// **'Illuminance'**
  String get sensor_label_illuminance;

  /// No description provided for @sensor_label_carbon_dioxide.
  ///
  /// In en, this message translates to:
  /// **'Carbon Dioxide'**
  String get sensor_label_carbon_dioxide;

  /// No description provided for @sensor_label_carbon_monoxide.
  ///
  /// In en, this message translates to:
  /// **'Carbon Monoxide'**
  String get sensor_label_carbon_monoxide;

  /// No description provided for @sensor_label_ozone.
  ///
  /// In en, this message translates to:
  /// **'Ozone'**
  String get sensor_label_ozone;

  /// No description provided for @sensor_label_nitrogen_dioxide.
  ///
  /// In en, this message translates to:
  /// **'Nitrogen Dioxide'**
  String get sensor_label_nitrogen_dioxide;

  /// No description provided for @sensor_label_sulphur_dioxide.
  ///
  /// In en, this message translates to:
  /// **'Sulphur Dioxide'**
  String get sensor_label_sulphur_dioxide;

  /// No description provided for @sensor_label_voc.
  ///
  /// In en, this message translates to:
  /// **'VOC'**
  String get sensor_label_voc;

  /// No description provided for @sensor_label_particulate_matter.
  ///
  /// In en, this message translates to:
  /// **'Particulate Matter'**
  String get sensor_label_particulate_matter;

  /// No description provided for @sensor_label_motion.
  ///
  /// In en, this message translates to:
  /// **'Motion'**
  String get sensor_label_motion;

  /// No description provided for @sensor_label_object_detection.
  ///
  /// In en, this message translates to:
  /// **'Object detection'**
  String get sensor_label_object_detection;

  /// No description provided for @sensor_label_sound_detection.
  ///
  /// In en, this message translates to:
  /// **'Sound detection'**
  String get sensor_label_sound_detection;

  /// No description provided for @sensor_label_occupancy.
  ///
  /// In en, this message translates to:
  /// **'Occupancy'**
  String get sensor_label_occupancy;

  /// No description provided for @sensor_label_contact.
  ///
  /// In en, this message translates to:
  /// **'Contact'**
  String get sensor_label_contact;

  /// No description provided for @sensor_label_leak.
  ///
  /// In en, this message translates to:
  /// **'Leak'**
  String get sensor_label_leak;

  /// No description provided for @sensor_label_smoke.
  ///
  /// In en, this message translates to:
  /// **'Smoke'**
  String get sensor_label_smoke;

  /// No description provided for @sensor_label_battery.
  ///
  /// In en, this message translates to:
  /// **'Battery'**
  String get sensor_label_battery;

  /// No description provided for @sensor_label_alarm.
  ///
  /// In en, this message translates to:
  /// **'Alarm'**
  String get sensor_label_alarm;

  /// No description provided for @sensor_label_door.
  ///
  /// In en, this message translates to:
  /// **'Door'**
  String get sensor_label_door;

  /// No description provided for @sensor_label_lock.
  ///
  /// In en, this message translates to:
  /// **'Lock'**
  String get sensor_label_lock;

  /// No description provided for @sensor_label_camera.
  ///
  /// In en, this message translates to:
  /// **'Camera'**
  String get sensor_label_camera;

  /// No description provided for @sensor_label_filter.
  ///
  /// In en, this message translates to:
  /// **'Filter'**
  String get sensor_label_filter;

  /// No description provided for @sensor_label_device_info.
  ///
  /// In en, this message translates to:
  /// **'Device Info'**
  String get sensor_label_device_info;

  /// No description provided for @sensor_label_gas.
  ///
  /// In en, this message translates to:
  /// **'Gas'**
  String get sensor_label_gas;

  /// No description provided for @sensor_label_electrical_energy.
  ///
  /// In en, this message translates to:
  /// **'Energy'**
  String get sensor_label_electrical_energy;

  /// No description provided for @sensor_label_electrical_generation.
  ///
  /// In en, this message translates to:
  /// **'Generation'**
  String get sensor_label_electrical_generation;

  /// No description provided for @sensor_label_electrical_power.
  ///
  /// In en, this message translates to:
  /// **'Power'**
  String get sensor_label_electrical_power;

  /// No description provided for @sensor_alert_high_level.
  ///
  /// In en, this message translates to:
  /// **'High Level'**
  String get sensor_alert_high_level;

  /// No description provided for @sensor_alert_low_battery.
  ///
  /// In en, this message translates to:
  /// **'Low Battery'**
  String get sensor_alert_low_battery;

  /// No description provided for @sensor_alert_charging.
  ///
  /// In en, this message translates to:
  /// **'Charging'**
  String get sensor_alert_charging;

  /// No description provided for @sensor_category_temperature.
  ///
  /// In en, this message translates to:
  /// **'Temperature'**
  String get sensor_category_temperature;

  /// No description provided for @sensor_category_humidity.
  ///
  /// In en, this message translates to:
  /// **'Humidity'**
  String get sensor_category_humidity;

  /// No description provided for @sensor_category_air_quality.
  ///
  /// In en, this message translates to:
  /// **'Air Quality'**
  String get sensor_category_air_quality;

  /// No description provided for @sensor_category_motion.
  ///
  /// In en, this message translates to:
  /// **'Motion'**
  String get sensor_category_motion;

  /// No description provided for @sensor_category_safety.
  ///
  /// In en, this message translates to:
  /// **'Safety'**
  String get sensor_category_safety;

  /// No description provided for @sensor_category_light.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get sensor_category_light;

  /// No description provided for @sensor_category_energy.
  ///
  /// In en, this message translates to:
  /// **'Energy'**
  String get sensor_category_energy;

  /// No description provided for @sensor_ui_event_log.
  ///
  /// In en, this message translates to:
  /// **'Event Log'**
  String get sensor_ui_event_log;

  /// No description provided for @sensor_ui_current.
  ///
  /// In en, this message translates to:
  /// **'Current'**
  String get sensor_ui_current;

  /// No description provided for @sensor_ui_min.
  ///
  /// In en, this message translates to:
  /// **'Min'**
  String get sensor_ui_min;

  /// No description provided for @sensor_ui_max.
  ///
  /// In en, this message translates to:
  /// **'Max'**
  String get sensor_ui_max;

  /// No description provided for @sensor_ui_avg.
  ///
  /// In en, this message translates to:
  /// **'Avg'**
  String get sensor_ui_avg;

  /// No description provided for @sensor_ui_online.
  ///
  /// In en, this message translates to:
  /// **'Online'**
  String get sensor_ui_online;

  /// No description provided for @sensor_ui_offline.
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get sensor_ui_offline;

  /// No description provided for @sensor_ui_period_1h.
  ///
  /// In en, this message translates to:
  /// **'1H'**
  String get sensor_ui_period_1h;

  /// No description provided for @sensor_ui_period_24h.
  ///
  /// In en, this message translates to:
  /// **'24H'**
  String get sensor_ui_period_24h;

  /// No description provided for @sensor_ui_period_7d.
  ///
  /// In en, this message translates to:
  /// **'7D'**
  String get sensor_ui_period_7d;

  /// No description provided for @sensor_ui_period_30d.
  ///
  /// In en, this message translates to:
  /// **'30D'**
  String get sensor_ui_period_30d;

  /// No description provided for @sensor_empty_no_data.
  ///
  /// In en, this message translates to:
  /// **'No data available'**
  String get sensor_empty_no_data;

  /// No description provided for @sensor_status_loading.
  ///
  /// In en, this message translates to:
  /// **'Loading data...'**
  String get sensor_status_loading;

  /// No description provided for @sensor_status_failed.
  ///
  /// In en, this message translates to:
  /// **'Failed to load data'**
  String get sensor_status_failed;

  /// No description provided for @sensor_status_retry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get sensor_status_retry;

  /// No description provided for @sensors_domain_empty_title.
  ///
  /// In en, this message translates to:
  /// **'Sensors Not Configured'**
  String get sensors_domain_empty_title;

  /// No description provided for @sensors_domain_empty_description.
  ///
  /// In en, this message translates to:
  /// **'Sensor roles have not been set up for this room. Configure sensor assignments in the administration.'**
  String get sensors_domain_empty_description;

  /// No description provided for @sensors_domain_all_sensors.
  ///
  /// In en, this message translates to:
  /// **'All sensors'**
  String get sensors_domain_all_sensors;

  /// Title for security domain view in room navigation
  ///
  /// In en, this message translates to:
  /// **'Security'**
  String get domain_security;

  /// Tab label for the entry points section on the security screen
  ///
  /// In en, this message translates to:
  /// **'Entry points'**
  String get security_tab_entry_points;

  /// Tab label for the alerts section on the security screen
  ///
  /// In en, this message translates to:
  /// **'Alerts'**
  String get security_tab_alerts;

  /// Tab label for the events section on the security screen
  ///
  /// In en, this message translates to:
  /// **'Events'**
  String get security_tab_events;

  /// Error message when security events fail to load
  ///
  /// In en, this message translates to:
  /// **'Failed to load events'**
  String get security_events_load_failed;

  /// Alert type label for intrusion detection
  ///
  /// In en, this message translates to:
  /// **'Intrusion detected'**
  String get security_alert_type_intrusion;

  /// Alert type label for an open entry point
  ///
  /// In en, this message translates to:
  /// **'Entry open'**
  String get security_alert_type_entry_open;

  /// Alert type label for smoke detection
  ///
  /// In en, this message translates to:
  /// **'Smoke detected'**
  String get security_alert_type_smoke;

  /// Alert type label for carbon monoxide detection
  ///
  /// In en, this message translates to:
  /// **'CO detected'**
  String get security_alert_type_co;

  /// Alert type label for water leak detection
  ///
  /// In en, this message translates to:
  /// **'Water leak'**
  String get security_alert_type_water_leak;

  /// Alert type label for gas detection
  ///
  /// In en, this message translates to:
  /// **'Gas detected'**
  String get security_alert_type_gas;

  /// Alert type label for tamper detection
  ///
  /// In en, this message translates to:
  /// **'Tamper detected'**
  String get security_alert_type_tamper;

  /// Alert type label for a system fault
  ///
  /// In en, this message translates to:
  /// **'System fault'**
  String get security_alert_type_fault;

  /// Alert type label for a device going offline
  ///
  /// In en, this message translates to:
  /// **'Device offline'**
  String get security_alert_type_device_offline;

  /// Alert type label when the alert type is unknown
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get security_alert_type_unknown;

  /// Short event name for an alert being raised
  ///
  /// In en, this message translates to:
  /// **'Alert Raised'**
  String get security_event_alert_raised;

  /// Short event name for an alert being resolved
  ///
  /// In en, this message translates to:
  /// **'Alert Resolved'**
  String get security_event_alert_resolved;

  /// Short event name for an alert being acknowledged
  ///
  /// In en, this message translates to:
  /// **'Alert Acknowledged'**
  String get security_event_alert_acknowledged;

  /// Short event name for an alarm state change
  ///
  /// In en, this message translates to:
  /// **'Alarm State Changed'**
  String get security_event_alarm_state_changed;

  /// Short event name for an arming mode change
  ///
  /// In en, this message translates to:
  /// **'Arming Mode Changed'**
  String get security_event_arming_mode_changed;

  /// Full event title for an alert being raised
  ///
  /// In en, this message translates to:
  /// **'Alert raised: {alertType}'**
  String security_event_title_alert_raised(String alertType);

  /// Full event title for an alert being resolved
  ///
  /// In en, this message translates to:
  /// **'Alert resolved: {alertType}'**
  String security_event_title_alert_resolved(String alertType);

  /// Full event title for an alert being acknowledged
  ///
  /// In en, this message translates to:
  /// **'Alert acknowledged: {alertType}'**
  String security_event_title_alert_acknowledged(String alertType);

  /// Full event title for an alarm state change with from/to states
  ///
  /// In en, this message translates to:
  /// **'Alarm state changed: {from} → {to}'**
  String security_event_title_alarm_state_changed(String from, String to);

  /// Full event title for an arming mode change with from/to states
  ///
  /// In en, this message translates to:
  /// **'Arming mode changed: {from} → {to}'**
  String security_event_title_arming_mode_changed(String from, String to);

  /// State transition format showing from and to states
  ///
  /// In en, this message translates to:
  /// **'{from} → {to}'**
  String security_state_transition(String from, String to);

  /// Overlay title when the alarm is triggered but there is no top alert
  ///
  /// In en, this message translates to:
  /// **'Alarm triggered'**
  String get security_overlay_alarm_triggered;

  /// Default overlay title when no specific alert type is available
  ///
  /// In en, this message translates to:
  /// **'Security alert'**
  String get security_overlay_default_title;

  /// Button label to acknowledge security alerts in the overlay
  ///
  /// In en, this message translates to:
  /// **'Acknowledge'**
  String get security_overlay_acknowledge;

  /// Button label to navigate to the security screen from the overlay
  ///
  /// In en, this message translates to:
  /// **'Open security'**
  String get security_overlay_open_security;

  /// Error shown when no room is assigned to the display
  ///
  /// In en, this message translates to:
  /// **'No room assigned to this display'**
  String get room_overview_no_room;

  /// Error shown when display configuration is missing
  ///
  /// In en, this message translates to:
  /// **'Display not configured'**
  String get room_overview_display_not_configured;

  /// Error shown when room data fails to load
  ///
  /// In en, this message translates to:
  /// **'Failed to load room data'**
  String get room_overview_load_failed;

  /// Subtitle for lights card showing active count
  ///
  /// In en, this message translates to:
  /// **'{lightsOn} of {totalLights} active'**
  String room_overview_lights_active(int lightsOn, int totalLights);

  /// Light count label for lights card subtitle
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 light} other{{count} lights}}'**
  String room_overview_light_count(int count);

  /// Device count label for domain card subtitle
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device} other{{count} devices}}'**
  String room_overview_device_count(int count);

  /// Reading count label for sensors card subtitle
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 reading} other{{count} readings}}'**
  String room_overview_reading_count(int count);

  /// Toast message when a quick action fails
  ///
  /// In en, this message translates to:
  /// **'Action failed'**
  String get room_overview_action_failed;

  /// Label for suggested action to turn off all lights
  ///
  /// In en, this message translates to:
  /// **'Turn off lights'**
  String get suggested_action_turn_off_lights;

  /// Label for suggested movie mode action
  ///
  /// In en, this message translates to:
  /// **'Movie mode'**
  String get suggested_action_movie_mode;

  /// Label for suggested night mode action
  ///
  /// In en, this message translates to:
  /// **'Night mode'**
  String get suggested_action_night_mode;

  /// Shading subtitle when position is 0%
  ///
  /// In en, this message translates to:
  /// **'Fully closed'**
  String get shading_fully_closed;

  /// Shading subtitle when position is 100%
  ///
  /// In en, this message translates to:
  /// **'Fully open'**
  String get shading_fully_open;

  /// Label for light/illuminance sensor reading
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get sensor_label_light;

  /// Toast message when saving settings fails
  ///
  /// In en, this message translates to:
  /// **'Save settings failed.'**
  String get settings_save_failed;

  /// Title for app startup error screen
  ///
  /// In en, this message translates to:
  /// **'The panel could not start'**
  String get app_error_failed_to_start;

  /// Message for unexpected startup error
  ///
  /// In en, this message translates to:
  /// **'Restarting usually fixes this. If it keeps happening, check the gateway.'**
  String get app_error_unexpected;

  /// Button label to restart the application
  ///
  /// In en, this message translates to:
  /// **'Restart'**
  String get app_error_restart_button;

  /// Hint for permit join error
  ///
  /// In en, this message translates to:
  /// **'Ask the administrator to turn on \"Permit join\" in the admin app, then restart the panel.'**
  String get app_error_permit_join_hint;

  /// Error when stored backend connection fails
  ///
  /// In en, this message translates to:
  /// **'Could not connect to the stored backend server.'**
  String get app_error_connection_failed_stored;

  /// Error when backend connection fails
  ///
  /// In en, this message translates to:
  /// **'Could not connect to {name} at {address}'**
  String app_error_connection_failed_backend(String name, String address);

  /// No description provided for @app_error_snapshot_unsupported.
  ///
  /// In en, this message translates to:
  /// **'Update the gateway to load this display.'**
  String get app_error_snapshot_unsupported;

  /// Error when backend initialization fails
  ///
  /// In en, this message translates to:
  /// **'Failed to initialize connection to backend.'**
  String get app_error_initialization_failed;

  /// Error when URL connection fails
  ///
  /// In en, this message translates to:
  /// **'Could not connect to {url}'**
  String app_error_connection_failed_url(String url);

  /// Title for empty deck state
  ///
  /// In en, this message translates to:
  /// **'No pages configured'**
  String get deck_empty_title;

  /// Description for empty deck state
  ///
  /// In en, this message translates to:
  /// **'Please configure your dashboard in the administration.'**
  String get deck_empty_description;

  /// Button label on alert banner
  ///
  /// In en, this message translates to:
  /// **'View'**
  String get alert_banner_view_button;

  /// Label for current time on sensor chart axis
  ///
  /// In en, this message translates to:
  /// **'Now'**
  String get sensor_chart_label_now;

  /// Fallback name when room name is unavailable
  ///
  /// In en, this message translates to:
  /// **'Room'**
  String get room_name_fallback;

  /// Weather tile text when not configured
  ///
  /// In en, this message translates to:
  /// **'Not configured'**
  String get weather_tile_not_configured;

  /// Status showing active camera count
  ///
  /// In en, this message translates to:
  /// **'{count} active'**
  String entry_cameras_status_active(int count);

  /// Buddy suggestion dismiss button
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get buddy_dismiss;

  /// Buddy suggestion apply button
  ///
  /// In en, this message translates to:
  /// **'Apply'**
  String get buddy_apply;

  /// Buddy acknowledgement button
  ///
  /// In en, this message translates to:
  /// **'Got it'**
  String get buddy_got_it;

  /// Empty state message in buddy chat
  ///
  /// In en, this message translates to:
  /// **'Buddy can tell you what is on and change it for you.'**
  String get buddy_empty_state_message;

  /// Error when buddy conversation fails to start
  ///
  /// In en, this message translates to:
  /// **'Buddy could not start.'**
  String get buddy_init_failed_message;

  /// Description when AI provider is not configured
  ///
  /// In en, this message translates to:
  /// **'The assistant is not set up yet. Choose a provider in the admin app.'**
  String get buddy_provider_not_configured_description;

  /// Status text while buddy is processing
  ///
  /// In en, this message translates to:
  /// **'Thinking'**
  String get buddy_thinking;

  /// Default input hint in buddy chat
  ///
  /// In en, this message translates to:
  /// **'Ask Buddy'**
  String get buddy_hint_default;

  /// Error when loading conversations fails
  ///
  /// In en, this message translates to:
  /// **'Failed to load conversations'**
  String get buddy_error_load_conversations;

  /// Error when creating conversation fails
  ///
  /// In en, this message translates to:
  /// **'Failed to create conversation'**
  String get buddy_error_create_conversation;

  /// Error when loading messages fails
  ///
  /// In en, this message translates to:
  /// **'Failed to load messages'**
  String get buddy_error_load_messages;

  /// Error when sending message fails
  ///
  /// In en, this message translates to:
  /// **'Failed to send message'**
  String get buddy_error_send_message;

  /// Error when AI provider is not set up
  ///
  /// In en, this message translates to:
  /// **'AI provider not configured'**
  String get buddy_error_provider_not_configured;

  /// Error when buddy request times out
  ///
  /// In en, this message translates to:
  /// **'Request timed out. Please try again.'**
  String get buddy_error_request_timeout;

  /// Error when buddy has connection issues
  ///
  /// In en, this message translates to:
  /// **'Connection error. Please check your network.'**
  String get buddy_error_connection_error;

  /// Notice when a repeated message had been answered before and did not run again
  ///
  /// In en, this message translates to:
  /// **'Buddy already answered this message. Send it again to run it once more.'**
  String get buddy_error_already_answered;

  /// Error when a buddy message failed after some of its actions may have run. Shown in a toast of four lines that is narrow on a small panel: keep it under about 80 characters, so that the advice to check is not cut off
  ///
  /// In en, this message translates to:
  /// **'Some actions may already have run. Check the state before sending again.'**
  String get buddy_error_actions_may_have_run;

  /// Generic buddy error message
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Please try again.'**
  String get buddy_error_generic;

  /// Snackbar when recording is too short
  ///
  /// In en, this message translates to:
  /// **'Recording too short. Hold longer to record.'**
  String get buddy_recording_too_short;

  /// Snackbar when microphone permission denied
  ///
  /// In en, this message translates to:
  /// **'Could not start recording. Check microphone permissions.'**
  String get buddy_recording_permission_error;

  /// Label shown in voice input overlay while recording
  ///
  /// In en, this message translates to:
  /// **'Listening'**
  String get buddy_voice_listening;

  /// Wake-word pill while recording: the time left, as 0:05
  ///
  /// In en, this message translates to:
  /// **'Recording {time}'**
  String buddy_voice_recording_progress(String time);

  /// Label shown in voice activation indicator during STT processing
  ///
  /// In en, this message translates to:
  /// **'Processing'**
  String get buddy_voice_processing;

  /// Placeholder text shown while audio is being transcribed
  ///
  /// In en, this message translates to:
  /// **'Transcribing audio...'**
  String get buddy_voice_transcribing;

  /// Buddy chat header: ready
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get buddy_state_ready;

  /// Buddy chat header: working on an answer
  ///
  /// In en, this message translates to:
  /// **'Thinking'**
  String get buddy_state_thinking;

  /// Buddy chat header: loading the conversation
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get buddy_state_loading;

  /// Buddy chat header: no AI provider set up
  ///
  /// In en, this message translates to:
  /// **'Not set up'**
  String get buddy_state_not_set_up;

  /// Buddy chat header: Buddy could not start
  ///
  /// In en, this message translates to:
  /// **'Not available'**
  String get buddy_state_not_available;

  /// Buddy chat header: the last message did not send
  ///
  /// In en, this message translates to:
  /// **'Connection problem'**
  String get buddy_state_connection_problem;

  /// Buddy chat header button that starts a new conversation
  ///
  /// In en, this message translates to:
  /// **'New conversation'**
  String get buddy_new_conversation;

  /// Buddy chat thread while the conversation loads
  ///
  /// In en, this message translates to:
  /// **'Loading the conversation'**
  String get buddy_loading_conversation;

  /// Buddy chat thread under a message that got no answer (it may or may not have arrived), with Retry
  ///
  /// In en, this message translates to:
  /// **'Buddy did not answer.'**
  String get buddy_not_sent;

  /// Screen reader label of the Buddy chat thread
  ///
  /// In en, this message translates to:
  /// **'Conversation'**
  String get buddy_conversation_label;

  /// Buddy chat input placeholder while chat is off
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get buddy_hint_unavailable;

  /// Buddy chat button that opens voice input
  ///
  /// In en, this message translates to:
  /// **'Speak'**
  String get buddy_speak;

  /// Buddy chat button that sends the message
  ///
  /// In en, this message translates to:
  /// **'Send'**
  String get buddy_send;

  /// Buddy chat starter question on the empty thread
  ///
  /// In en, this message translates to:
  /// **'What is on right now?'**
  String get buddy_starter_whats_on;

  /// Buddy chat starter question on the empty thread
  ///
  /// In en, this message translates to:
  /// **'Is any window open?'**
  String get buddy_starter_windows;

  /// Buddy chat starter question on the empty thread
  ///
  /// In en, this message translates to:
  /// **'How warm is it inside?'**
  String get buddy_starter_temperature;

  /// Buddy chat empty thread title
  ///
  /// In en, this message translates to:
  /// **'Ask about your home'**
  String get buddy_empty_title;

  /// Screen reader label of the round Buddy button on the deck
  ///
  /// In en, this message translates to:
  /// **'Open Buddy'**
  String get buddy_open;

  /// Button beside an answer that reads it aloud
  ///
  /// In en, this message translates to:
  /// **'Read aloud'**
  String get buddy_read_aloud;

  /// Button beside an answer that stops reading it aloud
  ///
  /// In en, this message translates to:
  /// **'Stop reading'**
  String get buddy_stop_reading;

  /// Screen reader label of the microphone on the voice screen: sends what was said
  ///
  /// In en, this message translates to:
  /// **'Send now'**
  String get buddy_voice_send_now;

  /// Voice screen title while the recording is sent
  ///
  /// In en, this message translates to:
  /// **'Working on it'**
  String get buddy_voice_working;

  /// Voice screen: the time left before recording stops, as 0:07
  ///
  /// In en, this message translates to:
  /// **'Stops by itself in {time}'**
  String buddy_voice_stops_in(String time);

  /// Voice screen line while the recording is sent
  ///
  /// In en, this message translates to:
  /// **'One moment'**
  String get buddy_voice_one_moment;

  /// Error when security events API returns unexpected data
  ///
  /// In en, this message translates to:
  /// **'Unexpected response'**
  String get security_events_error_unexpected_response;

  /// Fallback label for media activation step
  ///
  /// In en, this message translates to:
  /// **'Step {index}'**
  String media_activation_step_fallback(int index);

  /// Error when deck is not initialized
  ///
  /// In en, this message translates to:
  /// **'Deck not initialized'**
  String get intent_error_deck_not_initialized;

  /// Error when deck item is not found
  ///
  /// In en, this message translates to:
  /// **'Deck item not found'**
  String get intent_error_deck_item_not_found;

  /// Error when no home item is available
  ///
  /// In en, this message translates to:
  /// **'No home item available'**
  String get intent_error_no_home_item;

  /// Error when scenes service is unavailable
  ///
  /// In en, this message translates to:
  /// **'Scenes service not available'**
  String get intent_error_scenes_not_available;

  /// Error when scene activation fails
  ///
  /// In en, this message translates to:
  /// **'Failed to activate scene'**
  String get intent_error_scene_activation_failed;

  /// Error during scene activation
  ///
  /// In en, this message translates to:
  /// **'Error activating scene'**
  String get intent_error_scene_activation_error;

  /// Error when device repo is unavailable
  ///
  /// In en, this message translates to:
  /// **'Device properties repository not available'**
  String get intent_error_device_repo_not_available;

  /// Error when setting device property fails
  ///
  /// In en, this message translates to:
  /// **'Failed to set property value'**
  String get intent_error_set_property_failed;

  /// Error during property value set
  ///
  /// In en, this message translates to:
  /// **'Error setting property value'**
  String get intent_error_set_property_error;

  /// Error when device toggle fails
  ///
  /// In en, this message translates to:
  /// **'Failed to toggle device'**
  String get intent_error_toggle_device_failed;

  /// Error during device toggle
  ///
  /// In en, this message translates to:
  /// **'Error toggling device'**
  String get intent_error_toggle_device_error;

  /// Screen lock duration option for never
  ///
  /// In en, this message translates to:
  /// **'Never'**
  String get settings_display_screen_lock_never;

  /// No description provided for @virtual_measurement_quality.
  ///
  /// In en, this message translates to:
  /// **'Quality: {quality}'**
  String virtual_measurement_quality(String quality);

  /// No description provided for @virtual_measurement_members.
  ///
  /// In en, this message translates to:
  /// **'Sources'**
  String get virtual_measurement_members;

  /// No description provided for @virtual_measurement_conversion.
  ///
  /// In en, this message translates to:
  /// **'Source'**
  String get virtual_measurement_conversion;

  /// No description provided for @virtual_measurement_state_good.
  ///
  /// In en, this message translates to:
  /// **'Good'**
  String get virtual_measurement_state_good;

  /// No description provided for @virtual_measurement_state_degraded.
  ///
  /// In en, this message translates to:
  /// **'Reduced quality'**
  String get virtual_measurement_state_degraded;

  /// No description provided for @virtual_measurement_state_input_degraded.
  ///
  /// In en, this message translates to:
  /// **'Reduced quality'**
  String get virtual_measurement_state_input_degraded;

  /// No description provided for @virtual_measurement_state_unavailable.
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get virtual_measurement_state_unavailable;

  /// No description provided for @virtual_measurement_state_runtime_unavailable.
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get virtual_measurement_state_runtime_unavailable;

  /// No description provided for @virtual_measurement_state_ready.
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get virtual_measurement_state_ready;

  /// No description provided for @virtual_measurement_state_configured.
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get virtual_measurement_state_configured;

  /// No description provided for @virtual_measurement_state_missing.
  ///
  /// In en, this message translates to:
  /// **'Source missing'**
  String get virtual_measurement_state_missing;

  /// No description provided for @virtual_measurement_state_incompatible.
  ///
  /// In en, this message translates to:
  /// **'Incompatible measurement'**
  String get virtual_measurement_state_incompatible;

  /// No description provided for @virtual_measurement_state_incompatible_source.
  ///
  /// In en, this message translates to:
  /// **'Incompatible measurement'**
  String get virtual_measurement_state_incompatible_source;

  /// No description provided for @virtual_measurement_state_incompatible_output.
  ///
  /// In en, this message translates to:
  /// **'Incompatible measurement'**
  String get virtual_measurement_state_incompatible_output;

  /// No description provided for @virtual_measurement_state_incompatible_ntc_semantics.
  ///
  /// In en, this message translates to:
  /// **'Incompatible measurement'**
  String get virtual_measurement_state_incompatible_ntc_semantics;

  /// No description provided for @virtual_measurement_state_offline.
  ///
  /// In en, this message translates to:
  /// **'Source offline'**
  String get virtual_measurement_state_offline;

  /// No description provided for @virtual_measurement_state_invalid.
  ///
  /// In en, this message translates to:
  /// **'Invalid value'**
  String get virtual_measurement_state_invalid;

  /// No description provided for @virtual_measurement_state_invalid_input.
  ///
  /// In en, this message translates to:
  /// **'Invalid value'**
  String get virtual_measurement_state_invalid_input;

  /// No description provided for @virtual_measurement_state_invalid_result.
  ///
  /// In en, this message translates to:
  /// **'Invalid value'**
  String get virtual_measurement_state_invalid_result;

  /// No description provided for @virtual_measurement_state_nonfinite_output.
  ///
  /// In en, this message translates to:
  /// **'Invalid value'**
  String get virtual_measurement_state_nonfinite_output;

  /// No description provided for @virtual_measurement_state_stale.
  ///
  /// In en, this message translates to:
  /// **'Sample expired'**
  String get virtual_measurement_state_stale;

  /// No description provided for @virtual_measurement_state_expired.
  ///
  /// In en, this message translates to:
  /// **'Sample expired'**
  String get virtual_measurement_state_expired;

  /// No description provided for @virtual_measurement_state_disabled.
  ///
  /// In en, this message translates to:
  /// **'Disabled'**
  String get virtual_measurement_state_disabled;

  /// No description provided for @virtual_measurement_state_output_disabled.
  ///
  /// In en, this message translates to:
  /// **'Disabled'**
  String get virtual_measurement_state_output_disabled;

  /// No description provided for @virtual_measurement_state_quorum_lost.
  ///
  /// In en, this message translates to:
  /// **'Not enough valid inputs'**
  String get virtual_measurement_state_quorum_lost;

  /// No description provided for @virtual_measurement_state_invalid_policy.
  ///
  /// In en, this message translates to:
  /// **'Invalid configuration'**
  String get virtual_measurement_state_invalid_policy;

  /// No description provided for @virtual_measurement_state_invalid_configuration.
  ///
  /// In en, this message translates to:
  /// **'Invalid configuration'**
  String get virtual_measurement_state_invalid_configuration;

  /// No description provided for @virtual_measurement_state_awaiting_fresh_sample.
  ///
  /// In en, this message translates to:
  /// **'Waiting for a fresh sample'**
  String get virtual_measurement_state_awaiting_fresh_sample;

  /// No description provided for @virtual_measurement_state_runtime_error.
  ///
  /// In en, this message translates to:
  /// **'Runtime error'**
  String get virtual_measurement_state_runtime_error;

  /// No description provided for @virtual_measurement_state_graph_quarantined.
  ///
  /// In en, this message translates to:
  /// **'Dependency graph quarantined'**
  String get virtual_measurement_state_graph_quarantined;

  /// No description provided for @virtual_measurement_state_input_out_of_range.
  ///
  /// In en, this message translates to:
  /// **'Value outside range'**
  String get virtual_measurement_state_input_out_of_range;

  /// No description provided for @virtual_measurement_state_output_out_of_range.
  ///
  /// In en, this message translates to:
  /// **'Value outside range'**
  String get virtual_measurement_state_output_out_of_range;

  /// No description provided for @virtual_measurement_state_invalid_domain.
  ///
  /// In en, this message translates to:
  /// **'Outside mathematical domain'**
  String get virtual_measurement_state_invalid_domain;

  /// No description provided for @virtual_measurement_state_producer_disposed.
  ///
  /// In en, this message translates to:
  /// **'Producer stopped'**
  String get virtual_measurement_state_producer_disposed;

  /// No description provided for @virtual_measurement_state_unknown.
  ///
  /// In en, this message translates to:
  /// **'Unknown diagnostic'**
  String get virtual_measurement_state_unknown;

  /// No description provided for @climate_temperature_coverage_conflict.
  ///
  /// In en, this message translates to:
  /// **'Room temperature sensors overlap. Select one representative using room climate participation settings.'**
  String get climate_temperature_coverage_conflict;

  /// No description provided for @climate_temperature_coverage_unavailable.
  ///
  /// In en, this message translates to:
  /// **'Room temperature is unavailable. Check sensor configuration and availability.'**
  String get climate_temperature_coverage_unavailable;

  /// No description provided for @virtual_measurement_state_outlier.
  ///
  /// In en, this message translates to:
  /// **'Outlier excluded'**
  String get virtual_measurement_state_outlier;

  /// No description provided for @virtual_measurement_state_insufficient_comparison_cohort.
  ///
  /// In en, this message translates to:
  /// **'Not enough sources for comparison'**
  String get virtual_measurement_state_insufficient_comparison_cohort;

  /// No description provided for @virtual_measurement_state_unknown_members.
  ///
  /// In en, this message translates to:
  /// **'Unknown members prevent a result'**
  String get virtual_measurement_state_unknown_members;

  /// No description provided for @virtual_measurement_weight.
  ///
  /// In en, this message translates to:
  /// **'Weight {weight}'**
  String virtual_measurement_weight(String weight);

  /// No description provided for @virtual_measurement_true.
  ///
  /// In en, this message translates to:
  /// **'Detected'**
  String get virtual_measurement_true;

  /// No description provided for @virtual_measurement_false.
  ///
  /// In en, this message translates to:
  /// **'Not detected'**
  String get virtual_measurement_false;

  /// No description provided for @groupActualFeedback.
  ///
  /// In en, this message translates to:
  /// **'Reported physical feedback'**
  String get groupActualFeedback;

  /// No description provided for @groupReload.
  ///
  /// In en, this message translates to:
  /// **'Reload / reconnect'**
  String get groupReload;

  /// No description provided for @groupUncertain.
  ///
  /// In en, this message translates to:
  /// **'Command result uncertain. Reload actual feedback before another attempt.'**
  String get groupUncertain;

  /// No description provided for @groupUnknown.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get groupUnknown;

  /// No description provided for @groupMixed.
  ///
  /// In en, this message translates to:
  /// **'Mixed'**
  String get groupMixed;

  /// No description provided for @groupOn.
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get groupOn;

  /// No description provided for @groupOff.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get groupOff;

  /// No description provided for @groupUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get groupUnavailable;

  /// No description provided for @groupOpen.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get groupOpen;

  /// No description provided for @groupClose.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get groupClose;

  /// No description provided for @groupStop.
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get groupStop;

  /// No description provided for @groupReadinessUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Command readiness unavailable'**
  String get groupReadinessUnavailable;

  /// No description provided for @groupCoverMeaning.
  ///
  /// In en, this message translates to:
  /// **'OPEN/CLOSE confirms motion begun or an already reached endpoint, not full travel. STOP requires qualified stopped feedback.'**
  String get groupCoverMeaning;

  /// No description provided for @groupCommandOutcome.
  ///
  /// In en, this message translates to:
  /// **'Group command: {status}'**
  String groupCommandOutcome(String status);

  /// No description provided for @groupPending.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get groupPending;

  /// No description provided for @groupConfirmed.
  ///
  /// In en, this message translates to:
  /// **'Confirmed'**
  String get groupConfirmed;

  /// No description provided for @groupPartial.
  ///
  /// In en, this message translates to:
  /// **'Partial'**
  String get groupPartial;

  /// No description provided for @groupFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get groupFailed;

  /// No description provided for @groupSuperseded.
  ///
  /// In en, this message translates to:
  /// **'Superseded'**
  String get groupSuperseded;

  /// No description provided for @groupTimedOut.
  ///
  /// In en, this message translates to:
  /// **'Timed out'**
  String get groupTimedOut;

  /// No description provided for @groupFieldOn.
  ///
  /// In en, this message translates to:
  /// **'Power'**
  String get groupFieldOn;

  /// No description provided for @groupFieldSpeed.
  ///
  /// In en, this message translates to:
  /// **'Speed'**
  String get groupFieldSpeed;

  /// No description provided for @groupFieldSwing.
  ///
  /// In en, this message translates to:
  /// **'Swing'**
  String get groupFieldSwing;

  /// No description provided for @groupFieldDirection.
  ///
  /// In en, this message translates to:
  /// **'Direction'**
  String get groupFieldDirection;

  /// No description provided for @groupFieldMode.
  ///
  /// In en, this message translates to:
  /// **'Mode'**
  String get groupFieldMode;

  /// No description provided for @groupFieldPosition.
  ///
  /// In en, this message translates to:
  /// **'Position'**
  String get groupFieldPosition;

  /// No description provided for @groupFieldTilt.
  ///
  /// In en, this message translates to:
  /// **'Tilt'**
  String get groupFieldTilt;

  /// No description provided for @groupFieldType.
  ///
  /// In en, this message translates to:
  /// **'Type'**
  String get groupFieldType;

  /// No description provided for @groupFieldStatus.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get groupFieldStatus;

  /// No description provided for @groupFieldInUse.
  ///
  /// In en, this message translates to:
  /// **'In use'**
  String get groupFieldInUse;

  /// No description provided for @groupFieldBrightness.
  ///
  /// In en, this message translates to:
  /// **'Brightness'**
  String get groupFieldBrightness;

  /// No description provided for @groupFieldSaturation.
  ///
  /// In en, this message translates to:
  /// **'Saturation'**
  String get groupFieldSaturation;

  /// No description provided for @groupOpenAll.
  ///
  /// In en, this message translates to:
  /// **'Open all'**
  String get groupOpenAll;

  /// No description provided for @groupCloseAll.
  ///
  /// In en, this message translates to:
  /// **'Close all'**
  String get groupCloseAll;

  /// No description provided for @groupStopAll.
  ///
  /// In en, this message translates to:
  /// **'Stop all'**
  String get groupStopAll;

  /// No description provided for @thermostatComfortComfort.
  ///
  /// In en, this message translates to:
  /// **'Comfort'**
  String get thermostatComfortComfort;

  /// No description provided for @thermostatComfortEco.
  ///
  /// In en, this message translates to:
  /// **'Eco'**
  String get thermostatComfortEco;

  /// No description provided for @thermostatComfortAway.
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get thermostatComfortAway;

  /// No description provided for @space_activity_title.
  ///
  /// In en, this message translates to:
  /// **'Modes'**
  String get space_activity_title;

  /// No description provided for @space_activity_work.
  ///
  /// In en, this message translates to:
  /// **'Work'**
  String get space_activity_work;

  /// No description provided for @space_activity_relax.
  ///
  /// In en, this message translates to:
  /// **'Relax'**
  String get space_activity_relax;

  /// No description provided for @space_activity_sleep.
  ///
  /// In en, this message translates to:
  /// **'Sleep'**
  String get space_activity_sleep;

  /// No description provided for @space_activity_entertainment.
  ///
  /// In en, this message translates to:
  /// **'Entertainment'**
  String get space_activity_entertainment;

  /// No description provided for @space_activity_away.
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get space_activity_away;

  /// No description provided for @space_activity_manual.
  ///
  /// In en, this message translates to:
  /// **'Manual'**
  String get space_activity_manual;

  /// No description provided for @space_activity_active.
  ///
  /// In en, this message translates to:
  /// **'Selected · commands completed'**
  String get space_activity_active;

  /// No description provided for @space_activity_partial.
  ///
  /// In en, this message translates to:
  /// **'Selected · some commands could not complete'**
  String get space_activity_partial;

  /// No description provided for @space_activity_failed.
  ///
  /// In en, this message translates to:
  /// **'Selected · commands failed'**
  String get space_activity_failed;

  /// No description provided for @space_activity_interrupted.
  ///
  /// In en, this message translates to:
  /// **'Selected · interrupted'**
  String get space_activity_interrupted;

  /// No description provided for @space_activity_pending.
  ///
  /// In en, this message translates to:
  /// **'Sending'**
  String get space_activity_pending;

  /// No description provided for @space_activity_details.
  ///
  /// In en, this message translates to:
  /// **'Mode details'**
  String get space_activity_details;

  /// No description provided for @space_activity_security.
  ///
  /// In en, this message translates to:
  /// **'Security'**
  String get space_activity_security;

  /// No description provided for @space_activity_commands_sent.
  ///
  /// In en, this message translates to:
  /// **'Commands completed'**
  String get space_activity_commands_sent;

  /// No description provided for @space_activity_disabled.
  ///
  /// In en, this message translates to:
  /// **'Disabled'**
  String get space_activity_disabled;

  /// No description provided for @space_activity_no_targets.
  ///
  /// In en, this message translates to:
  /// **'No matching devices'**
  String get space_activity_no_targets;

  /// No description provided for @space_activity_unsupported.
  ///
  /// In en, this message translates to:
  /// **'Not supported'**
  String get space_activity_unsupported;

  /// No description provided for @space_activity_unconfirmed.
  ///
  /// In en, this message translates to:
  /// **'Request unconfirmed. Check the current selection before trying again.'**
  String get space_activity_unconfirmed;

  /// No description provided for @space_activity_conflict.
  ///
  /// In en, this message translates to:
  /// **'The mode changed elsewhere. Review the refreshed selection and try again.'**
  String get space_activity_conflict;

  /// No description provided for @space_activity_unavailable.
  ///
  /// In en, this message translates to:
  /// **'Modes could not be loaded. Refresh to continue.'**
  String get space_activity_unavailable;

  /// No description provided for @space_activity_outcome_notice.
  ///
  /// In en, this message translates to:
  /// **'These are command outcomes. Device state may differ. Manual clears the selection without restoring previous settings.'**
  String get space_activity_outcome_notice;

  /// No description provided for @dewPointTitle.
  ///
  /// In en, this message translates to:
  /// **'Dew point'**
  String get dewPointTitle;

  /// No description provided for @dewPointBoundary.
  ///
  /// In en, this message translates to:
  /// **'Both readings are needed. This is not the room\'s or the floor\'s temperature.'**
  String get dewPointBoundary;

  /// No description provided for @space_schedule_title.
  ///
  /// In en, this message translates to:
  /// **'Schedule'**
  String get space_schedule_title;

  /// No description provided for @space_schedule_loading.
  ///
  /// In en, this message translates to:
  /// **'Loading schedule…'**
  String get space_schedule_loading;

  /// No description provided for @space_schedule_clock_uncertain.
  ///
  /// In en, this message translates to:
  /// **'Clock changed; automatic triggers are paused.'**
  String get space_schedule_clock_uncertain;

  /// No description provided for @space_schedule_unavailable.
  ///
  /// In en, this message translates to:
  /// **'Schedule unavailable or stopped.'**
  String get space_schedule_unavailable;

  /// No description provided for @space_schedule_manual.
  ///
  /// In en, this message translates to:
  /// **'Manual selection until the next trigger'**
  String get space_schedule_manual;

  /// No description provided for @space_schedule_current.
  ///
  /// In en, this message translates to:
  /// **'Planned current mode'**
  String get space_schedule_current;

  /// No description provided for @space_schedule_next.
  ///
  /// In en, this message translates to:
  /// **'Next change'**
  String get space_schedule_next;

  /// No description provided for @space_schedule_empty.
  ///
  /// In en, this message translates to:
  /// **'No upcoming entry.'**
  String get space_schedule_empty;

  /// No description provided for @space_schedule_last_failed.
  ///
  /// In en, this message translates to:
  /// **'The last scheduled attempt failed or was interrupted. Check activity results.'**
  String get space_schedule_last_failed;

  /// No description provided for @space_schedule_plan_only.
  ///
  /// In en, this message translates to:
  /// **'Planned times are not confirmation of device state.'**
  String get space_schedule_plan_only;

  /// No description provided for @space_occupancy_title.
  ///
  /// In en, this message translates to:
  /// **'Room occupancy'**
  String get space_occupancy_title;

  /// No description provided for @space_occupancy_occupied.
  ///
  /// In en, this message translates to:
  /// **'Occupied'**
  String get space_occupancy_occupied;

  /// No description provided for @space_occupancy_vacant.
  ///
  /// In en, this message translates to:
  /// **'Vacant'**
  String get space_occupancy_vacant;

  /// No description provided for @space_occupancy_unknown.
  ///
  /// In en, this message translates to:
  /// **'Occupancy unknown or unavailable'**
  String get space_occupancy_unknown;

  /// No description provided for @space_occupancy_manual.
  ///
  /// In en, this message translates to:
  /// **'Manual mode: occupancy automation paused'**
  String get space_occupancy_manual;

  /// No description provided for @space_occupancy_automatic.
  ///
  /// In en, this message translates to:
  /// **'Occupancy automation enabled'**
  String get space_occupancy_automatic;

  /// No description provided for @space_automations_title.
  ///
  /// In en, this message translates to:
  /// **'Automations'**
  String get space_automations_title;

  /// No description provided for @space_automations_on.
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get space_automations_on;

  /// No description provided for @space_automations_off.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get space_automations_off;

  /// No description provided for @space_automations_suspended.
  ///
  /// In en, this message translates to:
  /// **'Suspended: it was triggered too often'**
  String get space_automations_suspended;

  /// No description provided for @space_automations_invalid.
  ///
  /// In en, this message translates to:
  /// **'Needs attention in the admin'**
  String get space_automations_invalid;

  /// No description provided for @space_automations_last_failed.
  ///
  /// In en, this message translates to:
  /// **'Last run failed'**
  String get space_automations_last_failed;

  /// No description provided for @space_automations_toggle_failed.
  ///
  /// In en, this message translates to:
  /// **'The automation could not be switched. Try again.'**
  String get space_automations_toggle_failed;

  /// No description provided for @space_automations_toggle_incomplete.
  ///
  /// In en, this message translates to:
  /// **'This automation is not complete and cannot be switched on.'**
  String get space_automations_toggle_incomplete;

  /// No description provided for @space_automations_toggle_not_found.
  ///
  /// In en, this message translates to:
  /// **'This automation no longer exists.'**
  String get space_automations_toggle_not_found;

  /// Screen readers hear this while a page or hero loads (docs/display-ui-design-spec.md §7)
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get state_loading;

  /// Default line of the not-configured state template; points to the admin (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Set it up in the admin app.'**
  String get state_not_configured_hint;

  /// Outcome indicator: sending, pending or accepted (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Setting'**
  String get outcome_setting;

  /// Outcome label: the command was sent and is waiting for the device (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Sent'**
  String get outcome_sent;

  /// Outcome indicator: confirmed or completed (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get outcome_completed;

  /// Outcome indicator: some parts did not complete (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Partial'**
  String get outcome_partial;

  /// Outcome indicator: failed (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get outcome_failed;

  /// Outcome label: the device refused the command (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Refused'**
  String get outcome_refused;

  /// Outcome indicator: interrupted or superseded by a newer request (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Replaced by a newer request'**
  String get outcome_superseded;

  /// Outcome indicator: timed out, unconfirmed or unknown (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Not confirmed'**
  String get outcome_not_confirmed;

  /// Outcome label: the confirmation timed out (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Timed out'**
  String get outcome_timed_out;

  /// Outcome hint after an unknown outcome, the second part of a line: "Timed out · refresh before retrying" (spec §7)
  ///
  /// In en, this message translates to:
  /// **'refresh before retrying'**
  String get outcome_refresh_before_retry;

  /// Outcome indicator: the value was changed from somewhere else (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Changed elsewhere'**
  String get outcome_conflict;

  /// Outcome indicator: members report different values (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Mixed'**
  String get outcome_mixed;

  /// Outcome indicator: unavailable or stale (spec §7)
  ///
  /// In en, this message translates to:
  /// **'No data'**
  String get outcome_no_data;

  /// Outcome label: the source stopped reporting (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Not reporting'**
  String get outcome_not_reporting;

  /// Outcome label: when the data last arrived (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Last update {age} ago'**
  String outcome_last_update(String age);

  /// Details sheet row status: the part has no devices (spec §8)
  ///
  /// In en, this message translates to:
  /// **'No devices'**
  String get outcome_no_devices;

  /// Details sheet row status: the part does not support the command (spec §8)
  ///
  /// In en, this message translates to:
  /// **'Not supported'**
  String get outcome_not_supported;

  /// Screen reader label of a tappable outcome indicator
  ///
  /// In en, this message translates to:
  /// **'{label}. Show details'**
  String outcome_show_details(String label);

  /// Note under the rows of the outcome details sheet (spec §8)
  ///
  /// In en, this message translates to:
  /// **'Results of the commands sent, not what the devices are doing now.'**
  String get outcome_details_note;

  /// Screen reader label of the weather card on the sky; it opens the forecast
  ///
  /// In en, this message translates to:
  /// **'Weather, {condition}. Open forecast'**
  String sky_weather_open(String condition);

  /// Screen reader label of a domain card's head on the room overview
  ///
  /// In en, this message translates to:
  /// **'{title}, {value}. Open {title}'**
  String room_card_open(String title, String value);

  /// Screen reader label of the climate card's minus quick action
  ///
  /// In en, this message translates to:
  /// **'Lower the target temperature'**
  String get room_card_lower_target;

  /// Screen reader label of the climate card's plus quick action
  ///
  /// In en, this message translates to:
  /// **'Raise the target temperature'**
  String get room_card_raise_target;

  /// Screen reader label of the climate card's mode quick action
  ///
  /// In en, this message translates to:
  /// **'Climate mode {mode}. Change'**
  String room_card_climate_mode(String mode);

  /// Screen reader label of the shading card's open quick action
  ///
  /// In en, this message translates to:
  /// **'Open shading'**
  String get room_card_open_shading;

  /// Screen reader label of the shading card's close quick action
  ///
  /// In en, this message translates to:
  /// **'Close shading'**
  String get room_card_close_shading;

  /// Screen reader label of the media card's play quick action
  ///
  /// In en, this message translates to:
  /// **'Play'**
  String get room_card_media_play;

  /// Screen reader label of the media card's pause quick action
  ///
  /// In en, this message translates to:
  /// **'Pause'**
  String get room_card_media_pause;

  /// Screen reader label of the media card's stop quick action
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get room_card_media_stop;

  /// The room mode control's label (spec §8)
  ///
  /// In en, this message translates to:
  /// **'Room mode'**
  String get room_mode_title;

  /// Room mode outcome when modes could not be loaded
  ///
  /// In en, this message translates to:
  /// **'Modes are unavailable'**
  String get room_mode_unavailable;

  /// After 'Partial': the first part of the room mode that did not complete
  ///
  /// In en, this message translates to:
  /// **'{domain} did not finish'**
  String room_mode_part_unfinished(String domain);

  /// Screen reader label of the Compact room mode button
  ///
  /// In en, this message translates to:
  /// **'Room mode {mode}. Change room mode'**
  String room_mode_button(String mode);

  /// Title of the room mode details layer
  ///
  /// In en, this message translates to:
  /// **'Room mode: {mode}'**
  String room_mode_details_title(String mode);

  /// Action in the room mode details that sends the mode again (spec §8)
  ///
  /// In en, this message translates to:
  /// **'Retry {mode}'**
  String room_mode_retry(String mode);

  /// Room mode schedule line when the clock is not set
  ///
  /// In en, this message translates to:
  /// **'Schedule paused · clock not set'**
  String get room_schedule_paused;

  /// Room mode schedule line when the last scheduled attempt failed or was interrupted; it never claims the mode did not start
  ///
  /// In en, this message translates to:
  /// **'{mode} at {time} failed'**
  String room_schedule_failed(String mode, String time);

  /// Room mode schedule line: the next scheduled mode (spec §8: 'Sleep at 22:30')
  ///
  /// In en, this message translates to:
  /// **'{mode} at {time}'**
  String room_schedule_at(String mode, String time);

  /// Room mode occupancy line when occupancy is not known
  ///
  /// In en, this message translates to:
  /// **'Occupancy unknown'**
  String get room_occupancy_unknown;

  /// Room mode occupancy line while a manual selection pauses the automation
  ///
  /// In en, this message translates to:
  /// **'Manual · automation paused'**
  String get room_occupancy_manual;

  /// After 'Vacant' on the occupancy line: the occupancy automation is on
  ///
  /// In en, this message translates to:
  /// **'automation on'**
  String get room_occupancy_automation_on;

  /// Screen reader label of a scene pill
  ///
  /// In en, this message translates to:
  /// **'Run scene {name}'**
  String room_scene_run(String name);

  /// Screen reader label of the energy pill in the status strip
  ///
  /// In en, this message translates to:
  /// **'Energy, {value}. Open energy'**
  String room_energy_open(String value);

  /// Screen reader state of an idle climate card with its target
  ///
  /// In en, this message translates to:
  /// **'Idling, target {temperature}'**
  String room_card_idling_target(String temperature);

  /// Room overview error title (design canvas)
  ///
  /// In en, this message translates to:
  /// **'This room did not load'**
  String get room_overview_error_title;

  /// Room overview error line (design canvas)
  ///
  /// In en, this message translates to:
  /// **'The gateway answered with an error. The clock and weather still work.'**
  String get room_overview_error_message;

  /// Room overview error action (design canvas)
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get room_overview_try_again;

  /// Room overview empty state: devices but no domain cards (spec §8)
  ///
  /// In en, this message translates to:
  /// **'Nothing to control here'**
  String get room_overview_empty_title;

  /// Room overview empty state line
  ///
  /// In en, this message translates to:
  /// **'Lights, climate, shading and media appear here once they are in this room.'**
  String get room_overview_empty_message;

  /// Room overview when the room has no devices at all (spec §8)
  ///
  /// In en, this message translates to:
  /// **'This room is not set up yet'**
  String get room_overview_not_set_up_title;

  /// Room overview line when the room has no devices at all
  ///
  /// In en, this message translates to:
  /// **'Add devices to this room in the admin app and give them a role, and they will show up here.'**
  String get room_overview_not_set_up_message;

  /// Screen reader label of the sky card that holds only the room readings (no weather location)
  ///
  /// In en, this message translates to:
  /// **'In the room: {readings}'**
  String sky_room_readings(String readings);

  /// Label over the lighting scene pills in the Lights view, and the header button that opens them
  ///
  /// In en, this message translates to:
  /// **'Lighting scenes'**
  String get lights_scenes_label;

  /// Title of the role chooser on the square panel, and its header button
  ///
  /// In en, this message translates to:
  /// **'Light roles'**
  String get lights_roles_title;

  /// Screen reader label of a role tile's on/off button while the role is off
  ///
  /// In en, this message translates to:
  /// **'Turn {role} on'**
  String lights_role_turn_on(String role);

  /// Screen reader label of a role tile's on/off button while the role is on
  ///
  /// In en, this message translates to:
  /// **'Turn {role} off'**
  String lights_role_turn_off(String role);

  /// Screen reader label of a lighting scene pill
  ///
  /// In en, this message translates to:
  /// **'Run scene {scene}'**
  String lights_scene_run(String scene);

  /// Title of the chooser between brightness, colour temperature, colour and white in the Lights hero
  ///
  /// In en, this message translates to:
  /// **'Light property'**
  String get lights_property_title;

  /// Screen reader label of the Lights hero's property line when it opens the property chooser
  ///
  /// In en, this message translates to:
  /// **'{property}. Choose what to set'**
  String lights_property_choose(String property);

  /// Climate view of a room with only air devices (fans, purifiers, humidifiers)
  ///
  /// In en, this message translates to:
  /// **'No heating or cooling in this room'**
  String get climate_aux_only_title;

  /// Line under climate_aux_only_title
  ///
  /// In en, this message translates to:
  /// **'Air devices here work on their own.'**
  String get climate_aux_only_message;

  /// Climate header line of a room with only air devices
  ///
  /// In en, this message translates to:
  /// **'{on} of {total} on'**
  String climate_aux_on_count(int on, int total);

  /// Screen reader label of an air device's switch
  ///
  /// In en, this message translates to:
  /// **'{name} power'**
  String climate_aux_power(String name);

  /// Screen reader label of the Climate hero's minus button; step is 0.5 °C or 1 °F
  ///
  /// In en, this message translates to:
  /// **'Lower target by {step}'**
  String climate_target_lower(String step);

  /// Screen reader label of the Climate hero's plus button; step is 0.5 °C or 1 °F
  ///
  /// In en, this message translates to:
  /// **'Raise target by {step}'**
  String climate_target_raise(String step);

  /// Title of the cover role chooser on the square panel, and its header button
  ///
  /// In en, this message translates to:
  /// **'Cover roles'**
  String get shading_roles_title;

  /// Screen reader label of a cover role tile's button while the role is mostly closed
  ///
  /// In en, this message translates to:
  /// **'Open {role}'**
  String shading_role_open(String role);

  /// Screen reader label of a cover role tile's button while the role is mostly open
  ///
  /// In en, this message translates to:
  /// **'Close {role}'**
  String shading_role_close(String role);

  /// Shading header line of a room whose covers form a group
  ///
  /// In en, this message translates to:
  /// **'Cover group'**
  String get shading_group_label;

  /// Added to shading_group_label when the group's covers report different positions
  ///
  /// In en, this message translates to:
  /// **'positions differ'**
  String get shading_group_positions_differ;

  /// Header button on Compact landscape that opens the selected light role's lights; role is the role name
  ///
  /// In en, this message translates to:
  /// **'Show {role} lights'**
  String lights_role_lights(String role);

  /// Hero feedback suffix when members of a light or cover role are offline
  ///
  /// In en, this message translates to:
  /// **'{count} offline'**
  String domain_offline_count(int count);

  /// Screen reader status of a mode option whose values match the room's current state
  ///
  /// In en, this message translates to:
  /// **'Matches the room'**
  String get deck_mode_status_matches;

  /// Screen reader status of a mode option that was the last one applied
  ///
  /// In en, this message translates to:
  /// **'Last applied'**
  String get deck_mode_status_last_applied;

  /// Header button on Compact landscape that opens the room's single climate device
  ///
  /// In en, this message translates to:
  /// **'Open {device}'**
  String climate_open_device(String device);

  /// Shown under the rows of an overlay card when more rows than fit are waiting
  ///
  /// In en, this message translates to:
  /// **'+{count} more'**
  String overlay_more_rows(int count);

  /// Overlay action that repeats what failed (reconnect, restart, reset)
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get overlay_try_again;

  /// Overlay action label for the two seconds after Try again was tapped
  ///
  /// In en, this message translates to:
  /// **'Trying…'**
  String get overlay_trying;

  /// Overlay action that closes a card
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get overlay_close;

  /// Overlay action that acknowledges a finished system action
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get overlay_continue;

  /// Banner shown two seconds after the connection to the gateway drops
  ///
  /// In en, this message translates to:
  /// **'Connection lost. Reconnecting'**
  String get connection_banner_lost;

  /// Card title ten seconds after the connection dropped
  ///
  /// In en, this message translates to:
  /// **'Reconnecting to the gateway'**
  String get connection_reconnecting_title;

  /// Card title thirty seconds after the connection dropped
  ///
  /// In en, this message translates to:
  /// **'Still trying to reconnect'**
  String get connection_still_trying_title;

  /// Card line while the panel reconnects
  ///
  /// In en, this message translates to:
  /// **'Controls are paused. Values on screen may be out of date.'**
  String get connection_paused_message;

  /// Full-screen title after a minute without a connection
  ///
  /// In en, this message translates to:
  /// **'Can’t reach the gateway'**
  String get connection_offline_title;

  /// Full-screen line after a minute without a connection; time is when the panel was last connected
  ///
  /// In en, this message translates to:
  /// **'No connection for over a minute. Last connected at {time}. The panel keeps trying in the background.'**
  String connection_offline_message(String time);

  /// Full-screen line after a minute without a connection when the panel has not been connected since it started
  ///
  /// In en, this message translates to:
  /// **'No connection for over a minute. The panel keeps trying in the background.'**
  String get connection_offline_message_unknown;

  /// Action that opens the gateway setup from the connection screen
  ///
  /// In en, this message translates to:
  /// **'Gateway setup'**
  String get connection_gateway_setup;

  /// Full-screen title when the gateway refuses the panel
  ///
  /// In en, this message translates to:
  /// **'The gateway no longer accepts this panel'**
  String get connection_auth_title;

  /// Full-screen line when the gateway refuses the panel
  ///
  /// In en, this message translates to:
  /// **'Its access was removed or the gateway was reset. Set the panel up again to reconnect.'**
  String get connection_auth_message;

  /// Only action when the gateway refuses the panel
  ///
  /// In en, this message translates to:
  /// **'Set up gateway'**
  String get connection_auth_setup;

  /// Full-screen title when the panel has no network
  ///
  /// In en, this message translates to:
  /// **'Can’t connect to the gateway'**
  String get connection_network_title;

  /// Full-screen line when the panel has no network
  ///
  /// In en, this message translates to:
  /// **'The connection to the gateway failed. Check the panel’s network and that the gateway is on.'**
  String get connection_network_message;

  /// Full-screen title when the gateway service is unavailable (503 or maintenance)
  ///
  /// In en, this message translates to:
  /// **'The gateway is unavailable'**
  String get connection_server_title;

  /// Full-screen line when the gateway service is unavailable (503 or maintenance)
  ///
  /// In en, this message translates to:
  /// **'The gateway service can’t serve the panel right now. It may be restarting or under maintenance.'**
  String get connection_server_message;

  /// Full-screen title while the panel restarts
  ///
  /// In en, this message translates to:
  /// **'Restarting the panel'**
  String get system_restart_running_title;

  /// Full-screen title while the gateway restarts (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'Restarting the gateway'**
  String get system_gateway_restart_running_title;

  /// Full-screen line while the panel restarts
  ///
  /// In en, this message translates to:
  /// **'This takes about a minute. The rest of the house keeps working.'**
  String get system_restart_running_message;

  /// Full-screen line while an all-in-one panel, which also runs the gateway, restarts
  ///
  /// In en, this message translates to:
  /// **'This takes about a minute. The panel also runs the gateway, so the house can’t be controlled until it is back.'**
  String get system_all_in_one_restart_running_message;

  /// Full-screen line while the gateway restarts (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'The panel can’t control the house until the gateway is back. It reconnects by itself.'**
  String get system_gateway_restart_running_message;

  /// Full-screen title while the panel turns off
  ///
  /// In en, this message translates to:
  /// **'Turning off'**
  String get system_power_off_running_title;

  /// Full-screen title while the gateway turns off (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'Turning off the gateway'**
  String get system_gateway_power_off_running_title;

  /// Full-screen line while the panel turns off
  ///
  /// In en, this message translates to:
  /// **'The screen goes dark in a few seconds. The rest of the house keeps working.'**
  String get system_power_off_running_message;

  /// Full-screen line while an all-in-one panel, which also runs the gateway, turns off
  ///
  /// In en, this message translates to:
  /// **'The screen goes dark in a few seconds. The panel also runs the gateway, so the house can’t be controlled until it is turned on again.'**
  String get system_all_in_one_power_off_running_message;

  /// Full-screen line while the gateway turns off (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'The panel can’t control the house until the gateway is turned on again.'**
  String get system_gateway_power_off_running_message;

  /// Full-screen title while the panel is reset to factory settings
  ///
  /// In en, this message translates to:
  /// **'Resetting the panel'**
  String get system_reset_running_title;

  /// Full-screen title while the gateway is reset to factory settings (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'Resetting the gateway'**
  String get system_gateway_reset_running_title;

  /// Full-screen line while the panel is reset to factory settings
  ///
  /// In en, this message translates to:
  /// **'Settings on this panel are being erased. Keep it powered. This takes about two minutes.'**
  String get system_reset_running_message;

  /// Full-screen line while an all-in-one panel, which also runs the gateway, is reset to factory settings
  ///
  /// In en, this message translates to:
  /// **'Settings on this panel and on the gateway it runs are being erased. Keep it powered. This takes about two minutes.'**
  String get system_all_in_one_reset_running_message;

  /// Full-screen line while the gateway is reset to factory settings (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'The gateway’s settings are being erased. Keep it powered.'**
  String get system_gateway_reset_running_message;

  /// Card title when the factory reset finished
  ///
  /// In en, this message translates to:
  /// **'Panel reset'**
  String get system_reset_done_title;

  /// Card title when the gateway factory reset finished (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'Gateway reset'**
  String get system_gateway_reset_done_title;

  /// Card line when the factory reset finished
  ///
  /// In en, this message translates to:
  /// **'It will ask for its gateway and room again.'**
  String get system_reset_done_message;

  /// Card line after an all-in-one panel, which also runs the gateway, was reset to factory settings
  ///
  /// In en, this message translates to:
  /// **'The panel and the gateway it runs are back to factory settings. Set them up again to control the house.'**
  String get system_all_in_one_reset_done_message;

  /// Card line when the gateway factory reset finished (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'The gateway is back to its factory settings. Connect this panel to it again once it is set up.'**
  String get system_gateway_reset_done_message;

  /// Card title when the restart could not start
  ///
  /// In en, this message translates to:
  /// **'The panel restart failed'**
  String get system_restart_failed_title;

  /// Card title when the gateway restart failed (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'The gateway restart failed'**
  String get system_gateway_restart_failed_title;

  /// Card title when the panel could not turn off
  ///
  /// In en, this message translates to:
  /// **'Turning off the panel failed'**
  String get system_power_off_failed_title;

  /// Card title when turning off the gateway failed (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'Turning off the gateway failed'**
  String get system_gateway_power_off_failed_title;

  /// Card line when a restart or power off failed
  ///
  /// In en, this message translates to:
  /// **'It stopped with an error before it finished.'**
  String get system_action_failed_message;

  /// Card title when the factory reset failed
  ///
  /// In en, this message translates to:
  /// **'The panel reset did not finish'**
  String get system_reset_failed_title;

  /// Card title when the gateway factory reset did not finish (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'The gateway reset did not finish'**
  String get system_gateway_reset_failed_title;

  /// Card line when the factory reset failed
  ///
  /// In en, this message translates to:
  /// **'Some settings may already be cleared. Check them before you go on.'**
  String get system_reset_failed_message;

  /// Card line when the gateway factory reset did not finish (gateway mode)
  ///
  /// In en, this message translates to:
  /// **'Some of the gateway’s settings may already be cleared. Check them before you go on.'**
  String get system_gateway_reset_failed_message;

  /// Suggestion card action that dismisses the suggestion
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get suggestion_dismiss;

  /// Suggestion card line in place of the reason when accepting the suggestion could not be applied
  ///
  /// In en, this message translates to:
  /// **'Couldn’t apply it'**
  String get suggestion_apply_failed;

  /// Suggestion card action that tries again to apply a suggestion that could not be applied
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get suggestion_try_again;

  /// Alarm status ring: the alarm sounds
  ///
  /// In en, this message translates to:
  /// **'Alarm'**
  String get security_ring_alarm;

  /// Alarm status ring: the entry delay runs
  ///
  /// In en, this message translates to:
  /// **'Entry delay'**
  String get security_ring_entry_delay;

  /// Alarm status ring: the alarm was silenced
  ///
  /// In en, this message translates to:
  /// **'Alarm silenced'**
  String get security_ring_silenced;

  /// Alarm status ring: armed in home mode
  ///
  /// In en, this message translates to:
  /// **'Armed home'**
  String get security_ring_armed_home;

  /// Alarm status ring: armed in away mode
  ///
  /// In en, this message translates to:
  /// **'Armed away'**
  String get security_ring_armed_away;

  /// Alarm status ring: armed in night mode
  ///
  /// In en, this message translates to:
  /// **'Armed night'**
  String get security_ring_armed_night;

  /// Alarm status ring: disarmed
  ///
  /// In en, this message translates to:
  /// **'Disarmed'**
  String get security_ring_disarmed;

  /// Alarm status ring: the arming state is not known
  ///
  /// In en, this message translates to:
  /// **'No data'**
  String get security_ring_no_data;

  /// Line under the alarm state: how many entry points are open
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 entry point is open} other{{count} entry points are open}}'**
  String security_ring_points_open(int count);

  /// Line under the alarm state: every entry point is closed
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{The entry point is closed} other{All {count} entry points closed}}'**
  String security_ring_points_closed(int count);

  /// Screen reader label of the Alerts tab with its count of new alerts
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Alerts, 1 new} other{Alerts, {count} new}}'**
  String security_tab_alerts_count(int count);

  /// Entry point status: open
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get security_point_open;

  /// Entry point status: closed
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get security_point_closed;

  /// Entry point or lock status: locked
  ///
  /// In en, this message translates to:
  /// **'Locked'**
  String get security_point_locked;

  /// Lock status: unlocked
  ///
  /// In en, this message translates to:
  /// **'Unlocked'**
  String get security_point_unlocked;

  /// Entry point or lock status: the device does not report
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get security_point_offline;

  /// Entry point status: the contact sends no reading yet
  ///
  /// In en, this message translates to:
  /// **'No data'**
  String get security_point_no_data;

  /// Entry points list empty: title
  ///
  /// In en, this message translates to:
  /// **'No doors or windows here'**
  String get security_points_empty_title;

  /// Entry points list empty: line
  ///
  /// In en, this message translates to:
  /// **'Entry points appear when this space has door or window sensors.'**
  String get security_points_empty_message;

  /// Alerts list empty: title
  ///
  /// In en, this message translates to:
  /// **'No alerts'**
  String get security_alerts_empty_title;

  /// Alerts list empty: line
  ///
  /// In en, this message translates to:
  /// **'Nothing needs your attention.'**
  String get security_alerts_empty_message;

  /// Events list empty: title
  ///
  /// In en, this message translates to:
  /// **'Nothing has happened yet'**
  String get security_events_empty_title;

  /// Events list empty: line
  ///
  /// In en, this message translates to:
  /// **'Arming changes, alarms and alerts are listed here.'**
  String get security_events_empty_message;

  /// A security list did not load: title
  ///
  /// In en, this message translates to:
  /// **'This list did not load'**
  String get security_list_failed_title;

  /// Button that acknowledges one alert
  ///
  /// In en, this message translates to:
  /// **'Acknowledge'**
  String get security_acknowledge;

  /// Button that acknowledges every alert
  ///
  /// In en, this message translates to:
  /// **'Acknowledge all'**
  String get security_acknowledge_all;

  /// An alert that was acknowledged
  ///
  /// In en, this message translates to:
  /// **'Acknowledged'**
  String get security_acknowledged;

  /// Screen reader label of the button that acknowledges one alert
  ///
  /// In en, this message translates to:
  /// **'Acknowledge {alert}'**
  String security_acknowledge_alert(String alert);

  /// Screen reader label of the header button that reloads events
  ///
  /// In en, this message translates to:
  /// **'Refresh events'**
  String get security_events_refresh;

  /// Screen reader label of the square header button that shows the alarm card again
  ///
  /// In en, this message translates to:
  /// **'Back to the alarm status'**
  String get security_back_to_alarm;

  /// Entry header badge: how many locks are locked
  ///
  /// In en, this message translates to:
  /// **'{locked} of {total} locked'**
  String entry_locks_count(int locked, int total);

  /// Entry header badge: no house mode scenes exist
  ///
  /// In en, this message translates to:
  /// **'House modes: set up in admin'**
  String get entry_house_modes_not_set;

  /// Thermostat: the Details layer (header button and panel)
  ///
  /// In en, this message translates to:
  /// **'Details'**
  String get thermostat_details;

  /// Thermostat: screen reader label of the header button that opens the Details layer
  ///
  /// In en, this message translates to:
  /// **'Show details'**
  String get thermostat_details_show;

  /// Thermostat: screen reader label of the header button that closes the Details layer
  ///
  /// In en, this message translates to:
  /// **'Hide details'**
  String get thermostat_details_hide;

  /// Thermostat Details: section with what happens now
  ///
  /// In en, this message translates to:
  /// **'Now'**
  String get thermostat_details_now;

  /// Thermostat Details: section with the last command sent
  ///
  /// In en, this message translates to:
  /// **'Last command'**
  String get thermostat_details_last_command;

  /// Thermostat Details: section for installers
  ///
  /// In en, this message translates to:
  /// **'For installers'**
  String get thermostat_details_installers;

  /// Thermostat Details row: what the thermostat is doing
  ///
  /// In en, this message translates to:
  /// **'Doing'**
  String get thermostat_details_doing;

  /// Thermostat Details row: the target temperature
  ///
  /// In en, this message translates to:
  /// **'Target'**
  String get thermostat_details_target;

  /// Thermostat Details row: the mode
  ///
  /// In en, this message translates to:
  /// **'Mode'**
  String get thermostat_details_mode;

  /// Thermostat Details row: the room temperature
  ///
  /// In en, this message translates to:
  /// **'Room temperature'**
  String get thermostat_details_room;

  /// Thermostat Details row: the mode the thermostat unit reports
  ///
  /// In en, this message translates to:
  /// **'Mode on the thermostat'**
  String get thermostat_details_reported_mode;

  /// Thermostat Details row: the heating target the thermostat unit reports
  ///
  /// In en, this message translates to:
  /// **'Heating target on the thermostat'**
  String get thermostat_details_reported_heating;

  /// Thermostat Details row: the cooling target the thermostat unit reports
  ///
  /// In en, this message translates to:
  /// **'Cooling target on the thermostat'**
  String get thermostat_details_reported_cooling;

  /// Thermostat Details row: when the thermostat last reported
  ///
  /// In en, this message translates to:
  /// **'Last report'**
  String get thermostat_details_last_report;

  /// Thermostat Details row: the state of the last request
  ///
  /// In en, this message translates to:
  /// **'Request'**
  String get thermostat_details_request;

  /// Thermostat Details row: whether the thermostat is linked to its unit
  ///
  /// In en, this message translates to:
  /// **'Link'**
  String get thermostat_details_link;

  /// Thermostat Details row: the integration the thermostat comes from
  ///
  /// In en, this message translates to:
  /// **'Integration'**
  String get thermostat_details_integration;

  /// Thermostat Details row: what regulates the temperature
  ///
  /// In en, this message translates to:
  /// **'Regulation'**
  String get thermostat_details_regulation;

  /// Thermostat Details row: a reason code the thermostat reports
  ///
  /// In en, this message translates to:
  /// **'Reported'**
  String get thermostat_details_reported;

  /// Thermostat Details value: the thermostat unit regulates by itself, in Celsius
  ///
  /// In en, this message translates to:
  /// **'By the thermostat itself, in °C'**
  String get thermostat_regulation_native;

  /// Thermostat Details value: linked to its unit
  ///
  /// In en, this message translates to:
  /// **'Linked'**
  String get thermostat_link_bound;

  /// Thermostat Details value: the link to its unit is being released
  ///
  /// In en, this message translates to:
  /// **'Being released'**
  String get thermostat_link_releasing;

  /// Thermostat Details value: the link to its unit was released
  ///
  /// In en, this message translates to:
  /// **'Released'**
  String get thermostat_link_released;

  /// Thermostat Details value: the last request was answered
  ///
  /// In en, this message translates to:
  /// **'Answered'**
  String get thermostat_request_answered;

  /// Thermostat Details value: the last request was interrupted
  ///
  /// In en, this message translates to:
  /// **'Interrupted'**
  String get thermostat_request_interrupted;

  /// Thermostat Details value: the thermostat accepted the command (not yet confirmed)
  ///
  /// In en, this message translates to:
  /// **'Accepted'**
  String get thermostat_answer_accepted;

  /// Thermostat Details value: the thermostat did not answer the command
  ///
  /// In en, this message translates to:
  /// **'No answer'**
  String get thermostat_answer_unknown;

  /// Thermostat: the heating target
  ///
  /// In en, this message translates to:
  /// **'Heating target'**
  String get thermostat_heating_target;

  /// Thermostat: the cooling target
  ///
  /// In en, this message translates to:
  /// **'Cooling target'**
  String get thermostat_cooling_target;

  /// Thermostat: doing nothing (spec §8, "Idle")
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get thermostat_activity_idle;

  /// Thermostat status line in Auto: the room is inside the range
  ///
  /// In en, this message translates to:
  /// **'Inside the range · nothing to do'**
  String get thermostat_inside_range;

  /// Thermostat header line in Auto: the range kept
  ///
  /// In en, this message translates to:
  /// **'Keeping {low}–{high}'**
  String thermostat_keeping_range(String low, String high);

  /// Thermostat status: the request was sent and the thermostat has not confirmed it (spec §7)
  ///
  /// In en, this message translates to:
  /// **'Sent · waiting for the thermostat'**
  String get thermostat_sent_waiting;

  /// Thermostat status: the result of the last request is not known
  ///
  /// In en, this message translates to:
  /// **'Result unknown'**
  String get thermostat_result_unknown;

  /// Thermostat note: no current data, controls paused
  ///
  /// In en, this message translates to:
  /// **'No data from the thermostat. Controls are paused.'**
  String get thermostat_note_stale;

  /// Thermostat note: the last request got no answer
  ///
  /// In en, this message translates to:
  /// **'The thermostat did not answer. The change may or may not be set.'**
  String get thermostat_note_unknown;

  /// Thermostat note: the thermostat refused the last request
  ///
  /// In en, this message translates to:
  /// **'The thermostat refused the change.'**
  String get thermostat_note_refused;

  /// Thermostat note: the unit reports settings that differ from the last request
  ///
  /// In en, this message translates to:
  /// **'Changed outside the panel'**
  String get thermostat_note_changed;

  /// Note in Auto when the heating target is at or above the cooling target
  ///
  /// In en, this message translates to:
  /// **'The heating target needs to be below the cooling target. Change it to set a range.'**
  String get thermostat_note_crossed;

  /// Note when an Auto range has no targets yet: both thumbs must be set before the range is sent
  ///
  /// In en, this message translates to:
  /// **'Set both the heating and the cooling target to start a range.'**
  String get thermostat_note_start_range;

  /// Details: a reported reason, the unit is offline
  ///
  /// In en, this message translates to:
  /// **'The thermostat is offline'**
  String get thermostat_reason_offline;

  /// Details: a reported reason, the binding to the unit is not ready
  ///
  /// In en, this message translates to:
  /// **'The link to the unit is not ready'**
  String get thermostat_reason_link;

  /// Details: a reported reason, the last report is too old
  ///
  /// In en, this message translates to:
  /// **'Its last report is too old'**
  String get thermostat_reason_stale;

  /// Details: a reported reason, no data from the unit
  ///
  /// In en, this message translates to:
  /// **'The thermostat sends no data'**
  String get thermostat_reason_no_data;

  /// Details: a reported reason, an earlier command still runs
  ///
  /// In en, this message translates to:
  /// **'An earlier command is still running'**
  String get thermostat_reason_busy;

  /// Thermostat note: the thermostat is not linked to its unit
  ///
  /// In en, this message translates to:
  /// **'This thermostat is not linked to its unit. Check it in the admin.'**
  String get thermostat_note_unlinked;

  /// Thermostat note button: read the thermostat again
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get thermostat_check_again;

  /// Thermostat note button: clears an off latch
  ///
  /// In en, this message translates to:
  /// **'Turn on'**
  String get thermostat_turn_on;

  /// Thermostat note: it was turned off on the panel and stays off
  ///
  /// In en, this message translates to:
  /// **'Turned off here at {time}. Stays off until someone turns it on.'**
  String thermostat_off_latch(String time);

  /// Thermostat: the comfort preset selector
  ///
  /// In en, this message translates to:
  /// **'Comfort preset'**
  String get thermostat_presets_label;

  /// Thermostat: the temporary override
  ///
  /// In en, this message translates to:
  /// **'Override'**
  String get thermostat_override_label;

  /// Thermostat override row: the target held and when it ends
  ///
  /// In en, this message translates to:
  /// **'Holding {temperature} until {time}'**
  String thermostat_override_holding(String temperature, String time);

  /// Thermostat override row: screen reader label of the text that opens the duration picker
  ///
  /// In en, this message translates to:
  /// **'{label}. Change duration'**
  String thermostat_override_change(String label);

  /// Thermostat duration picker title
  ///
  /// In en, this message translates to:
  /// **'Keep {temperature} for'**
  String thermostat_keep_for(String temperature);

  /// Thermostat duration picker: a duration in minutes
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 minute} other{{count} minutes}}'**
  String thermostat_duration_minutes(int count);

  /// Thermostat duration picker: a duration in hours
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 hour} other{{count} hours}}'**
  String thermostat_duration_hours(int count);

  /// Thermostat duration picker: a duration and the time it ends
  ///
  /// In en, this message translates to:
  /// **'{duration} · until {time}'**
  String thermostat_duration_until(String duration, String time);

  /// Thermostat duration picker: go back without keeping
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get thermostat_back;

  /// Thermostat duration picker: keep the target for the chosen time
  ///
  /// In en, this message translates to:
  /// **'Keep'**
  String get thermostat_keep;

  /// Thermostat square rail: screen reader label of the mode button
  ///
  /// In en, this message translates to:
  /// **'Mode: {mode}'**
  String thermostat_rail_mode(String mode);

  /// Thermostat header: screen reader label of the child lock button
  ///
  /// In en, this message translates to:
  /// **'Child lock: {state}'**
  String thermostat_child_lock_state(String state);

  /// Thermostat note: the user OFF latch holds output off
  ///
  /// In en, this message translates to:
  /// **'Turned off. Stays off until someone turns it on.'**
  String get thermostat_off_latch_held;

  /// Thermostat status line while the user OFF latch holds
  ///
  /// In en, this message translates to:
  /// **'Presets are paused'**
  String get thermostat_presets_paused;

  /// Thermostat status line: what it does and how many of its members run
  ///
  /// In en, this message translates to:
  /// **'{activity} · {on} of {total} on'**
  String thermostat_members_on(String activity, int on, int total);

  /// Thermostat override on Compact, and the target in Details: "22.5 °C until 15:30"
  ///
  /// In en, this message translates to:
  /// **'{temperature} until {time}'**
  String thermostat_override_short(String temperature, String time);

  /// Thermostat override whose end the server clock cannot confirm
  ///
  /// In en, this message translates to:
  /// **'Holding {temperature} · end time not confirmed'**
  String thermostat_override_uncertain(String temperature);

  /// Square thermostat: screen reader label of the comfort preset button
  ///
  /// In en, this message translates to:
  /// **'Comfort preset: {preset}'**
  String thermostat_rail_presets(String preset);

  /// Thermostat note: the floor guard holds heating off
  ///
  /// In en, this message translates to:
  /// **'The floor is too warm. Heating is held off.'**
  String get thermostat_note_floor;

  /// Thermostat note: the controls are locked
  ///
  /// In en, this message translates to:
  /// **'The controls are locked. Unlock them to make changes.'**
  String get thermostat_note_locked;

  /// Thermostat status line: the controller holds its output, and why
  ///
  /// In en, this message translates to:
  /// **'Paused · {reason}'**
  String thermostat_paused_because(String reason);

  /// Thermostat details row: why it holds its output
  ///
  /// In en, this message translates to:
  /// **'Why'**
  String get thermostat_details_why;

  /// Thermostat details row: the virtual controller readiness
  ///
  /// In en, this message translates to:
  /// **'Controller'**
  String get thermostat_details_controller;

  /// Thermostat details row: the floor temperature
  ///
  /// In en, this message translates to:
  /// **'Floor temperature'**
  String get thermostat_details_floor;

  /// Thermostat details row: a member floor reading
  ///
  /// In en, this message translates to:
  /// **'{name} · floor'**
  String thermostat_details_member_floor(String name);

  /// Thermostat details row: a cooling member dew point
  ///
  /// In en, this message translates to:
  /// **'{name} · dew point'**
  String thermostat_details_member_dew(String name);

  /// Thermostat details row: the room temperature sensor
  ///
  /// In en, this message translates to:
  /// **'Room sensor'**
  String get thermostat_details_sensor_room;

  /// Thermostat details row: the floor sensor
  ///
  /// In en, this message translates to:
  /// **'Floor sensor'**
  String get thermostat_details_sensor_floor;

  /// Thermostat details row: the window contact
  ///
  /// In en, this message translates to:
  /// **'Window contact'**
  String get thermostat_details_sensor_contact;

  /// Thermostat controller readiness: ready
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get thermostat_controller_ready;

  /// Thermostat controller readiness: suspended
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get thermostat_controller_paused;

  /// Thermostat controller readiness: draft
  ///
  /// In en, this message translates to:
  /// **'Not set up'**
  String get thermostat_controller_draft;

  /// Thermostat controller readiness: unavailable
  ///
  /// In en, this message translates to:
  /// **'Not ready'**
  String get thermostat_controller_not_ready;

  /// Thermostat details: a member relay is on
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get thermostat_member_on;

  /// Thermostat details: a member relay is off
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get thermostat_member_off;

  /// Thermostat details: a member is missing
  ///
  /// In en, this message translates to:
  /// **'Missing'**
  String get thermostat_member_missing;

  /// Thermostat details: the server check of a member did not pass
  ///
  /// In en, this message translates to:
  /// **'not checked'**
  String get thermostat_member_unchecked;

  /// Thermostat details: the floor guard holds a member
  ///
  /// In en, this message translates to:
  /// **'floor guard'**
  String get thermostat_guard_floor;

  /// Thermostat details: the dew point guard holds a member
  ///
  /// In en, this message translates to:
  /// **'dew point guard'**
  String get thermostat_guard_dew;

  /// Thermostat details: a sensor reading and its age
  ///
  /// In en, this message translates to:
  /// **'Fresh, {seconds} s ago'**
  String thermostat_sensor_fresh(int seconds);

  /// Thermostat details: a sensor reading is fresh
  ///
  /// In en, this message translates to:
  /// **'Fresh'**
  String get thermostat_sensor_fresh_now;

  /// Thermostat details: a sensor reading is too old
  ///
  /// In en, this message translates to:
  /// **'Too old'**
  String get thermostat_sensor_stale;

  /// Thermostat details: a sensor is missing
  ///
  /// In en, this message translates to:
  /// **'Missing'**
  String get thermostat_sensor_missing;

  /// Thermostat details: a sensor does not fit
  ///
  /// In en, this message translates to:
  /// **'Not usable'**
  String get thermostat_sensor_unusable;

  /// Thermostat details reason: the user turned it off
  ///
  /// In en, this message translates to:
  /// **'Turned off'**
  String get thermostat_why_off;

  /// Thermostat details reason: a window is open
  ///
  /// In en, this message translates to:
  /// **'A window is open'**
  String get thermostat_why_window;

  /// Thermostat details reason: condensation protection
  ///
  /// In en, this message translates to:
  /// **'Dew point guard'**
  String get thermostat_why_dew;

  /// Thermostat details reason: the floor guard
  ///
  /// In en, this message translates to:
  /// **'Floor too warm'**
  String get thermostat_why_floor;

  /// Thermostat details reason: a sensor is unavailable
  ///
  /// In en, this message translates to:
  /// **'A sensor sends no data'**
  String get thermostat_why_sensor;

  /// Thermostat details reason: the system is starting
  ///
  /// In en, this message translates to:
  /// **'Waiting for the system to start'**
  String get thermostat_why_starting;

  /// Thermostat details reason: installation or configuration is incomplete
  ///
  /// In en, this message translates to:
  /// **'Needs setup in the admin'**
  String get thermostat_why_setup;

  /// Climate view on Compact: screen reader label of the comfort preset badge
  ///
  /// In en, this message translates to:
  /// **'Comfort preset: {preset}. Change'**
  String climate_comfort_badge(String preset);

  /// Thermostat details row: a member relay the controller reports without a name
  ///
  /// In en, this message translates to:
  /// **'Relay'**
  String get thermostat_details_relay;

  /// Climate view: the button that ends a running thermostat override
  ///
  /// In en, this message translates to:
  /// **'End override'**
  String get thermostat_override_end;

  /// Thermostat details: a member cooling is held because its dew point or surface sensor sends no data
  ///
  /// In en, this message translates to:
  /// **'no sensor data'**
  String get thermostat_guard_sensor;

  /// Thermostat details: a member cooling is held until its protection is set up in the admin
  ///
  /// In en, this message translates to:
  /// **'needs setup'**
  String get thermostat_guard_setup;

  /// Title of the standalone Energy view, outside a room
  ///
  /// In en, this message translates to:
  /// **'Whole-home energy'**
  String get energy_whole_home;

  /// Energy card label: energy used today
  ///
  /// In en, this message translates to:
  /// **'Used today'**
  String get energy_used_today;

  /// Energy card label: energy used this week
  ///
  /// In en, this message translates to:
  /// **'Used this week'**
  String get energy_used_week;

  /// Energy card label: energy used this month
  ///
  /// In en, this message translates to:
  /// **'Used this month'**
  String get energy_used_month;

  /// Energy header line: the energy used in the range, for example "4.82 kWh used"
  ///
  /// In en, this message translates to:
  /// **'{value} used'**
  String energy_state_used(String value);

  /// Energy net: more produced than used, for example "1.28 kWh exported"
  ///
  /// In en, this message translates to:
  /// **'{value} exported'**
  String energy_net_exported(String value);

  /// Energy net: more used than produced, for example "0.90 kWh imported"
  ///
  /// In en, this message translates to:
  /// **'{value} imported'**
  String energy_net_imported(String value);

  /// Energy header line while today's data loads
  ///
  /// In en, this message translates to:
  /// **'Loading today'**
  String get energy_loading_today;

  /// Energy header line while this week's data loads
  ///
  /// In en, this message translates to:
  /// **'Loading this week'**
  String get energy_loading_week;

  /// Energy header line while this month's data loads
  ///
  /// In en, this message translates to:
  /// **'Loading this month'**
  String get energy_loading_month;

  /// Energy header line: no readings for today
  ///
  /// In en, this message translates to:
  /// **'No data for today'**
  String get energy_no_data_today;

  /// Energy header line: no readings for this week
  ///
  /// In en, this message translates to:
  /// **'No data for this week'**
  String get energy_no_data_week;

  /// Energy header line: no readings for this month
  ///
  /// In en, this message translates to:
  /// **'No data for this month'**
  String get energy_no_data_month;

  /// Energy header line: the data did not load
  ///
  /// In en, this message translates to:
  /// **'Could not load'**
  String get energy_state_failed;

  /// Energy error state title
  ///
  /// In en, this message translates to:
  /// **'Energy did not load'**
  String get energy_load_failed_title;

  /// Energy card row and chart legend: energy produced
  ///
  /// In en, this message translates to:
  /// **'Produced'**
  String get energy_produced;

  /// Energy chart legend: energy used
  ///
  /// In en, this message translates to:
  /// **'Used'**
  String get energy_legend_used;

  /// Energy card row: the same use as the period before
  ///
  /// In en, this message translates to:
  /// **'Same'**
  String get energy_comparison_same_short;

  /// Energy chart card: no readings for the range
  ///
  /// In en, this message translates to:
  /// **'No energy data yet'**
  String get energy_no_data_title;

  /// Energy chart card: when readings appear
  ///
  /// In en, this message translates to:
  /// **'Nothing has been recorded for this range.'**
  String get energy_no_data_message;

  /// Square Energy header: screen reader label of the range button
  ///
  /// In en, this message translates to:
  /// **'Range: {range}. Change'**
  String energy_range_change(String range);

  /// Energy error state message
  ///
  /// In en, this message translates to:
  /// **'Check the connection and try again.'**
  String get energy_load_failed_message;

  /// Energy balance without grid meters: more produced than used, for example "1.28 kWh surplus"
  ///
  /// In en, this message translates to:
  /// **'{value} surplus'**
  String energy_net_surplus(String value);

  /// Energy balance without grid meters: more used than produced, for example "0.90 kWh deficit"
  ///
  /// In en, this message translates to:
  /// **'{value} deficit'**
  String energy_net_deficit(String value);

  /// Energy chart legend: grid import, when only grid meters report
  ///
  /// In en, this message translates to:
  /// **'Imported'**
  String get energy_legend_imported;

  /// Energy chart legend: grid export, when only grid meters report
  ///
  /// In en, this message translates to:
  /// **'Exported'**
  String get energy_legend_exported;

  /// Sensors header, every sensor reports: "8 sensors · all reporting"
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 sensor} other{{count} sensors}} · all reporting'**
  String sensors_state_all_reporting(int count);

  /// Sensors header, some sensors are offline or silent: "8 sensors · 1 not reporting"
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 sensor} other{{count} sensors}} · {silent} not reporting'**
  String sensors_state_not_reporting(int count, int silent);

  /// Sensors header, safety alerts: "1 alert"
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 alert} other{{count} alerts}}'**
  String sensors_state_alerts(int count);

  /// Title of the sensor category list
  ///
  /// In en, this message translates to:
  /// **'Show'**
  String get sensors_filter_title;

  /// Sensors filter button: screen reader label
  ///
  /// In en, this message translates to:
  /// **'Filter by category: {category}'**
  String sensors_filter_change(String category);

  /// Sensor category filter: air quality sensors
  ///
  /// In en, this message translates to:
  /// **'Air quality'**
  String get sensors_filter_air_quality;

  /// Sensor category filter: motion, occupancy and contact sensors
  ///
  /// In en, this message translates to:
  /// **'Presence'**
  String get sensors_filter_presence;

  /// Sensors error state title
  ///
  /// In en, this message translates to:
  /// **'Sensors did not load'**
  String get sensors_load_failed_title;

  /// Media, no devices: button that loads the room again
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get media_check_again;

  /// Media error state title
  ///
  /// In en, this message translates to:
  /// **'Media did not load'**
  String get media_load_failed_title;

  /// Media header while the panel has no live connection
  ///
  /// In en, this message translates to:
  /// **'Reconnecting'**
  String get media_state_reconnecting;

  /// Media header without devices or activities
  ///
  /// In en, this message translates to:
  /// **'Not available'**
  String get media_state_unavailable;

  /// Joins device names: "TV and soundbar"
  ///
  /// In en, this message translates to:
  /// **'{names} and {last}'**
  String media_names_and(String names, String last);

  /// Media header and details: devices that did not answer
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device did not answer} other{{count} devices did not answer}}'**
  String media_no_answer(int count);

  /// Media header: offline devices of the running activity
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device offline} other{{count} devices offline}}'**
  String media_offline_count(int count);

  /// Media: turning everything off failed
  ///
  /// In en, this message translates to:
  /// **'Media did not turn off'**
  String get media_turn_off_failed;

  /// Media header power button, screen reader label
  ///
  /// In en, this message translates to:
  /// **'Turn everything off'**
  String get media_turn_everything_off;

  /// Title of the list of media devices
  ///
  /// In en, this message translates to:
  /// **'Media in this room'**
  String get media_room_devices;

  /// Media device list: how many devices
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device} other{{count} devices}}'**
  String media_room_devices_count(int count);

  /// Title of the activity list
  ///
  /// In en, this message translates to:
  /// **'Activity'**
  String get media_activity_title;

  /// Media header on the square screen: button that opens the activity list
  ///
  /// In en, this message translates to:
  /// **'Activity: {activity}. Change'**
  String media_activity_change(String activity);

  /// Label of the card with the devices of the running activity
  ///
  /// In en, this message translates to:
  /// **'Playing on'**
  String get media_playing_on;

  /// The running input: "Source HDMI 1"
  ///
  /// In en, this message translates to:
  /// **'Source {source}'**
  String media_source_named(String source);

  /// Activity step status
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get media_step_done;

  /// Activity step status
  ///
  /// In en, this message translates to:
  /// **'Working'**
  String get media_step_working;

  /// Activity step status
  ///
  /// In en, this message translates to:
  /// **'Waiting'**
  String get media_step_waiting;

  /// Activity step status: the device did not answer
  ///
  /// In en, this message translates to:
  /// **'No answer'**
  String get media_step_no_answer;

  /// Activity step status: never ran
  ///
  /// In en, this message translates to:
  /// **'Skipped'**
  String get media_step_skipped;

  /// Activity step: turns a device on
  ///
  /// In en, this message translates to:
  /// **'Turn on {device}'**
  String media_step_power_on(String device);

  /// Activity step: sets an input
  ///
  /// In en, this message translates to:
  /// **'Set the input to {input}'**
  String media_step_input(String input);

  /// Activity step: sets the volume
  ///
  /// In en, this message translates to:
  /// **'Set the volume to {volume} %'**
  String media_step_volume(String volume);

  /// Button that opens the details of a failed activity
  ///
  /// In en, this message translates to:
  /// **'Details'**
  String get media_details;

  /// The device that shows the picture
  ///
  /// In en, this message translates to:
  /// **'Display'**
  String get media_role_display;

  /// The device that plays the sound
  ///
  /// In en, this message translates to:
  /// **'Sound'**
  String get media_role_audio;

  /// The device that plays the content
  ///
  /// In en, this message translates to:
  /// **'Source'**
  String get media_role_source;

  /// Progress bar, screen reader label
  ///
  /// In en, this message translates to:
  /// **'Playback position'**
  String get media_progress;

  /// Progress bar, screen reader value: "1:24 of 3:48"
  ///
  /// In en, this message translates to:
  /// **'{position} of {duration}'**
  String media_progress_value(String position, String duration);

  /// Stop playback, screen reader label
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get media_stop;

  /// Remote header button, screen reader label
  ///
  /// In en, this message translates to:
  /// **'Remote for {device}'**
  String media_remote_for(String device);

  /// Media title: an activity none of whose steps ran
  ///
  /// In en, this message translates to:
  /// **'{activityName} did not start'**
  String media_activity_not_started(String activityName);

  /// Media title: whether the activity started is not known (the gateway's answer never came, or it failed on its own), so it may be running
  ///
  /// In en, this message translates to:
  /// **'{activityName}: start not confirmed'**
  String media_activity_unconfirmed(String activityName);

  /// Media title: the gateway's answer never came, so media may be off
  ///
  /// In en, this message translates to:
  /// **'Turning off not confirmed'**
  String get media_turn_off_unconfirmed;

  /// Media details row: the gateway itself failed, not a device
  ///
  /// In en, this message translates to:
  /// **'The gateway could not finish'**
  String get media_gateway_error;

  /// Sensor detail header: the sensor sends readings
  ///
  /// In en, this message translates to:
  /// **'Reporting'**
  String get sensor_detail_reporting;

  /// Sensor detail header: an old reading, with its age ("3 h ago")
  ///
  /// In en, this message translates to:
  /// **'Last update {time}'**
  String sensor_detail_last_update(String time);

  /// Sensor hero: how much the reading rose ("0.3°")
  ///
  /// In en, this message translates to:
  /// **'Up {change} in the last hour'**
  String sensor_detail_up_hour(String change);

  /// Sensor hero: how much the reading fell ("0.3°")
  ///
  /// In en, this message translates to:
  /// **'Down {change} in the last hour'**
  String sensor_detail_down_hour(String change);

  /// Sensor hero: the reading is what it was an hour ago
  ///
  /// In en, this message translates to:
  /// **'Steady for the last hour'**
  String get sensor_detail_steady_hour;

  /// Sensor hero: when the sensor changed to its state ("16:05", "Dec 8 16:05")
  ///
  /// In en, this message translates to:
  /// **'Since {time}'**
  String sensor_detail_since(String time);

  /// Sensor detail: label of the statistics
  ///
  /// In en, this message translates to:
  /// **'Last hour'**
  String get sensor_range_hour;

  /// Sensor detail: label of the statistics
  ///
  /// In en, this message translates to:
  /// **'Last 24 hours'**
  String get sensor_range_day;

  /// Sensor detail: label of the statistics
  ///
  /// In en, this message translates to:
  /// **'Last 7 days'**
  String get sensor_range_week;

  /// Sensor detail: label of the statistics
  ///
  /// In en, this message translates to:
  /// **'Last 30 days'**
  String get sensor_range_month;

  /// Sensor detail: row that opens the whole list of events
  ///
  /// In en, this message translates to:
  /// **'All events'**
  String get sensor_events_all;

  /// Sensor detail, event log: second line of the oldest state when nothing is known from before it, so it may not be a change
  ///
  /// In en, this message translates to:
  /// **'First known reading'**
  String get sensor_event_first;

  /// Sensor detail: the state is known for the chosen period and did not change
  ///
  /// In en, this message translates to:
  /// **'No changes in this period'**
  String get sensor_history_unchanged;

  /// Sensor detail: the gateway has no values for the chosen period
  ///
  /// In en, this message translates to:
  /// **'No history for this period'**
  String get sensor_history_empty;

  /// Sensor detail: the history request failed
  ///
  /// In en, this message translates to:
  /// **'History did not load'**
  String get sensor_history_failed;

  /// State of a pump or sprinkler that runs
  ///
  /// In en, this message translates to:
  /// **'Running'**
  String get device_state_running;

  /// State of a device or input with nothing going on
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get device_state_idle;

  /// Over the power an outlet draws now
  ///
  /// In en, this message translates to:
  /// **'Power now'**
  String get device_state_power_now;

  /// How many channels of a switch are on
  ///
  /// In en, this message translates to:
  /// **'{on} of {total}'**
  String device_state_channels_count(int on, int total);

  /// Under the count of channels that are on
  ///
  /// In en, this message translates to:
  /// **'Channels on'**
  String get device_state_channels_on;

  /// Header line of a switch with several channels
  ///
  /// In en, this message translates to:
  /// **'{on} of {total} on'**
  String device_state_channels_line(int on, int total);

  /// The measured temperature beside the target
  ///
  /// In en, this message translates to:
  /// **'Now {value}'**
  String device_state_now(String value);

  /// Label of a device's fault code
  ///
  /// In en, this message translates to:
  /// **'Fault'**
  String get device_state_fault;

  /// There is no fault
  ///
  /// In en, this message translates to:
  /// **'None'**
  String get device_state_none;

  /// Label of the tamper contact
  ///
  /// In en, this message translates to:
  /// **'Tamper'**
  String get device_state_tamper;

  /// Someone tampered with the device
  ///
  /// In en, this message translates to:
  /// **'Tampered'**
  String get device_state_tampered;

  /// Label of an alarm's siren
  ///
  /// In en, this message translates to:
  /// **'Siren'**
  String get device_state_siren;

  /// Label of a camera's microphone
  ///
  /// In en, this message translates to:
  /// **'Microphone'**
  String get device_state_microphone;

  /// Over the input used last, and the alarm's last event
  ///
  /// In en, this message translates to:
  /// **'Last event'**
  String get device_state_last_event;

  /// Over the doorbell's last press
  ///
  /// In en, this message translates to:
  /// **'Last ring'**
  String get device_state_last_ring;

  /// Title of a generic device's values
  ///
  /// In en, this message translates to:
  /// **'Properties'**
  String get device_state_properties;

  /// Label of the device's manufacturer
  ///
  /// In en, this message translates to:
  /// **'Manufacturer'**
  String get device_state_manufacturer;

  /// Label of the device's model
  ///
  /// In en, this message translates to:
  /// **'Model'**
  String get device_state_model;

  /// Label of the device's serial number
  ///
  /// In en, this message translates to:
  /// **'Serial number'**
  String get device_state_serial;

  /// Label of the device's firmware version
  ///
  /// In en, this message translates to:
  /// **'Firmware'**
  String get device_state_firmware;

  /// Label of the device's hardware version
  ///
  /// In en, this message translates to:
  /// **'Hardware'**
  String get device_state_hardware;

  /// Label of the device's link quality
  ///
  /// In en, this message translates to:
  /// **'Signal'**
  String get device_state_signal;

  /// Label of how the device is connected
  ///
  /// In en, this message translates to:
  /// **'Connection'**
  String get device_state_connection;

  /// The device is connected by cable
  ///
  /// In en, this message translates to:
  /// **'Wired'**
  String get device_state_connection_wired;

  /// A robot vacuum's automatic mode
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get device_state_mode_auto;

  /// A robot vacuum's spot cleaning mode
  ///
  /// In en, this message translates to:
  /// **'Spot'**
  String get device_state_mode_spot;

  /// A vacuum or valve set by hand
  ///
  /// In en, this message translates to:
  /// **'Manual'**
  String get device_state_mode_manual;

  /// A valve that follows a schedule
  ///
  /// In en, this message translates to:
  /// **'Scheduled'**
  String get device_state_mode_scheduled;

  /// A button was pressed once
  ///
  /// In en, this message translates to:
  /// **'Pressed'**
  String get input_event_pressed;

  /// A button was held
  ///
  /// In en, this message translates to:
  /// **'Long press'**
  String get input_event_long;

  /// A button was pressed twice
  ///
  /// In en, this message translates to:
  /// **'Double press'**
  String get input_event_double;

  /// A button was pressed three times
  ///
  /// In en, this message translates to:
  /// **'Triple press'**
  String get input_event_triple;

  /// A button is held down
  ///
  /// In en, this message translates to:
  /// **'Held'**
  String get input_event_down;

  /// A button was let go
  ///
  /// In en, this message translates to:
  /// **'Released'**
  String get input_event_up;

  /// Title of the list of hardware inputs
  ///
  /// In en, this message translates to:
  /// **'Inputs'**
  String get input_list;

  /// Header line of the hardware inputs
  ///
  /// In en, this message translates to:
  /// **'Read only · {count, plural, =1{1 input} other{{count} inputs}}'**
  String input_read_only(int count);

  /// Button that opens a water valve
  ///
  /// In en, this message translates to:
  /// **'Open valve'**
  String get valve_open_action;

  /// Button that closes a water valve
  ///
  /// In en, this message translates to:
  /// **'Close valve'**
  String get valve_close_action;

  /// Asks before a valve opens
  ///
  /// In en, this message translates to:
  /// **'Open {name}?'**
  String valve_open_confirm_title(String name);

  /// Under the question before a valve opens
  ///
  /// In en, this message translates to:
  /// **'Water flows as soon as the valve opens.'**
  String get valve_open_confirm_message;

  /// Button that starts a sprinkler without a run time
  ///
  /// In en, this message translates to:
  /// **'Run'**
  String get sprinkler_run;

  /// Button that starts a sprinkler for its run time
  ///
  /// In en, this message translates to:
  /// **'Run {minutes} min'**
  String sprinkler_run_minutes(int minutes);

  /// Asks before a sprinkler without a run time starts
  ///
  /// In en, this message translates to:
  /// **'Run {name}?'**
  String sprinkler_run_confirm_title(String name);

  /// Under the question before a sprinkler starts
  ///
  /// In en, this message translates to:
  /// **'It runs until you stop it.'**
  String get sprinkler_run_confirm_message;

  /// How long the water still runs
  ///
  /// In en, this message translates to:
  /// **'{minutes} min left'**
  String sprinkler_remaining(int minutes);

  /// Button that starts a robot vacuum
  ///
  /// In en, this message translates to:
  /// **'Start'**
  String get vacuum_start;

  /// The robot vacuum cleans
  ///
  /// In en, this message translates to:
  /// **'Cleaning'**
  String get vacuum_cleaning;

  /// The robot vacuum vacuums
  ///
  /// In en, this message translates to:
  /// **'Vacuuming'**
  String get vacuum_vacuuming;

  /// The robot vacuum mops
  ///
  /// In en, this message translates to:
  /// **'Mopping'**
  String get vacuum_mopping;

  /// The robot vacuum returns to its dock
  ///
  /// In en, this message translates to:
  /// **'Going to the dock'**
  String get vacuum_docking;

  /// Name of a hardware input that has none
  ///
  /// In en, this message translates to:
  /// **'Input {number}'**
  String input_number(int number);

  /// Name of a switch channel that has none
  ///
  /// In en, this message translates to:
  /// **'Channel {number}'**
  String device_state_channel_number(int number);

  /// The camera can be watched
  ///
  /// In en, this message translates to:
  /// **'Available'**
  String get camera_state_available;

  /// Someone watches the camera
  ///
  /// In en, this message translates to:
  /// **'In use'**
  String get camera_state_in_use;

  /// The camera cannot be watched
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get camera_state_unavailable;

  /// The camera starts up
  ///
  /// In en, this message translates to:
  /// **'Starting'**
  String get camera_state_starting;

  /// Where a camera's picture would be, when there is none
  ///
  /// In en, this message translates to:
  /// **'No image'**
  String get camera_no_image;

  /// The age of a camera's picture that stopped refreshing less than a minute ago
  ///
  /// In en, this message translates to:
  /// **'under 1 min ago'**
  String get camera_under_a_minute_ago;

  /// A person is in view of the camera
  ///
  /// In en, this message translates to:
  /// **'Person'**
  String get camera_detection_person;

  /// A vehicle is in view of the camera
  ///
  /// In en, this message translates to:
  /// **'Vehicle'**
  String get camera_detection_vehicle;

  /// An animal is in view of the camera
  ///
  /// In en, this message translates to:
  /// **'Animal'**
  String get camera_detection_animal;

  /// A package is in view of the camera
  ///
  /// In en, this message translates to:
  /// **'Package'**
  String get camera_detection_package;

  /// A license plate is in view of the camera
  ///
  /// In en, this message translates to:
  /// **'License plate'**
  String get camera_detection_license_plate;

  /// A face is in view of the camera
  ///
  /// In en, this message translates to:
  /// **'Face'**
  String get camera_detection_face;

  /// The camera detects something it cannot name
  ///
  /// In en, this message translates to:
  /// **'Object'**
  String get camera_detection_object;

  /// Opens the camera's picture on the whole screen
  ///
  /// In en, this message translates to:
  /// **'Full screen'**
  String get camera_full_screen;

  /// Someone rings the doorbell; time is when, as a clock time
  ///
  /// In en, this message translates to:
  /// **'Ringing · {time}'**
  String doorbell_ringing(String time);

  /// Opens the page of the doorbell that rings. Must not sound like opening the door
  ///
  /// In en, this message translates to:
  /// **'Details'**
  String get doorbell_details;

  /// Closes the notice of a ring
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get doorbell_dismiss;

  /// Label of a water flow sensor
  ///
  /// In en, this message translates to:
  /// **'Flow'**
  String get sensor_label_flow;

  /// Label of an air quality sensor
  ///
  /// In en, this message translates to:
  /// **'Air quality'**
  String get sensor_label_air_quality;

  /// How long ago an input was used, short
  ///
  /// In en, this message translates to:
  /// **'{count} min'**
  String input_age_minutes(int count);

  /// How long ago an input was used, short
  ///
  /// In en, this message translates to:
  /// **'{count} h'**
  String input_age_hours(int count);

  /// How long ago an input was used, short
  ///
  /// In en, this message translates to:
  /// **'{count} d'**
  String input_age_days(int count);

  /// Device group: the header button that reads the group's state again
  ///
  /// In en, this message translates to:
  /// **'Refresh'**
  String get group_refresh;

  /// Device group: the list of the devices in the group
  ///
  /// In en, this message translates to:
  /// **'Members'**
  String get group_members;

  /// Fan group: the list with swing, direction and mode
  ///
  /// In en, this message translates to:
  /// **'Options'**
  String get group_options;

  /// Device group, header line without a state: "Group of 4"
  ///
  /// In en, this message translates to:
  /// **'Group of {count}'**
  String group_count(int count);

  /// Device group, header line when every device is on: "Group of 4 · on"
  ///
  /// In en, this message translates to:
  /// **'Group of {count} · on'**
  String group_line_on(int count);

  /// Device group, header line when every device is off: "Group of 4 · off"
  ///
  /// In en, this message translates to:
  /// **'Group of {count} · off'**
  String group_line_off(int count);

  /// Device group, header line when only some are on: "Group · 2 of 4 on"
  ///
  /// In en, this message translates to:
  /// **'Group · {count} of {total} on'**
  String group_line_some_on(int count, int total);

  /// Device group, header line when some devices say nothing: "Group · 3 of 4 reporting"
  ///
  /// In en, this message translates to:
  /// **'Group · {count} of {total} reporting'**
  String group_line_reporting(int count, int total);

  /// Device group: what the slider sets on every device, such as "Brightness for all"
  ///
  /// In en, this message translates to:
  /// **'{value} for all'**
  String group_value_for_all(String value);

  /// Light group: what the brightness number means when the lights differ
  ///
  /// In en, this message translates to:
  /// **'Average of the lights that are on'**
  String get group_average;

  /// Device group: the button that turns every device on
  ///
  /// In en, this message translates to:
  /// **'Turn on'**
  String get group_turn_on;

  /// Device group: the button that turns every device off
  ///
  /// In en, this message translates to:
  /// **'Turn off'**
  String get group_turn_off;

  /// Light group, after Partial: "1 light did not answer"
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 light did not answer} other{{count} lights did not answer}}'**
  String group_lights_no_answer(int count);

  /// Device group, after Partial: "1 device did not answer"
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 device did not answer} other{{count} devices did not answer}}'**
  String group_devices_no_answer(int count);

  /// Device group, after Partial when devices failed for other reasons: "1 of 4 did not complete"
  ///
  /// In en, this message translates to:
  /// **'{count} of {total} did not complete'**
  String group_not_completed(int count, int total);

  /// Cover group, a member's value while the cover moves
  ///
  /// In en, this message translates to:
  /// **'Moving'**
  String get group_moving;

  /// Device group: the name of a member whose device was deleted
  ///
  /// In en, this message translates to:
  /// **'Removed device'**
  String get group_member_removed;

  /// Device group and virtual sensor: the name of a source the panel does not know
  ///
  /// In en, this message translates to:
  /// **'Unknown device'**
  String get group_member_unknown;

  /// Device group: why a member takes no part, its device was deleted
  ///
  /// In en, this message translates to:
  /// **'Device no longer exists'**
  String get group_reason_missing;

  /// Light group: why a member's brightness was not set
  ///
  /// In en, this message translates to:
  /// **'Does not say whether it is on'**
  String get group_reason_power_unknown;

  /// Device group: the member reported nothing lately
  ///
  /// In en, this message translates to:
  /// **'No recent report'**
  String get group_reason_no_report;

  /// Device group: the member does not support what the group does
  ///
  /// In en, this message translates to:
  /// **'Does not fit the group'**
  String get group_reason_incompatible;

  /// Cover group: the cover does not know its position
  ///
  /// In en, this message translates to:
  /// **'Not calibrated'**
  String get group_reason_not_calibrated;

  /// Device group: the group's set-up is broken; admins repair it
  ///
  /// In en, this message translates to:
  /// **'Needs repair in the admin'**
  String get group_reason_repair;

  /// Cover group: not every one of Open, Stop and Close can be sent; opens the reasons
  ///
  /// In en, this message translates to:
  /// **'Some commands are not available'**
  String get group_commands_some_off;

  /// Cover group: none of Open, Stop and Close can be sent; opens the reasons
  ///
  /// In en, this message translates to:
  /// **'Commands are not available'**
  String get group_commands_off;

  /// Device group: shown after "Changed elsewhere"
  ///
  /// In en, this message translates to:
  /// **'The group was changed. Refresh to see it as it is now.'**
  String get group_changed_note;

  /// Device group: title of the error state
  ///
  /// In en, this message translates to:
  /// **'The group could not be loaded'**
  String get group_load_failed;

  /// Outlet group: every outlet is in use
  ///
  /// In en, this message translates to:
  /// **'Yes'**
  String get group_yes;

  /// Outlet group: no outlet is in use
  ///
  /// In en, this message translates to:
  /// **'No'**
  String get group_no;

  /// Virtual sensor details: how good the value is; the value follows, such as "Good"
  ///
  /// In en, this message translates to:
  /// **'Quality'**
  String get virtual_measurement_quality_label;

  /// Virtual sensor details: the block about the value the sensor reports
  ///
  /// In en, this message translates to:
  /// **'Result'**
  String get virtual_measurement_result;

  /// Virtual sensor details: the step the result is rounded to, such as "0.1 lx"
  ///
  /// In en, this message translates to:
  /// **'Rounded to'**
  String get virtual_measurement_rounded;

  /// Device details: the mode the device is in, such as "Sleep mode"
  ///
  /// In en, this message translates to:
  /// **'{mode} mode'**
  String device_mode_named(String mode);

  /// Humidifier and dehumidifier details: what the number in the middle and its slider set
  ///
  /// In en, this message translates to:
  /// **'Target humidity'**
  String get device_target_humidity;

  /// Humidifier details: the water tank is empty
  ///
  /// In en, this message translates to:
  /// **'Empty'**
  String get device_water_tank_empty;

  /// Dehumidifier details: the water tank is full
  ///
  /// In en, this message translates to:
  /// **'Full'**
  String get device_water_tank_full;

  /// Humidifier details: the warning under the device's name
  ///
  /// In en, this message translates to:
  /// **'Water tank empty'**
  String get device_water_tank_empty_warning;

  /// Dehumidifier details: the warning under the device's name
  ///
  /// In en, this message translates to:
  /// **'Water tank full'**
  String get device_water_tank_full_warning;

  /// Air purifier details: the warning under the device's name
  ///
  /// In en, this message translates to:
  /// **'Replace the filter'**
  String get device_filter_warning;

  /// Thermostat screen of an air conditioner: name of the fan speed row
  ///
  /// In en, this message translates to:
  /// **'Fan speed'**
  String get thermostat_fan_speed;

  /// Follows "Cooling to 24.0°" on the status line of an air conditioner; the speed is in lower case ("auto", "low", "40 %")
  ///
  /// In en, this message translates to:
  /// **'fan {speed}'**
  String thermostat_fan_state(String speed);

  /// Thermostat square rail: screen reader label of the fan button
  ///
  /// In en, this message translates to:
  /// **'Fan speed: {speed}'**
  String thermostat_rail_fan(String speed);

  /// How far a heating unit is opened or how hard it heats, in percent
  ///
  /// In en, this message translates to:
  /// **'Output'**
  String get heating_unit_output;

  /// Button that unlocks a door lock, after a question
  ///
  /// In en, this message translates to:
  /// **'Unlock'**
  String get lock_unlock_action;

  /// Asks before a lock is unlocked
  ///
  /// In en, this message translates to:
  /// **'Unlock {name}?'**
  String lock_unlock_confirm_title(String name);

  /// What a screen reader says for the Unlock button in a list of locks
  ///
  /// In en, this message translates to:
  /// **'Unlock {name}'**
  String lock_unlock_named(String name);

  /// Master overview header: how many rooms
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 room} other{{count} rooms}}'**
  String master_rooms_count(int count);

  /// Master overview header: devices that report, of all
  ///
  /// In en, this message translates to:
  /// **'{online} of {total, plural, =1{1 device} other{{total} devices}} online'**
  String master_devices_online_of(int online, int total);

  /// Master overview: label of the card with the devices online
  ///
  /// In en, this message translates to:
  /// **'Devices online'**
  String get master_devices_online;

  /// Master overview, a room's row: devices online, of all in the room
  ///
  /// In en, this message translates to:
  /// **'{online}/{total} online'**
  String master_room_online(int online, int total);

  /// Master overview error title (design canvas)
  ///
  /// In en, this message translates to:
  /// **'The home did not load'**
  String get master_error_title;

  /// Master overview error line
  ///
  /// In en, this message translates to:
  /// **'The gateway answered with an error. Try again, or swipe to Security.'**
  String get master_error_message;

  /// Master overview without rooms
  ///
  /// In en, this message translates to:
  /// **'No rooms yet'**
  String get master_no_rooms_title;

  /// Master overview without rooms, the line under the title
  ///
  /// In en, this message translates to:
  /// **'Add rooms in the admin app, and they will show up here.'**
  String get master_no_rooms_message;

  /// Dashboard page without tiles
  ///
  /// In en, this message translates to:
  /// **'No tiles on this page yet'**
  String get dashboard_empty_title;

  /// Dashboard page without tiles, the line under the title
  ///
  /// In en, this message translates to:
  /// **'Add tiles to this page in the admin app.'**
  String get dashboard_empty_message;

  /// Cards page without cards
  ///
  /// In en, this message translates to:
  /// **'No cards on this page yet'**
  String get dashboard_cards_empty_title;

  /// Cards page without cards, the line under the title
  ///
  /// In en, this message translates to:
  /// **'Add cards to this page in the admin app.'**
  String get dashboard_cards_empty_message;

  /// Dashboard page that was removed while it was open
  ///
  /// In en, this message translates to:
  /// **'This page no longer exists'**
  String get dashboard_missing_title;

  /// Dashboard page that was removed, the line under the title
  ///
  /// In en, this message translates to:
  /// **'It was removed in the admin app. Swipe to another page.'**
  String get dashboard_missing_message;

  /// Dashboard tile whose device was removed
  ///
  /// In en, this message translates to:
  /// **'Device not found'**
  String get tile_device_missing;

  /// Dashboard tile whose scene was removed
  ///
  /// In en, this message translates to:
  /// **'Scene not found'**
  String get tile_scene_missing;

  /// Dashboard tile of a type this panel does not know
  ///
  /// In en, this message translates to:
  /// **'Unknown tile'**
  String get tile_unsupported;

  /// Dashboard tile that has nothing to show, the line under the title
  ///
  /// In en, this message translates to:
  /// **'Check it in the admin app'**
  String get tile_check_admin;

  /// Scene tile: a tap runs the scene
  ///
  /// In en, this message translates to:
  /// **'Run'**
  String get tile_scene_run;

  /// Scene tile while its scene is being run
  ///
  /// In en, this message translates to:
  /// **'Running…'**
  String get tile_scene_running;

  /// Scene tile: everything the scene sets holds its value
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get tile_scene_active;

  /// Scene tile whose scene is turned off in the admin app
  ///
  /// In en, this message translates to:
  /// **'Turned off'**
  String get tile_scene_off;

  /// Screen reader: what press and hold does on a small device tile
  ///
  /// In en, this message translates to:
  /// **'open the details'**
  String get tile_open_details;

  /// Screen reader: the weather tile
  ///
  /// In en, this message translates to:
  /// **'Weather, {condition}, {temperature}. Open forecast'**
  String tile_weather_open(String condition, String temperature);

  /// Weather tile: a location is configured, but no weather has come for it
  ///
  /// In en, this message translates to:
  /// **'No weather data'**
  String get tile_weather_no_data;

  /// Weather tile: the highest and lowest temperature of the day
  ///
  /// In en, this message translates to:
  /// **'High {high} · low {low}'**
  String tile_weather_range(String high, String low);

  /// Screen reader: the forecast tile, before its days
  ///
  /// In en, this message translates to:
  /// **'Forecast. Open forecast'**
  String get tile_forecast_open;

  /// The close button of the Settings landing page
  ///
  /// In en, this message translates to:
  /// **'Close settings'**
  String get settings_close;

  /// The light theme in Settings › Display
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get settings_display_settings_theme_light;

  /// The dark theme in Settings › Display
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get settings_display_settings_theme_dark;

  /// A screen lock delay in seconds
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 second} other{{count} seconds}}'**
  String settings_duration_seconds(int count);

  /// A screen lock delay in minutes
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 minute} other{{count} minutes}}'**
  String settings_duration_minutes(int count);

  /// Why the wake phrase switch is off on a panel without a microphone
  ///
  /// In en, this message translates to:
  /// **'This panel has no microphone'**
  String get settings_voice_activation_no_microphone;

  /// Why the wake phrase switch is off while the microphone is turned off
  ///
  /// In en, this message translates to:
  /// **'The microphone is off. Turn it on in Audio'**
  String get settings_voice_activation_microphone_off;

  /// Voice activation status on a panel without a microphone
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get settings_voice_activation_status_unavailable;

  /// Voice activation status while the microphone is turned off
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get settings_voice_activation_status_paused;

  /// Settings › Weather when the gateway has no weather location
  ///
  /// In en, this message translates to:
  /// **'No weather locations'**
  String get settings_weather_settings_no_locations_title;

  /// Settings › Weather when the gateway has no weather location
  ///
  /// In en, this message translates to:
  /// **'Add a location in the admin app to choose it here.'**
  String get settings_weather_settings_no_locations_message;

  /// Settings › Weather when the list of locations did not load
  ///
  /// In en, this message translates to:
  /// **'Weather locations did not load'**
  String get settings_weather_settings_error_title;

  /// Settings › Weather when the list of locations did not load
  ///
  /// In en, this message translates to:
  /// **'The list could not be loaded. Try again.'**
  String get settings_weather_settings_error_message;

  /// The app version row in Settings › About
  ///
  /// In en, this message translates to:
  /// **'Version'**
  String get settings_about_version;

  /// Memory in use of the total, in MB
  ///
  /// In en, this message translates to:
  /// **'{used} of {total} MB'**
  String settings_about_memory_value(String used, String total);

  /// Settings › About when the gateway does not answer
  ///
  /// In en, this message translates to:
  /// **'Panel details did not load'**
  String get settings_about_error_title;

  /// Settings › About when the gateway does not answer
  ///
  /// In en, this message translates to:
  /// **'They could not be loaded. The panel itself keeps working.'**
  String get settings_about_error_message;

  /// The restart button and its confirmation
  ///
  /// In en, this message translates to:
  /// **'Restart'**
  String get settings_maintenance_restart_button;

  /// The factory reset button in Settings › Maintenance
  ///
  /// In en, this message translates to:
  /// **'Reset'**
  String get settings_maintenance_factory_reset_button;

  /// The confirm button of the factory reset question
  ///
  /// In en, this message translates to:
  /// **'Reset panel'**
  String get settings_maintenance_factory_reset_confirm;

  /// The weather detail header before it has weather
  ///
  /// In en, this message translates to:
  /// **'Weather'**
  String get weather_detail_title;

  /// The weather detail without a weather location
  ///
  /// In en, this message translates to:
  /// **'Add a weather location in the admin app.'**
  String get weather_detail_not_configured_message;

  /// The weather detail when the locations did not load
  ///
  /// In en, this message translates to:
  /// **'Weather did not load'**
  String get weather_detail_error_title;

  /// The weather detail when the locations did not load
  ///
  /// In en, this message translates to:
  /// **'It could not be loaded. Try again.'**
  String get weather_detail_error_message;

  /// The weather detail for a location with no weather yet
  ///
  /// In en, this message translates to:
  /// **'It shows here once the gateway sends it.'**
  String get weather_detail_no_data_message;

  /// A glass tile on the weather detail sky
  ///
  /// In en, this message translates to:
  /// **'Feels like'**
  String get weather_detail_feels_like;

  /// A glass tile on the weather detail sky
  ///
  /// In en, this message translates to:
  /// **'Wind'**
  String get weather_detail_wind;

  /// A glass tile on the weather detail sky
  ///
  /// In en, this message translates to:
  /// **'Humidity'**
  String get weather_detail_humidity;

  /// The sunrise time on the weather detail
  ///
  /// In en, this message translates to:
  /// **'Sunrise {time}'**
  String weather_detail_sunrise_at(String time);

  /// The sunset time on the weather detail
  ///
  /// In en, this message translates to:
  /// **'Sunset {time}'**
  String weather_detail_sunset_at(String time);

  /// The loading screen while the panel starts
  ///
  /// In en, this message translates to:
  /// **'Starting'**
  String get startup_loading_title;

  /// Text above the list of found gateways
  ///
  /// In en, this message translates to:
  /// **'These were found on your network.'**
  String get discovery_select_found;

  /// Accessibility label of the found gateway list
  ///
  /// In en, this message translates to:
  /// **'Gateways'**
  String get discovery_list_label;

  /// Text on the room selection screen
  ///
  /// In en, this message translates to:
  /// **'Zones and whole-home panels are assigned in the admin app.'**
  String get room_selection_hint;

  /// Accessibility label of the room list
  ///
  /// In en, this message translates to:
  /// **'Rooms'**
  String get room_selection_list_label;

  /// Fetches the rooms again when there are none
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get room_selection_check_again;

  /// Banner when Check again could not load the rooms
  ///
  /// In en, this message translates to:
  /// **'The rooms did not load. Try again.'**
  String get room_selection_check_failed;

  /// Signage board title when the space has no name
  ///
  /// In en, this message translates to:
  /// **'Information board'**
  String get signage_default_title;

  /// Signage board heading above the announcements
  ///
  /// In en, this message translates to:
  /// **'Announcements'**
  String get signage_announcements;

  /// No description provided for @signage_announcements_empty.
  ///
  /// In en, this message translates to:
  /// **'No active announcements'**
  String get signage_announcements_empty;

  /// No description provided for @signage_announcements_empty_hint.
  ///
  /// In en, this message translates to:
  /// **'New announcements will appear here.'**
  String get signage_announcements_empty_hint;

  /// Signage board state while no announcement source exists
  ///
  /// In en, this message translates to:
  /// **'Announcements are not set up'**
  String get signage_announcements_not_set_up;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) => <String>[
    'cs',
    'de',
    'en',
    'es',
    'pl',
    'sk',
  ].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'cs':
      return AppLocalizationsCs();
    case 'de':
      return AppLocalizationsDe();
    case 'en':
      return AppLocalizationsEn();
    case 'es':
      return AppLocalizationsEs();
    case 'pl':
      return AppLocalizationsPl();
    case 'sk':
      return AppLocalizationsSk();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
