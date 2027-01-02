// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for German (`de`).
class AppLocalizationsDe extends AppLocalizations {
  AppLocalizationsDe([String locale = 'de']) : super(locale);

  @override
  String get value_not_available => 'N / A';

  @override
  String get value_not_set => 'Nicht eingestellt';

  @override
  String get value_loading => 'Laden';

  @override
  String get information => 'Informationen';

  @override
  String get warning => 'Warnung';

  @override
  String get error => 'Fehler';

  @override
  String get action_failed => 'Aktion konnte nicht verarbeitet werden';

  @override
  String get action_retry => 'Erneut versuchen';

  @override
  String domain_data_load_failed(String domain) {
    return '$domain konnte nicht geladen werden';
  }

  @override
  String get domain_data_load_failed_description =>
      'Daten konnten nicht abgerufen werden. Bitte prüfen Sie Ihre Verbindung und versuchen Sie es erneut.';

  @override
  String get domain_not_configured_subtitle => 'Nicht konfiguriert';

  @override
  String get services_not_available => 'Dienste nicht verfügbar';

  @override
  String get button_ok => 'OK';

  @override
  String get button_cancel => 'Abbrechen';

  @override
  String get button_close => 'Schließen';

  @override
  String get button_confirm => 'Bestätigen';

  @override
  String get button_done => 'Fertig';

  @override
  String get unit_system_default => 'Systemstandard';

  @override
  String get unit_celsius => 'Celsius (°C)';

  @override
  String get unit_fahrenheit => 'Fahrenheit (°F)';

  @override
  String get unit_wind_speed_ms => 'Meter pro Sekunde (m/s)';

  @override
  String get unit_wind_speed_kmh => 'Kilometer pro Stunde (km/h)';

  @override
  String get unit_wind_speed_mph => 'Meilen pro Stunde (mph)';

  @override
  String get unit_wind_speed_knots => 'Knoten (kn)';

  @override
  String get unit_pressure_hpa => 'Hektopascal (hPa)';

  @override
  String get unit_pressure_mbar => 'Millibar (mbar)';

  @override
  String get unit_pressure_inhg => 'Zoll Quecksilbersäule (inHg)';

  @override
  String get unit_pressure_mmhg => 'Millimeter Quecksilbersäule (mmHg)';

  @override
  String get unit_precipitation_mm => 'Millimeter (mm)';

  @override
  String get unit_precipitation_inches => 'Zoll (in)';

  @override
  String get unit_distance_km => 'Kilometer (km)';

  @override
  String get unit_distance_miles => 'Meilen (mi)';

  @override
  String get unit_distance_meters => 'Meter (m)';

  @override
  String get unit_distance_feet => 'Fuß (ft)';

  @override
  String get time_format_12h => '12-Stunden';

  @override
  String get time_format_24h => '24-Stunden';

  @override
  String get day_monday => 'Montag';

  @override
  String get day_tuesday => 'Dienstag';

  @override
  String get day_wednesday => 'Mittwoch';

  @override
  String get day_thursday => 'Donnerstag';

  @override
  String get day_friday => 'Freitag';

  @override
  String get day_saturday => 'Samstag';

  @override
  String get day_sunday => 'Sonntag';

  @override
  String get day_monday_short => 'Mo';

  @override
  String get day_tuesday_short => 'Di';

  @override
  String get day_wednesday_short => 'Mi';

  @override
  String get day_thursday_short => 'Do';

  @override
  String get day_friday_short => 'Fr';

  @override
  String get day_saturday_short => 'Sa';

  @override
  String get day_sunday_short => 'So';

  @override
  String get message_error_device_not_found_title => 'Gerät nicht gefunden!';

  @override
  String get message_error_device_not_found_description =>
      'Das angeforderte Gerät konnte in der Anwendung nicht gefunden werden.';

  @override
  String get device_status_offline => 'Offline';

  @override
  String get device_offline_message => 'Gerät ist offline';

  @override
  String get device_offline_title => 'Gerät offline';

  @override
  String get device_offline_description =>
      'Kommunikation mit diesem Gerät nicht möglich. Prüfen Sie, ob das Gerät eingeschaltet und mit Ihrem Netzwerk verbunden ist.';

  @override
  String get device_offline_retry => 'Verbindung wiederherstellen';

  @override
  String device_offline_last_seen(String time) {
    return 'Zuletzt gesehen $time';
  }

  @override
  String device_offline_line(String time) {
    return 'Offline · zuletzt gesehen $time';
  }

  @override
  String get device_offline_paused =>
      'Die Steuerung ist pausiert, bis das Gerät zurück ist';

  @override
  String get device_offline_paused_short => 'Steuerung pausiert';

  @override
  String get device_channels => 'Kanäle';

  @override
  String get device_detail_no_controls =>
      'Für dieses Gerät gibt es keine Steuerung';

  @override
  String get lighting_group_command => 'Gruppenbefehl';

  @override
  String get media_status_paused => 'Pausiert';

  @override
  String get media_status_stopped => 'Gestoppt';

  @override
  String get media_muted => 'Stumm';

  @override
  String get media_brightness => 'Helligkeit';

  @override
  String get control_decrease => 'Verringern';

  @override
  String get control_increase => 'Erhöhen';

  @override
  String mode_chip_label(String title, String mode) {
    return '$title: $mode';
  }

  @override
  String get mode_title_lights => 'Lichtmodus';

  @override
  String get mode_title_climate => 'Klimamodus';

  @override
  String get mode_title_shading => 'Beschattungsmodus';

  @override
  String get mode_title_energy => 'Energiezeitraum';

  @override
  String dial_now(String value) {
    return 'Jetzt $value';
  }

  @override
  String get dial_heat_setpoint => 'Heiz-Sollwert';

  @override
  String get dial_cool_setpoint => 'Kühl-Sollwert';

  @override
  String get dial_target_temperature => 'Zieltemperatur';

  @override
  String get dial_target_value => 'Zielwert';

  @override
  String get control_state_pending => 'Wird gesendet';

  @override
  String get control_state_unconfirmed => 'Nicht bestätigt';

  @override
  String devices_offline_skipped(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Offline-Geräte übersprungen',
      one: '1 Offline-Gerät übersprungen',
    );
    return '$_temp0';
  }

  @override
  String get all_devices_offline => 'Alle Geräte sind offline';

  @override
  String get time_ago_just_now => 'gerade eben';

  @override
  String time_ago_minutes(int count) {
    return 'vor $count Min';
  }

  @override
  String time_ago_hours(int count) {
    return 'vor $count Std';
  }

  @override
  String time_ago_days(int count) {
    return 'vor $count T';
  }

  @override
  String time_ago_medium_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'vor $count Minuten',
      one: 'vor 1 Minute',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'vor $count Stunden',
      one: 'vor 1 Stunde',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'vor $count Tagen',
      one: 'vor 1 Tag',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'vor $count Minuten',
      one: 'vor 1 Minute',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_hours_minutes(int hours, int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours Stunden',
      one: '1 Stunde',
    );
    String _temp1 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: '$minutes Minuten',
      one: '1 Minute',
    );
    return 'vor $_temp0 $_temp1';
  }

  @override
  String time_ago_full_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'vor $count Stunden',
      one: 'vor 1 Stunde',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_days_hours(int days, int hours) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days Tagen',
      one: '1 Tag',
    );
    String _temp1 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours Stunden',
      one: '1 Stunde',
    );
    return 'vor $_temp0 $_temp1';
  }

  @override
  String time_ago_full_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'vor $count Tagen',
      one: 'vor 1 Tag',
    );
    return '$_temp0';
  }

  @override
  String get device_config_issue => 'Konfigurationsproblem';

  @override
  String get device_details => 'Gerätedetails';

  @override
  String get electrical_energy_consumption_title => 'Energieverbrauch';

  @override
  String get electrical_energy_consumption_description =>
      'Gesamter Energieverbrauch im Zeitverlauf';

  @override
  String get electrical_energy_average_power_title =>
      'Durchschnittliche Leistung';

  @override
  String get electrical_energy_average_power_description =>
      'Durchschnittliche Leistungsaufnahme im letzten Berichtszeitraum';

  @override
  String get electrical_generation_production_title => 'Energieerzeugung';

  @override
  String get electrical_generation_production_description =>
      'Gesamte erzeugte Energie der Erzeugungsquelle';

  @override
  String get electrical_generation_power_title => 'Erzeugungsleistung';

  @override
  String get electrical_generation_power_description =>
      'Aktuelle Leistungsabgabe der Erzeugungsquelle';

  @override
  String get electrical_power_current_title => 'Strom';

  @override
  String get electrical_power_current_description =>
      'Wie viel Elektrizität fließt';

  @override
  String get electrical_power_voltage_title => 'Spannung';

  @override
  String get electrical_power_voltage_description =>
      'Die Stärke der Elektrizität';

  @override
  String get electrical_power_power_title => 'Leistung';

  @override
  String get electrical_power_power_description =>
      'Wie viel Energie verbraucht wird';

  @override
  String get electrical_power_frequency_title => 'Frequenz';

  @override
  String get electrical_power_frequency_description =>
      'Wie stabil die Elektrizität ist';

  @override
  String get electrical_power_over_current_title => 'Überstrom';

  @override
  String get electrical_power_over_current_description =>
      'Warnung: Zu hoher Stromfluss';

  @override
  String get electrical_power_over_voltage_title => 'Überspannung';

  @override
  String get electrical_power_over_voltage_description =>
      'Warnung: Spannung ist zu hoch';

  @override
  String get electrical_power_over_power_title => 'Überleistung';

  @override
  String get electrical_power_over_power_description =>
      'Warnung: Leistungsaufnahme ist zu hoch';

  @override
  String get light_state_on => 'Ein';

  @override
  String get light_state_on_description => 'Licht ist an';

  @override
  String get light_state_off => 'Aus';

  @override
  String get light_state_failed => 'Fehlgeschlagen';

  @override
  String get light_state_off_description => 'Licht ist aus';

  @override
  String get light_state_brightness_description => 'Aktuelle Helligkeit';

  @override
  String get light_state_mixed_description =>
      'Geräte haben unterschiedliche Werte';

  @override
  String get light_state_syncing_description =>
      'Geräte werden synchronisiert...';

  @override
  String get light_state_not_synced_description =>
      'Geräte sind nicht synchronisiert';

  @override
  String get light_role_main => 'Haupt';

  @override
  String get light_role_task => 'Arbeits';

  @override
  String get light_role_ambient => 'Ambiente';

  @override
  String get light_role_accent => 'Akzent';

  @override
  String get light_role_night => 'Nacht';

  @override
  String get light_role_other => 'Sonstige';

  @override
  String get light_role_hidden => 'Versteckt';

  @override
  String get light_role_on_description => 'Lichter sind an';

  @override
  String get light_role_off_description => 'Lichter sind aus';

  @override
  String get light_role_not_synced_description =>
      'Synchronisierung fehlgeschlagen';

  @override
  String get light_role_syncing_description => 'Synchronisierung läuft';

  @override
  String get light_role_mixed_description =>
      'Lichter haben unterschiedliche Werte';

  @override
  String get light_state_out_of_sync => 'Nicht synchron';

  @override
  String get light_mode_off => 'Aus';

  @override
  String get light_mode_on => 'Ein';

  @override
  String get light_mode_brightness => 'Helligkeit';

  @override
  String get light_mode_color => 'Farbe';

  @override
  String get light_mode_temperature => 'Temperatur';

  @override
  String get light_mode_saturation => 'Sättigung';

  @override
  String get light_mode_white => 'Weiß';

  @override
  String get light_mode_swatches => 'Farbpaletten';

  @override
  String get lights_more_scenes => 'Mehr Szenen';

  @override
  String get thermostat_state_title => 'Thermostat-Status';

  @override
  String get thermostat_state_configured_temperature_description =>
      'Eingestellte Temperatur';

  @override
  String get thermostat_state_current_temperature_description =>
      'Aktuelle Raumtemperatur';

  @override
  String get thermostat_state_current_humidity_description =>
      'Aktuelle Luftfeuchtigkeit';

  @override
  String get thermostat_child_lock_title => 'Kindersicherung';

  @override
  String get thermostat_openings_state_title => 'Fenster ist geöffnet';

  @override
  String get thermostat_openings_state_description =>
      'Thermostat ist deaktiviert';

  @override
  String get contact_sensor_window => 'Fenster';

  @override
  String get contact_sensor_open => 'Offen';

  @override
  String get contact_sensor_closed => 'Geschlossen';

  @override
  String get leak_sensor_detected => 'Erkannt';

  @override
  String get leak_sensor_dry => 'Trocken';

  @override
  String get thermostat_lock_locked => 'Gesperrt';

  @override
  String get thermostat_lock_unlocked => 'Entsperrt';

  @override
  String get thermostat_mode_label => 'Modus';

  @override
  String get thermostat_mode_off => 'Aus';

  @override
  String get thermostat_mode_heat => 'Heizen';

  @override
  String get thermostat_mode_cool => 'Kühlen';

  @override
  String get thermostat_mode_auto => 'Automatisch';

  @override
  String get thermostat_mode_manual => 'Manuell';

  @override
  String get thermostat_min => 'min';

  @override
  String get thermostat_max => 'max';

  @override
  String get thermostat_target_label => 'Ziel';

  @override
  String get thermostat_state_off => 'Aus';

  @override
  String get thermostat_state_heating => 'Heizen';

  @override
  String thermostat_state_heating_to(String temperature) {
    return 'Heizen auf $temperature';
  }

  @override
  String get thermostat_state_cooling => 'Kühlen';

  @override
  String thermostat_state_cooling_to(String temperature) {
    return 'Kühlen auf $temperature';
  }

  @override
  String get thermostat_state_idling => 'Leerlauf';

  @override
  String thermostat_state_idle_at(String temperature) {
    return 'Leerlauf bei $temperature';
  }

  @override
  String get thermostat_with_invalid_configuration =>
      'Dieses Thermostatgerät ist falsch konfiguriert.';

  @override
  String get on_state_on => 'Ein';

  @override
  String get on_state_off => 'Aus';

  @override
  String get power_hint_tap_to_turn_on => 'Tippen zum Einschalten';

  @override
  String get power_hint_tap_to_turn_off => 'Tippen zum Ausschalten';

  @override
  String get settings_general_settings_title => 'Einstellungen';

  @override
  String get settings_general_settings_button_display_settings => 'Anzeige';

  @override
  String get settings_general_settings_button_language_settings => 'Sprache';

  @override
  String get settings_general_settings_button_audio_settings => 'Audio';

  @override
  String get settings_general_settings_button_weather_settings => 'Wetter';

  @override
  String get settings_general_settings_button_about => 'Info';

  @override
  String get settings_general_settings_button_maintenance => 'Wartung';

  @override
  String get settings_general_settings_button_voice_activation =>
      'Sprachaktivierung';

  @override
  String get settings_voice_activation_settings_title => 'Sprachaktivierung';

  @override
  String get settings_voice_activation_enable_label => 'Weckwort';

  @override
  String get settings_voice_activation_enable_description =>
      'Sendet Sprache nach dem Weckwort';

  @override
  String get settings_voice_activation_manual => 'Mikrofon in Buddy nutzen';

  @override
  String get settings_voice_activation_model_failed =>
      'Modellfehler. Mikrofon in Buddy nutzen';

  @override
  String get settings_voice_activation_input_failed => 'Mikrofonzugriff prüfen';

  @override
  String get settings_voice_activation_status_label => 'Status';

  @override
  String get settings_voice_activation_status_stopped => 'Gestoppt';

  @override
  String get settings_voice_activation_status_listening => 'Hört zu';

  @override
  String get settings_voice_activation_status_recording => 'Nimmt auf';

  @override
  String get settings_voice_activation_status_processing => 'Verarbeitet';

  @override
  String get settings_weather_settings_title => 'Wetter';

  @override
  String get settings_maintenance_title => 'Wartung';

  @override
  String get settings_maintenance_restart_title => 'Panel neu starten';

  @override
  String get settings_maintenance_restart_description =>
      'Das Gateway darauf startet ebenfalls neu';

  @override
  String get settings_maintenance_restart_confirm_title =>
      'Dieses Panel neu starten?';

  @override
  String get settings_maintenance_restart_confirm_description =>
      'Das Gateway darauf startet ebenfalls neu, daher lässt sich das Haus etwa eine Minute lang nicht steuern.';

  @override
  String get settings_maintenance_power_off_title => 'Ausschalten';

  @override
  String get settings_maintenance_power_off_description =>
      'Auch das Gateway stoppt. Startet erst nach einem Stromzyklus wieder';

  @override
  String get settings_maintenance_power_off_confirm_title =>
      'Dieses Panel ausschalten?';

  @override
  String get settings_maintenance_power_off_confirm_description =>
      'Das Gateway darauf stoppt ebenfalls, daher lässt sich das Haus erst wieder steuern, wenn es wieder an ist. Es startet erst nach einem Stromzyklus wieder.';

  @override
  String get settings_maintenance_factory_reset_title => 'Werkseinstellungen';

  @override
  String get settings_maintenance_factory_reset_description =>
      'Löscht das Panel und sein Gateway';

  @override
  String get settings_maintenance_factory_reset_confirm_title =>
      'Dieses Panel zurücksetzen?';

  @override
  String get settings_maintenance_factory_reset_confirm_description =>
      'Es löscht alle Daten auf diesem Panel und seinem Gateway. Das lässt sich nicht rückgängig machen.';

  @override
  String get android_home_title => 'Start-App';

  @override
  String get android_home_choose => 'Wählen';

  @override
  String get android_home_offer =>
      'Smart Panel als Start-App anbieten? Wählen Sie es in Android aus. Wählen Sie hier die bisherige Start-App, um zurückzuwechseln.';

  @override
  String get android_home_locked => 'Android-Startbildschirm nach Entsperren';

  @override
  String get android_home_unavailable => 'Start-App nicht einstellbar';

  @override
  String get startup_retry_message =>
      'Das Panel versucht es weiter. Prüfen Sie Netzwerk und Gateway.';

  @override
  String get startup_gateway_changed =>
      'Die gespeicherte Gateway-Adresse fehlt oder hat sich geändert. Koppeln Sie das Panel erneut.';

  @override
  String get startup_forget_failed =>
      'Kopplung konnte nicht gelöscht werden. Versuchen Sie die Einrichtung erneut.';

  @override
  String get startup_registration_closed =>
      'Aktivieren Sie „Beitritt erlauben“ in der Admin-App und versuchen Sie es erneut.';

  @override
  String get startup_registration_conflict =>
      'Dieses Panel ist bereits registriert. Bitten Sie den Administrator, die Registrierung zu prüfen.';

  @override
  String get startup_forget_gateway =>
      'Gateway vergessen und Panel neu koppeln? Sprache, Design, Akzentfarbe und Bildschirmabschaltung werden ebenfalls zurückgesetzt.';

  @override
  String get settings_maintenance_system_heading => 'System';

  @override
  String get settings_maintenance_danger_heading => 'Gefahr';

  @override
  String get settings_maintenance_restart_display_description =>
      'Nur dieses Display startet neu';

  @override
  String get settings_maintenance_restart_display_confirm_title =>
      'Dieses Panel neu starten?';

  @override
  String get settings_maintenance_restart_display_confirm_description =>
      'Nur dieses Display startet neu. Das dauert etwa eine Minute.';

  @override
  String get settings_maintenance_power_off_display_description =>
      'Startet erst nach einem Stromzyklus wieder';

  @override
  String get settings_maintenance_power_off_display_confirm_title =>
      'Dieses Panel ausschalten?';

  @override
  String get settings_maintenance_power_off_display_confirm_description =>
      'Es startet erst nach einem Stromzyklus wieder. Der Rest des Hauses funktioniert weiter.';

  @override
  String get settings_maintenance_factory_reset_display_description =>
      'Verlässt das Gateway und vergisst den Raum';

  @override
  String get settings_maintenance_factory_reset_display_confirm_title =>
      'Dieses Panel zurücksetzen?';

  @override
  String get settings_maintenance_factory_reset_display_confirm_description =>
      'Es verlässt das Gateway, vergisst seinen Raum und löscht alle Daten auf diesem Panel. Geräte bleiben unverändert. Das lässt sich nicht rückgängig machen.';

  @override
  String get settings_language_settings_title => 'Sprache';

  @override
  String get settings_language_settings_language_title => 'Sprache';

  @override
  String get settings_language_settings_timezone_title => 'Zeitzone';

  @override
  String get settings_language_settings_time_format_title => 'Zeitformat';

  @override
  String get settings_language_settings_number_format_title => 'Zahlenformat';

  @override
  String get number_format_comma_dot => '1,234.56';

  @override
  String get number_format_dot_comma => '1.234,56';

  @override
  String get number_format_space_comma => '1 234,56';

  @override
  String get number_format_none => '1234,56';

  @override
  String get settings_display_settings_title => 'Anzeige';

  @override
  String get settings_display_settings_theme_mode_title => 'Design';

  @override
  String get settings_display_settings_accent_title => 'Akzentfarbe';

  @override
  String get settings_display_settings_accent_preview => 'Vorschau';

  @override
  String get settings_display_settings_accent_preview_button => 'Bestätigen';

  @override
  String get settings_display_settings_accent_preview_chip => 'Ausgewählt';

  @override
  String get accent_blue => 'Blau';

  @override
  String get accent_teal => 'Petrol';

  @override
  String get accent_sage => 'Salbei';

  @override
  String get accent_terracotta => 'Terrakotta';

  @override
  String get accent_rose => 'Rosé';

  @override
  String get accent_violet => 'Violett';

  @override
  String get accent_sand => 'Sand';

  @override
  String get accent_graphite => 'Graphit';

  @override
  String get settings_display_settings_brightness_title => 'Helligkeit';

  @override
  String get settings_display_settings_screen_lock_title =>
      'Bildschirmsperre nach';

  @override
  String get settings_display_settings_screen_saver_title =>
      'Bildschirmschoner';

  @override
  String get settings_display_settings_screen_saver_description =>
      'Klappuhr nach der Sperrverzögerung';

  @override
  String get settings_display_settings_doorbell_overlay_title =>
      'Türklingeln anzeigen';

  @override
  String get settings_display_settings_doorbell_overlay_description =>
      'Display aktivieren und die Türklingelkamera zeigen, wenn jemand klingelt.';

  @override
  String get settings_display_settings_screen_power_off_title =>
      'Bildschirm ausschalten';

  @override
  String get settings_display_settings_screen_power_off_description =>
      'Schalte das Display bei Sperrung des Bildschirms aus.';

  @override
  String get settings_display_settings_unit_overrides_section => 'Einheiten';

  @override
  String get settings_display_settings_temperature_unit_title => 'Temperatur';

  @override
  String get settings_display_settings_wind_speed_unit_title => 'Wind';

  @override
  String get settings_display_settings_pressure_unit_title => 'Luftdruck';

  @override
  String get settings_display_settings_precipitation_unit_title =>
      'Niederschlag';

  @override
  String get settings_display_settings_distance_unit_title => 'Entfernung';

  @override
  String get settings_audio_settings_title => 'Audio';

  @override
  String get settings_audio_settings_speaker_title => 'Lautsprecher';

  @override
  String get settings_audio_settings_speaker_volume_title => 'Lautstärke';

  @override
  String get settings_audio_settings_microphone_title => 'Mikrofon';

  @override
  String get settings_audio_settings_microphone_volume_title => 'Eingangspegel';

  @override
  String get settings_audio_settings_no_support =>
      'Dieses Display unterstützt keinen Audio-Eingang oder -Ausgang.';

  @override
  String get settings_about_title => 'Info';

  @override
  String get settings_about_developed_by_heading => 'Entwickler';

  @override
  String get settings_about_license_heading => 'Lizenz';

  @override
  String get settings_about_show_license_button => 'Anzeigen';

  @override
  String get settings_about_ip_address_title => 'IP-Adresse';

  @override
  String get settings_about_mac_address_title => 'MAC-Adresse';

  @override
  String get settings_about_cpu_usage_title => 'CPU';

  @override
  String get settings_about_memory_usage_title => 'Speicher';

  @override
  String get weather_forecast_title => 'Wettervorhersage';

  @override
  String get weather_forecast_feels_like => 'Gefühlt wie:';

  @override
  String get weather_forecast_humidity => 'Luftfeuchtigkeit:';

  @override
  String get weather_detail_rain => 'Regen';

  @override
  String get weather_detail_snow => 'Schnee';

  @override
  String get weather_detail_sunrise => 'Sonnenaufgang';

  @override
  String get weather_detail_sunset => 'Sonnenuntergang';

  @override
  String get weather_detail_forecast => 'Vorhersage';

  @override
  String get weather_detail_not_configured => 'Wetter ist nicht eingerichtet';

  @override
  String get weather_detail_today => 'Heute';

  @override
  String get weather_detail_hourly_forecast => 'Stündliche Vorhersage';

  @override
  String get weather_condition_thunderstorm_with_light_rain =>
      'Gewitter mit leichtem Regen';

  @override
  String get weather_condition_thunderstorm_with_rain => 'Gewitter mit Regen';

  @override
  String get weather_condition_thunderstorm_with_heavy_rain =>
      'Gewitter mit starkem Regen';

  @override
  String get weather_condition_light_thunderstorm => 'Leichtes Gewitter';

  @override
  String get weather_condition_thunderstorm => 'Gewitter';

  @override
  String get weather_condition_heavy_thunderstorm => 'Starkes Gewitter';

  @override
  String get weather_condition_ragged_thunderstorm => 'Unregelmäßiges Gewitter';

  @override
  String get weather_condition_thunderstorm_with_light_drizzle =>
      'Gewitter mit leichtem Nieselregen';

  @override
  String get weather_condition_thunderstorm_with_drizzle =>
      'Gewitter mit Nieselregen';

  @override
  String get weather_condition_thunderstorm_with_heavy_drizzle =>
      'Gewitter mit starkem Nieselregen';

  @override
  String get weather_condition_light_intensity_drizzle =>
      'Leichter Nieselregen';

  @override
  String get weather_condition_drizzle => 'Nieselregen';

  @override
  String get weather_condition_heavy_intensity_drizzle => 'Starker Nieselregen';

  @override
  String get weather_condition_light_intensity_drizzle_rain =>
      'Leichter Nieselregen mit Regen';

  @override
  String get weather_condition_drizzle_rain => 'Nieselregen mit Regen';

  @override
  String get weather_condition_heavy_intensity_drizzle_rain =>
      'Starker Nieselregen mit Regen';

  @override
  String get weather_condition_shower_rain_and_drizzle =>
      'Regenschauer mit Nieselregen';

  @override
  String get weather_condition_heavy_shower_rain_and_drizzle =>
      'Starke Regenschauer mit Nieselregen';

  @override
  String get weather_condition_shower_drizzle => 'Schauerartige Nieselregen';

  @override
  String get weather_condition_light_rain => 'Leichter Regen';

  @override
  String get weather_condition_moderate_rain => 'Mäßiger Regen';

  @override
  String get weather_condition_heavy_intensity_rain => 'Starker Regen';

  @override
  String get weather_condition_very_heavy_rain => 'Sehr starker Regen';

  @override
  String get weather_condition_extreme_rain => 'Extremer Regen';

  @override
  String get weather_condition_freezing_rain => 'Gefrierender Regen';

  @override
  String get weather_condition_light_intensity_shower_rain =>
      'Leichte Regenschauer';

  @override
  String get weather_condition_shower_rain => 'Regenschauer';

  @override
  String get weather_condition_heavy_intensity_shower_rain =>
      'Starke Regenschauer';

  @override
  String get weather_condition_ragged_shower_rain =>
      'Unregelmäßige Regenschauer';

  @override
  String get weather_condition_light_snow => 'Leichter Schnee';

  @override
  String get weather_condition_snow => 'Schnee';

  @override
  String get weather_condition_heavy_snow => 'Starker Schneefall';

  @override
  String get weather_condition_sleet => 'Schneeregen';

  @override
  String get weather_condition_light_shower_sleet =>
      'Leichte Schneeregenschauer';

  @override
  String get weather_condition_shower_sleet => 'Schneeregenschauer';

  @override
  String get weather_condition_light_rain_and_snow =>
      'Leichter Regen mit Schnee';

  @override
  String get weather_condition_rain_and_snow => 'Regen mit Schnee';

  @override
  String get weather_condition_light_shower_snow => 'Leichte Schneeschauer';

  @override
  String get weather_condition_shower_snow => 'Schneeschauer';

  @override
  String get weather_condition_heavy_shower_snow => 'Starke Schneeschauer';

  @override
  String get weather_condition_mist => 'Dunst';

  @override
  String get weather_condition_smoke => 'Rauch';

  @override
  String get weather_condition_haze => 'Diesig';

  @override
  String get weather_condition_fog => 'Nebel';

  @override
  String get weather_condition_sand => 'Sand';

  @override
  String get weather_condition_dust => 'Staub';

  @override
  String get weather_condition_volcanic_ash => 'Vulkanasche';

  @override
  String get weather_condition_squalls => 'Sturmböen';

  @override
  String get weather_condition_tornado => 'Tornado';

  @override
  String get weather_condition_clear_sky => 'Klarer Himmel';

  @override
  String get weather_condition_few_clouds => 'Wenige Wolken';

  @override
  String get weather_condition_scattered_clouds => 'Vereinzelte Wolken';

  @override
  String get weather_condition_broken_clouds => 'Aufgelockerte Bewölkung';

  @override
  String get weather_condition_overcast_clouds => 'Bedeckt';

  @override
  String get weather_condition_unknown => 'Unbekannt';

  @override
  String get discovery_searching_title => 'Gateway wird gesucht';

  @override
  String discovery_found_count(int count) {
    return 'Bisher gefunden: $count';
  }

  @override
  String get discovery_select_title => 'Gateway auswählen';

  @override
  String get discovery_not_found_title => 'Kein Gateway gefunden';

  @override
  String get discovery_not_found_description =>
      'Prüfen Sie, ob das Gateway eingeschaltet und im selben Netzwerk wie dieses Panel ist.';

  @override
  String get discovery_error_title => 'Die Suche wurde nicht abgeschlossen';

  @override
  String get discovery_error_description =>
      'Prüfen Sie die Netzwerkverbindung des Panels und versuchen Sie es erneut.';

  @override
  String get discovery_connecting_title => 'Verbindung wird hergestellt';

  @override
  String get discovery_manual_entry_title => 'Gateway-Adresse eingeben';

  @override
  String get discovery_manual_entry_hint => '192.168.1.100:3000';

  @override
  String get discovery_manual_entry_label => 'Gateway-Adresse';

  @override
  String get discovery_manual_entry_help =>
      'Zum Beispiel 192.168.1.100:3000 oder gateway.local.';

  @override
  String get discovery_validation_empty =>
      'Bitte geben Sie eine Gateway-Adresse ein';

  @override
  String get discovery_validation_invalid =>
      'Ungültige Adresse. Geben Sie eine gültige IP-Adresse oder einen Hostnamen ein.';

  @override
  String get discovery_button_back => 'Zurück';

  @override
  String get discovery_button_connect => 'Verbinden';

  @override
  String get discovery_button_rescan => 'Erneut suchen';

  @override
  String get discovery_button_try_again => 'Erneut versuchen';

  @override
  String get discovery_button_manual => 'Adresse eingeben';

  @override
  String get discovery_button_cancel => 'Abbrechen';

  @override
  String get room_selection_title => 'In welchem Raum ist dieses Panel?';

  @override
  String get room_selection_button_confirm => 'Bestätigen';

  @override
  String get room_selection_saving => 'Wird gespeichert';

  @override
  String get room_selection_error =>
      'Der Raum wurde nicht gespeichert. Versuchen Sie es erneut.';

  @override
  String get room_selection_empty_title => 'Noch keine Räume';

  @override
  String get room_selection_empty_description =>
      'Legen Sie in der Admin-App einen Raum an und prüfen Sie dann erneut.';

  @override
  String get action_success => 'Aktion erfolgreich abgeschlossen';

  @override
  String get space_lighting_controls_title => 'Beleuchtungssteuerung';

  @override
  String get space_lighting_mode_off => 'Aus';

  @override
  String get space_lighting_mode_work => 'Arbeit';

  @override
  String get space_lighting_mode_relax => 'Entspannung';

  @override
  String get space_lighting_mode_night => 'Nacht';

  @override
  String get space_devices_title => 'Geräte';

  @override
  String get space_devices_placeholder =>
      'Geräte in diesem Raum werden hier angezeigt';

  @override
  String get space_climate_controls_title => 'Klima';

  @override
  String get space_climate_current_label => 'Aktuell';

  @override
  String get space_climate_target_label => 'Ziel';

  @override
  String get climate_role_auxiliary => 'Zusatz';

  @override
  String get climate_tap_for_details => 'Tippen für Details';

  @override
  String get climate_role_ventilation => 'Lüftung';

  @override
  String get climate_role_humidity => 'Feuchtigkeitssteuerung';

  @override
  String get climate_role_other => 'Weitere Geräte';

  @override
  String get space_suggestion_applied => 'Vorschlag angewendet';

  @override
  String get space_suggestion_dismissed => 'Vorschlag verworfen';

  @override
  String get space_undo_success => 'Aktion rückgängig gemacht';

  @override
  String get space_undo_button => 'Rückgängig';

  @override
  String get space_empty_state_title => 'Display ist bereit';

  @override
  String space_empty_state_description(String spaceName) {
    return 'Um Geräte und Steuerungen hinzuzufügen, richten Sie \"$spaceName\" über die Verwaltung ein.';
  }

  @override
  String get space_sensors_only_title => 'Nur Sensoren';

  @override
  String get space_sensors_only_description =>
      'Dieser Raum hat nur Sensoren — keine steuerbaren Geräte';

  @override
  String get house_overview_no_spaces_title => 'Keine Räume konfiguriert';

  @override
  String get house_overview_no_spaces_description =>
      'Erstellen Sie Räume über die Verwaltung, um sie hier anzuzeigen';

  @override
  String get house_overview_no_space_page =>
      'Für diesen Raum ist keine Seite konfiguriert';

  @override
  String get house_overview_tap_to_view => 'Tippen zum Anzeigen';

  @override
  String get house_modes_home => 'Zuhause';

  @override
  String get house_modes_home_description => 'Normaler Betrieb zu Hause';

  @override
  String get house_modes_away => 'Abwesend';

  @override
  String get house_modes_away_description => 'Nicht zu Hause';

  @override
  String get house_modes_night => 'Nacht';

  @override
  String get house_modes_night_description => 'Nachteinstellungen';

  @override
  String get house_modes_changed_success => 'Hausmodus erfolgreich geändert';

  @override
  String get house_modes_changed_error =>
      'Hausmodus konnte nicht geändert werden';

  @override
  String get house_modes_confirm_title => 'Moduswechsel bestätigen';

  @override
  String get house_modes_confirm_away_description =>
      'Sind Sie sicher, dass Sie den Hausmodus auf Abwesend setzen möchten? Dies kann Automatisierungsregeln und Sicherheitseinstellungen beeinflussen.';

  @override
  String get space_scenes_title => 'Schnellszenen';

  @override
  String get space_scene_triggered => 'Szene aktiviert';

  @override
  String get space_scene_partial_success => 'Szene teilweise aktiviert';

  @override
  String get space_scene_unconfirmed =>
      'Szene nicht bestätigt. Sie läuft vielleicht noch, vor einem weiteren Versuch prüfen.';

  @override
  String get window_covering_status_open => 'Offen';

  @override
  String get window_covering_status_closed => 'Geschlossen';

  @override
  String get window_covering_status_opening => 'Öffnet';

  @override
  String get window_covering_status_closing => 'Schließt';

  @override
  String get window_covering_status_stopped => 'Gestoppt';

  @override
  String get window_covering_type_curtain => 'Vorhang';

  @override
  String get window_covering_type_blind => 'Jalousie';

  @override
  String get window_covering_type_roller => 'Rollo';

  @override
  String get window_covering_type_outdoor_blind => 'Außenjalousie';

  @override
  String get window_covering_type_venetian_blind => 'Venezianische Jalousie';

  @override
  String get window_covering_type_vertical_blind => 'Vertikaljalousie';

  @override
  String get window_covering_type_shutter => 'Rolladen';

  @override
  String get window_covering_type_awning => 'Markise';

  @override
  String get window_covering_command_open => 'Öffnen';

  @override
  String get window_covering_command_close => 'Schließen';

  @override
  String get window_covering_command_stop => 'Stopp';

  @override
  String get window_covering_position_label => 'Position';

  @override
  String get window_covering_position_description => 'Aktuelle Position';

  @override
  String get window_covering_tilt_label => 'Neigung';

  @override
  String get window_covering_tilt_description => 'Lamellenwinkel anpassen';

  @override
  String get window_covering_obstruction_warning => 'Hindernis erkannt';

  @override
  String get window_covering_fault_warning => 'Störung erkannt';

  @override
  String get window_covering_preset_morning => 'Morgen';

  @override
  String get window_covering_preset_day => 'Tag';

  @override
  String get window_covering_preset_evening => 'Abend';

  @override
  String get window_covering_preset_night => 'Nacht';

  @override
  String get window_covering_preset_privacy => 'Privatsphäre';

  @override
  String get window_covering_preset_away => 'Abwesend';

  @override
  String get window_covering_presets_label => 'Voreinstellungen';

  @override
  String get window_covering_channels_label => 'Jalousien';

  @override
  String get window_covering_info_status => 'Status';

  @override
  String get window_covering_info_obstruction => 'Hindernis';

  @override
  String get window_covering_obstruction_detected => 'Erkannt';

  @override
  String get window_covering_obstruction_clear => 'Frei';

  @override
  String window_covering_position_open_percent(int position) {
    return '$position% Offen';
  }

  @override
  String get battery_title => 'Batterie';

  @override
  String get button_retry => 'Erneut versuchen';

  @override
  String get button_sync_all => 'Alle synchronisieren';

  @override
  String get system_view_room => 'Raum';

  @override
  String get system_view_master => 'Zuhause';

  @override
  String get deck_nav_more => 'Mehr';

  @override
  String get deck_all_pages => 'Alle Seiten';

  @override
  String get deck_settings => 'Einstellungen';

  @override
  String get deck_open_settings => 'Einstellungen öffnen';

  @override
  String get system_view_entry => 'Eingang';

  @override
  String get domain_lights => 'Lichter';

  @override
  String get domain_lights_other => 'Weitere Lichter';

  @override
  String get domain_lights_empty_title => 'Beleuchtung nicht konfiguriert';

  @override
  String get domain_lights_empty_description =>
      'Beleuchtungsrollen wurden für diesen Raum nicht eingerichtet. Konfigurieren Sie Rollen in der Verwaltung.';

  @override
  String domain_lights_count_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Lichter an',
      one: '1 Licht an',
    );
    return '$_temp0';
  }

  @override
  String get domain_lights_all_off => 'alle aus';

  @override
  String get domain_lights_all_on => 'alle an';

  @override
  String get domain_lights_button_all_off => 'Alle aus';

  @override
  String get domain_lights_button_all_on => 'Alle an';

  @override
  String get domain_lights_syncing => 'synchronisiere';

  @override
  String get domain_lights_unsynced => 'nicht synchron';

  @override
  String get domain_lights_mixed => 'gemischt';

  @override
  String get domain_climate => 'Klima';

  @override
  String get domain_climate_empty_title => 'Klima nicht konfiguriert';

  @override
  String get domain_climate_empty_description =>
      'In diesem Raum sind keine Thermostate oder Klimaaktoren eingerichtet. Fügen Sie Klimageräte in der Verwaltung hinzu.';

  @override
  String get domain_media => 'Medien';

  @override
  String media_devices_summary(Object count) {
    return '$count Geräte';
  }

  @override
  String media_devices_summary_on(Object count, Object on) {
    return '$count Geräte • $on an';
  }

  @override
  String get media_modes_title => 'Modi';

  @override
  String get media_action_power_on => 'Einschalten';

  @override
  String get media_action_power_off => 'Ausschalten';

  @override
  String get media_action_mute => 'Stummschalten';

  @override
  String get media_action_unmute => 'Stummschaltung aufheben';

  @override
  String get media_mode_background => 'Hintergrund';

  @override
  String get media_mode_focused => 'Fokussiert';

  @override
  String get media_mode_party => 'Party';

  @override
  String get media_roles_title => 'Rollen';

  @override
  String media_role_summary(Object on, Object total) {
    return '$on von $total an';
  }

  @override
  String get media_roles_unassigned => 'Nicht zugewiesene Geräte';

  @override
  String get media_role_primary => 'Primär';

  @override
  String get media_role_secondary => 'Sekundär';

  @override
  String get media_role_background => 'Hintergrund';

  @override
  String get media_role_gaming => 'Spielen';

  @override
  String get media_role_hidden => 'Versteckt';

  @override
  String get media_capability_power => 'Strom';

  @override
  String get media_capability_volume => 'Lautstärke';

  @override
  String get media_capability_mute => 'Stummschaltung';

  @override
  String get media_capability_none => 'Keine Funktionen';

  @override
  String get media_no_endpoints_title => 'Keine Mediengeräte in diesem Raum';

  @override
  String get media_no_endpoints_description =>
      'Fügen Sie diesem Raum in der Admin-App einen Fernseher oder Lautsprecher hinzu.';

  @override
  String get media_ws_offline_title => 'Medien brauchen eine Live-Verbindung';

  @override
  String get media_ws_offline_description =>
      'Das Panel verbindet sich wieder mit dem Gateway. Die Wiedergabe auf Ihren Geräten läuft weiter.';

  @override
  String get domain_sensors => 'Sensoren';

  @override
  String get domain_energy => 'Energie';

  @override
  String get energy_consumption => 'Verbrauch';

  @override
  String get energy_production => 'Erzeugung';

  @override
  String get energy_net => 'Netto';

  @override
  String get energy_range_today => 'Heute';

  @override
  String get energy_range_week => 'Woche';

  @override
  String get energy_range_month => 'Monat';

  @override
  String get energy_top_consumers => 'Größte Verbraucher';

  @override
  String get energy_chart_title => 'Verbrauch im Zeitverlauf';

  @override
  String get energy_summary_title => 'Zusammenfassung';

  @override
  String get energy_unit_kwh => 'kWh';

  @override
  String get energy_empty_title => 'Keine Energiedaten';

  @override
  String get energy_empty_description =>
      'Keine Energieüberwachungsgeräte in diesem Raum gefunden';

  @override
  String get energy_load_failed => 'Energiedaten konnten nicht geladen werden';

  @override
  String get energy_consumed_today => 'Gesamter Energieverbrauch heute';

  @override
  String get energy_consumed_week => 'Gesamter Energieverbrauch diese Woche';

  @override
  String get energy_consumed_month => 'Gesamter Energieverbrauch diesen Monat';

  @override
  String get energy_comparison_vs_yesterday => 'ggü. gestern';

  @override
  String get energy_comparison_vs_last_week => 'ggü. letzter Woche';

  @override
  String get energy_comparison_vs_last_month => 'ggü. letztem Monat';

  @override
  String energy_comparison_same(String period) {
    return 'Gleich wie $period';
  }

  @override
  String get energy_period_yesterday => 'gestern';

  @override
  String get energy_period_last_week => 'letzte Woche';

  @override
  String get energy_period_last_month => 'letzter Monat';

  @override
  String energy_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte',
      one: '1 Gerät',
    );
    return '$_temp0';
  }

  @override
  String get device_category_lighting => 'Beleuchtung';

  @override
  String get device_category_climate => 'Klima';

  @override
  String get device_category_sensors => 'Sensoren';

  @override
  String get device_category_media => 'Medien';

  @override
  String get master_rooms => 'Räume';

  @override
  String get master_scenes => 'Szenen';

  @override
  String get entry_mode_activated => 'Modus aktiviert';

  @override
  String get entry_house_modes => 'Hausmodi';

  @override
  String get entry_mode_home => 'Zuhause';

  @override
  String get entry_mode_away => 'Abwesend';

  @override
  String get entry_mode_night => 'Nacht';

  @override
  String get entry_mode_movie => 'Film';

  @override
  String get entry_security => 'Sicherheit';

  @override
  String get entry_no_security_devices =>
      'Keine Sicherheitsgeräte konfiguriert';

  @override
  String get entry_locks => 'Schlösser';

  @override
  String get entry_cameras => 'Kameras';

  @override
  String get air_quality_level_excellent => 'Sehr gut';

  @override
  String get air_quality_level_good => 'Gut';

  @override
  String get air_quality_level_fair => 'Befriedigend';

  @override
  String get air_quality_level_inferior => 'Mäßig';

  @override
  String get air_quality_level_poor => 'Schlecht';

  @override
  String get air_quality_level_unknown => 'Unbekannt';

  @override
  String get aqi_label_good => 'Gut';

  @override
  String get aqi_label_moderate => 'Mäßig';

  @override
  String get aqi_label_unhealthy_sensitive => 'Ungesund (Empfindliche)';

  @override
  String get aqi_label_unhealthy => 'Ungesund';

  @override
  String get aqi_label_very_unhealthy => 'Sehr ungesund';

  @override
  String get aqi_label_hazardous => 'Gefährlich';

  @override
  String get particulate_label_pm1 => 'PM1';

  @override
  String get particulate_label_pm25 => 'PM2,5';

  @override
  String get particulate_label_pm10 => 'PM10';

  @override
  String get sensor_enum_voc_level_low => 'Niedrig';

  @override
  String get sensor_enum_voc_level_low_long => 'Niedrige VOC';

  @override
  String get sensor_enum_voc_level_medium => 'Mittel';

  @override
  String get sensor_enum_voc_level_medium_long => 'Mittlere VOC';

  @override
  String get sensor_enum_voc_level_high => 'Hoch';

  @override
  String get sensor_enum_voc_level_high_long => 'Hohe VOC';

  @override
  String get fan_mode_auto => 'Automatisch';

  @override
  String get fan_mode_manual => 'Manuell';

  @override
  String get fan_mode_eco => 'Öko';

  @override
  String get fan_mode_sleep => 'Schlaf';

  @override
  String get fan_mode_natural => 'Natürlich';

  @override
  String get fan_mode_turbo => 'Turbo';

  @override
  String get fan_speed_off => 'Aus';

  @override
  String get fan_speed_low => 'Niedrig';

  @override
  String get fan_speed_medium => 'Mittel';

  @override
  String get fan_speed_high => 'Hoch';

  @override
  String get fan_speed_turbo => 'Turbo';

  @override
  String get fan_speed_auto => 'Automatisch';

  @override
  String get fan_timer_off => 'Aus';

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
  String get fan_direction_clockwise => 'Im Uhrzeigersinn';

  @override
  String get fan_direction_counter_clockwise => 'Gegen den Uhrzeigersinn';

  @override
  String get filter_status_good => 'Gut';

  @override
  String get filter_status_replace_soon => 'Bald fällig';

  @override
  String get filter_status_replace_now => 'Wechseln';

  @override
  String get filter_status_unknown => 'Unbekannt';

  @override
  String get dehumidifier_mode_auto => 'Automatisch';

  @override
  String get dehumidifier_mode_manual => 'Manuell';

  @override
  String get dehumidifier_mode_continuous => 'Dauerbetrieb';

  @override
  String get dehumidifier_mode_laundry => 'Wäschetrocknung';

  @override
  String get dehumidifier_mode_quiet => 'Leise';

  @override
  String get dehumidifier_status_idle => 'Leerlauf';

  @override
  String get dehumidifier_status_dehumidifying => 'Entfeuchtet';

  @override
  String get dehumidifier_status_defrosting => 'Abtauung';

  @override
  String get dehumidifier_defrost => 'Abtauung';

  @override
  String get dehumidifier_defrost_active => 'Abtauung aktiv';

  @override
  String get humidifier_mode_auto => 'Automatisch';

  @override
  String get humidifier_mode_manual => 'Manuell';

  @override
  String get humidifier_mode_sleep => 'Schlaf';

  @override
  String get humidifier_mode_baby => 'Baby';

  @override
  String get humidifier_status_humidifying => 'Befeuchtet';

  @override
  String get humidifier_mist_level => 'Nebelstufe';

  @override
  String get humidifier_mist_level_off => 'Aus';

  @override
  String get humidifier_mist_level_low => 'Niedrig';

  @override
  String get humidifier_mist_level_medium => 'Mittel';

  @override
  String get humidifier_mist_level_high => 'Hoch';

  @override
  String get humidifier_water_tank => 'Wassertank';

  @override
  String get humidifier_warm_mist => 'Warmer Nebel';

  @override
  String get device_current_humidity => 'Aktuell';

  @override
  String get device_current_temperature => 'Temperatur';

  @override
  String get device_fan_speed => 'Geschwindigkeit';

  @override
  String get device_fan_mode => 'Ventilatormodus';

  @override
  String get device_fan_timer => 'Ventilator-Timer';

  @override
  String get device_fan_lock => 'Ventilatorsperre';

  @override
  String get device_timer => 'Timer';

  @override
  String get device_timer_other => 'Andere Zeit';

  @override
  String get device_child_lock => 'Kindersicherung';

  @override
  String get device_oscillation => 'Oszillation';

  @override
  String get device_direction => 'Richtung';

  @override
  String get device_natural_breeze => 'Natürliche Brise';

  @override
  String get air_quality_healthy => 'Gesund';

  @override
  String get air_quality_unhealthy => 'Ungesund';

  @override
  String get gas_detected => 'Erkannt';

  @override
  String get gas_clear => 'Kein Gas';

  @override
  String get gas_level_low => 'Niedrig';

  @override
  String get gas_level_medium => 'Mittel';

  @override
  String get gas_level_high => 'Hoch';

  @override
  String get device_humidity => 'Luftfeuchtigkeit';

  @override
  String get device_air_quality_index => 'Luftqualitätsindex';

  @override
  String get device_temperature => 'Temp';

  @override
  String get device_sensors => 'Sensoren';

  @override
  String get device_controls => 'Steuerung';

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
  String get media_playing => 'Wiedergabe';

  @override
  String get media_idle => 'Leerlauf';

  @override
  String get media_standby => 'Standby';

  @override
  String get media_volume => 'Lautstärke';

  @override
  String get media_source => 'Quelle';

  @override
  String get media_queue => 'Warteschlange';

  @override
  String get media_up_next => 'Als Nächstes';

  @override
  String get media_other_devices => 'Weitere Geräte';

  @override
  String get device_status_standby => 'Standby';

  @override
  String get device_status_active => 'Aktiv';

  @override
  String get device_status_inactive => 'Inaktiv';

  @override
  String get climate_devices_section => 'Klimageräte';

  @override
  String get climate_more_sensors => 'Mehr Sensoren';

  @override
  String get domain_shading => 'Beschattung';

  @override
  String get domain_shading_empty_title => 'Beschattung nicht konfiguriert';

  @override
  String get domain_shading_empty_description =>
      'Beschattungsrollen wurden für diesen Raum nicht eingerichtet. Konfigurieren Sie Rollen in der Verwaltung.';

  @override
  String get shading_modes_title => 'Modi';

  @override
  String get shading_devices_title => 'Geräte';

  @override
  String shading_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte',
      one: '1 Gerät',
    );
    return '$_temp0';
  }

  @override
  String get shading_action_open => 'Öffnen';

  @override
  String get shading_action_close => 'Zu';

  @override
  String get shading_action_stop => 'Stopp';

  @override
  String get shading_state_open => 'Offen';

  @override
  String get shading_state_closed => 'Zu';

  @override
  String shading_state_partial(int position) {
    return '$position% offen';
  }

  @override
  String get shading_position => 'Position';

  @override
  String get shading_tap_for_controls => 'Tippen für Steuerung';

  @override
  String get shading_hide_controls => 'Steuerung ausblenden';

  @override
  String get covers_mode_open => 'Offen';

  @override
  String get covers_mode_closed => 'Zu';

  @override
  String get covers_mode_privacy => 'Privatsphäre';

  @override
  String get covers_mode_daylight => 'Tageslicht';

  @override
  String get domain_mode_custom => 'Eigen';

  @override
  String get covers_role_primary => 'Haupt';

  @override
  String get covers_role_blackout => 'Verdunklung';

  @override
  String get covers_role_sheer => 'Gardinen';

  @override
  String get covers_role_outdoor => 'Außen';

  @override
  String get covers_role_hidden => 'Versteckt';

  @override
  String get cover_type_curtain => 'Vorhang';

  @override
  String get cover_type_blind => 'Jalousie';

  @override
  String get cover_type_roller => 'Rollo';

  @override
  String get cover_type_outdoor_blind => 'Außenjalousie';

  @override
  String get cover_type_cover => 'Abdeckung';

  @override
  String get light_preset_candle => 'Kerze';

  @override
  String get light_preset_warm => 'Warm';

  @override
  String get light_preset_daylight => 'Tageslicht';

  @override
  String get light_preset_cool => 'Kalt';

  @override
  String get light_preset_warm_white => 'Warmweiß';

  @override
  String get light_preset_neutral => 'Neutral';

  @override
  String get light_preset_cool_white => 'Kaltweiß';

  @override
  String get light_color_red => 'Rot';

  @override
  String get light_color_orange => 'Orange';

  @override
  String get light_color_yellow => 'Gelb';

  @override
  String get light_color_green => 'Grün';

  @override
  String get light_color_cyan => 'Cyan';

  @override
  String get light_color_blue => 'Blau';

  @override
  String get light_color_purple => 'Lila';

  @override
  String get light_color_pink => 'Rosa';

  @override
  String get light_color_violet => 'Violett';

  @override
  String get light_color_white => 'Weiß';

  @override
  String get light_cap_brightness => 'Hell.';

  @override
  String get light_cap_color_temp => 'Temp';

  @override
  String get light_cap_hue => 'Farbton';

  @override
  String get light_cap_saturation => 'Sätt.';

  @override
  String get light_cap_white => 'Weiß';

  @override
  String light_header_mode_count(String mode, int count) {
    return '$mode • $count an';
  }

  @override
  String light_header_count_of_total(int count, int total) {
    return '$count von $total an';
  }

  @override
  String get popup_label_mode => 'Modus';

  @override
  String get connection_recovery_connected => 'Verbunden';

  @override
  String get sensor_enum_illuminance_bright => 'Hell';

  @override
  String get sensor_enum_illuminance_bright_long => 'Hell';

  @override
  String get sensor_enum_illuminance_moderate => 'Mäßig';

  @override
  String get sensor_enum_illuminance_moderate_long => 'Mäßige Beleuchtung';

  @override
  String get sensor_enum_illuminance_dusky => 'Dämmerig';

  @override
  String get sensor_enum_illuminance_dusky_long => 'Dämmerig';

  @override
  String get sensor_enum_illuminance_dark => 'Dunkel';

  @override
  String get sensor_enum_illuminance_dark_long => 'Dunkel';

  @override
  String get sensor_enum_gas_status_normal => 'OK';

  @override
  String get sensor_enum_gas_status_normal_long => 'Normal';

  @override
  String get sensor_enum_gas_status_warning => 'Warn.';

  @override
  String get sensor_enum_gas_status_warning_long => 'Warnung';

  @override
  String get sensor_enum_gas_status_alarm => 'Alarm';

  @override
  String get sensor_enum_gas_status_alarm_long => 'Gasalarm';

  @override
  String get sensor_enum_leak_level_low => 'Niedrig';

  @override
  String get sensor_enum_leak_level_low_long => 'Geringes Leck';

  @override
  String get sensor_enum_leak_level_medium => 'Mittel';

  @override
  String get sensor_enum_leak_level_medium_long => 'Mittleres Leck';

  @override
  String get sensor_enum_leak_level_high => 'Hoch';

  @override
  String get sensor_enum_leak_level_high_long => 'Schweres Leck';

  @override
  String get sensor_enum_battery_level_critical => 'Krit.';

  @override
  String get sensor_enum_battery_level_critical_long => 'Kritisch';

  @override
  String get sensor_enum_battery_level_low => 'Niedrig';

  @override
  String get sensor_enum_battery_level_low_long => 'Niedrig';

  @override
  String get sensor_enum_battery_level_medium => 'Mittel';

  @override
  String get sensor_enum_battery_level_medium_long => 'Mittel';

  @override
  String get sensor_enum_battery_level_high => 'Hoch';

  @override
  String get sensor_enum_battery_level_high_long => 'Hoch';

  @override
  String get sensor_enum_battery_level_full => 'Voll';

  @override
  String get sensor_enum_battery_level_full_long => 'Voll';

  @override
  String get sensor_enum_battery_status_ok => 'OK';

  @override
  String get sensor_enum_battery_status_ok_long => 'Batterie OK';

  @override
  String get sensor_enum_battery_status_low => 'Niedrig';

  @override
  String get sensor_enum_battery_status_low_long => 'Batterie schwach';

  @override
  String get sensor_enum_battery_status_charging => 'Laden';

  @override
  String get sensor_enum_battery_status_charging_long => 'Wird geladen';

  @override
  String get sensor_enum_alarm_alarm_idle => 'Ruhe';

  @override
  String get sensor_enum_alarm_alarm_idle_long => 'Alarm in Ruhe';

  @override
  String get sensor_enum_alarm_alarm_pending => 'Warten';

  @override
  String get sensor_enum_alarm_alarm_pending_long => 'Alarm ausstehend';

  @override
  String get sensor_enum_alarm_alarm_triggered => 'Auslös.';

  @override
  String get sensor_enum_alarm_alarm_triggered_long => 'Alarm ausgelöst';

  @override
  String get sensor_enum_alarm_alarm_silenced => 'Stumm';

  @override
  String get sensor_enum_alarm_alarm_silenced_long => 'Alarm stummgeschaltet';

  @override
  String get sensor_enum_alarm_disarmed => 'Aus';

  @override
  String get sensor_enum_alarm_disarmed_long => 'Deaktiviert';

  @override
  String get sensor_enum_alarm_armed_home => 'Haus';

  @override
  String get sensor_enum_alarm_armed_home_long => 'Scharf zu Hause';

  @override
  String get sensor_enum_alarm_armed_away => 'Weg';

  @override
  String get sensor_enum_alarm_armed_away_long => 'Scharf abwesend';

  @override
  String get sensor_enum_alarm_armed_night => 'Nacht';

  @override
  String get sensor_enum_alarm_armed_night_long => 'Scharf Nacht';

  @override
  String get sensor_enum_filter_good => 'Gut';

  @override
  String get sensor_enum_filter_good_long => 'Filter gut';

  @override
  String get sensor_enum_filter_replace_soon => 'Bald';

  @override
  String get sensor_enum_filter_replace_soon_long => 'Bald wechseln';

  @override
  String get sensor_enum_filter_replace_now => 'Jetzt!';

  @override
  String get sensor_enum_filter_replace_now_long => 'Jetzt wechseln';

  @override
  String get sensor_enum_door_opened => 'Offen';

  @override
  String get sensor_enum_door_opened_long => 'Tür geöffnet';

  @override
  String get sensor_enum_door_closed => 'Zu';

  @override
  String get sensor_enum_door_closed_long => 'Tür geschlossen';

  @override
  String get sensor_enum_door_opening => 'Öffnet';

  @override
  String get sensor_enum_door_opening_long => 'Tür öffnet sich';

  @override
  String get sensor_enum_door_closing => 'Schließt';

  @override
  String get sensor_enum_door_closing_long => 'Tür schließt sich';

  @override
  String get sensor_enum_door_stopped => 'Stopp';

  @override
  String get sensor_enum_door_stopped_long => 'Tür gestoppt';

  @override
  String get sensor_enum_lock_locked => 'Verr.';

  @override
  String get sensor_enum_lock_locked_long => 'Verriegelt';

  @override
  String get sensor_enum_lock_unlocked => 'Offen';

  @override
  String get sensor_enum_lock_unlocked_long => 'Entriegelt';

  @override
  String get sensor_enum_camera_available => 'An';

  @override
  String get sensor_enum_camera_available_long => 'Kamera verfügbar';

  @override
  String get sensor_enum_camera_in_use => 'Aktiv';

  @override
  String get sensor_enum_camera_in_use_long => 'Kamera wird verwendet';

  @override
  String get sensor_enum_camera_unavailable => 'N / A';

  @override
  String get sensor_enum_camera_unavailable_long => 'Kamera nicht verfügbar';

  @override
  String get sensor_enum_camera_offline => 'Aus';

  @override
  String get sensor_enum_camera_offline_long => 'Kamera offline';

  @override
  String get sensor_enum_camera_initializing => 'Init';

  @override
  String get sensor_enum_camera_initializing_long =>
      'Kamera wird initialisiert';

  @override
  String get sensor_enum_camera_error => 'Fehler';

  @override
  String get sensor_enum_camera_error_long => 'Kamerafehler';

  @override
  String get sensor_enum_device_info_connected => 'An';

  @override
  String get sensor_enum_device_info_connected_long => 'Verbunden';

  @override
  String get sensor_enum_device_info_disconnected => 'Aus';

  @override
  String get sensor_enum_device_info_disconnected_long => 'Getrennt';

  @override
  String get sensor_enum_device_info_init => 'Init';

  @override
  String get sensor_enum_device_info_init_long => 'Initialisierung';

  @override
  String get sensor_enum_device_info_ready => 'Bereit';

  @override
  String get sensor_enum_device_info_ready_long => 'Bereit';

  @override
  String get sensor_enum_device_info_running => 'Läuft';

  @override
  String get sensor_enum_device_info_running_long => 'Läuft';

  @override
  String get sensor_enum_device_info_sleeping => 'Schlaf';

  @override
  String get sensor_enum_device_info_sleeping_long => 'Schlafmodus';

  @override
  String get sensor_enum_device_info_stopped => 'Stopp';

  @override
  String get sensor_enum_device_info_stopped_long => 'Gestoppt';

  @override
  String get sensor_enum_device_info_lost => 'Verl.';

  @override
  String get sensor_enum_device_info_lost_long => 'Verbindung verloren';

  @override
  String get sensor_enum_device_info_alert => 'Alarm';

  @override
  String get sensor_enum_device_info_alert_long => 'Alarm';

  @override
  String get sensor_enum_device_info_unknown => 'N / A';

  @override
  String get sensor_enum_device_info_unknown_long => 'Unbekannt';

  @override
  String get sensor_freshness_live => 'Live';

  @override
  String get sensor_freshness_stale => 'Veraltet';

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
  String get media_input_cable => 'Kabel';

  @override
  String get media_input_satellite => 'Satellit';

  @override
  String get media_input_antenna => 'Antenne';

  @override
  String get media_input_av1 => 'AV 1';

  @override
  String get media_input_av2 => 'AV 2';

  @override
  String get media_input_component => 'Komponente';

  @override
  String get media_input_vga => 'VGA';

  @override
  String get media_input_dvi => 'DVI';

  @override
  String get media_input_usb => 'USB';

  @override
  String get media_input_bluetooth => 'Bluetooth';

  @override
  String get media_input_wifi => 'W-lan';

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
  String get media_input_other => 'Sonstige';

  @override
  String get media_off_subtitle =>
      'Es läuft nichts. Wählen Sie eine Aktivität.';

  @override
  String get media_not_configured_title => 'Medien sind nicht eingerichtet';

  @override
  String get media_not_configured_description =>
      'Wählen Sie in der Admin-App, welche Geräte jede Aktivität nutzt.';

  @override
  String media_starting_activity(String activityName) {
    return '$activityName wird gestartet';
  }

  @override
  String media_activity_failed(String activityName) {
    return '$activityName mit Problem gestartet';
  }

  @override
  String get media_activity_retry => 'Erneut versuchen';

  @override
  String get media_warning_steps_had_issues =>
      'Bei einigen Schritten traten Probleme auf';

  @override
  String get media_remote => 'Fernbedienung';

  @override
  String get media_remote_control => 'Fernbedienung';

  @override
  String media_volume_percent(int volume) {
    return '$volume%';
  }

  @override
  String get media_activity_watch => 'Ansehen';

  @override
  String get media_activity_listen => 'Anhören';

  @override
  String get media_activity_gaming => 'Spielen';

  @override
  String get media_activity_background => 'Hintergrund';

  @override
  String get media_activity_off => 'Aus';

  @override
  String get media_status_stopping => 'Wird ausgeschaltet';

  @override
  String get media_remote_up => 'Hoch';

  @override
  String get media_remote_down => 'Runter';

  @override
  String get media_remote_left => 'Links';

  @override
  String get media_remote_right => 'Rechts';

  @override
  String get media_remote_ok => 'OK';

  @override
  String get media_remote_back => 'Zurück';

  @override
  String get media_remote_exit => 'Beenden';

  @override
  String get media_remote_info => 'Info';

  @override
  String get media_remote_rewind => 'Zurückspulen';

  @override
  String get media_remote_fast_forward => 'Vorspulen';

  @override
  String get media_remote_play => 'Abspielen';

  @override
  String get media_remote_pause => 'Pause';

  @override
  String get media_remote_next => 'Nächster';

  @override
  String get media_remote_prev => 'Vorheriger';

  @override
  String get media_detail_connection_lost => 'Verbindung verloren';

  @override
  String get media_detail_connection_lost_description =>
      'Mediensteuerung erfordert eine aktive WebSocket-Verbindung.';

  @override
  String get media_detail_go_back => 'Zurück';

  @override
  String get media_detail_section_display => 'Anzeige';

  @override
  String get media_detail_section_audio => 'Audio';

  @override
  String get media_detail_section_source => 'Quelle';

  @override
  String get media_detail_section_remote => 'Fernbedienung';

  @override
  String get media_detail_input => 'Eingang';

  @override
  String get media_detail_select => 'Auswählen';

  @override
  String get media_detail_now_playing => 'Läuft gerade';

  @override
  String get media_detail_no_track_info => 'Keine Titelinformationen verfügbar';

  @override
  String get media_detail_home => 'Startseite';

  @override
  String get media_detail_menu => 'Menü';

  @override
  String get media_playback => 'Wiedergabe';

  @override
  String get filter_all => 'Alle';

  @override
  String get sensor_state_detected => 'Erkannt';

  @override
  String get sensor_state_not_detected => 'Nicht erkannt';

  @override
  String get sensor_state_clear => 'In Ordnung';

  @override
  String get sensor_state_open => 'Offen';

  @override
  String get sensor_state_closed => 'Geschlossen';

  @override
  String get sensor_state_active => 'Aktiv';

  @override
  String get sensor_state_inactive => 'Inaktiv';

  @override
  String get sensor_state_occupied => 'Belegt';

  @override
  String get sensor_state_unoccupied => 'Nicht belegt';

  @override
  String get sensor_state_smoke_detected => 'Rauch erkannt';

  @override
  String get sensor_state_gas_detected => 'Gas erkannt';

  @override
  String get sensor_state_leak_detected => 'Leck erkannt';

  @override
  String get sensor_state_co_detected => 'CO erkannt';

  @override
  String get sensor_label_temperature => 'Temperatur';

  @override
  String get sensor_label_humidity => 'Luftfeuchtigkeit';

  @override
  String get sensor_label_pressure => 'Druck';

  @override
  String get sensor_label_illuminance => 'Beleuchtungsstärke';

  @override
  String get sensor_label_carbon_dioxide => 'Kohlendioxid';

  @override
  String get sensor_label_carbon_monoxide => 'Kohlenmonoxid';

  @override
  String get sensor_label_ozone => 'Ozon';

  @override
  String get sensor_label_nitrogen_dioxide => 'Stickstoffdioxid';

  @override
  String get sensor_label_sulphur_dioxide => 'Schwefeldioxid';

  @override
  String get sensor_label_voc => 'VOC';

  @override
  String get sensor_label_particulate_matter => 'Feinstaub';

  @override
  String get sensor_label_motion => 'Bewegung';

  @override
  String get sensor_label_object_detection => 'Objekterkennung';

  @override
  String get sensor_label_sound_detection => 'Geräuscherkennung';

  @override
  String get sensor_label_occupancy => 'Belegung';

  @override
  String get sensor_label_contact => 'Kontakt';

  @override
  String get sensor_label_leak => 'Leck';

  @override
  String get sensor_label_smoke => 'Rauch';

  @override
  String get sensor_label_battery => 'Batterie';

  @override
  String get sensor_label_alarm => 'Alarm';

  @override
  String get sensor_label_door => 'Tür';

  @override
  String get sensor_label_lock => 'Schloss';

  @override
  String get sensor_label_camera => 'Kamera';

  @override
  String get sensor_label_filter => 'Filter';

  @override
  String get sensor_label_device_info => 'Geräteinfo';

  @override
  String get sensor_label_gas => 'Gas';

  @override
  String get sensor_label_electrical_energy => 'Energie';

  @override
  String get sensor_label_electrical_generation => 'Erzeugung';

  @override
  String get sensor_label_electrical_power => 'Leistung';

  @override
  String get sensor_alert_high_level => 'Hoher Wert';

  @override
  String get sensor_alert_low_battery => 'Batterie schwach';

  @override
  String get sensor_alert_charging => 'Wird geladen';

  @override
  String get sensor_category_temperature => 'Temperatur';

  @override
  String get sensor_category_humidity => 'Luftfeuchtigkeit';

  @override
  String get sensor_category_air_quality => 'Luftqualität';

  @override
  String get sensor_category_motion => 'Bewegung';

  @override
  String get sensor_category_safety => 'Sicherheit';

  @override
  String get sensor_category_light => 'Licht';

  @override
  String get sensor_category_energy => 'Energie';

  @override
  String get sensor_ui_event_log => 'Ereignisprotokoll';

  @override
  String get sensor_ui_current => 'Aktuell';

  @override
  String get sensor_ui_min => 'Min';

  @override
  String get sensor_ui_max => 'Max';

  @override
  String get sensor_ui_avg => 'Durch.';

  @override
  String get sensor_ui_online => 'Online';

  @override
  String get sensor_ui_offline => 'Offline';

  @override
  String get sensor_ui_period_1h => '1H';

  @override
  String get sensor_ui_period_24h => '24 Stunden';

  @override
  String get sensor_ui_period_7d => '7T';

  @override
  String get sensor_ui_period_30d => '30T';

  @override
  String get sensor_empty_no_data => 'Keine Daten verfügbar';

  @override
  String get sensor_status_loading => 'Daten werden geladen...';

  @override
  String get sensor_status_failed => 'Laden der Daten fehlgeschlagen';

  @override
  String get sensor_status_retry => 'Erneut versuchen';

  @override
  String get sensors_domain_empty_title => 'Sensoren nicht konfiguriert';

  @override
  String get sensors_domain_empty_description =>
      'Sensorrollen wurden für diesen Raum nicht eingerichtet. Konfigurieren Sie Sensorzuweisungen in der Verwaltung.';

  @override
  String get sensors_domain_all_sensors => 'Alle Sensoren';

  @override
  String get domain_security => 'Sicherheit';

  @override
  String get security_tab_entry_points => 'Zugangspunkte';

  @override
  String get security_tab_alerts => 'Warnungen';

  @override
  String get security_tab_events => 'Ereignisse';

  @override
  String get security_events_load_failed =>
      'Ereignisse konnten nicht geladen werden';

  @override
  String get security_alert_type_intrusion => 'Einbruch erkannt';

  @override
  String get security_alert_type_entry_open => 'Eingang offen';

  @override
  String get security_alert_type_smoke => 'Rauch erkannt';

  @override
  String get security_alert_type_co => 'CO erkannt';

  @override
  String get security_alert_type_water_leak => 'Wasserleck';

  @override
  String get security_alert_type_gas => 'Gas erkannt';

  @override
  String get security_alert_type_tamper => 'Manipulation erkannt';

  @override
  String get security_alert_type_fault => 'Systemfehler';

  @override
  String get security_alert_type_device_offline => 'Gerät offline';

  @override
  String get security_alert_type_unknown => 'Unbekannt';

  @override
  String get security_event_alert_raised => 'Warnung ausgelöst';

  @override
  String get security_event_alert_resolved => 'Warnung behoben';

  @override
  String get security_event_alert_acknowledged => 'Warnung bestätigt';

  @override
  String get security_event_alarm_state_changed => 'Alarmstatus geändert';

  @override
  String get security_event_arming_mode_changed => 'Sicherheitsmodus geändert';

  @override
  String security_event_title_alert_raised(String alertType) {
    return 'Warnung ausgelöst: $alertType';
  }

  @override
  String security_event_title_alert_resolved(String alertType) {
    return 'Warnung behoben: $alertType';
  }

  @override
  String security_event_title_alert_acknowledged(String alertType) {
    return 'Warnung bestätigt: $alertType';
  }

  @override
  String security_event_title_alarm_state_changed(String from, String to) {
    return 'Alarmstatus geändert: $from → $to';
  }

  @override
  String security_event_title_arming_mode_changed(String from, String to) {
    return 'Sicherheitsmodus geändert: $from → $to';
  }

  @override
  String security_state_transition(String from, String to) {
    return '$from → $to';
  }

  @override
  String get security_overlay_alarm_triggered => 'Alarm ausgelöst';

  @override
  String get security_overlay_default_title => 'Sicherheitswarnung';

  @override
  String get security_overlay_acknowledge => 'Bestätigen';

  @override
  String get security_overlay_open_security => 'Sicherheit öffnen';

  @override
  String get room_overview_no_room => 'Diesem Display ist kein Raum zugewiesen';

  @override
  String get room_overview_display_not_configured =>
      'Display nicht konfiguriert';

  @override
  String get room_overview_load_failed =>
      'Raumdaten konnten nicht geladen werden';

  @override
  String room_overview_lights_active(int lightsOn, int totalLights) {
    return '$lightsOn von $totalLights aktiv';
  }

  @override
  String room_overview_light_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Lichter',
      one: '1 Licht',
    );
    return '$_temp0';
  }

  @override
  String room_overview_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte',
      one: '1 Gerät',
    );
    return '$_temp0';
  }

  @override
  String room_overview_reading_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Messwerte',
      one: '1 Messwert',
    );
    return '$_temp0';
  }

  @override
  String get room_overview_action_failed => 'Aktion fehlgeschlagen';

  @override
  String get suggested_action_turn_off_lights => 'Lichter ausschalten';

  @override
  String get suggested_action_movie_mode => 'Filmmodus';

  @override
  String get suggested_action_night_mode => 'Nachtmodus';

  @override
  String get shading_fully_closed => 'Vollständig geschlossen';

  @override
  String get shading_fully_open => 'Vollständig geöffnet';

  @override
  String get sensor_label_light => 'Licht';

  @override
  String get settings_save_failed =>
      'Einstellungen konnten nicht gespeichert werden.';

  @override
  String get app_error_failed_to_start => 'Das Panel konnte nicht starten';

  @override
  String get app_error_unexpected =>
      'Ein Neustart behebt das meist. Wenn es wieder passiert, prüfen Sie das Gateway.';

  @override
  String get app_error_restart_button => 'Neu starten';

  @override
  String get app_error_permit_join_hint =>
      'Bitten Sie den Administrator, in der Admin-App \"Permit join\" einzuschalten, und starten Sie dann das Panel neu.';

  @override
  String get app_error_connection_failed_stored =>
      'Verbindung zum gespeicherten Backend-Server konnte nicht hergestellt werden.';

  @override
  String app_error_connection_failed_backend(String name, String address) {
    return 'Verbindung zu $name unter $address konnte nicht hergestellt werden';
  }

  @override
  String get app_error_snapshot_unsupported =>
      'Aktualisieren Sie das Gateway, um dieses Display zu laden.';

  @override
  String get app_error_initialization_failed =>
      'Verbindung zum Backend konnte nicht initialisiert werden.';

  @override
  String app_error_connection_failed_url(String url) {
    return 'Verbindung zu $url konnte nicht hergestellt werden';
  }

  @override
  String get deck_empty_title => 'Keine Seiten konfiguriert';

  @override
  String get deck_empty_description =>
      'Bitte konfigurieren Sie Ihr Dashboard in der Verwaltung.';

  @override
  String get alert_banner_view_button => 'Anzeigen';

  @override
  String get sensor_chart_label_now => 'Jetzt';

  @override
  String get room_name_fallback => 'Raum';

  @override
  String get weather_tile_not_configured => 'Nicht konfiguriert';

  @override
  String entry_cameras_status_active(int count) {
    return '$count aktiv';
  }

  @override
  String get buddy_dismiss => 'Schließen';

  @override
  String get buddy_apply => 'Anwenden';

  @override
  String get buddy_got_it => 'Verstanden';

  @override
  String get buddy_empty_state_message =>
      'Buddy sagt Ihnen, was eingeschaltet ist, und ändert es für Sie.';

  @override
  String get buddy_init_failed_message => 'Buddy konnte nicht starten.';

  @override
  String get buddy_provider_not_configured_description =>
      'Der Assistent ist noch nicht eingerichtet. Wählen Sie in der Admin-App einen Anbieter.';

  @override
  String get buddy_thinking => 'Denkt nach';

  @override
  String get buddy_hint_default => 'Buddy fragen';

  @override
  String get buddy_error_load_conversations =>
      'Konversationen konnten nicht geladen werden';

  @override
  String get buddy_error_create_conversation =>
      'Konversation konnte nicht erstellt werden';

  @override
  String get buddy_error_load_messages =>
      'Nachrichten konnten nicht geladen werden';

  @override
  String get buddy_error_send_message =>
      'Nachricht konnte nicht gesendet werden';

  @override
  String get buddy_error_provider_not_configured =>
      'KI-Anbieter nicht konfiguriert';

  @override
  String get buddy_error_request_timeout =>
      'Zeitüberschreitung. Bitte versuchen Sie es erneut.';

  @override
  String get buddy_error_connection_error =>
      'Verbindungsfehler. Bitte prüfen Sie Ihr Netzwerk.';

  @override
  String get buddy_error_already_answered =>
      'Buddy hat diese Nachricht bereits beantwortet. Wenn Sie sie erneut senden, wird sie noch einmal ausgeführt.';

  @override
  String get buddy_error_actions_may_have_run =>
      'Aktionen wurden möglicherweise ausgeführt. Vor dem erneuten Senden prüfen.';

  @override
  String get buddy_error_generic =>
      'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.';

  @override
  String get buddy_recording_too_short =>
      'Aufnahme zu kurz. Halten Sie länger gedrückt.';

  @override
  String get buddy_recording_permission_error =>
      'Aufnahme konnte nicht gestartet werden. Prüfen Sie die Mikrofonberechtigungen.';

  @override
  String get buddy_voice_listening => 'Hört zu';

  @override
  String buddy_voice_recording_progress(String time) {
    return 'Aufnahme $time';
  }

  @override
  String get buddy_voice_processing => 'Verarbeitet';

  @override
  String get buddy_voice_transcribing => 'Audio wird transkribiert...';

  @override
  String get buddy_state_ready => 'Bereit';

  @override
  String get buddy_state_thinking => 'Denkt nach';

  @override
  String get buddy_state_loading => 'Wird geladen';

  @override
  String get buddy_state_not_set_up => 'Nicht eingerichtet';

  @override
  String get buddy_state_not_available => 'Nicht verfügbar';

  @override
  String get buddy_state_connection_problem => 'Verbindungsproblem';

  @override
  String get buddy_new_conversation => 'Neue Unterhaltung';

  @override
  String get buddy_loading_conversation => 'Unterhaltung wird geladen';

  @override
  String get buddy_not_sent => 'Buddy hat nicht geantwortet.';

  @override
  String get buddy_conversation_label => 'Unterhaltung';

  @override
  String get buddy_hint_unavailable => 'Nicht verfügbar';

  @override
  String get buddy_speak => 'Sprechen';

  @override
  String get buddy_send => 'Senden';

  @override
  String get buddy_starter_whats_on => 'Was ist gerade eingeschaltet?';

  @override
  String get buddy_starter_windows => 'Ist ein Fenster offen?';

  @override
  String get buddy_starter_temperature => 'Wie warm ist es drinnen?';

  @override
  String get buddy_empty_title => 'Fragen Sie zu Ihrem Zuhause';

  @override
  String get buddy_open => 'Buddy öffnen';

  @override
  String get buddy_read_aloud => 'Vorlesen';

  @override
  String get buddy_stop_reading => 'Vorlesen beenden';

  @override
  String get buddy_voice_send_now => 'Jetzt senden';

  @override
  String get buddy_voice_working => 'Wird bearbeitet';

  @override
  String buddy_voice_stops_in(String time) {
    return 'Endet von selbst in $time';
  }

  @override
  String get buddy_voice_one_moment => 'Einen Moment';

  @override
  String get security_events_error_unexpected_response => 'Unerwartete Antwort';

  @override
  String media_activation_step_fallback(int index) {
    return 'Schritt $index';
  }

  @override
  String get intent_error_deck_not_initialized => 'Deck nicht initialisiert';

  @override
  String get intent_error_deck_item_not_found => 'Deck-Element nicht gefunden';

  @override
  String get intent_error_no_home_item => 'Kein Startseiten-Element verfügbar';

  @override
  String get intent_error_scenes_not_available =>
      'Szenendienst nicht verfügbar';

  @override
  String get intent_error_scene_activation_failed =>
      'Szene konnte nicht aktiviert werden';

  @override
  String get intent_error_scene_activation_error =>
      'Fehler beim Aktivieren der Szene';

  @override
  String get intent_error_device_repo_not_available =>
      'Geräte-Eigenschafts-Repository nicht verfügbar';

  @override
  String get intent_error_set_property_failed =>
      'Eigenschaftswert konnte nicht gesetzt werden';

  @override
  String get intent_error_set_property_error =>
      'Fehler beim Setzen des Eigenschaftswerts';

  @override
  String get intent_error_toggle_device_failed =>
      'Gerät konnte nicht umgeschaltet werden';

  @override
  String get intent_error_toggle_device_error =>
      'Fehler beim Umschalten des Geräts';

  @override
  String get settings_display_screen_lock_never => 'Nie';

  @override
  String virtual_measurement_quality(String quality) {
    return 'Qualität: $quality';
  }

  @override
  String get virtual_measurement_members => 'Quellen';

  @override
  String get virtual_measurement_conversion => 'Quelle';

  @override
  String get virtual_measurement_state_good => 'Gut';

  @override
  String get virtual_measurement_state_degraded => 'Verminderte Qualität';

  @override
  String get virtual_measurement_state_input_degraded => 'Verminderte Qualität';

  @override
  String get virtual_measurement_state_unavailable => 'Nicht verfügbar';

  @override
  String get virtual_measurement_state_runtime_unavailable => 'Nicht verfügbar';

  @override
  String get virtual_measurement_state_ready => 'Bereit';

  @override
  String get virtual_measurement_state_configured => 'Bereit';

  @override
  String get virtual_measurement_state_missing => 'Quelle fehlt';

  @override
  String get virtual_measurement_state_incompatible => 'Inkompatible Messung';

  @override
  String get virtual_measurement_state_incompatible_source =>
      'Inkompatible Messung';

  @override
  String get virtual_measurement_state_incompatible_output =>
      'Inkompatible Messung';

  @override
  String get virtual_measurement_state_incompatible_ntc_semantics =>
      'Inkompatible Messung';

  @override
  String get virtual_measurement_state_offline => 'Quelle offline';

  @override
  String get virtual_measurement_state_invalid => 'Ungültiger Wert';

  @override
  String get virtual_measurement_state_invalid_input => 'Ungültiger Wert';

  @override
  String get virtual_measurement_state_invalid_result => 'Ungültiger Wert';

  @override
  String get virtual_measurement_state_nonfinite_output => 'Ungültiger Wert';

  @override
  String get virtual_measurement_state_stale => 'Messung abgelaufen';

  @override
  String get virtual_measurement_state_expired => 'Messung abgelaufen';

  @override
  String get virtual_measurement_state_disabled => 'Deaktiviert';

  @override
  String get virtual_measurement_state_output_disabled => 'Deaktiviert';

  @override
  String get virtual_measurement_state_quorum_lost =>
      'Zu wenige gültige Eingänge';

  @override
  String get virtual_measurement_state_invalid_policy =>
      'Ungültige Konfiguration';

  @override
  String get virtual_measurement_state_invalid_configuration =>
      'Ungültige Konfiguration';

  @override
  String get virtual_measurement_state_awaiting_fresh_sample =>
      'Warten auf eine neue Messung';

  @override
  String get virtual_measurement_state_runtime_error => 'Laufzeitfehler';

  @override
  String get virtual_measurement_state_graph_quarantined =>
      'Abhängigkeitsgraph isoliert';

  @override
  String get virtual_measurement_state_input_out_of_range =>
      'Wert außerhalb des Bereichs';

  @override
  String get virtual_measurement_state_output_out_of_range =>
      'Wert außerhalb des Bereichs';

  @override
  String get virtual_measurement_state_invalid_domain =>
      'Außerhalb des mathematischen Bereichs';

  @override
  String get virtual_measurement_state_producer_disposed =>
      'Produzent gestoppt';

  @override
  String get virtual_measurement_state_unknown => 'Unbekannte Diagnose';

  @override
  String get climate_temperature_coverage_conflict =>
      'Die Temperatursensoren des Raums überschneiden sich. Wählen Sie in den Raumklima-Einstellungen einen Vertreter aus.';

  @override
  String get climate_temperature_coverage_unavailable =>
      'Die Raumtemperatur ist nicht verfügbar. Prüfen Sie die Sensorkonfiguration und Verfügbarkeit.';

  @override
  String get virtual_measurement_state_outlier => 'Ausreißer ausgeschlossen';

  @override
  String get virtual_measurement_state_insufficient_comparison_cohort =>
      'Nicht genügend Quellen zum Vergleich';

  @override
  String get virtual_measurement_state_unknown_members =>
      'Unbekannte Mitglieder verhindern ein Ergebnis';

  @override
  String virtual_measurement_weight(String weight) {
    return 'Gewicht $weight';
  }

  @override
  String get virtual_measurement_true => 'Erkannt';

  @override
  String get virtual_measurement_false => 'Nicht erkannt';

  @override
  String get groupActualFeedback => 'Gemeldete physische Rückmeldung';

  @override
  String get groupReload => 'Neu laden / verbinden';

  @override
  String get groupUncertain =>
      'Befehlsergebnis ungewiss. Vor einem weiteren Versuch die tatsächliche Rückmeldung neu laden.';

  @override
  String get groupUnknown => 'Unbekannt';

  @override
  String get groupMixed => 'Gemischt';

  @override
  String get groupOn => 'Ein';

  @override
  String get groupOff => 'Aus';

  @override
  String get groupUnavailable => 'Nicht verfügbar';

  @override
  String get groupOpen => 'Öffnen';

  @override
  String get groupClose => 'Schließen';

  @override
  String get groupStop => 'Stoppen';

  @override
  String get groupReadinessUnavailable => 'Befehlsbereitschaft nicht verfügbar';

  @override
  String get groupCoverMeaning =>
      'ÖFFNEN/SCHLIESSEN bestätigt den Bewegungsbeginn oder eine erreichte Endlage, nicht die ganze Fahrt. STOP benötigt qualifizierte Stillstandsrückmeldung.';

  @override
  String groupCommandOutcome(String status) {
    return 'Gruppenbefehl: $status';
  }

  @override
  String get groupPending => 'Ausstehend';

  @override
  String get groupConfirmed => 'Bestätigt';

  @override
  String get groupPartial => 'Teilweise';

  @override
  String get groupFailed => 'Fehlgeschlagen';

  @override
  String get groupSuperseded => 'Ersetzt';

  @override
  String get groupTimedOut => 'Zeitüberschreitung';

  @override
  String get groupFieldOn => 'Strom';

  @override
  String get groupFieldSpeed => 'Geschwindigkeit';

  @override
  String get groupFieldSwing => 'Schwenken';

  @override
  String get groupFieldDirection => 'Richtung';

  @override
  String get groupFieldMode => 'Modus';

  @override
  String get groupFieldPosition => 'Position';

  @override
  String get groupFieldTilt => 'Neigung';

  @override
  String get groupFieldType => 'Typ';

  @override
  String get groupFieldStatus => 'Status';

  @override
  String get groupFieldInUse => 'In Verwendung';

  @override
  String get groupFieldBrightness => 'Helligkeit';

  @override
  String get groupFieldSaturation => 'Sättigung';

  @override
  String get groupOpenAll => 'Alle öffnen';

  @override
  String get groupCloseAll => 'Alle schließen';

  @override
  String get groupStopAll => 'Alle stoppen';

  @override
  String get thermostatComfortComfort => 'Komfort';

  @override
  String get thermostatComfortEco => 'Eco';

  @override
  String get thermostatComfortAway => 'Abwesend';

  @override
  String get space_activity_title => 'Modi';

  @override
  String get space_activity_work => 'Arbeit';

  @override
  String get space_activity_relax => 'Entspannen';

  @override
  String get space_activity_sleep => 'Schlafen';

  @override
  String get space_activity_entertainment => 'Unterhaltung';

  @override
  String get space_activity_away => 'Abwesend';

  @override
  String get space_activity_manual => 'Manuell';

  @override
  String get space_activity_active => 'Ausgewählt · Befehle abgeschlossen';

  @override
  String get space_activity_partial =>
      'Ausgewählt · einige Befehle nicht abgeschlossen';

  @override
  String get space_activity_failed => 'Ausgewählt · Befehle fehlgeschlagen';

  @override
  String get space_activity_interrupted => 'Ausgewählt · unterbrochen';

  @override
  String get space_activity_pending => 'Wird gesendet';

  @override
  String get space_activity_details => 'Modusdetails';

  @override
  String get space_activity_security => 'Sicherheit';

  @override
  String get space_activity_commands_sent => 'Befehle abgeschlossen';

  @override
  String get space_activity_disabled => 'Deaktiviert';

  @override
  String get space_activity_no_targets => 'Keine passenden Geräte';

  @override
  String get space_activity_unsupported => 'Nicht unterstützt';

  @override
  String get space_activity_unconfirmed =>
      'Anfrage unbestätigt. Prüfen Sie die aktuelle Auswahl vor einem weiteren Versuch.';

  @override
  String get space_activity_conflict =>
      'Der Modus wurde andernorts geändert. Prüfen Sie die aktualisierte Auswahl und versuchen Sie es erneut.';

  @override
  String get space_activity_unavailable =>
      'Modi konnten nicht geladen werden. Aktualisieren Sie zum Fortfahren.';

  @override
  String get space_activity_outcome_notice =>
      'Dies sind Befehlsergebnisse. Der Gerätezustand kann abweichen. Manuell löscht die Auswahl, ohne frühere Einstellungen wiederherzustellen.';

  @override
  String get dewPointTitle => 'Taupunkt';

  @override
  String get dewPointBoundary =>
      'Beide Messwerte sind nötig. Das ist nicht die Raum- oder Bodentemperatur.';

  @override
  String get space_schedule_title => 'Zeitplan';

  @override
  String get space_schedule_loading => 'Zeitplan wird geladen…';

  @override
  String get space_schedule_clock_uncertain =>
      'Die Uhrzeit wurde geändert; automatische Auslöser sind pausiert.';

  @override
  String get space_schedule_unavailable =>
      'Zeitplan nicht verfügbar oder angehalten.';

  @override
  String get space_schedule_manual =>
      'Manuelle Auswahl bis zum nächsten Auslöser';

  @override
  String get space_schedule_current => 'Aktuell geplanter Modus';

  @override
  String get space_schedule_next => 'Nächste Änderung';

  @override
  String get space_schedule_empty => 'Kein weiterer Eintrag.';

  @override
  String get space_schedule_last_failed =>
      'Der letzte geplante Versuch ist fehlgeschlagen oder wurde unterbrochen. Prüfen Sie die Aktivitätsergebnisse.';

  @override
  String get space_schedule_plan_only =>
      'Geplante Zeiten bestätigen keinen Gerätezustand.';

  @override
  String get space_occupancy_title => 'Raumbelegung';

  @override
  String get space_occupancy_occupied => 'Belegt';

  @override
  String get space_occupancy_vacant => 'Unbelegt';

  @override
  String get space_occupancy_unknown =>
      'Belegung unbekannt oder nicht verfügbar';

  @override
  String get space_occupancy_manual =>
      'Manueller Modus: Belegungsautomatik pausiert';

  @override
  String get space_occupancy_automatic => 'Belegungsautomatik aktiviert';

  @override
  String get space_automations_title => 'Automatisierungen';

  @override
  String get space_automations_on => 'Ein';

  @override
  String get space_automations_off => 'Aus';

  @override
  String get space_automations_suspended =>
      'Angehalten: wurde zu oft ausgelöst';

  @override
  String get space_automations_invalid =>
      'Muss in der Verwaltung geprüft werden';

  @override
  String get space_automations_last_failed => 'Letzter Lauf fehlgeschlagen';

  @override
  String get space_automations_toggle_failed =>
      'Die Automatisierung konnte nicht umgeschaltet werden. Bitte erneut versuchen.';

  @override
  String get space_automations_toggle_incomplete =>
      'Diese Automatisierung ist nicht vollständig und kann nicht eingeschaltet werden.';

  @override
  String get space_automations_toggle_not_found =>
      'Diese Automatisierung existiert nicht mehr.';

  @override
  String get state_loading => 'Wird geladen';

  @override
  String get state_not_configured_hint => 'In der Admin-App einrichten.';

  @override
  String get outcome_setting => 'Wird eingestellt';

  @override
  String get outcome_sent => 'Gesendet';

  @override
  String get outcome_completed => 'Abgeschlossen';

  @override
  String get outcome_partial => 'Teilweise';

  @override
  String get outcome_failed => 'Fehlgeschlagen';

  @override
  String get outcome_refused => 'Abgelehnt';

  @override
  String get outcome_superseded => 'Durch eine neuere Anfrage ersetzt';

  @override
  String get outcome_not_confirmed => 'Nicht bestätigt';

  @override
  String get outcome_timed_out => 'Zeitüberschreitung';

  @override
  String get outcome_refresh_before_retry =>
      'vor dem Wiederholen aktualisieren';

  @override
  String get outcome_conflict => 'Anderswo geändert';

  @override
  String get outcome_mixed => 'Gemischt';

  @override
  String get outcome_no_data => 'Keine Daten';

  @override
  String get outcome_not_reporting => 'Meldet sich nicht';

  @override
  String outcome_last_update(String age) {
    return 'Letzte Aktualisierung vor $age';
  }

  @override
  String get outcome_no_devices => 'Keine Geräte';

  @override
  String get outcome_not_supported => 'Nicht unterstützt';

  @override
  String outcome_show_details(String label) {
    return '$label. Details anzeigen';
  }

  @override
  String get outcome_details_note =>
      'Ergebnisse der gesendeten Befehle, nicht der aktuelle Zustand der Geräte.';

  @override
  String sky_weather_open(String condition) {
    return 'Wetter, $condition. Vorhersage öffnen';
  }

  @override
  String room_card_open(String title, String value) {
    return '$title, $value. $title öffnen';
  }

  @override
  String get room_card_lower_target => 'Zieltemperatur senken';

  @override
  String get room_card_raise_target => 'Zieltemperatur erhöhen';

  @override
  String room_card_climate_mode(String mode) {
    return 'Klimamodus $mode. Ändern';
  }

  @override
  String get room_card_open_shading => 'Beschattung öffnen';

  @override
  String get room_card_close_shading => 'Beschattung schließen';

  @override
  String get room_card_media_play => 'Wiedergabe';

  @override
  String get room_card_media_pause => 'Pause';

  @override
  String get room_card_media_stop => 'Stopp';

  @override
  String get room_mode_title => 'Raummodus';

  @override
  String get room_mode_unavailable => 'Modi sind nicht verfügbar';

  @override
  String room_mode_part_unfinished(String domain) {
    return '$domain nicht abgeschlossen';
  }

  @override
  String room_mode_button(String mode) {
    return 'Raummodus $mode. Raummodus ändern';
  }

  @override
  String room_mode_details_title(String mode) {
    return 'Raummodus: $mode';
  }

  @override
  String room_mode_retry(String mode) {
    return '$mode erneut senden';
  }

  @override
  String get room_schedule_paused => 'Zeitplan pausiert · Uhr nicht gestellt';

  @override
  String room_schedule_failed(String mode, String time) {
    return '$mode um $time fehlgeschlagen';
  }

  @override
  String room_schedule_at(String mode, String time) {
    return '$mode um $time';
  }

  @override
  String get room_occupancy_unknown => 'Belegung unbekannt';

  @override
  String get room_occupancy_manual => 'Manuell · Automatik pausiert';

  @override
  String get room_occupancy_automation_on => 'Automatik an';

  @override
  String room_scene_run(String name) {
    return 'Szene $name ausführen';
  }

  @override
  String room_energy_open(String value) {
    return 'Energie, $value. Energie öffnen';
  }

  @override
  String room_card_idling_target(String temperature) {
    return 'Leerlauf, Ziel $temperature';
  }

  @override
  String get room_overview_error_title => 'Dieser Raum wurde nicht geladen';

  @override
  String get room_overview_error_message =>
      'Das Gateway hat mit einem Fehler geantwortet. Uhr und Wetter funktionieren weiter.';

  @override
  String get room_overview_try_again => 'Erneut versuchen';

  @override
  String get room_overview_empty_title => 'Hier gibt es nichts zu steuern';

  @override
  String get room_overview_empty_message =>
      'Licht, Klima, Beschattung und Medien erscheinen hier, sobald sie in diesem Raum sind.';

  @override
  String get room_overview_not_set_up_title =>
      'Dieser Raum ist noch nicht eingerichtet';

  @override
  String get room_overview_not_set_up_message =>
      'Füge diesem Raum in der Admin-App Geräte hinzu und gib ihnen eine Rolle, dann erscheinen sie hier.';

  @override
  String sky_room_readings(String readings) {
    return 'Im Raum: $readings';
  }

  @override
  String get lights_scenes_label => 'Lichtszenen';

  @override
  String get lights_roles_title => 'Lichtrollen';

  @override
  String lights_role_turn_on(String role) {
    return '$role einschalten';
  }

  @override
  String lights_role_turn_off(String role) {
    return '$role ausschalten';
  }

  @override
  String lights_scene_run(String scene) {
    return 'Szene $scene starten';
  }

  @override
  String get lights_property_title => 'Lichteigenschaft';

  @override
  String lights_property_choose(String property) {
    return '$property. Auswählen, was eingestellt wird';
  }

  @override
  String get climate_aux_only_title =>
      'In diesem Raum gibt es weder Heizung noch Kühlung';

  @override
  String get climate_aux_only_message =>
      'Die Luftgeräte hier arbeiten eigenständig.';

  @override
  String climate_aux_on_count(int on, int total) {
    return '$on von $total an';
  }

  @override
  String climate_aux_power(String name) {
    return '$name ein/aus';
  }

  @override
  String climate_target_lower(String step) {
    return 'Ziel um $step senken';
  }

  @override
  String climate_target_raise(String step) {
    return 'Ziel um $step erhöhen';
  }

  @override
  String get shading_roles_title => 'Rollen der Beschattung';

  @override
  String shading_role_open(String role) {
    return '$role öffnen';
  }

  @override
  String shading_role_close(String role) {
    return '$role schließen';
  }

  @override
  String get shading_group_label => 'Beschattungsgruppe';

  @override
  String get shading_group_positions_differ => 'Positionen unterschiedlich';

  @override
  String lights_role_lights(String role) {
    return '$role-Leuchten anzeigen';
  }

  @override
  String domain_offline_count(int count) {
    return '$count offline';
  }

  @override
  String get deck_mode_status_matches => 'Entspricht dem Raum';

  @override
  String get deck_mode_status_last_applied => 'Zuletzt angewendet';

  @override
  String climate_open_device(String device) {
    return '$device öffnen';
  }

  @override
  String overlay_more_rows(int count) {
    return '+$count weitere';
  }

  @override
  String get overlay_try_again => 'Erneut versuchen';

  @override
  String get overlay_trying => 'Versuche…';

  @override
  String get overlay_close => 'Schließen';

  @override
  String get overlay_continue => 'Weiter';

  @override
  String get connection_banner_lost => 'Verbindung verloren. Verbinde neu';

  @override
  String get connection_reconnecting_title =>
      'Verbindung zum Gateway wird wiederhergestellt';

  @override
  String get connection_still_trying_title => 'Neuverbindung läuft weiter';

  @override
  String get connection_paused_message =>
      'Die Steuerung ist pausiert. Werte auf dem Bildschirm sind eventuell veraltet.';

  @override
  String get connection_offline_title => 'Gateway nicht erreichbar';

  @override
  String connection_offline_message(String time) {
    return 'Seit über einer Minute keine Verbindung. Zuletzt verbunden um $time. Das Panel versucht es im Hintergrund weiter.';
  }

  @override
  String get connection_offline_message_unknown =>
      'Seit über einer Minute keine Verbindung. Das Panel versucht es im Hintergrund weiter.';

  @override
  String get connection_gateway_setup => 'Gateway-Einrichtung';

  @override
  String get connection_auth_title =>
      'Das Gateway akzeptiert dieses Panel nicht mehr';

  @override
  String get connection_auth_message =>
      'Sein Zugang wurde entfernt oder das Gateway zurückgesetzt. Richten Sie das Panel neu ein, um es wieder zu verbinden.';

  @override
  String get connection_auth_setup => 'Gateway einrichten';

  @override
  String get connection_network_title => 'Keine Verbindung zum Gateway möglich';

  @override
  String get connection_network_message =>
      'Die Verbindung zum Gateway ist fehlgeschlagen. Prüfen Sie das Netzwerk des Panels und ob das Gateway eingeschaltet ist.';

  @override
  String get connection_server_title => 'Das Gateway ist nicht verfügbar';

  @override
  String get connection_server_message =>
      'Der Gateway-Dienst kann das Panel gerade nicht bedienen. Vielleicht startet er neu oder wird gewartet.';

  @override
  String get system_restart_running_title => 'Panel wird neu gestartet';

  @override
  String get system_gateway_restart_running_title =>
      'Gateway wird neu gestartet';

  @override
  String get system_restart_running_message =>
      'Das dauert etwa eine Minute. Der Rest des Hauses funktioniert weiter.';

  @override
  String get system_all_in_one_restart_running_message =>
      'Das dauert etwa eine Minute. Das Panel ist auch das Gateway, daher lässt sich das Haus erst wieder steuern, wenn es zurück ist.';

  @override
  String get system_gateway_restart_running_message =>
      'Bis das Gateway zurück ist, kann das Panel das Haus nicht steuern. Es verbindet sich von selbst wieder.';

  @override
  String get system_power_off_running_title => 'Wird ausgeschaltet';

  @override
  String get system_gateway_power_off_running_title =>
      'Gateway wird ausgeschaltet';

  @override
  String get system_power_off_running_message =>
      'Der Bildschirm wird in wenigen Sekunden dunkel. Der Rest des Hauses funktioniert weiter.';

  @override
  String get system_all_in_one_power_off_running_message =>
      'Der Bildschirm wird in wenigen Sekunden dunkel. Das Panel ist auch das Gateway, daher lässt sich das Haus erst wieder steuern, wenn es wieder eingeschaltet ist.';

  @override
  String get system_gateway_power_off_running_message =>
      'Das Panel kann das Haus nicht steuern, bis das Gateway wieder eingeschaltet ist.';

  @override
  String get system_reset_running_title => 'Panel wird zurückgesetzt';

  @override
  String get system_gateway_reset_running_title => 'Gateway wird zurückgesetzt';

  @override
  String get system_reset_running_message =>
      'Die Einstellungen dieses Panels werden gelöscht. Lassen Sie es eingeschaltet. Das dauert etwa zwei Minuten.';

  @override
  String get system_all_in_one_reset_running_message =>
      'Die Einstellungen dieses Panels und des Gateways, das es betreibt, werden gelöscht. Lassen Sie es eingeschaltet. Das dauert etwa zwei Minuten.';

  @override
  String get system_gateway_reset_running_message =>
      'Die Einstellungen des Gateways werden gelöscht. Lassen Sie es eingeschaltet.';

  @override
  String get system_reset_done_title => 'Panel zurückgesetzt';

  @override
  String get system_gateway_reset_done_title => 'Gateway zurückgesetzt';

  @override
  String get system_reset_done_message =>
      'Es fragt erneut nach seinem Gateway und Raum.';

  @override
  String get system_all_in_one_reset_done_message =>
      'Das Panel und das Gateway, das es betreibt, haben wieder ihre Werkseinstellungen. Richten Sie beide erneut ein, um das Haus zu steuern.';

  @override
  String get system_gateway_reset_done_message =>
      'Das Gateway hat wieder seine Werkseinstellungen. Verbinden Sie dieses Panel erneut, sobald es eingerichtet ist.';

  @override
  String get system_restart_failed_title =>
      'Der Neustart des Panels ist fehlgeschlagen';

  @override
  String get system_gateway_restart_failed_title =>
      'Der Neustart des Gateways ist fehlgeschlagen';

  @override
  String get system_power_off_failed_title =>
      'Das Ausschalten des Panels ist fehlgeschlagen';

  @override
  String get system_gateway_power_off_failed_title =>
      'Das Ausschalten des Gateways ist fehlgeschlagen';

  @override
  String get system_action_failed_message =>
      'Der Vorgang wurde mit einem Fehler beendet, bevor er fertig war.';

  @override
  String get system_reset_failed_title =>
      'Das Zurücksetzen des Panels wurde nicht abgeschlossen';

  @override
  String get system_gateway_reset_failed_title =>
      'Das Zurücksetzen des Gateways wurde nicht abgeschlossen';

  @override
  String get system_reset_failed_message =>
      'Einige Einstellungen sind möglicherweise schon gelöscht. Prüfen Sie sie, bevor Sie fortfahren.';

  @override
  String get system_gateway_reset_failed_message =>
      'Einige Einstellungen des Gateways sind möglicherweise schon gelöscht. Prüfen Sie sie, bevor Sie fortfahren.';

  @override
  String get suggestion_dismiss => 'Verwerfen';

  @override
  String get suggestion_apply_failed => 'Konnte nicht angewendet werden';

  @override
  String get suggestion_try_again => 'Erneut versuchen';

  @override
  String get security_ring_alarm => 'Alarm';

  @override
  String get security_ring_entry_delay => 'Eingangsverzögerung';

  @override
  String get security_ring_silenced => 'Alarm stummgeschaltet';

  @override
  String get security_ring_armed_home => 'Scharf, zu Hause';

  @override
  String get security_ring_armed_away => 'Scharf, abwesend';

  @override
  String get security_ring_armed_night => 'Scharf, Nacht';

  @override
  String get security_ring_disarmed => 'Unscharf';

  @override
  String get security_ring_no_data => 'Keine Daten';

  @override
  String security_ring_points_open(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Zugänge sind offen',
      one: '1 Zugang ist offen',
    );
    return '$_temp0';
  }

  @override
  String security_ring_points_closed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Alle $count Zugänge geschlossen',
      one: 'Der Zugang ist geschlossen',
    );
    return '$_temp0';
  }

  @override
  String security_tab_alerts_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Warnungen, $count neu',
      one: 'Warnungen, 1 neu',
    );
    return '$_temp0';
  }

  @override
  String get security_point_open => 'Offen';

  @override
  String get security_point_closed => 'Geschlossen';

  @override
  String get security_point_locked => 'Verriegelt';

  @override
  String get security_point_unlocked => 'Entriegelt';

  @override
  String get security_point_offline => 'Offline';

  @override
  String get security_point_no_data => 'Keine Daten';

  @override
  String get security_points_empty_title => 'Keine Türen oder Fenster';

  @override
  String get security_points_empty_message =>
      'Zugänge erscheinen, wenn dieser Bereich Tür- oder Fenstersensoren hat.';

  @override
  String get security_alerts_empty_title => 'Keine Warnungen';

  @override
  String get security_alerts_empty_message =>
      'Nichts braucht Ihre Aufmerksamkeit.';

  @override
  String get security_events_empty_title => 'Noch nichts passiert';

  @override
  String get security_events_empty_message =>
      'Hier erscheinen Scharfschaltungen, Alarme und Warnungen.';

  @override
  String get security_list_failed_title => 'Diese Liste wurde nicht geladen';

  @override
  String get security_acknowledge => 'Bestätigen';

  @override
  String get security_acknowledge_all => 'Alle bestätigen';

  @override
  String get security_acknowledged => 'Bestätigt';

  @override
  String security_acknowledge_alert(String alert) {
    return '$alert bestätigen';
  }

  @override
  String get security_events_refresh => 'Ereignisse aktualisieren';

  @override
  String get security_back_to_alarm => 'Zurück zum Alarmstatus';

  @override
  String entry_locks_count(int locked, int total) {
    return '$locked von $total verriegelt';
  }

  @override
  String get entry_house_modes_not_set =>
      'Hausmodi: in der Verwaltung einrichten';

  @override
  String get thermostat_details => 'Details';

  @override
  String get thermostat_details_show => 'Details anzeigen';

  @override
  String get thermostat_details_hide => 'Details ausblenden';

  @override
  String get thermostat_details_now => 'Jetzt';

  @override
  String get thermostat_details_last_command => 'Letzter Befehl';

  @override
  String get thermostat_details_installers => 'Für Installateure';

  @override
  String get thermostat_details_doing => 'Tätigkeit';

  @override
  String get thermostat_details_target => 'Ziel';

  @override
  String get thermostat_details_mode => 'Modus';

  @override
  String get thermostat_details_room => 'Raumtemperatur';

  @override
  String get thermostat_details_reported_mode => 'Modus am Thermostat';

  @override
  String get thermostat_details_reported_heating => 'Heizziel am Thermostat';

  @override
  String get thermostat_details_reported_cooling => 'Kühlziel am Thermostat';

  @override
  String get thermostat_details_last_report => 'Letzte Meldung';

  @override
  String get thermostat_details_request => 'Anfrage';

  @override
  String get thermostat_details_link => 'Verknüpfung';

  @override
  String get thermostat_details_integration => 'Integration';

  @override
  String get thermostat_details_regulation => 'Regelung';

  @override
  String get thermostat_details_reported => 'Gemeldet';

  @override
  String get thermostat_regulation_native =>
      'Durch das Thermostat selbst, in °C';

  @override
  String get thermostat_link_bound => 'Verknüpft';

  @override
  String get thermostat_link_releasing => 'Wird gelöst';

  @override
  String get thermostat_link_released => 'Gelöst';

  @override
  String get thermostat_request_answered => 'Beantwortet';

  @override
  String get thermostat_request_interrupted => 'Unterbrochen';

  @override
  String get thermostat_answer_accepted => 'Angenommen';

  @override
  String get thermostat_answer_unknown => 'Keine Antwort';

  @override
  String get thermostat_heating_target => 'Heizziel';

  @override
  String get thermostat_cooling_target => 'Kühlziel';

  @override
  String get thermostat_activity_idle => 'Inaktiv';

  @override
  String get thermostat_inside_range => 'Im Bereich · nichts zu tun';

  @override
  String thermostat_keeping_range(String low, String high) {
    return 'Hält $low–$high';
  }

  @override
  String get thermostat_sent_waiting => 'Gesendet · warte auf das Thermostat';

  @override
  String get thermostat_result_unknown => 'Ergebnis unbekannt';

  @override
  String get thermostat_note_stale =>
      'Keine Daten vom Thermostat. Die Bedienung ist pausiert.';

  @override
  String get thermostat_note_unknown =>
      'Das Thermostat hat nicht geantwortet. Die Änderung ist vielleicht nicht gesetzt.';

  @override
  String get thermostat_note_refused =>
      'Das Thermostat hat die Änderung abgelehnt.';

  @override
  String get thermostat_note_changed => 'Außerhalb des Panels geändert';

  @override
  String get thermostat_note_crossed =>
      'Das Heizziel muss unter dem Kühlziel liegen. Ändern Sie es, um einen Bereich festzulegen.';

  @override
  String get thermostat_note_start_range =>
      'Stellen Sie das Heiz- und das Kühlziel ein, um einen Bereich festzulegen.';

  @override
  String get thermostat_reason_offline => 'Der Thermostat ist offline';

  @override
  String get thermostat_reason_link =>
      'Die Verbindung zum Gerät ist nicht bereit';

  @override
  String get thermostat_reason_stale => 'Die letzte Meldung ist zu alt';

  @override
  String get thermostat_reason_no_data => 'Der Thermostat sendet keine Daten';

  @override
  String get thermostat_reason_busy => 'Ein früherer Befehl läuft noch';

  @override
  String get thermostat_note_unlinked =>
      'Dieses Thermostat ist nicht mit seinem Gerät verknüpft. Prüfen Sie es in der Verwaltung.';

  @override
  String get thermostat_check_again => 'Erneut prüfen';

  @override
  String get thermostat_turn_on => 'Einschalten';

  @override
  String thermostat_off_latch(String time) {
    return 'Hier um $time ausgeschaltet. Bleibt aus, bis es jemand einschaltet.';
  }

  @override
  String get thermostat_presets_label => 'Komfortvoreinstellung';

  @override
  String get thermostat_override_label => 'Übersteuerung';

  @override
  String thermostat_override_holding(String temperature, String time) {
    return 'Hält $temperature bis $time';
  }

  @override
  String thermostat_override_change(String label) {
    return '$label. Dauer ändern';
  }

  @override
  String thermostat_keep_for(String temperature) {
    return '$temperature halten für';
  }

  @override
  String thermostat_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Minuten',
      one: '1 Minute',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Stunden',
      one: '1 Stunde',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_until(String duration, String time) {
    return '$duration · bis $time';
  }

  @override
  String get thermostat_back => 'Zurück';

  @override
  String get thermostat_keep => 'Halten';

  @override
  String thermostat_rail_mode(String mode) {
    return 'Modus: $mode';
  }

  @override
  String thermostat_child_lock_state(String state) {
    return 'Kindersicherung: $state';
  }

  @override
  String get thermostat_off_latch_held =>
      'Ausgeschaltet. Bleibt aus, bis jemand es einschaltet.';

  @override
  String get thermostat_presets_paused => 'Voreinstellungen sind pausiert';

  @override
  String thermostat_members_on(String activity, int on, int total) {
    return '$activity · $on von $total an';
  }

  @override
  String thermostat_override_short(String temperature, String time) {
    return '$temperature bis $time';
  }

  @override
  String thermostat_override_uncertain(String temperature) {
    return 'Hält $temperature · Ende nicht bestätigt';
  }

  @override
  String thermostat_rail_presets(String preset) {
    return 'Komfortvoreinstellung: $preset';
  }

  @override
  String get thermostat_note_floor =>
      'Der Boden ist zu warm. Die Heizung bleibt aus.';

  @override
  String get thermostat_note_locked =>
      'Die Bedienung ist gesperrt. Entsperren Sie sie, um etwas zu ändern.';

  @override
  String thermostat_paused_because(String reason) {
    return 'Pausiert · $reason';
  }

  @override
  String get thermostat_details_why => 'Warum';

  @override
  String get thermostat_details_controller => 'Regler';

  @override
  String get thermostat_details_floor => 'Bodentemperatur';

  @override
  String thermostat_details_member_floor(String name) {
    return '$name · Boden';
  }

  @override
  String thermostat_details_member_dew(String name) {
    return '$name · Taupunkt';
  }

  @override
  String get thermostat_details_sensor_room => 'Raumfühler';

  @override
  String get thermostat_details_sensor_floor => 'Bodenfühler';

  @override
  String get thermostat_details_sensor_contact => 'Fensterkontakt';

  @override
  String get thermostat_controller_ready => 'Bereit';

  @override
  String get thermostat_controller_paused => 'Pausiert';

  @override
  String get thermostat_controller_draft => 'Nicht eingerichtet';

  @override
  String get thermostat_controller_not_ready => 'Nicht bereit';

  @override
  String get thermostat_member_on => 'An';

  @override
  String get thermostat_member_off => 'Aus';

  @override
  String get thermostat_member_missing => 'Fehlt';

  @override
  String get thermostat_member_unchecked => 'nicht geprüft';

  @override
  String get thermostat_guard_floor => 'Bodenschutz';

  @override
  String get thermostat_guard_dew => 'Taupunktschutz';

  @override
  String thermostat_sensor_fresh(int seconds) {
    return 'Aktuell, vor $seconds s';
  }

  @override
  String get thermostat_sensor_fresh_now => 'Aktuell';

  @override
  String get thermostat_sensor_stale => 'Zu alt';

  @override
  String get thermostat_sensor_missing => 'Fehlt';

  @override
  String get thermostat_sensor_unusable => 'Nicht verwendbar';

  @override
  String get thermostat_why_off => 'Ausgeschaltet';

  @override
  String get thermostat_why_window => 'Ein Fenster ist offen';

  @override
  String get thermostat_why_dew => 'Taupunktschutz';

  @override
  String get thermostat_why_floor => 'Boden zu warm';

  @override
  String get thermostat_why_sensor => 'Ein Fühler sendet keine Daten';

  @override
  String get thermostat_why_starting => 'Wartet auf den Systemstart';

  @override
  String get thermostat_why_setup => 'Muss im Admin eingerichtet werden';

  @override
  String climate_comfort_badge(String preset) {
    return 'Komfortvoreinstellung: $preset. Ändern';
  }

  @override
  String get thermostat_details_relay => 'Relais';

  @override
  String get thermostat_override_end => 'Übersteuerung beenden';

  @override
  String get thermostat_guard_sensor => 'keine Fühlerdaten';

  @override
  String get thermostat_guard_setup => 'muss eingerichtet werden';

  @override
  String get energy_whole_home => 'Energie im ganzen Haus';

  @override
  String get energy_used_today => 'Heute verbraucht';

  @override
  String get energy_used_week => 'Diese Woche verbraucht';

  @override
  String get energy_used_month => 'Diesen Monat verbraucht';

  @override
  String energy_state_used(String value) {
    return '$value verbraucht';
  }

  @override
  String energy_net_exported(String value) {
    return '$value eingespeist';
  }

  @override
  String energy_net_imported(String value) {
    return '$value bezogen';
  }

  @override
  String get energy_loading_today => 'Heute wird geladen';

  @override
  String get energy_loading_week => 'Diese Woche wird geladen';

  @override
  String get energy_loading_month => 'Dieser Monat wird geladen';

  @override
  String get energy_no_data_today => 'Keine Daten für heute';

  @override
  String get energy_no_data_week => 'Keine Daten für diese Woche';

  @override
  String get energy_no_data_month => 'Keine Daten für diesen Monat';

  @override
  String get energy_state_failed => 'Konnte nicht geladen werden';

  @override
  String get energy_load_failed_title => 'Energie wurde nicht geladen';

  @override
  String get energy_produced => 'Erzeugt';

  @override
  String get energy_legend_used => 'Verbraucht';

  @override
  String get energy_comparison_same_short => 'Gleich';

  @override
  String get energy_no_data_title => 'Noch keine Energiedaten';

  @override
  String get energy_no_data_message =>
      'Für diesen Zeitraum wurde nichts aufgezeichnet.';

  @override
  String energy_range_change(String range) {
    return 'Zeitraum: $range. Ändern';
  }

  @override
  String get energy_load_failed_message =>
      'Prüfen Sie die Verbindung und versuchen Sie es erneut.';

  @override
  String energy_net_surplus(String value) {
    return '$value Überschuss';
  }

  @override
  String energy_net_deficit(String value) {
    return '$value Defizit';
  }

  @override
  String get energy_legend_imported => 'Bezogen';

  @override
  String get energy_legend_exported => 'Eingespeist';

  @override
  String sensors_state_all_reporting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Sensoren',
      one: '1 Sensor',
    );
    return '$_temp0 · alle melden sich';
  }

  @override
  String sensors_state_not_reporting(int count, int silent) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Sensoren',
      one: '1 Sensor',
    );
    return '$_temp0 · $silent ohne Meldung';
  }

  @override
  String sensors_state_alerts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Warnungen',
      one: '1 Warnung',
    );
    return '$_temp0';
  }

  @override
  String get sensors_filter_title => 'Anzeigen';

  @override
  String sensors_filter_change(String category) {
    return 'Nach Kategorie filtern: $category';
  }

  @override
  String get sensors_filter_air_quality => 'Luftqualität';

  @override
  String get sensors_filter_presence => 'Anwesenheit';

  @override
  String get sensors_load_failed_title => 'Sensoren wurden nicht geladen';

  @override
  String get media_check_again => 'Erneut prüfen';

  @override
  String get media_load_failed_title => 'Medien wurden nicht geladen';

  @override
  String get media_state_reconnecting => 'Verbindung wird hergestellt';

  @override
  String get media_state_unavailable => 'Nicht verfügbar';

  @override
  String media_names_and(String names, String last) {
    return '$names und $last';
  }

  @override
  String media_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte haben nicht geantwortet',
      one: '1 Gerät hat nicht geantwortet',
    );
    return '$_temp0';
  }

  @override
  String media_offline_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte offline',
      one: '1 Gerät offline',
    );
    return '$_temp0';
  }

  @override
  String get media_turn_off_failed => 'Medien wurden nicht ausgeschaltet';

  @override
  String get media_turn_everything_off => 'Alles ausschalten';

  @override
  String get media_room_devices => 'Medien in diesem Raum';

  @override
  String media_room_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte',
      one: '1 Gerät',
    );
    return '$_temp0';
  }

  @override
  String get media_activity_title => 'Aktivität';

  @override
  String media_activity_change(String activity) {
    return 'Aktivität: $activity. Ändern';
  }

  @override
  String get media_playing_on => 'Wiedergabe auf';

  @override
  String media_source_named(String source) {
    return 'Quelle $source';
  }

  @override
  String get media_step_done => 'Fertig';

  @override
  String get media_step_working => 'Läuft';

  @override
  String get media_step_waiting => 'Wartet';

  @override
  String get media_step_no_answer => 'Keine Antwort';

  @override
  String get media_step_skipped => 'Übersprungen';

  @override
  String media_step_power_on(String device) {
    return '$device einschalten';
  }

  @override
  String media_step_input(String input) {
    return 'Eingang auf $input stellen';
  }

  @override
  String media_step_volume(String volume) {
    return 'Lautstärke auf $volume % stellen';
  }

  @override
  String get media_details => 'Details';

  @override
  String get media_role_display => 'Bild';

  @override
  String get media_role_audio => 'Ton';

  @override
  String get media_role_source => 'Quelle';

  @override
  String get media_progress => 'Wiedergabeposition';

  @override
  String media_progress_value(String position, String duration) {
    return '$position von $duration';
  }

  @override
  String get media_stop => 'Stopp';

  @override
  String media_remote_for(String device) {
    return 'Fernbedienung für $device';
  }

  @override
  String media_activity_not_started(String activityName) {
    return '$activityName wurde nicht gestartet';
  }

  @override
  String media_activity_unconfirmed(String activityName) {
    return '$activityName: Start nicht bestätigt';
  }

  @override
  String get media_turn_off_unconfirmed => 'Ausschalten nicht bestätigt';

  @override
  String get media_gateway_error => 'Das Gateway konnte nicht fertigstellen';

  @override
  String get sensor_detail_reporting => 'Meldet';

  @override
  String sensor_detail_last_update(String time) {
    return 'Letzter Wert $time';
  }

  @override
  String sensor_detail_up_hour(String change) {
    return '$change mehr in der letzten Stunde';
  }

  @override
  String sensor_detail_down_hour(String change) {
    return '$change weniger in der letzten Stunde';
  }

  @override
  String get sensor_detail_steady_hour => 'Letzte Stunde unverändert';

  @override
  String sensor_detail_since(String time) {
    return 'Seit $time';
  }

  @override
  String get sensor_range_hour => 'Letzte Stunde';

  @override
  String get sensor_range_day => 'Letzte 24 Stunden';

  @override
  String get sensor_range_week => 'Letzte 7 Tage';

  @override
  String get sensor_range_month => 'Letzte 30 Tage';

  @override
  String get sensor_events_all => 'Alle Ereignisse';

  @override
  String get sensor_event_first => 'Erster bekannter Messwert';

  @override
  String get sensor_history_unchanged => 'Keine Änderungen in diesem Zeitraum';

  @override
  String get sensor_history_empty => 'Kein Verlauf für diesen Zeitraum';

  @override
  String get sensor_history_failed => 'Verlauf wurde nicht geladen';

  @override
  String get device_state_running => 'Läuft';

  @override
  String get device_state_idle => 'Inaktiv';

  @override
  String get device_state_power_now => 'Aktuelle Leistung';

  @override
  String device_state_channels_count(int on, int total) {
    return '$on von $total';
  }

  @override
  String get device_state_channels_on => 'Kanäle an';

  @override
  String device_state_channels_line(int on, int total) {
    return '$on von $total an';
  }

  @override
  String device_state_now(String value) {
    return 'Jetzt $value';
  }

  @override
  String get device_state_fault => 'Störung';

  @override
  String get device_state_none => 'Keine';

  @override
  String get device_state_tamper => 'Sabotage';

  @override
  String get device_state_tampered => 'Manipuliert';

  @override
  String get device_state_siren => 'Sirene';

  @override
  String get device_state_microphone => 'Mikrofon';

  @override
  String get device_state_last_event => 'Letztes Ereignis';

  @override
  String get device_state_last_ring => 'Letztes Klingeln';

  @override
  String get device_state_properties => 'Eigenschaften';

  @override
  String get device_state_manufacturer => 'Hersteller';

  @override
  String get device_state_model => 'Modell';

  @override
  String get device_state_serial => 'Seriennummer';

  @override
  String get device_state_firmware => 'Firmware';

  @override
  String get device_state_hardware => 'Hardware';

  @override
  String get device_state_signal => 'Signal';

  @override
  String get device_state_connection => 'Verbindung';

  @override
  String get device_state_connection_wired => 'Kabel';

  @override
  String get device_state_mode_auto => 'Automatisch';

  @override
  String get device_state_mode_spot => 'Punktuell';

  @override
  String get device_state_mode_manual => 'Manuell';

  @override
  String get device_state_mode_scheduled => 'Nach Zeitplan';

  @override
  String get input_event_pressed => 'Gedrückt';

  @override
  String get input_event_long => 'Lang gedrückt';

  @override
  String get input_event_double => 'Doppelt gedrückt';

  @override
  String get input_event_triple => 'Dreifach gedrückt';

  @override
  String get input_event_down => 'Gehalten';

  @override
  String get input_event_up => 'Losgelassen';

  @override
  String get input_list => 'Eingänge';

  @override
  String input_read_only(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Eingänge',
      one: '1 Eingang',
    );
    return 'Nur lesen · $_temp0';
  }

  @override
  String get valve_open_action => 'Ventil öffnen';

  @override
  String get valve_close_action => 'Ventil schließen';

  @override
  String valve_open_confirm_title(String name) {
    return '$name öffnen?';
  }

  @override
  String get valve_open_confirm_message =>
      'Das Wasser fließt, sobald das Ventil öffnet.';

  @override
  String get sprinkler_run => 'Starten';

  @override
  String sprinkler_run_minutes(int minutes) {
    return '$minutes min laufen';
  }

  @override
  String sprinkler_run_confirm_title(String name) {
    return '$name starten?';
  }

  @override
  String get sprinkler_run_confirm_message => 'Er läuft, bis Sie ihn stoppen.';

  @override
  String sprinkler_remaining(int minutes) {
    return 'noch $minutes min';
  }

  @override
  String get vacuum_start => 'Starten';

  @override
  String get vacuum_cleaning => 'Reinigt';

  @override
  String get vacuum_vacuuming => 'Saugt';

  @override
  String get vacuum_mopping => 'Wischt';

  @override
  String get vacuum_docking => 'Fährt zur Station';

  @override
  String input_number(int number) {
    return 'Eingang $number';
  }

  @override
  String device_state_channel_number(int number) {
    return 'Kanal $number';
  }

  @override
  String get camera_state_available => 'Verfügbar';

  @override
  String get camera_state_in_use => 'In Benutzung';

  @override
  String get camera_state_unavailable => 'Nicht verfügbar';

  @override
  String get camera_state_starting => 'Startet';

  @override
  String get camera_no_image => 'Kein Bild';

  @override
  String get camera_under_a_minute_ago => 'vor weniger als 1 Min';

  @override
  String get camera_detection_person => 'Person';

  @override
  String get camera_detection_vehicle => 'Fahrzeug';

  @override
  String get camera_detection_animal => 'Tier';

  @override
  String get camera_detection_package => 'Paket';

  @override
  String get camera_detection_license_plate => 'Kennzeichen';

  @override
  String get camera_detection_face => 'Gesicht';

  @override
  String get camera_detection_object => 'Objekt';

  @override
  String get camera_full_screen => 'Vollbild';

  @override
  String doorbell_ringing(String time) {
    return 'Es klingelt · $time';
  }

  @override
  String get doorbell_details => 'Details';

  @override
  String get doorbell_dismiss => 'Schließen';

  @override
  String get sensor_label_flow => 'Durchfluss';

  @override
  String get sensor_label_air_quality => 'Luftqualität';

  @override
  String input_age_minutes(int count) {
    return '$count Min.';
  }

  @override
  String input_age_hours(int count) {
    return '$count Std.';
  }

  @override
  String input_age_days(int count) {
    return '$count T.';
  }

  @override
  String get group_refresh => 'Aktualisieren';

  @override
  String get group_members => 'Mitglieder';

  @override
  String get group_options => 'Optionen';

  @override
  String group_count(int count) {
    return 'Gruppe mit $count';
  }

  @override
  String group_line_on(int count) {
    return 'Gruppe mit $count · an';
  }

  @override
  String group_line_off(int count) {
    return 'Gruppe mit $count · aus';
  }

  @override
  String group_line_some_on(int count, int total) {
    return 'Gruppe · $count von $total an';
  }

  @override
  String group_line_reporting(int count, int total) {
    return 'Gruppe · $count von $total melden sich';
  }

  @override
  String group_value_for_all(String value) {
    return '$value für alle';
  }

  @override
  String get group_average => 'Durchschnitt der eingeschalteten Lampen';

  @override
  String get group_turn_on => 'Einschalten';

  @override
  String get group_turn_off => 'Ausschalten';

  @override
  String group_lights_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Lampen haben nicht geantwortet',
      one: '1 Lampe hat nicht geantwortet',
    );
    return '$_temp0';
  }

  @override
  String group_devices_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Geräte haben nicht geantwortet',
      one: '1 Gerät hat nicht geantwortet',
    );
    return '$_temp0';
  }

  @override
  String group_not_completed(int count, int total) {
    return '$count von $total nicht abgeschlossen';
  }

  @override
  String get group_moving => 'In Bewegung';

  @override
  String get group_member_removed => 'Entferntes Gerät';

  @override
  String get group_member_unknown => 'Unbekanntes Gerät';

  @override
  String get group_reason_missing => 'Gerät gibt es nicht mehr';

  @override
  String get group_reason_power_unknown => 'Meldet nicht, ob es an ist';

  @override
  String get group_reason_no_report => 'Keine aktuelle Meldung';

  @override
  String get group_reason_incompatible => 'Passt nicht zur Gruppe';

  @override
  String get group_reason_not_calibrated => 'Nicht kalibriert';

  @override
  String get group_reason_repair => 'Im Admin reparieren';

  @override
  String get group_commands_some_off => 'Einige Befehle sind nicht verfügbar';

  @override
  String get group_commands_off => 'Befehle sind nicht verfügbar';

  @override
  String get group_changed_note =>
      'Die Gruppe wurde geändert. Aktualisieren, um den aktuellen Stand zu sehen.';

  @override
  String get group_load_failed => 'Die Gruppe konnte nicht geladen werden';

  @override
  String get group_yes => 'Ja';

  @override
  String get group_no => 'Nein';

  @override
  String get virtual_measurement_quality_label => 'Qualität';

  @override
  String get virtual_measurement_result => 'Ergebnis';

  @override
  String get virtual_measurement_rounded => 'Gerundet auf';

  @override
  String device_mode_named(String mode) {
    return 'Modus $mode';
  }

  @override
  String get device_target_humidity => 'Zielfeuchte';

  @override
  String get device_water_tank_empty => 'Leer';

  @override
  String get device_water_tank_full => 'Voll';

  @override
  String get device_water_tank_empty_warning => 'Wassertank leer';

  @override
  String get device_water_tank_full_warning => 'Wassertank voll';

  @override
  String get device_filter_warning => 'Filter wechseln';

  @override
  String get thermostat_fan_speed => 'Ventilatorstufe';

  @override
  String thermostat_fan_state(String speed) {
    return 'Ventilator: $speed';
  }

  @override
  String thermostat_rail_fan(String speed) {
    return 'Ventilatorstufe: $speed';
  }

  @override
  String get heating_unit_output => 'Leistung';

  @override
  String get lock_unlock_action => 'Entriegeln';

  @override
  String lock_unlock_confirm_title(String name) {
    return '$name entriegeln?';
  }

  @override
  String lock_unlock_named(String name) {
    return '$name entriegeln';
  }

  @override
  String master_rooms_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Räume',
      one: '1 Raum',
    );
    return '$_temp0';
  }

  @override
  String master_devices_online_of(int online, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: '$total Geräten',
      one: '1 Gerät',
    );
    return '$online von $_temp0 online';
  }

  @override
  String get master_devices_online => 'Geräte online';

  @override
  String master_room_online(int online, int total) {
    return '$online/$total online';
  }

  @override
  String get master_error_title => 'Das Zuhause wurde nicht geladen';

  @override
  String get master_error_message =>
      'Das Gateway hat mit einem Fehler geantwortet. Versuchen Sie es erneut oder wischen Sie zu Sicherheit.';

  @override
  String get master_no_rooms_title => 'Noch keine Räume';

  @override
  String get master_no_rooms_message =>
      'Fügen Sie Räume in der Admin-App hinzu, dann erscheinen sie hier.';

  @override
  String get dashboard_empty_title => 'Noch keine Kacheln auf dieser Seite';

  @override
  String get dashboard_empty_message =>
      'Fügen Sie sie dieser Seite in der Admin-App hinzu.';

  @override
  String get dashboard_cards_empty_title =>
      'Noch keine Karten auf dieser Seite';

  @override
  String get dashboard_cards_empty_message =>
      'Fügen Sie sie dieser Seite in der Admin-App hinzu.';

  @override
  String get dashboard_missing_title => 'Diese Seite gibt es nicht mehr';

  @override
  String get dashboard_missing_message =>
      'Sie wurde in der Admin-App entfernt. Wischen Sie zu einer anderen Seite.';

  @override
  String get tile_device_missing => 'Gerät nicht gefunden';

  @override
  String get tile_scene_missing => 'Szene nicht gefunden';

  @override
  String get tile_unsupported => 'Unbekannte Kachel';

  @override
  String get tile_check_admin => 'In der Admin-App prüfen';

  @override
  String get tile_scene_run => 'Starten';

  @override
  String get tile_scene_running => 'Startet…';

  @override
  String get tile_scene_active => 'Aktiv';

  @override
  String get tile_scene_off => 'Deaktiviert';

  @override
  String get tile_open_details => 'Details öffnen';

  @override
  String tile_weather_open(String condition, String temperature) {
    return 'Wetter, $condition, $temperature. Vorhersage öffnen';
  }

  @override
  String get tile_weather_no_data => 'Keine Wetterdaten';

  @override
  String tile_weather_range(String high, String low) {
    return 'Max. $high · min. $low';
  }

  @override
  String get tile_forecast_open => 'Vorhersage. Vorhersage öffnen';

  @override
  String get settings_close => 'Einstellungen schließen';

  @override
  String get settings_display_settings_theme_light => 'Hell';

  @override
  String get settings_display_settings_theme_dark => 'Dunkel';

  @override
  String settings_duration_seconds(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Sekunden',
      one: '1 Sekunde',
    );
    return '$_temp0';
  }

  @override
  String settings_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Minuten',
      one: '1 Minute',
    );
    return '$_temp0';
  }

  @override
  String get settings_voice_activation_no_microphone =>
      'Dieses Panel hat kein Mikrofon';

  @override
  String get settings_voice_activation_microphone_off =>
      'Das Mikrofon ist aus. Unter Audio einschalten';

  @override
  String get settings_voice_activation_status_unavailable => 'Nicht verfügbar';

  @override
  String get settings_voice_activation_status_paused => 'Pausiert';

  @override
  String get settings_weather_settings_no_locations_title => 'Keine Wetterorte';

  @override
  String get settings_weather_settings_no_locations_message =>
      'Fügen Sie in der Admin-App einen Ort hinzu, um ihn hier zu wählen.';

  @override
  String get settings_weather_settings_error_title =>
      'Wetterorte wurden nicht geladen';

  @override
  String get settings_weather_settings_error_message =>
      'Die Liste konnte nicht geladen werden. Versuchen Sie es erneut.';

  @override
  String get settings_about_version => 'Version';

  @override
  String settings_about_memory_value(String used, String total) {
    return '$used von $total MB';
  }

  @override
  String get settings_about_error_title => 'Paneldetails wurden nicht geladen';

  @override
  String get settings_about_error_message =>
      'Sie konnten nicht geladen werden. Das Panel selbst funktioniert weiter.';

  @override
  String get settings_maintenance_restart_button => 'Neu starten';

  @override
  String get settings_maintenance_factory_reset_button => 'Zurücksetzen';

  @override
  String get settings_maintenance_factory_reset_confirm => 'Panel zurücksetzen';

  @override
  String get weather_detail_title => 'Wetter';

  @override
  String get weather_detail_not_configured_message =>
      'Fügen Sie in der Admin-App einen Wetterort hinzu.';

  @override
  String get weather_detail_error_title => 'Wetter wurde nicht geladen';

  @override
  String get weather_detail_error_message =>
      'Es konnte nicht geladen werden. Versuchen Sie es erneut.';

  @override
  String get weather_detail_no_data_message =>
      'Es erscheint hier, sobald das Gateway es sendet.';

  @override
  String get weather_detail_feels_like => 'Gefühlt';

  @override
  String get weather_detail_wind => 'Wind';

  @override
  String get weather_detail_humidity => 'Luftfeuchte';

  @override
  String weather_detail_sunrise_at(String time) {
    return 'Sonnenaufgang $time';
  }

  @override
  String weather_detail_sunset_at(String time) {
    return 'Sonnenuntergang $time';
  }

  @override
  String get startup_loading_title => 'Wird gestartet';

  @override
  String get discovery_select_found =>
      'Diese wurden in Ihrem Netzwerk gefunden.';

  @override
  String get discovery_list_label => 'Gateways';

  @override
  String get room_selection_hint =>
      'Zonen und Panels für das ganze Zuhause werden in der Admin-App zugewiesen.';

  @override
  String get room_selection_list_label => 'Räume';

  @override
  String get room_selection_check_again => 'Erneut prüfen';

  @override
  String get room_selection_check_failed =>
      'Die Räume wurden nicht geladen. Versuchen Sie es erneut.';

  @override
  String get signage_default_title => 'Informationstafel';

  @override
  String get signage_announcements => 'Ankündigungen';

  @override
  String get signage_announcements_empty => 'Keine aktuellen Ankündigungen';

  @override
  String get signage_announcements_empty_hint =>
      'Neue Ankündigungen erscheinen hier.';

  @override
  String get signage_announcements_not_set_up =>
      'Ankündigungen sind nicht eingerichtet';
}
