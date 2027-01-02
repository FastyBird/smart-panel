// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Czech (`cs`).
class AppLocalizationsCs extends AppLocalizations {
  AppLocalizationsCs([String locale = 'cs']) : super(locale);

  @override
  String get value_not_available => 'N/A';

  @override
  String get value_not_set => 'Nenastaveno';

  @override
  String get value_loading => 'Načítání';

  @override
  String get information => 'Informace';

  @override
  String get warning => 'Varování';

  @override
  String get error => 'Chyba';

  @override
  String get action_failed => 'Akci se nepodařilo zpracovat';

  @override
  String get action_retry => 'Opakovat';

  @override
  String domain_data_load_failed(String domain) {
    return 'Nepodařilo se načíst $domain';
  }

  @override
  String get domain_data_load_failed_description =>
      'Nepodařilo se načíst data. Zkontrolujte připojení a zkuste to znovu.';

  @override
  String get domain_not_configured_subtitle => 'Nekonfigurováno';

  @override
  String get services_not_available => 'Služby nejsou k dispozici';

  @override
  String get button_ok => 'OK';

  @override
  String get button_cancel => 'Zrušit';

  @override
  String get button_close => 'Zavřít';

  @override
  String get button_confirm => 'Potvrdit';

  @override
  String get button_done => 'Hotovo';

  @override
  String get unit_system_default => 'Výchozí systému';

  @override
  String get unit_celsius => 'Celsia (°C)';

  @override
  String get unit_fahrenheit => 'Fahrenheit (°F)';

  @override
  String get unit_wind_speed_ms => 'Metry za sekundu (m/s)';

  @override
  String get unit_wind_speed_kmh => 'Kilometry za hodinu (km/h)';

  @override
  String get unit_wind_speed_mph => 'Míle za hodinu (mph)';

  @override
  String get unit_wind_speed_knots => 'Uzly (kn)';

  @override
  String get unit_pressure_hpa => 'Hektopascal (hPa)';

  @override
  String get unit_pressure_mbar => 'Milibar (mbar)';

  @override
  String get unit_pressure_inhg => 'Palce rtuti (inHg)';

  @override
  String get unit_pressure_mmhg => 'Milimetry rtuti (mmHg)';

  @override
  String get unit_precipitation_mm => 'Milimetry (mm)';

  @override
  String get unit_precipitation_inches => 'Palce (in)';

  @override
  String get unit_distance_km => 'Kilometry (km)';

  @override
  String get unit_distance_miles => 'Míle (mi)';

  @override
  String get unit_distance_meters => 'Metry (m)';

  @override
  String get unit_distance_feet => 'Stopy (ft)';

  @override
  String get time_format_12h => '12 hodinový';

  @override
  String get time_format_24h => '24 hodinový';

  @override
  String get day_monday => 'Pondělí';

  @override
  String get day_tuesday => 'Úterý';

  @override
  String get day_wednesday => 'Středa';

  @override
  String get day_thursday => 'Čtvrtek';

  @override
  String get day_friday => 'Pátek';

  @override
  String get day_saturday => 'Sobota';

  @override
  String get day_sunday => 'Neděle';

  @override
  String get day_monday_short => 'Po';

  @override
  String get day_tuesday_short => 'Út';

  @override
  String get day_wednesday_short => 'St';

  @override
  String get day_thursday_short => 'Čt';

  @override
  String get day_friday_short => 'Pá';

  @override
  String get day_saturday_short => 'So';

  @override
  String get day_sunday_short => 'Ne';

  @override
  String get message_error_device_not_found_title => 'Zařízení nenalezeno!';

  @override
  String get message_error_device_not_found_description =>
      'Požadované zařízení nebylo nalezeno v aplikaci.';

  @override
  String get device_status_offline => 'Offline';

  @override
  String get device_offline_message => 'Zařízení je offline';

  @override
  String get device_offline_title => 'Zařízení je offline';

  @override
  String get device_offline_description =>
      'Nelze komunikovat s tímto zařízením. Zkontrolujte, zda je zařízení zapnuté a připojené k síti.';

  @override
  String get device_offline_retry => 'Zkusit znovu';

  @override
  String device_offline_last_seen(String time) {
    return 'Naposledy viděno $time';
  }

  @override
  String device_offline_line(String time) {
    return 'Offline · naposledy viděno $time';
  }

  @override
  String get device_offline_paused =>
      'Ovládání je pozastaveno, dokud se zařízení nevrátí';

  @override
  String get device_offline_paused_short => 'Ovládání pozastaveno';

  @override
  String get device_channels => 'Kanály';

  @override
  String get device_detail_no_controls => 'Toto zařízení nemá žádné ovládání';

  @override
  String get lighting_group_command => 'Příkaz skupině';

  @override
  String get media_status_paused => 'Pozastaveno';

  @override
  String get media_status_stopped => 'Zastaveno';

  @override
  String get media_muted => 'Ztlumeno';

  @override
  String get media_brightness => 'Jas';

  @override
  String get control_decrease => 'Snížit';

  @override
  String get control_increase => 'Zvýšit';

  @override
  String mode_chip_label(String title, String mode) {
    return '$title: $mode';
  }

  @override
  String get mode_title_lights => 'Režim světel';

  @override
  String get mode_title_climate => 'Režim klimatu';

  @override
  String get mode_title_shading => 'Režim stínění';

  @override
  String get mode_title_energy => 'Rozsah energie';

  @override
  String dial_now(String value) {
    return 'Nyní $value';
  }

  @override
  String get dial_heat_setpoint => 'Teplota topení';

  @override
  String get dial_cool_setpoint => 'Teplota chlazení';

  @override
  String get dial_target_temperature => 'Cílová teplota';

  @override
  String get dial_target_value => 'Cílová hodnota';

  @override
  String get control_state_pending => 'Odesílání';

  @override
  String get control_state_unconfirmed => 'Nepotvrzeno';

  @override
  String devices_offline_skipped(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Přeskočeno $count offline zařízení',
      few: 'Přeskočena $count offline zařízení',
      one: 'Přeskočeno 1 offline zařízení',
    );
    return '$_temp0';
  }

  @override
  String get all_devices_offline => 'Všechna zařízení jsou offline';

  @override
  String get time_ago_just_now => 'právě teď';

  @override
  String time_ago_minutes(int count) {
    return 'před $count min';
  }

  @override
  String time_ago_hours(int count) {
    return 'před $count h';
  }

  @override
  String time_ago_days(int count) {
    return 'před $count d';
  }

  @override
  String time_ago_medium_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'před $count minutami',
      few: 'před $count minutami',
      one: 'před 1 minutou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'před $count hodinami',
      few: 'před $count hodinami',
      one: 'před 1 hodinou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'před $count dny',
      few: 'před $count dny',
      one: 'před 1 dnem',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'před $count minutami',
      few: 'před $count minutami',
      one: 'před 1 minutou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_hours_minutes(int hours, int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours hodinami',
      few: '$hours hodinami',
      one: '1 hodinou',
    );
    String _temp1 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: '$minutes minutami',
      few: '$minutes minutami',
      one: '1 minutou',
    );
    return 'před $_temp0 $_temp1';
  }

  @override
  String time_ago_full_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'před $count hodinami',
      few: 'před $count hodinami',
      one: 'před 1 hodinou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_days_hours(int days, int hours) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days dny',
      few: '$days dny',
      one: '1 dnem',
    );
    String _temp1 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours hodinami',
      few: '$hours hodinami',
      one: '1 hodinou',
    );
    return 'před $_temp0 $_temp1';
  }

  @override
  String time_ago_full_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'před $count dny',
      few: 'před $count dny',
      one: 'před 1 dnem',
    );
    return '$_temp0';
  }

  @override
  String get device_config_issue => 'Problém s konfigurací';

  @override
  String get device_details => 'Podrobnosti zařízení';

  @override
  String get electrical_energy_consumption_title => 'Spotřeba energie';

  @override
  String get electrical_energy_consumption_description =>
      'Celková spotřeba energie v průběhu času.';

  @override
  String get electrical_energy_average_power_title => 'Průměrný výkon';

  @override
  String get electrical_energy_average_power_description =>
      'Průměrný odběr výkonu za poslední interval hlášení.';

  @override
  String get electrical_generation_production_title => 'Výroba energie';

  @override
  String get electrical_generation_production_description =>
      'Celková energie vyrobená zdrojem výroby.';

  @override
  String get electrical_generation_power_title => 'Výkon výroby';

  @override
  String get electrical_generation_power_description =>
      'Aktuální výkon ze zdroje výroby.';

  @override
  String get electrical_power_current_title => 'Proud';

  @override
  String get electrical_power_current_description => 'Kolik elektřiny teče.';

  @override
  String get electrical_power_voltage_title => 'Napětí';

  @override
  String get electrical_power_voltage_description => 'Síla elektřiny.';

  @override
  String get electrical_power_power_title => 'Výkon';

  @override
  String get electrical_power_power_description =>
      'Kolik energie se právě spotřebovává.';

  @override
  String get electrical_power_frequency_title => 'Frekvence';

  @override
  String get electrical_power_frequency_description =>
      'Jak stabilní je elektřina.';

  @override
  String get electrical_power_over_current_title => 'Přetížení proudu';

  @override
  String get electrical_power_over_current_description =>
      'Varování: Příliš velký proud.';

  @override
  String get electrical_power_over_voltage_title => 'Přepětí';

  @override
  String get electrical_power_over_voltage_description =>
      'Varování: Elektřina je příliš silná.';

  @override
  String get electrical_power_over_power_title => 'Přetížení výkonu';

  @override
  String get electrical_power_over_power_description =>
      'Varování: Spotřeba energie je příliš vysoká.';

  @override
  String get light_state_on => 'Zapnuto';

  @override
  String get light_state_on_description => 'Světlo svítí';

  @override
  String get light_state_off => 'Vypnuto';

  @override
  String get light_state_failed => 'Selhalo';

  @override
  String get light_state_off_description => 'Světlo nesvítí';

  @override
  String get light_state_brightness_description => 'Aktuální jas.';

  @override
  String get light_state_mixed_description => 'Zařízení mají různé hodnoty.';

  @override
  String get light_state_syncing_description => 'Synchronizace zařízení...';

  @override
  String get light_state_not_synced_description =>
      'Zařízení nejsou synchronizována';

  @override
  String get light_role_main => 'Hlavní';

  @override
  String get light_role_task => 'Pracovní';

  @override
  String get light_role_ambient => 'Okolní';

  @override
  String get light_role_accent => 'Akcentové';

  @override
  String get light_role_night => 'Noční';

  @override
  String get light_role_other => 'Ostatní';

  @override
  String get light_role_hidden => 'Skryté';

  @override
  String get light_role_on_description => 'Světla svítí';

  @override
  String get light_role_off_description => 'Světla nesvítí';

  @override
  String get light_role_not_synced_description => 'Synchronizace selhala';

  @override
  String get light_role_syncing_description => 'Probíhá synchronizace';

  @override
  String get light_role_mixed_description => 'Světla mají různé hodnoty';

  @override
  String get light_state_out_of_sync => 'Nesynchronizováno';

  @override
  String get light_mode_off => 'Vypnuto';

  @override
  String get light_mode_on => 'Zapnuto';

  @override
  String get light_mode_brightness => 'Jas';

  @override
  String get light_mode_color => 'Barva';

  @override
  String get light_mode_temperature => 'Teplota';

  @override
  String get light_mode_saturation => 'Sytost';

  @override
  String get light_mode_white => 'Bílé';

  @override
  String get light_mode_swatches => 'Palety';

  @override
  String get lights_more_scenes => 'Více scén';

  @override
  String get thermostat_state_title => 'Stav termostatu';

  @override
  String get thermostat_state_configured_temperature_description =>
      'Nastavená teplota.';

  @override
  String get thermostat_state_current_temperature_description =>
      'Aktuální teplota místnosti.';

  @override
  String get thermostat_state_current_humidity_description =>
      'Aktuální vlhkost místnosti.';

  @override
  String get thermostat_child_lock_title => 'Dětský zámek';

  @override
  String get thermostat_openings_state_title => 'Okno je otevřené.';

  @override
  String get thermostat_openings_state_description => 'Termostat je vypnutý.';

  @override
  String get contact_sensor_window => 'Okno';

  @override
  String get contact_sensor_open => 'Otevřeno';

  @override
  String get contact_sensor_closed => 'Zavřeno';

  @override
  String get leak_sensor_detected => 'Detekován';

  @override
  String get leak_sensor_dry => 'Sucho';

  @override
  String get thermostat_lock_locked => 'Uzamčeno';

  @override
  String get thermostat_lock_unlocked => 'Odemčeno';

  @override
  String get thermostat_mode_label => 'Režim';

  @override
  String get thermostat_mode_off => 'Vypnuto';

  @override
  String get thermostat_mode_heat => 'Topení';

  @override
  String get thermostat_mode_cool => 'Chlazení';

  @override
  String get thermostat_mode_auto => 'Automaticky';

  @override
  String get thermostat_mode_manual => 'Ruční';

  @override
  String get thermostat_min => 'min';

  @override
  String get thermostat_max => 'max';

  @override
  String get thermostat_target_label => 'Cíl';

  @override
  String get thermostat_state_off => 'Vypnuto';

  @override
  String get thermostat_state_heating => 'Topení';

  @override
  String thermostat_state_heating_to(String temperature) {
    return 'Topení na $temperature';
  }

  @override
  String get thermostat_state_cooling => 'Chlazení';

  @override
  String thermostat_state_cooling_to(String temperature) {
    return 'Chlazení na $temperature';
  }

  @override
  String get thermostat_state_idling => 'V klidu';

  @override
  String thermostat_state_idle_at(String temperature) {
    return 'V klidu na $temperature';
  }

  @override
  String get thermostat_with_invalid_configuration =>
      'Zařízení termostatu je nesprávně nakonfigurováno.';

  @override
  String get on_state_on => 'Zapnuto';

  @override
  String get on_state_off => 'Vypnuto';

  @override
  String get power_hint_tap_to_turn_on => 'Klepnutím zapnete';

  @override
  String get power_hint_tap_to_turn_off => 'Klepnutím vypnete';

  @override
  String get settings_general_settings_title => 'Nastavení';

  @override
  String get settings_general_settings_button_display_settings => 'Displej';

  @override
  String get settings_general_settings_button_language_settings => 'Jazyk';

  @override
  String get settings_general_settings_button_audio_settings => 'Zvuk';

  @override
  String get settings_general_settings_button_weather_settings => 'Počasí';

  @override
  String get settings_general_settings_button_about => 'O aplikaci';

  @override
  String get settings_general_settings_button_maintenance => 'Údržba';

  @override
  String get settings_general_settings_button_voice_activation =>
      'Hlasová aktivace';

  @override
  String get settings_voice_activation_settings_title => 'Hlasová aktivace';

  @override
  String get settings_voice_activation_enable_label => 'Aktivační fráze';

  @override
  String get settings_voice_activation_enable_description =>
      'Odešle řeč po této frázi';

  @override
  String get settings_voice_activation_manual => 'Použijte mikrofon v Buddy';

  @override
  String get settings_voice_activation_model_failed =>
      'Chyba modelu. Použijte mikrofon v Buddy';

  @override
  String get settings_voice_activation_input_failed =>
      'Ověřte přístup k mikrofonu';

  @override
  String get settings_voice_activation_status_label => 'Stav';

  @override
  String get settings_voice_activation_status_stopped => 'Zastaveno';

  @override
  String get settings_voice_activation_status_listening => 'Poslouchá';

  @override
  String get settings_voice_activation_status_recording => 'Nahrává';

  @override
  String get settings_voice_activation_status_processing => 'Zpracovává';

  @override
  String get settings_weather_settings_title => 'Počasí';

  @override
  String get settings_maintenance_title => 'Údržba';

  @override
  String get settings_maintenance_restart_title => 'Restartovat panel';

  @override
  String get settings_maintenance_restart_description =>
      'Restartuje se i brána na něm';

  @override
  String get settings_maintenance_restart_confirm_title =>
      'Restartovat tento panel?';

  @override
  String get settings_maintenance_restart_confirm_description =>
      'Restartuje se i brána na něm, takže dům asi minutu nepůjde ovládat.';

  @override
  String get settings_maintenance_power_off_title => 'Vypnout';

  @override
  String get settings_maintenance_power_off_description =>
      'Zastaví se i brána. Znovu se zapne až po odpojení a opětovném připojení napájení';

  @override
  String get settings_maintenance_power_off_confirm_title =>
      'Vypnout tento panel?';

  @override
  String get settings_maintenance_power_off_confirm_description =>
      'Zastaví se i brána na něm, takže dům nepůjde ovládat, dokud se znovu nezapne. Zapne se až po odpojení a opětovném připojení napájení.';

  @override
  String get settings_maintenance_factory_reset_title => 'Tovární nastavení';

  @override
  String get settings_maintenance_factory_reset_description =>
      'Vymaže panel i jeho bránu';

  @override
  String get settings_maintenance_factory_reset_confirm_title =>
      'Obnovit tento panel?';

  @override
  String get settings_maintenance_factory_reset_confirm_description =>
      'Vymaže všechna data na tomto panelu i na jeho bráně. Nelze to vrátit.';

  @override
  String get android_home_title => 'Plocha Androidu';

  @override
  String get android_home_choose => 'Vybrat';

  @override
  String get android_home_offer =>
      'Nabídnout Smart Panel jako plochu? Vyberte ho v Androidu. Pro návrat zde vyberte původní aplikaci.';

  @override
  String get android_home_locked => 'Plocha Androidu po odemčení';

  @override
  String get android_home_unavailable => 'Nastavení plochy není dostupné';

  @override
  String get startup_retry_message =>
      'Panel se dál pokouší připojit. Zkontrolujte síť a bránu.';

  @override
  String get startup_gateway_changed =>
      'Adresa původní brány chybí nebo se změnila. Spárujte panel znovu.';

  @override
  String get startup_forget_failed =>
      'Párování se nepodařilo smazat. Zkuste nastavení znovu.';

  @override
  String get startup_registration_closed =>
      'V administraci zapněte „Povolit připojení“ a zkuste to znovu.';

  @override
  String get startup_registration_conflict =>
      'Panel už je zaregistrovaný. Požádejte správce o kontrolu registrace.';

  @override
  String get startup_forget_gateway =>
      'Zapomenout bránu a znovu spárovat panel? Obnoví se i výchozí jazyk, motiv, barva zvýraznění a nastavení vypínání displeje.';

  @override
  String get settings_maintenance_system_heading => 'Systém';

  @override
  String get settings_maintenance_danger_heading => 'Nebezpečné';

  @override
  String get settings_maintenance_restart_display_description =>
      'Restartuje se jen tento displej';

  @override
  String get settings_maintenance_restart_display_confirm_title =>
      'Restartovat tento panel?';

  @override
  String get settings_maintenance_restart_display_confirm_description =>
      'Restartuje se jen tento displej. Trvá to asi minutu.';

  @override
  String get settings_maintenance_power_off_display_description =>
      'Znovu se zapne až po odpojení a opětovném připojení napájení';

  @override
  String get settings_maintenance_power_off_display_confirm_title =>
      'Vypnout tento panel?';

  @override
  String get settings_maintenance_power_off_display_confirm_description =>
      'Znovu se zapne až po odpojení a opětovném připojení napájení. Zbytek domu funguje dál.';

  @override
  String get settings_maintenance_factory_reset_display_description =>
      'Opustí bránu a zapomene místnost';

  @override
  String get settings_maintenance_factory_reset_display_confirm_title =>
      'Obnovit tento panel?';

  @override
  String get settings_maintenance_factory_reset_display_confirm_description =>
      'Opustí bránu, zapomene svou místnost a vymaže všechna data na tomto panelu. Zařízení zůstanou beze změny. Nelze to vrátit.';

  @override
  String get settings_language_settings_title => 'Jazyk';

  @override
  String get settings_language_settings_language_title => 'Jazyk';

  @override
  String get settings_language_settings_timezone_title => 'Časové pásmo';

  @override
  String get settings_language_settings_time_format_title => 'Formát času';

  @override
  String get settings_language_settings_number_format_title => 'Formát čísel';

  @override
  String get number_format_comma_dot => '1,234.56';

  @override
  String get number_format_dot_comma => '1.234,56';

  @override
  String get number_format_space_comma => '1 234,56';

  @override
  String get number_format_none => '1234,56';

  @override
  String get settings_display_settings_title => 'Displej';

  @override
  String get settings_display_settings_theme_mode_title => 'Motiv';

  @override
  String get settings_display_settings_accent_title => 'Barva zvýraznění';

  @override
  String get settings_display_settings_accent_preview => 'Náhled';

  @override
  String get settings_display_settings_accent_preview_button => 'Potvrdit';

  @override
  String get settings_display_settings_accent_preview_chip => 'Vybráno';

  @override
  String get accent_blue => 'Modrá';

  @override
  String get accent_teal => 'Modrozelená';

  @override
  String get accent_sage => 'Šalvějová';

  @override
  String get accent_terracotta => 'Terakotová';

  @override
  String get accent_rose => 'Růžová';

  @override
  String get accent_violet => 'Fialová';

  @override
  String get accent_sand => 'Písková';

  @override
  String get accent_graphite => 'Grafitová';

  @override
  String get settings_display_settings_brightness_title => 'Jas';

  @override
  String get settings_display_settings_screen_lock_title =>
      'Prodleva zámku obrazovky';

  @override
  String get settings_display_settings_screen_saver_title => 'Spořič obrazovky';

  @override
  String get settings_display_settings_screen_saver_description =>
      'Překlápěcí hodiny po prodlevě zámku';

  @override
  String get settings_display_settings_doorbell_overlay_title =>
      'Zobrazit zvonění u dveří';

  @override
  String get settings_display_settings_doorbell_overlay_description =>
      'Když někdo zazvoní, probudit displej a zobrazit kameru zvonku.';

  @override
  String get settings_display_settings_screen_power_off_title =>
      'Vypnutí obrazovky';

  @override
  String get settings_display_settings_screen_power_off_description =>
      'Vypnout displej při uzamčení obrazovky.';

  @override
  String get settings_display_settings_unit_overrides_section => 'Jednotky';

  @override
  String get settings_display_settings_temperature_unit_title => 'Teplota';

  @override
  String get settings_display_settings_wind_speed_unit_title => 'Vítr';

  @override
  String get settings_display_settings_pressure_unit_title => 'Tlak';

  @override
  String get settings_display_settings_precipitation_unit_title => 'Srážky';

  @override
  String get settings_display_settings_distance_unit_title => 'Vzdálenost';

  @override
  String get settings_audio_settings_title => 'Zvuk';

  @override
  String get settings_audio_settings_speaker_title => 'Reproduktor';

  @override
  String get settings_audio_settings_speaker_volume_title => 'Hlasitost';

  @override
  String get settings_audio_settings_microphone_title => 'Mikrofon';

  @override
  String get settings_audio_settings_microphone_volume_title => 'Úroveň vstupu';

  @override
  String get settings_audio_settings_no_support =>
      'Tento displej nepodporuje zvukový vstup ani výstup.';

  @override
  String get settings_about_title => 'O aplikaci';

  @override
  String get settings_about_developed_by_heading => 'Vývojář';

  @override
  String get settings_about_license_heading => 'Licence';

  @override
  String get settings_about_show_license_button => 'Zobrazit';

  @override
  String get settings_about_ip_address_title => 'IP adresa';

  @override
  String get settings_about_mac_address_title => 'MAC adresa';

  @override
  String get settings_about_cpu_usage_title => 'CPU';

  @override
  String get settings_about_memory_usage_title => 'Paměť';

  @override
  String get weather_forecast_title => 'Předpověď počasí';

  @override
  String get weather_forecast_feels_like => 'Pocitová teplota:';

  @override
  String get weather_forecast_humidity => 'Vlhkost:';

  @override
  String get weather_detail_rain => 'Déšť';

  @override
  String get weather_detail_snow => 'Sníh';

  @override
  String get weather_detail_sunrise => 'Východ slunce';

  @override
  String get weather_detail_sunset => 'Západ slunce';

  @override
  String get weather_detail_forecast => 'Předpověď';

  @override
  String get weather_detail_not_configured => 'Počasí není nastavené';

  @override
  String get weather_detail_today => 'Dnes';

  @override
  String get weather_detail_hourly_forecast => 'Hodinová předpověď';

  @override
  String get weather_condition_thunderstorm_with_light_rain =>
      'Bouřka s lehkým deštěm';

  @override
  String get weather_condition_thunderstorm_with_rain => 'Bouřka s deštěm';

  @override
  String get weather_condition_thunderstorm_with_heavy_rain =>
      'Bouřka s prudkým deštěm';

  @override
  String get weather_condition_light_thunderstorm => 'Lehká bouřka';

  @override
  String get weather_condition_thunderstorm => 'Bouřka';

  @override
  String get weather_condition_heavy_thunderstorm => 'Silná bouřka';

  @override
  String get weather_condition_ragged_thunderstorm => 'Nepravidelná bouřka';

  @override
  String get weather_condition_thunderstorm_with_light_drizzle =>
      'Bouřka s lehkým mrholením';

  @override
  String get weather_condition_thunderstorm_with_drizzle =>
      'Bouřka s mrholením';

  @override
  String get weather_condition_thunderstorm_with_heavy_drizzle =>
      'Bouřka s hustým mrholením';

  @override
  String get weather_condition_light_intensity_drizzle => 'Lehké mrholení';

  @override
  String get weather_condition_drizzle => 'Mrholení';

  @override
  String get weather_condition_heavy_intensity_drizzle => 'Husté mrholení';

  @override
  String get weather_condition_light_intensity_drizzle_rain =>
      'Lehké mrholení přecházející v déšť';

  @override
  String get weather_condition_drizzle_rain => 'Mrholení s deštěm';

  @override
  String get weather_condition_heavy_intensity_drizzle_rain =>
      'Husté mrholení přecházející v déšť';

  @override
  String get weather_condition_shower_rain_and_drizzle =>
      'Přeháňky s mrholením';

  @override
  String get weather_condition_heavy_shower_rain_and_drizzle =>
      'Silné přeháňky s mrholením';

  @override
  String get weather_condition_shower_drizzle => 'Přeháňkové mrholení';

  @override
  String get weather_condition_light_rain => 'Lehký déšť';

  @override
  String get weather_condition_moderate_rain => 'Mírný déšť';

  @override
  String get weather_condition_heavy_intensity_rain => 'Silný déšť';

  @override
  String get weather_condition_very_heavy_rain => 'Velmi silný déšť';

  @override
  String get weather_condition_extreme_rain => 'Extrémní déšť';

  @override
  String get weather_condition_freezing_rain => 'Mrznoucí déšť';

  @override
  String get weather_condition_light_intensity_shower_rain =>
      'Lehké dešťové přeháňky';

  @override
  String get weather_condition_shower_rain => 'Dešťové přeháňky';

  @override
  String get weather_condition_heavy_intensity_shower_rain =>
      'Silné dešťové přeháňky';

  @override
  String get weather_condition_ragged_shower_rain =>
      'Nepravidelné dešťové přeháňky';

  @override
  String get weather_condition_light_snow => 'Lehký sníh';

  @override
  String get weather_condition_snow => 'Sníh';

  @override
  String get weather_condition_heavy_snow => 'Silný sníh';

  @override
  String get weather_condition_sleet => 'Sněhová krupice';

  @override
  String get weather_condition_light_shower_sleet =>
      'Lehké přeháňky se sněhovou krupicí';

  @override
  String get weather_condition_shower_sleet => 'Přeháňky se sněhovou krupicí';

  @override
  String get weather_condition_light_rain_and_snow => 'Lehký déšť se sněhem';

  @override
  String get weather_condition_rain_and_snow => 'Déšť se sněhem';

  @override
  String get weather_condition_light_shower_snow => 'Lehké sněhové přeháňky';

  @override
  String get weather_condition_shower_snow => 'Sněhové přeháňky';

  @override
  String get weather_condition_heavy_shower_snow => 'Silné sněhové přeháňky';

  @override
  String get weather_condition_mist => 'Mlha';

  @override
  String get weather_condition_smoke => 'Kouř';

  @override
  String get weather_condition_haze => 'Zákal';

  @override
  String get weather_condition_fog => 'Hustá mlha';

  @override
  String get weather_condition_sand => 'Písek';

  @override
  String get weather_condition_dust => 'Prach';

  @override
  String get weather_condition_volcanic_ash => 'Sopečný popel';

  @override
  String get weather_condition_squalls => 'Nárazový vítr';

  @override
  String get weather_condition_tornado => 'Tornádo';

  @override
  String get weather_condition_clear_sky => 'Jasná obloha';

  @override
  String get weather_condition_few_clouds => 'Málo oblačnosti';

  @override
  String get weather_condition_scattered_clouds => 'Rozptýlená oblačnost';

  @override
  String get weather_condition_broken_clouds => 'Polojasno';

  @override
  String get weather_condition_overcast_clouds => 'Zataženo';

  @override
  String get weather_condition_unknown => 'Neznámé';

  @override
  String get discovery_searching_title => 'Hledání brány';

  @override
  String discovery_found_count(int count) {
    return 'Zatím nalezeno: $count';
  }

  @override
  String get discovery_select_title => 'Vyberte bránu';

  @override
  String get discovery_not_found_title => 'Žádná brána nenalezena';

  @override
  String get discovery_not_found_description =>
      'Zkontrolujte, že je brána zapnutá a ve stejné síti jako tento panel.';

  @override
  String get discovery_error_title => 'Hledání se nedokončilo';

  @override
  String get discovery_error_description =>
      'Zkontrolujte síťové připojení panelu a zkuste to znovu.';

  @override
  String get discovery_connecting_title => 'Připojování';

  @override
  String get discovery_manual_entry_title => 'Zadejte adresu brány';

  @override
  String get discovery_manual_entry_hint => '192.168.1.100:3000';

  @override
  String get discovery_manual_entry_label => 'Adresa brány';

  @override
  String get discovery_manual_entry_help =>
      'Například 192.168.1.100:3000 nebo gateway.local.';

  @override
  String get discovery_validation_empty => 'Prosím zadejte adresu brány';

  @override
  String get discovery_validation_invalid =>
      'Neplatná adresa. Zadejte platnou IP adresu nebo hostname.';

  @override
  String get discovery_button_back => 'Zpět';

  @override
  String get discovery_button_connect => 'Připojit';

  @override
  String get discovery_button_rescan => 'Hledat znovu';

  @override
  String get discovery_button_try_again => 'Zkusit znovu';

  @override
  String get discovery_button_manual => 'Zadat adresu';

  @override
  String get discovery_button_cancel => 'Zrušit';

  @override
  String get room_selection_title => 'Ve které místnosti je tento panel?';

  @override
  String get room_selection_button_confirm => 'Potvrdit';

  @override
  String get room_selection_saving => 'Ukládání';

  @override
  String get room_selection_error => 'Místnost se neuložila. Zkuste to znovu.';

  @override
  String get room_selection_empty_title => 'Zatím žádné místnosti';

  @override
  String get room_selection_empty_description =>
      'Vytvořte místnost v administraci a zkontrolujte to znovu.';

  @override
  String get action_success => 'Akce byla úspěšně dokončena';

  @override
  String get space_lighting_controls_title => 'Ovládání osvětlení';

  @override
  String get space_lighting_mode_off => 'Vyp';

  @override
  String get space_lighting_mode_work => 'Práce';

  @override
  String get space_lighting_mode_relax => 'Relaxační';

  @override
  String get space_lighting_mode_night => 'Noc';

  @override
  String get space_devices_title => 'Zařízení';

  @override
  String get space_devices_placeholder =>
      'Zařízení v této místnosti se zobrazí zde';

  @override
  String get space_climate_controls_title => 'Klimatizace';

  @override
  String get space_climate_current_label => 'Aktuální';

  @override
  String get space_climate_target_label => 'Cílová';

  @override
  String get climate_role_auxiliary => 'Pomocné';

  @override
  String get climate_tap_for_details => 'Klepněte pro detaily';

  @override
  String get climate_role_ventilation => 'Větrání';

  @override
  String get climate_role_humidity => 'Ovládání vlhkosti';

  @override
  String get climate_role_other => 'Ostatní zařízení';

  @override
  String get space_suggestion_applied => 'Návrh byl aplikován';

  @override
  String get space_suggestion_dismissed => 'Návrh byl zamítnut';

  @override
  String get space_undo_success => 'Akce byla vrácena';

  @override
  String get space_undo_button => 'Zpět';

  @override
  String get space_empty_state_title => 'Displej je připraven';

  @override
  String space_empty_state_description(String spaceName) {
    return 'Pro přidání zařízení a ovládacích prvků nastavte \"$spaceName\" přes administraci.';
  }

  @override
  String get space_sensors_only_title => 'Pouze senzory';

  @override
  String get space_sensors_only_description =>
      'Tato místnost má pouze senzory — žádná ovladatelná zařízení';

  @override
  String get house_overview_no_spaces_title =>
      'Žádné místnosti nejsou nakonfigurovány';

  @override
  String get house_overview_no_spaces_description =>
      'Vytvořte místnosti přes administraci, aby se zde zobrazily';

  @override
  String get house_overview_no_space_page =>
      'Pro tuto místnost není nakonfigurována stránka';

  @override
  String get house_overview_tap_to_view => 'Klepnutím zobrazíte';

  @override
  String get house_modes_home => 'Doma';

  @override
  String get house_modes_home_description => 'Normální provoz doma';

  @override
  String get house_modes_away => 'Pryč';

  @override
  String get house_modes_away_description => 'Mimo domov';

  @override
  String get house_modes_night => 'Noc';

  @override
  String get house_modes_night_description => 'Noční nastavení';

  @override
  String get house_modes_changed_success => 'Režim domu byl úspěšně změněn';

  @override
  String get house_modes_changed_error => 'Změna režimu domu se nezdařila';

  @override
  String get house_modes_confirm_title => 'Potvrdit změnu režimu';

  @override
  String get house_modes_confirm_away_description =>
      'Opravdu chcete nastavit dům do režimu Pryč? To může ovlivnit pravidla automatizace a nastavení zabezpečení.';

  @override
  String get space_scenes_title => 'Rychlé scény';

  @override
  String get space_scene_triggered => 'Scéna aktivována';

  @override
  String get space_scene_partial_success => 'Scéna částečně aktivována';

  @override
  String get space_scene_unconfirmed =>
      'Aktivace scény není potvrzena. Může ještě probíhat, před dalším pokusem ji zkontrolujte.';

  @override
  String get window_covering_status_open => 'Otevřeno';

  @override
  String get window_covering_status_closed => 'Zavřeno';

  @override
  String get window_covering_status_opening => 'Otevírání';

  @override
  String get window_covering_status_closing => 'Zavírání';

  @override
  String get window_covering_status_stopped => 'Zastaveno';

  @override
  String get window_covering_type_curtain => 'Záclona';

  @override
  String get window_covering_type_blind => 'Žaluzie';

  @override
  String get window_covering_type_roller => 'Roleta';

  @override
  String get window_covering_type_outdoor_blind => 'Venkovní žaluzie';

  @override
  String get window_covering_type_venetian_blind => 'Benátské žaluzie';

  @override
  String get window_covering_type_vertical_blind => 'Vertikální žaluzie';

  @override
  String get window_covering_type_shutter => 'Okenice';

  @override
  String get window_covering_type_awning => 'Markýza';

  @override
  String get window_covering_command_open => 'Otevřít';

  @override
  String get window_covering_command_close => 'Zavřít';

  @override
  String get window_covering_command_stop => 'Zastavit';

  @override
  String get window_covering_position_label => 'Pozice';

  @override
  String get window_covering_position_description => 'Aktuální pozice';

  @override
  String get window_covering_tilt_label => 'Náklon';

  @override
  String get window_covering_tilt_description => 'Úprava úhlu lamel';

  @override
  String get window_covering_obstruction_warning => 'Zjištěna překážka';

  @override
  String get window_covering_fault_warning => 'Zjištěna závada';

  @override
  String get window_covering_preset_morning => 'Ráno';

  @override
  String get window_covering_preset_day => 'Den';

  @override
  String get window_covering_preset_evening => 'Večer';

  @override
  String get window_covering_preset_night => 'Noc';

  @override
  String get window_covering_preset_privacy => 'Soukromí';

  @override
  String get window_covering_preset_away => 'Pryč';

  @override
  String get window_covering_presets_label => 'Předvolby';

  @override
  String get window_covering_channels_label => 'Žaluzie';

  @override
  String get window_covering_info_status => 'Stav';

  @override
  String get window_covering_info_obstruction => 'Překážka';

  @override
  String get window_covering_obstruction_detected => 'Zjištěna';

  @override
  String get window_covering_obstruction_clear => 'Volno';

  @override
  String window_covering_position_open_percent(int position) {
    return '$position% Otevřeno';
  }

  @override
  String get battery_title => 'Baterie';

  @override
  String get button_retry => 'Opakovat';

  @override
  String get button_sync_all => 'Synchronizovat vše';

  @override
  String get system_view_room => 'Místnost';

  @override
  String get system_view_master => 'Domov';

  @override
  String get deck_nav_more => 'Více';

  @override
  String get deck_all_pages => 'Všechny stránky';

  @override
  String get deck_settings => 'Nastavení';

  @override
  String get deck_open_settings => 'Otevřít nastavení';

  @override
  String get system_view_entry => 'Vstup';

  @override
  String get domain_lights => 'Světla';

  @override
  String get domain_lights_other => 'Ostatní světla';

  @override
  String get domain_lights_empty_title => 'Osvětlení nenastaveno';

  @override
  String get domain_lights_empty_description =>
      'Role osvětlení nebyly pro tuto místnost nastaveny. Nakonfigurujte role v administraci.';

  @override
  String domain_lights_count_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count světel zapnuto',
      few: '$count světla zapnuta',
      one: '1 světlo zapnuto',
    );
    return '$_temp0';
  }

  @override
  String get domain_lights_all_off => 'vše vypnuto';

  @override
  String get domain_lights_all_on => 'vše zapnuto';

  @override
  String get domain_lights_button_all_off => 'Vše vypnout';

  @override
  String get domain_lights_button_all_on => 'Vše zapnout';

  @override
  String get domain_lights_syncing => 'synchronizuji';

  @override
  String get domain_lights_unsynced => 'nesynchronizováno';

  @override
  String get domain_lights_mixed => 'různé hodnoty';

  @override
  String get domain_climate => 'Klima';

  @override
  String get domain_climate_empty_title => 'Klima nenastaveno';

  @override
  String get domain_climate_empty_description =>
      'V této místnosti nejsou nastaveny žádné termostaty ani klimatizace. Přidejte klimatická zařízení v administraci.';

  @override
  String get domain_media => 'Média';

  @override
  String media_devices_summary(Object count) {
    return '$count zařízení';
  }

  @override
  String media_devices_summary_on(Object count, Object on) {
    return '$count zařízení • $on zapnuto';
  }

  @override
  String get media_modes_title => 'Režimy';

  @override
  String get media_action_power_on => 'Zapnout';

  @override
  String get media_action_power_off => 'Vypnout';

  @override
  String get media_action_mute => 'Ztlumit';

  @override
  String get media_action_unmute => 'Zrušit ztlumení';

  @override
  String get media_mode_background => 'Pozadí';

  @override
  String get media_mode_focused => 'Soustředění';

  @override
  String get media_mode_party => 'Párty';

  @override
  String get media_roles_title => 'Role';

  @override
  String media_role_summary(Object on, Object total) {
    return '$on z $total zapnuto';
  }

  @override
  String get media_roles_unassigned => 'Nepřiřazená zařízení';

  @override
  String get media_role_primary => 'Primární';

  @override
  String get media_role_secondary => 'Sekundární';

  @override
  String get media_role_background => 'Pozadí';

  @override
  String get media_role_gaming => 'Hraní';

  @override
  String get media_role_hidden => 'Skryté';

  @override
  String get media_capability_power => 'Napájení';

  @override
  String get media_capability_volume => 'Hlasitost';

  @override
  String get media_capability_mute => 'Ztlumení';

  @override
  String get media_capability_none => 'Bez schopností';

  @override
  String get media_no_endpoints_title =>
      'V této místnosti nejsou mediální zařízení';

  @override
  String get media_no_endpoints_description =>
      'Přidejte do této místnosti televizi nebo reproduktor v administraci.';

  @override
  String get media_ws_offline_title => 'Média potřebují živé spojení';

  @override
  String get media_ws_offline_description =>
      'Panel se znovu připojuje k bráně. Přehrávání na zařízeních to neovlivní.';

  @override
  String get domain_sensors => 'Senzory';

  @override
  String get domain_energy => 'Energie';

  @override
  String get energy_consumption => 'Spotřeba';

  @override
  String get energy_production => 'Výroba';

  @override
  String get energy_net => 'Čistá';

  @override
  String get energy_range_today => 'Dnes';

  @override
  String get energy_range_week => 'Týden';

  @override
  String get energy_range_month => 'Měsíc';

  @override
  String get energy_top_consumers => 'Největší spotřebitelé';

  @override
  String get energy_chart_title => 'Spotřeba v čase';

  @override
  String get energy_summary_title => 'Přehled';

  @override
  String get energy_unit_kwh => 'kWh';

  @override
  String get energy_empty_title => 'Žádná data o energii';

  @override
  String get energy_empty_description =>
      'V tomto prostoru nejsou žádná zařízení pro monitoring energie';

  @override
  String get energy_load_failed => 'Nepodařilo se načíst data o energii';

  @override
  String get energy_consumed_today => 'Celková spotřeba energie dnes';

  @override
  String get energy_consumed_week => 'Celková spotřeba energie tento týden';

  @override
  String get energy_consumed_month => 'Celková spotřeba energie tento měsíc';

  @override
  String get energy_comparison_vs_yesterday => 'oproti včerejšku';

  @override
  String get energy_comparison_vs_last_week => 'oproti minulému týdnu';

  @override
  String get energy_comparison_vs_last_month => 'oproti minulému měsíci';

  @override
  String energy_comparison_same(String period) {
    return 'Stejně jako $period';
  }

  @override
  String get energy_period_yesterday => 'včera';

  @override
  String get energy_period_last_week => 'minulý týden';

  @override
  String get energy_period_last_month => 'minulý měsíc';

  @override
  String energy_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení',
      few: '$count zařízení',
      one: '1 zařízení',
    );
    return '$_temp0';
  }

  @override
  String get device_category_lighting => 'Osvětlení';

  @override
  String get device_category_climate => 'Klima';

  @override
  String get device_category_sensors => 'Senzory';

  @override
  String get device_category_media => 'Média';

  @override
  String get master_rooms => 'Místnosti';

  @override
  String get master_scenes => 'Scény';

  @override
  String get entry_mode_activated => 'Režim aktivován';

  @override
  String get entry_house_modes => 'Režimy domu';

  @override
  String get entry_mode_home => 'Doma';

  @override
  String get entry_mode_away => 'Pryč';

  @override
  String get entry_mode_night => 'Noc';

  @override
  String get entry_mode_movie => 'Film';

  @override
  String get entry_security => 'Zabezpečení';

  @override
  String get entry_no_security_devices =>
      'Žádná bezpečnostní zařízení nejsou nakonfigurována';

  @override
  String get entry_locks => 'Zámky';

  @override
  String get entry_cameras => 'Kamery';

  @override
  String get air_quality_level_excellent => 'Vynikající';

  @override
  String get air_quality_level_good => 'Dobrá';

  @override
  String get air_quality_level_fair => 'Přijatelná';

  @override
  String get air_quality_level_inferior => 'Horší';

  @override
  String get air_quality_level_poor => 'Špatná';

  @override
  String get air_quality_level_unknown => 'Neznámá';

  @override
  String get aqi_label_good => 'Dobrá';

  @override
  String get aqi_label_moderate => 'Střední';

  @override
  String get aqi_label_unhealthy_sensitive => 'Nezdravá (citliví)';

  @override
  String get aqi_label_unhealthy => 'Nezdravá';

  @override
  String get aqi_label_very_unhealthy => 'Velmi nezdravá';

  @override
  String get aqi_label_hazardous => 'Nebezpečná';

  @override
  String get particulate_label_pm1 => 'PM1';

  @override
  String get particulate_label_pm25 => 'PM2,5';

  @override
  String get particulate_label_pm10 => 'PM10';

  @override
  String get sensor_enum_voc_level_low => 'Nízká';

  @override
  String get sensor_enum_voc_level_low_long => 'Nízká úroveň VOC';

  @override
  String get sensor_enum_voc_level_medium => 'Stř.';

  @override
  String get sensor_enum_voc_level_medium_long => 'Střední úroveň VOC';

  @override
  String get sensor_enum_voc_level_high => 'Vys.';

  @override
  String get sensor_enum_voc_level_high_long => 'Vysoká úroveň VOC';

  @override
  String get fan_mode_auto => 'Automatický';

  @override
  String get fan_mode_manual => 'Ruční';

  @override
  String get fan_mode_eco => 'Eko';

  @override
  String get fan_mode_sleep => 'Spánek';

  @override
  String get fan_mode_natural => 'Přirozený';

  @override
  String get fan_mode_turbo => 'Turbo';

  @override
  String get fan_speed_off => 'Vypnuto';

  @override
  String get fan_speed_low => 'Nízké';

  @override
  String get fan_speed_medium => 'Střední';

  @override
  String get fan_speed_high => 'Vysoké';

  @override
  String get fan_speed_turbo => 'Turbo';

  @override
  String get fan_speed_auto => 'Automaticky';

  @override
  String get fan_timer_off => 'Vypnuto';

  @override
  String get fan_timer_30m => '30 m';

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
  String get fan_direction_clockwise => 'Po směru';

  @override
  String get fan_direction_counter_clockwise => 'Proti směru';

  @override
  String get filter_status_good => 'Dobrý';

  @override
  String get filter_status_replace_soon => 'Brzy';

  @override
  String get filter_status_replace_now => 'Vyměnit';

  @override
  String get filter_status_unknown => 'Neznámý';

  @override
  String get dehumidifier_mode_auto => 'Automatický';

  @override
  String get dehumidifier_mode_manual => 'Ruční';

  @override
  String get dehumidifier_mode_continuous => 'Kontinuální';

  @override
  String get dehumidifier_mode_laundry => 'Sušení prádla';

  @override
  String get dehumidifier_mode_quiet => 'Tichý';

  @override
  String get dehumidifier_status_idle => 'Nečinný';

  @override
  String get dehumidifier_status_dehumidifying => 'Odvlhčuje';

  @override
  String get dehumidifier_status_defrosting => 'Odmrazuje';

  @override
  String get dehumidifier_defrost => 'Odmrazování';

  @override
  String get dehumidifier_defrost_active => 'Odmrazuje';

  @override
  String get humidifier_mode_auto => 'Automatický';

  @override
  String get humidifier_mode_manual => 'Ruční';

  @override
  String get humidifier_mode_sleep => 'Spánek';

  @override
  String get humidifier_mode_baby => 'Dětský';

  @override
  String get humidifier_status_humidifying => 'Zvlhčuje';

  @override
  String get humidifier_mist_level => 'Úroveň mlhy';

  @override
  String get humidifier_mist_level_off => 'Vypnuto';

  @override
  String get humidifier_mist_level_low => 'Nízká';

  @override
  String get humidifier_mist_level_medium => 'Střední';

  @override
  String get humidifier_mist_level_high => 'Vysoká';

  @override
  String get humidifier_water_tank => 'Nádržka';

  @override
  String get humidifier_warm_mist => 'Teplá pára';

  @override
  String get device_current_humidity => 'Aktuální';

  @override
  String get device_current_temperature => 'Teplota';

  @override
  String get device_fan_speed => 'Rychlost';

  @override
  String get device_fan_mode => 'Režim ventilátoru';

  @override
  String get device_fan_timer => 'Časovač ventilátoru';

  @override
  String get device_fan_lock => 'Zámek ventilátoru';

  @override
  String get device_timer => 'Časovač';

  @override
  String get device_timer_other => 'Jiný čas';

  @override
  String get device_child_lock => 'Dětský zámek';

  @override
  String get device_oscillation => 'Oscilace';

  @override
  String get device_direction => 'Směr';

  @override
  String get device_natural_breeze => 'Přírodní vánek';

  @override
  String get air_quality_healthy => 'Zdravý';

  @override
  String get air_quality_unhealthy => 'Nezdravý';

  @override
  String get gas_detected => 'Detekováno';

  @override
  String get gas_clear => 'Čistý';

  @override
  String get gas_level_low => 'Nízký';

  @override
  String get gas_level_medium => 'Střední';

  @override
  String get gas_level_high => 'Vysoký';

  @override
  String get device_humidity => 'Vlhkost';

  @override
  String get device_air_quality_index => 'Index kvality vzduchu';

  @override
  String get device_temperature => 'Teplota';

  @override
  String get device_sensors => 'Senzory';

  @override
  String get device_controls => 'Ovládání';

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
    return '$minutes m';
  }

  @override
  String get media_playing => 'Přehrává';

  @override
  String get media_idle => 'Nečinný';

  @override
  String get media_standby => 'Pohotovost';

  @override
  String get media_volume => 'Hlasitost';

  @override
  String get media_source => 'Zdroj';

  @override
  String get media_queue => 'Fronta';

  @override
  String get media_up_next => 'Další';

  @override
  String get media_other_devices => 'Ostatní zařízení';

  @override
  String get device_status_standby => 'Pohotovost';

  @override
  String get device_status_active => 'Aktivní';

  @override
  String get device_status_inactive => 'Neaktivní';

  @override
  String get climate_devices_section => 'Klimatizační zařízení';

  @override
  String get climate_more_sensors => 'Více senzorů';

  @override
  String get domain_shading => 'Stínění';

  @override
  String get domain_shading_empty_title => 'Stínění nenastaveno';

  @override
  String get domain_shading_empty_description =>
      'Role stínění nebyly pro tuto místnost nastaveny. Nakonfigurujte role v administraci.';

  @override
  String get shading_modes_title => 'Režimy';

  @override
  String get shading_devices_title => 'Zařízení';

  @override
  String shading_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení',
      few: '$count zařízení',
      one: '1 zařízení',
    );
    return '$_temp0';
  }

  @override
  String get shading_action_open => 'Otevřít';

  @override
  String get shading_action_close => 'Zavřít';

  @override
  String get shading_action_stop => 'Zastavit';

  @override
  String get shading_state_open => 'Otevřeno';

  @override
  String get shading_state_closed => 'Zavřeno';

  @override
  String shading_state_partial(int position) {
    return '$position% otevřeno';
  }

  @override
  String get shading_position => 'Pozice';

  @override
  String get shading_tap_for_controls => 'Klepněte pro ovládání';

  @override
  String get shading_hide_controls => 'Skrýt ovládání';

  @override
  String get covers_mode_open => 'Otevřeno';

  @override
  String get covers_mode_closed => 'Zavřeno';

  @override
  String get covers_mode_privacy => 'Soukromí';

  @override
  String get covers_mode_daylight => 'Denní světlo';

  @override
  String get domain_mode_custom => 'Vlastní';

  @override
  String get covers_role_primary => 'Hlavní';

  @override
  String get covers_role_blackout => 'Zatemnění';

  @override
  String get covers_role_sheer => 'Záclony';

  @override
  String get covers_role_outdoor => 'Venkovní';

  @override
  String get covers_role_hidden => 'Skryté';

  @override
  String get cover_type_curtain => 'Záclona';

  @override
  String get cover_type_blind => 'Žaluzie';

  @override
  String get cover_type_roller => 'Roleta';

  @override
  String get cover_type_outdoor_blind => 'Venkovní žaluzie';

  @override
  String get cover_type_cover => 'Krytina';

  @override
  String get light_preset_candle => 'Svíčka';

  @override
  String get light_preset_warm => 'Teplá';

  @override
  String get light_preset_daylight => 'Denní světlo';

  @override
  String get light_preset_cool => 'Studená';

  @override
  String get light_preset_warm_white => 'Teplá bílá';

  @override
  String get light_preset_neutral => 'Neutrální';

  @override
  String get light_preset_cool_white => 'Studená bílá';

  @override
  String get light_color_red => 'Červená';

  @override
  String get light_color_orange => 'Oranžová';

  @override
  String get light_color_yellow => 'Žlutá';

  @override
  String get light_color_green => 'Zelená';

  @override
  String get light_color_cyan => 'Azurová';

  @override
  String get light_color_blue => 'Modrá';

  @override
  String get light_color_purple => 'Fialová';

  @override
  String get light_color_pink => 'Růžová';

  @override
  String get light_color_violet => 'Fialová';

  @override
  String get light_color_white => 'Bílá';

  @override
  String get light_cap_brightness => 'Jas';

  @override
  String get light_cap_color_temp => 'Teplota';

  @override
  String get light_cap_hue => 'Odstín';

  @override
  String get light_cap_saturation => 'Sytost';

  @override
  String get light_cap_white => 'Bílá';

  @override
  String light_header_mode_count(String mode, int count) {
    return '$mode • $count zap.';
  }

  @override
  String light_header_count_of_total(int count, int total) {
    return '$count z $total zap.';
  }

  @override
  String get popup_label_mode => 'Režim';

  @override
  String get connection_recovery_connected => 'Připojeno';

  @override
  String get sensor_enum_illuminance_bright => 'Jasno';

  @override
  String get sensor_enum_illuminance_bright_long => 'Jasno';

  @override
  String get sensor_enum_illuminance_moderate => 'Střední';

  @override
  String get sensor_enum_illuminance_moderate_long => 'Střední osvětlení';

  @override
  String get sensor_enum_illuminance_dusky => 'Šero';

  @override
  String get sensor_enum_illuminance_dusky_long => 'Šero';

  @override
  String get sensor_enum_illuminance_dark => 'Tma';

  @override
  String get sensor_enum_illuminance_dark_long => 'Tma';

  @override
  String get sensor_enum_gas_status_normal => 'OK';

  @override
  String get sensor_enum_gas_status_normal_long => 'Normální';

  @override
  String get sensor_enum_gas_status_warning => 'Var.';

  @override
  String get sensor_enum_gas_status_warning_long => 'Varování';

  @override
  String get sensor_enum_gas_status_alarm => 'Poplach';

  @override
  String get sensor_enum_gas_status_alarm_long => 'Alarm plynu';

  @override
  String get sensor_enum_leak_level_low => 'Nízký';

  @override
  String get sensor_enum_leak_level_low_long => 'Nízký únik';

  @override
  String get sensor_enum_leak_level_medium => 'Stř.';

  @override
  String get sensor_enum_leak_level_medium_long => 'Střední únik';

  @override
  String get sensor_enum_leak_level_high => 'Vys.';

  @override
  String get sensor_enum_leak_level_high_long => 'Závažný únik';

  @override
  String get sensor_enum_battery_level_critical => 'Krit.';

  @override
  String get sensor_enum_battery_level_critical_long => 'Kritická';

  @override
  String get sensor_enum_battery_level_low => 'Nízká';

  @override
  String get sensor_enum_battery_level_low_long => 'Nízká';

  @override
  String get sensor_enum_battery_level_medium => 'Stř.';

  @override
  String get sensor_enum_battery_level_medium_long => 'Střední';

  @override
  String get sensor_enum_battery_level_high => 'Vys.';

  @override
  String get sensor_enum_battery_level_high_long => 'Vysoká';

  @override
  String get sensor_enum_battery_level_full => 'Plná';

  @override
  String get sensor_enum_battery_level_full_long => 'Plná';

  @override
  String get sensor_enum_battery_status_ok => 'OK';

  @override
  String get sensor_enum_battery_status_ok_long => 'Baterie OK';

  @override
  String get sensor_enum_battery_status_low => 'Nízká';

  @override
  String get sensor_enum_battery_status_low_long => 'Nízká baterie';

  @override
  String get sensor_enum_battery_status_charging => 'Nabíjí';

  @override
  String get sensor_enum_battery_status_charging_long => 'Nabíjení';

  @override
  String get sensor_enum_alarm_alarm_idle => 'Klid';

  @override
  String get sensor_enum_alarm_alarm_idle_long => 'Alarm v klidu';

  @override
  String get sensor_enum_alarm_alarm_pending => 'Čeká';

  @override
  String get sensor_enum_alarm_alarm_pending_long => 'Alarm čeká';

  @override
  String get sensor_enum_alarm_alarm_triggered => 'Spuš.';

  @override
  String get sensor_enum_alarm_alarm_triggered_long => 'Alarm spuštěn';

  @override
  String get sensor_enum_alarm_alarm_silenced => 'Ticho';

  @override
  String get sensor_enum_alarm_alarm_silenced_long => 'Alarm ztišen';

  @override
  String get sensor_enum_alarm_disarmed => 'Vyp.';

  @override
  String get sensor_enum_alarm_disarmed_long => 'Deaktivován';

  @override
  String get sensor_enum_alarm_armed_home => 'Doma';

  @override
  String get sensor_enum_alarm_armed_home_long => 'Aktivní doma';

  @override
  String get sensor_enum_alarm_armed_away => 'Pryč';

  @override
  String get sensor_enum_alarm_armed_away_long => 'Aktivní pryč';

  @override
  String get sensor_enum_alarm_armed_night => 'Noc';

  @override
  String get sensor_enum_alarm_armed_night_long => 'Aktivní noc';

  @override
  String get sensor_enum_filter_good => 'Dobrý';

  @override
  String get sensor_enum_filter_good_long => 'Filtr dobrý';

  @override
  String get sensor_enum_filter_replace_soon => 'Brzy';

  @override
  String get sensor_enum_filter_replace_soon_long => 'Brzy vyměnit';

  @override
  String get sensor_enum_filter_replace_now => 'Teď!';

  @override
  String get sensor_enum_filter_replace_now_long => 'Vyměnit nyní';

  @override
  String get sensor_enum_door_opened => 'Otev.';

  @override
  String get sensor_enum_door_opened_long => 'Dveře otevřeny';

  @override
  String get sensor_enum_door_closed => 'Zavř.';

  @override
  String get sensor_enum_door_closed_long => 'Dveře zavřeny';

  @override
  String get sensor_enum_door_opening => 'Otev.';

  @override
  String get sensor_enum_door_opening_long => 'Dveře se otevírají';

  @override
  String get sensor_enum_door_closing => 'Zavír.';

  @override
  String get sensor_enum_door_closing_long => 'Dveře se zavírají';

  @override
  String get sensor_enum_door_stopped => 'Stop';

  @override
  String get sensor_enum_door_stopped_long => 'Dveře zastaveny';

  @override
  String get sensor_enum_lock_locked => 'Zamč.';

  @override
  String get sensor_enum_lock_locked_long => 'Zamčeno';

  @override
  String get sensor_enum_lock_unlocked => 'Otev.';

  @override
  String get sensor_enum_lock_unlocked_long => 'Odemčeno';

  @override
  String get sensor_enum_camera_available => 'Zap.';

  @override
  String get sensor_enum_camera_available_long => 'Kamera dostupná';

  @override
  String get sensor_enum_camera_in_use => 'Použ.';

  @override
  String get sensor_enum_camera_in_use_long => 'Kamera používána';

  @override
  String get sensor_enum_camera_unavailable => 'N/A';

  @override
  String get sensor_enum_camera_unavailable_long => 'Kamera nedostupná';

  @override
  String get sensor_enum_camera_offline => 'Vyp.';

  @override
  String get sensor_enum_camera_offline_long => 'Kamera offline';

  @override
  String get sensor_enum_camera_initializing => 'Init';

  @override
  String get sensor_enum_camera_initializing_long => 'Kamera se inicializuje';

  @override
  String get sensor_enum_camera_error => 'Chyba';

  @override
  String get sensor_enum_camera_error_long => 'Chyba kamery';

  @override
  String get sensor_enum_device_info_connected => 'Zap.';

  @override
  String get sensor_enum_device_info_connected_long => 'Připojeno';

  @override
  String get sensor_enum_device_info_disconnected => 'Vyp.';

  @override
  String get sensor_enum_device_info_disconnected_long => 'Odpojeno';

  @override
  String get sensor_enum_device_info_init => 'Init';

  @override
  String get sensor_enum_device_info_init_long => 'Inicializace';

  @override
  String get sensor_enum_device_info_ready => 'Připr.';

  @override
  String get sensor_enum_device_info_ready_long => 'Připraveno';

  @override
  String get sensor_enum_device_info_running => 'Běží';

  @override
  String get sensor_enum_device_info_running_long => 'Běží';

  @override
  String get sensor_enum_device_info_sleeping => 'Spí';

  @override
  String get sensor_enum_device_info_sleeping_long => 'Spí';

  @override
  String get sensor_enum_device_info_stopped => 'Zastaveno';

  @override
  String get sensor_enum_device_info_stopped_long => 'Zastaveno';

  @override
  String get sensor_enum_device_info_lost => 'Ztr.';

  @override
  String get sensor_enum_device_info_lost_long => 'Spojení ztraceno';

  @override
  String get sensor_enum_device_info_alert => 'Alarm';

  @override
  String get sensor_enum_device_info_alert_long => 'Alarm';

  @override
  String get sensor_enum_device_info_unknown => 'N/A';

  @override
  String get sensor_enum_device_info_unknown_long => 'Neznámý';

  @override
  String get sensor_freshness_live => 'Živě';

  @override
  String get sensor_freshness_stale => 'Zastaralé';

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
  String get media_input_satellite => 'Satelit';

  @override
  String get media_input_antenna => 'Anténa';

  @override
  String get media_input_av1 => 'AV 1';

  @override
  String get media_input_av2 => 'AV 2';

  @override
  String get media_input_component => 'Komponentní';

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
  String get media_input_other => 'Ostatní';

  @override
  String get media_off_subtitle => 'Nic se nepřehrává. Vyberte aktivitu.';

  @override
  String get media_not_configured_title => 'Média nejsou nastavena';

  @override
  String get media_not_configured_description =>
      'V administraci vyberte, která zařízení jednotlivé aktivity používají.';

  @override
  String media_starting_activity(String activityName) {
    return 'Spouštění: $activityName';
  }

  @override
  String media_activity_failed(String activityName) {
    return '$activityName: spuštěno s problémem';
  }

  @override
  String get media_activity_retry => 'Opakovat';

  @override
  String get media_warning_steps_had_issues => 'Některé kroky měly problémy';

  @override
  String get media_remote => 'Ovládání';

  @override
  String get media_remote_control => 'Dálkové ovládání';

  @override
  String media_volume_percent(int volume) {
    return '$volume%';
  }

  @override
  String get media_activity_watch => 'Sledovat';

  @override
  String get media_activity_listen => 'Poslouchat';

  @override
  String get media_activity_gaming => 'Hraní';

  @override
  String get media_activity_background => 'Pozadí';

  @override
  String get media_activity_off => 'Vyp';

  @override
  String get media_status_stopping => 'Vypínání';

  @override
  String get media_remote_up => 'Nahoru';

  @override
  String get media_remote_down => 'Dolů';

  @override
  String get media_remote_left => 'Vlevo';

  @override
  String get media_remote_right => 'Vpravo';

  @override
  String get media_remote_ok => 'OK';

  @override
  String get media_remote_back => 'Zpět';

  @override
  String get media_remote_exit => 'Konec';

  @override
  String get media_remote_info => 'Info';

  @override
  String get media_remote_rewind => 'Zpětně';

  @override
  String get media_remote_fast_forward => 'Vpřed';

  @override
  String get media_remote_play => 'Přehrát';

  @override
  String get media_remote_pause => 'Pauza';

  @override
  String get media_remote_next => 'Další';

  @override
  String get media_remote_prev => 'Předchozí';

  @override
  String get media_detail_connection_lost => 'Spojení ztraceno';

  @override
  String get media_detail_connection_lost_description =>
      'Ovládání médií vyžaduje aktivní WebSocket připojení.';

  @override
  String get media_detail_go_back => 'Zpět';

  @override
  String get media_detail_section_display => 'Displej';

  @override
  String get media_detail_section_audio => 'Zvuk';

  @override
  String get media_detail_section_source => 'Zdroj';

  @override
  String get media_detail_section_remote => 'Dálkové ovládání';

  @override
  String get media_detail_input => 'Vstup';

  @override
  String get media_detail_select => 'Vybrat';

  @override
  String get media_detail_now_playing => 'Právě hraje';

  @override
  String get media_detail_no_track_info =>
      'Informace o skladbě nejsou k dispozici';

  @override
  String get media_detail_home => 'Domů';

  @override
  String get media_detail_menu => 'Menu';

  @override
  String get media_playback => 'Přehrávání';

  @override
  String get filter_all => 'Vše';

  @override
  String get sensor_state_detected => 'Detekováno';

  @override
  String get sensor_state_not_detected => 'Nedetekováno';

  @override
  String get sensor_state_clear => 'V pořádku';

  @override
  String get sensor_state_open => 'Otevřeno';

  @override
  String get sensor_state_closed => 'Zavřeno';

  @override
  String get sensor_state_active => 'Aktivní';

  @override
  String get sensor_state_inactive => 'Neaktivní';

  @override
  String get sensor_state_occupied => 'Obsazeno';

  @override
  String get sensor_state_unoccupied => 'Neobsazeno';

  @override
  String get sensor_state_smoke_detected => 'Detekován kouř';

  @override
  String get sensor_state_gas_detected => 'Detekován plyn';

  @override
  String get sensor_state_leak_detected => 'Detekován únik';

  @override
  String get sensor_state_co_detected => 'Detekován CO';

  @override
  String get sensor_label_temperature => 'Teplota';

  @override
  String get sensor_label_humidity => 'Vlhkost';

  @override
  String get sensor_label_pressure => 'Tlak';

  @override
  String get sensor_label_illuminance => 'Osvětlení';

  @override
  String get sensor_label_carbon_dioxide => 'Oxid uhličitý';

  @override
  String get sensor_label_carbon_monoxide => 'Oxid uhelnatý';

  @override
  String get sensor_label_ozone => 'Ozón';

  @override
  String get sensor_label_nitrogen_dioxide => 'Oxid dusičitý';

  @override
  String get sensor_label_sulphur_dioxide => 'Oxid siřičitý';

  @override
  String get sensor_label_voc => 'VOC';

  @override
  String get sensor_label_particulate_matter => 'Pevné částice';

  @override
  String get sensor_label_motion => 'Pohyb';

  @override
  String get sensor_label_object_detection => 'Detekce objektů';

  @override
  String get sensor_label_sound_detection => 'Detekce zvuku';

  @override
  String get sensor_label_occupancy => 'Přítomnost';

  @override
  String get sensor_label_contact => 'Kontakt';

  @override
  String get sensor_label_leak => 'Únik';

  @override
  String get sensor_label_smoke => 'Kouř';

  @override
  String get sensor_label_battery => 'Baterie';

  @override
  String get sensor_label_alarm => 'Poplach';

  @override
  String get sensor_label_door => 'Dveře';

  @override
  String get sensor_label_lock => 'Zámek';

  @override
  String get sensor_label_camera => 'Kamera';

  @override
  String get sensor_label_filter => 'Filtr';

  @override
  String get sensor_label_device_info => 'Info o zařízení';

  @override
  String get sensor_label_gas => 'Plyn';

  @override
  String get sensor_label_electrical_energy => 'Energie';

  @override
  String get sensor_label_electrical_generation => 'Výroba';

  @override
  String get sensor_label_electrical_power => 'Výkon';

  @override
  String get sensor_alert_high_level => 'Vysoká úroveň';

  @override
  String get sensor_alert_low_battery => 'Slabá baterie';

  @override
  String get sensor_alert_charging => 'Nabíjení';

  @override
  String get sensor_category_temperature => 'Teplota';

  @override
  String get sensor_category_humidity => 'Vlhkost';

  @override
  String get sensor_category_air_quality => 'Kvalita vzduchu';

  @override
  String get sensor_category_motion => 'Pohyb';

  @override
  String get sensor_category_safety => 'Bezpečnost';

  @override
  String get sensor_category_light => 'Světlo';

  @override
  String get sensor_category_energy => 'Energie';

  @override
  String get sensor_ui_event_log => 'Historie událostí';

  @override
  String get sensor_ui_current => 'Aktuální';

  @override
  String get sensor_ui_min => 'Min';

  @override
  String get sensor_ui_max => 'Max';

  @override
  String get sensor_ui_avg => 'Prům';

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
  String get sensor_empty_no_data => 'Žádná data';

  @override
  String get sensor_status_loading => 'Načítání dat...';

  @override
  String get sensor_status_failed => 'Načítání dat selhalo';

  @override
  String get sensor_status_retry => 'Opakovat';

  @override
  String get sensors_domain_empty_title => 'Senzory nenastaveny';

  @override
  String get sensors_domain_empty_description =>
      'Role senzorů nebyly pro tuto místnost nastaveny. Nakonfigurujte přiřazení senzorů v administraci.';

  @override
  String get sensors_domain_all_sensors => 'Všechny senzory';

  @override
  String get domain_security => 'Zabezpečení';

  @override
  String get security_tab_entry_points => 'Vstupní body';

  @override
  String get security_tab_alerts => 'Upozornění';

  @override
  String get security_tab_events => 'Události';

  @override
  String get security_events_load_failed => 'Nepodařilo se načíst události';

  @override
  String get security_alert_type_intrusion => 'Detekován průnik';

  @override
  String get security_alert_type_entry_open => 'Vstup otevřen';

  @override
  String get security_alert_type_smoke => 'Detekován kouř';

  @override
  String get security_alert_type_co => 'Detekován CO';

  @override
  String get security_alert_type_water_leak => 'Únik vody';

  @override
  String get security_alert_type_gas => 'Detekován plyn';

  @override
  String get security_alert_type_tamper => 'Detekována manipulace';

  @override
  String get security_alert_type_fault => 'Chyba systému';

  @override
  String get security_alert_type_device_offline => 'Zařízení offline';

  @override
  String get security_alert_type_unknown => 'Neznámý';

  @override
  String get security_event_alert_raised => 'Upozornění vyvoláno';

  @override
  String get security_event_alert_resolved => 'Upozornění vyřešeno';

  @override
  String get security_event_alert_acknowledged => 'Upozornění potvrzeno';

  @override
  String get security_event_alarm_state_changed => 'Stav alarmu změněn';

  @override
  String get security_event_arming_mode_changed => 'Režim zabezpečení změněn';

  @override
  String security_event_title_alert_raised(String alertType) {
    return 'Upozornění vyvoláno: $alertType';
  }

  @override
  String security_event_title_alert_resolved(String alertType) {
    return 'Upozornění vyřešeno: $alertType';
  }

  @override
  String security_event_title_alert_acknowledged(String alertType) {
    return 'Upozornění potvrzeno: $alertType';
  }

  @override
  String security_event_title_alarm_state_changed(String from, String to) {
    return 'Stav alarmu změněn: $from → $to';
  }

  @override
  String security_event_title_arming_mode_changed(String from, String to) {
    return 'Režim zabezpečení změněn: $from → $to';
  }

  @override
  String security_state_transition(String from, String to) {
    return '$from → $to';
  }

  @override
  String get security_overlay_alarm_triggered => 'Alarm spuštěn';

  @override
  String get security_overlay_default_title => 'Bezpečnostní upozornění';

  @override
  String get security_overlay_acknowledge => 'Potvrdit';

  @override
  String get security_overlay_open_security => 'Otevřít zabezpečení';

  @override
  String get room_overview_no_room =>
      'K tomuto displeji není přiřazena žádná místnost';

  @override
  String get room_overview_display_not_configured =>
      'Displej není nakonfigurován';

  @override
  String get room_overview_load_failed => 'Nepodařilo se načíst data místnosti';

  @override
  String room_overview_lights_active(int lightsOn, int totalLights) {
    return '$lightsOn z $totalLights aktivních';
  }

  @override
  String room_overview_light_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count světel',
      few: '$count světla',
      one: '1 světlo',
    );
    return '$_temp0';
  }

  @override
  String room_overview_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení',
      few: '$count zařízení',
      one: '1 zařízení',
    );
    return '$_temp0';
  }

  @override
  String room_overview_reading_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count měření',
      few: '$count měření',
      one: '1 měření',
    );
    return '$_temp0';
  }

  @override
  String get room_overview_action_failed => 'Akce selhala';

  @override
  String get suggested_action_turn_off_lights => 'Vypnout světla';

  @override
  String get suggested_action_movie_mode => 'Režim filmu';

  @override
  String get suggested_action_night_mode => 'Noční režim';

  @override
  String get shading_fully_closed => 'Zcela zavřeno';

  @override
  String get shading_fully_open => 'Zcela otevřeno';

  @override
  String get sensor_label_light => 'Světlo';

  @override
  String get settings_save_failed => 'Uložení nastavení selhalo.';

  @override
  String get app_error_failed_to_start => 'Panel se nepodařilo spustit';

  @override
  String get app_error_unexpected =>
      'Restart to obvykle vyřeší. Pokud se to opakuje, zkontrolujte bránu.';

  @override
  String get app_error_restart_button => 'Restartovat';

  @override
  String get app_error_permit_join_hint =>
      'Požádejte administrátora, ať v administraci zapne \"Permit join\", a pak panel restartujte.';

  @override
  String get app_error_connection_failed_stored =>
      'Nepodařilo se připojit k uloženému serveru.';

  @override
  String app_error_connection_failed_backend(String name, String address) {
    return 'Nepodařilo se připojit k $name na $address';
  }

  @override
  String get app_error_snapshot_unsupported =>
      'Pro načtení tohoto displeje aktualizujte bránu.';

  @override
  String get app_error_initialization_failed =>
      'Inicializace připojení k serveru selhala.';

  @override
  String app_error_connection_failed_url(String url) {
    return 'Nepodařilo se připojit k $url';
  }

  @override
  String get deck_empty_title => 'Žádné stránky nejsou nakonfigurovány';

  @override
  String get deck_empty_description =>
      'Nakonfigurujte si dashboard v administraci.';

  @override
  String get alert_banner_view_button => 'Zobrazit';

  @override
  String get sensor_chart_label_now => 'Teď';

  @override
  String get room_name_fallback => 'Místnost';

  @override
  String get weather_tile_not_configured => 'Není nakonfigurováno';

  @override
  String entry_cameras_status_active(int count) {
    return '$count aktivních';
  }

  @override
  String get buddy_dismiss => 'Zavřít';

  @override
  String get buddy_apply => 'Použít';

  @override
  String get buddy_got_it => 'Rozumím';

  @override
  String get buddy_empty_state_message =>
      'Buddy vám řekne, co je zapnuté, a změní to za vás.';

  @override
  String get buddy_init_failed_message => 'Buddy se nespustil.';

  @override
  String get buddy_provider_not_configured_description =>
      'Asistent zatím není nastavený. Vyberte poskytovatele v administraci.';

  @override
  String get buddy_thinking => 'Přemýšlím';

  @override
  String get buddy_hint_default => 'Zeptejte se Buddyho';

  @override
  String get buddy_error_load_conversations =>
      'Nepodařilo se načíst konverzace';

  @override
  String get buddy_error_create_conversation =>
      'Nepodařilo se vytvořit konverzaci';

  @override
  String get buddy_error_load_messages => 'Nepodařilo se načíst zprávy';

  @override
  String get buddy_error_send_message => 'Nepodařilo se odeslat zprávu';

  @override
  String get buddy_error_provider_not_configured =>
      'AI poskytovatel není nakonfigurován';

  @override
  String get buddy_error_request_timeout =>
      'Požadavek vypršel. Zkuste to prosím znovu.';

  @override
  String get buddy_error_connection_error =>
      'Chyba připojení. Zkontrolujte prosím síť.';

  @override
  String get buddy_error_already_answered =>
      'Buddy už na tuto zprávu odpověděl. Když ji odešlete znovu, provede se ještě jednou.';

  @override
  String get buddy_error_actions_may_have_run =>
      'Některé akce už mohly proběhnout. Před dalším odesláním ověřte stav.';

  @override
  String get buddy_error_generic => 'Něco se pokazilo. Zkuste to prosím znovu.';

  @override
  String get buddy_recording_too_short =>
      'Nahrávka je příliš krátká. Podržte déle.';

  @override
  String get buddy_recording_permission_error =>
      'Nelze spustit nahrávání. Zkontrolujte oprávnění mikrofonu.';

  @override
  String get buddy_voice_listening => 'Poslouchám';

  @override
  String buddy_voice_recording_progress(String time) {
    return 'Nahrávám $time';
  }

  @override
  String get buddy_voice_processing => 'Zpracovávám';

  @override
  String get buddy_voice_transcribing => 'Přepisuji zvuk...';

  @override
  String get buddy_state_ready => 'Připraven';

  @override
  String get buddy_state_thinking => 'Přemýšlí';

  @override
  String get buddy_state_loading => 'Načítání';

  @override
  String get buddy_state_not_set_up => 'Nenastaveno';

  @override
  String get buddy_state_not_available => 'Nedostupné';

  @override
  String get buddy_state_connection_problem => 'Potíže s připojením';

  @override
  String get buddy_new_conversation => 'Nová konverzace';

  @override
  String get buddy_loading_conversation => 'Načítám konverzaci';

  @override
  String get buddy_not_sent => 'Buddy neodpověděl.';

  @override
  String get buddy_conversation_label => 'Konverzace';

  @override
  String get buddy_hint_unavailable => 'Nedostupné';

  @override
  String get buddy_speak => 'Mluvit';

  @override
  String get buddy_send => 'Odeslat';

  @override
  String get buddy_starter_whats_on => 'Co je teď zapnuté?';

  @override
  String get buddy_starter_windows => 'Je otevřené nějaké okno?';

  @override
  String get buddy_starter_temperature => 'Jaké je teplo uvnitř?';

  @override
  String get buddy_empty_title => 'Zeptejte se na svůj domov';

  @override
  String get buddy_open => 'Otevřít Buddyho';

  @override
  String get buddy_read_aloud => 'Přečíst nahlas';

  @override
  String get buddy_stop_reading => 'Zastavit čtení';

  @override
  String get buddy_voice_send_now => 'Odeslat hned';

  @override
  String get buddy_voice_working => 'Pracuji na tom';

  @override
  String buddy_voice_stops_in(String time) {
    return 'Samo se zastaví za $time';
  }

  @override
  String get buddy_voice_one_moment => 'Okamžik';

  @override
  String get security_events_error_unexpected_response => 'Neočekávaná odpověď';

  @override
  String media_activation_step_fallback(int index) {
    return 'Krok $index';
  }

  @override
  String get intent_error_deck_not_initialized => 'Deck není inicializován';

  @override
  String get intent_error_deck_item_not_found => 'Položka decku nenalezena';

  @override
  String get intent_error_no_home_item => 'Domovská položka není dostupná';

  @override
  String get intent_error_scenes_not_available => 'Služba scén není dostupná';

  @override
  String get intent_error_scene_activation_failed =>
      'Nepodařilo se aktivovat scénu';

  @override
  String get intent_error_scene_activation_error => 'Chyba při aktivaci scény';

  @override
  String get intent_error_device_repo_not_available =>
      'Repozitář vlastností zařízení není dostupný';

  @override
  String get intent_error_set_property_failed =>
      'Nepodařilo se nastavit hodnotu vlastnosti';

  @override
  String get intent_error_set_property_error =>
      'Chyba při nastavení hodnoty vlastnosti';

  @override
  String get intent_error_toggle_device_failed =>
      'Nepodařilo se přepnout zařízení';

  @override
  String get intent_error_toggle_device_error => 'Chyba při přepínání zařízení';

  @override
  String get settings_display_screen_lock_never => 'Nikdy';

  @override
  String virtual_measurement_quality(String quality) {
    return 'Kvalita: $quality';
  }

  @override
  String get virtual_measurement_members => 'Zdroje';

  @override
  String get virtual_measurement_conversion => 'Zdroj';

  @override
  String get virtual_measurement_state_good => 'V pořádku';

  @override
  String get virtual_measurement_state_degraded => 'Snížená kvalita';

  @override
  String get virtual_measurement_state_input_degraded => 'Snížená kvalita';

  @override
  String get virtual_measurement_state_unavailable => 'Nedostupné';

  @override
  String get virtual_measurement_state_runtime_unavailable => 'Nedostupné';

  @override
  String get virtual_measurement_state_ready => 'Připraveno';

  @override
  String get virtual_measurement_state_configured => 'Připraveno';

  @override
  String get virtual_measurement_state_missing => 'Zdroj chybí';

  @override
  String get virtual_measurement_state_incompatible => 'Nekompatibilní měření';

  @override
  String get virtual_measurement_state_incompatible_source =>
      'Nekompatibilní měření';

  @override
  String get virtual_measurement_state_incompatible_output =>
      'Nekompatibilní měření';

  @override
  String get virtual_measurement_state_incompatible_ntc_semantics =>
      'Nekompatibilní měření';

  @override
  String get virtual_measurement_state_offline => 'Zdroj offline';

  @override
  String get virtual_measurement_state_invalid => 'Neplatná hodnota';

  @override
  String get virtual_measurement_state_invalid_input => 'Neplatná hodnota';

  @override
  String get virtual_measurement_state_invalid_result => 'Neplatná hodnota';

  @override
  String get virtual_measurement_state_nonfinite_output => 'Neplatná hodnota';

  @override
  String get virtual_measurement_state_stale => 'Vzorek vypršel';

  @override
  String get virtual_measurement_state_expired => 'Vzorek vypršel';

  @override
  String get virtual_measurement_state_disabled => 'Zakázáno';

  @override
  String get virtual_measurement_state_output_disabled => 'Zakázáno';

  @override
  String get virtual_measurement_state_quorum_lost =>
      'Nedostatek platných vstupů';

  @override
  String get virtual_measurement_state_invalid_policy => 'Neplatná konfigurace';

  @override
  String get virtual_measurement_state_invalid_configuration =>
      'Neplatná konfigurace';

  @override
  String get virtual_measurement_state_awaiting_fresh_sample =>
      'Čekání na čerstvý vzorek';

  @override
  String get virtual_measurement_state_runtime_error => 'Chyba běhu';

  @override
  String get virtual_measurement_state_graph_quarantined =>
      'Graf závislostí v karanténě';

  @override
  String get virtual_measurement_state_input_out_of_range =>
      'Hodnota mimo rozsah';

  @override
  String get virtual_measurement_state_output_out_of_range =>
      'Hodnota mimo rozsah';

  @override
  String get virtual_measurement_state_invalid_domain =>
      'Mimo matematický obor';

  @override
  String get virtual_measurement_state_producer_disposed =>
      'Producent zastaven';

  @override
  String get virtual_measurement_state_unknown => 'Neznámá diagnostika';

  @override
  String get climate_temperature_coverage_conflict =>
      'Teplotní senzory místnosti se překrývají. V nastavení účasti na klimatu místnosti vyberte jednoho zástupce.';

  @override
  String get climate_temperature_coverage_unavailable =>
      'Teplotu místnosti nelze určit. Zkontrolujte nastavení a dostupnost senzorů.';

  @override
  String get virtual_measurement_state_outlier => 'Odlehlá hodnota vyloučena';

  @override
  String get virtual_measurement_state_insufficient_comparison_cohort =>
      'Nedostatek zdrojů pro porovnání';

  @override
  String get virtual_measurement_state_unknown_members =>
      'Neznámí členové brání výsledku';

  @override
  String virtual_measurement_weight(String weight) {
    return 'Váha $weight';
  }

  @override
  String get virtual_measurement_true => 'Detekováno';

  @override
  String get virtual_measurement_false => 'Nedetekováno';

  @override
  String get groupActualFeedback => 'Nahlášená fyzická zpětná vazba';

  @override
  String get groupReload => 'Znovu načíst / připojit';

  @override
  String get groupUncertain =>
      'Výsledek příkazu není jistý. Před dalším pokusem načtěte skutečnou zpětnou vazbu.';

  @override
  String get groupUnknown => 'Neznámé';

  @override
  String get groupMixed => 'Smíšené';

  @override
  String get groupOn => 'Zapnuto';

  @override
  String get groupOff => 'Vypnuto';

  @override
  String get groupUnavailable => 'Nedostupné';

  @override
  String get groupOpen => 'Otevřít';

  @override
  String get groupClose => 'Zavřít';

  @override
  String get groupStop => 'Zastavit';

  @override
  String get groupReadinessUnavailable => 'Připravenost příkazu není dostupná';

  @override
  String get groupCoverMeaning =>
      'OTEVŘÍT/ZAVŘÍT potvrzuje zahájení pohybu nebo již dosaženou krajní polohu, nikoli celý pohyb. STOP vyžaduje ověřené zastavení.';

  @override
  String groupCommandOutcome(String status) {
    return 'Příkaz skupiny: $status';
  }

  @override
  String get groupPending => 'Čeká se';

  @override
  String get groupConfirmed => 'Potvrzeno';

  @override
  String get groupPartial => 'Částečně';

  @override
  String get groupFailed => 'Selhalo';

  @override
  String get groupSuperseded => 'Nahrazeno';

  @override
  String get groupTimedOut => 'Vypršel čas';

  @override
  String get groupFieldOn => 'Napájení';

  @override
  String get groupFieldSpeed => 'Rychlost';

  @override
  String get groupFieldSwing => 'Otáčení';

  @override
  String get groupFieldDirection => 'Směr';

  @override
  String get groupFieldMode => 'Režim';

  @override
  String get groupFieldPosition => 'Poloha';

  @override
  String get groupFieldTilt => 'Náklon';

  @override
  String get groupFieldType => 'Typ';

  @override
  String get groupFieldStatus => 'Stav';

  @override
  String get groupFieldInUse => 'Používá se';

  @override
  String get groupFieldBrightness => 'Jas';

  @override
  String get groupFieldSaturation => 'Sytost';

  @override
  String get groupOpenAll => 'Otevřít vše';

  @override
  String get groupCloseAll => 'Zavřít vše';

  @override
  String get groupStopAll => 'Zastavit vše';

  @override
  String get thermostatComfortComfort => 'Komfort';

  @override
  String get thermostatComfortEco => 'Úsporný';

  @override
  String get thermostatComfortAway => 'Nepřítomnost';

  @override
  String get space_activity_title => 'Režimy';

  @override
  String get space_activity_work => 'Práce';

  @override
  String get space_activity_relax => 'Odpočinek';

  @override
  String get space_activity_sleep => 'Spánek';

  @override
  String get space_activity_entertainment => 'Zábava';

  @override
  String get space_activity_away => 'Pryč';

  @override
  String get space_activity_manual => 'Ručně';

  @override
  String get space_activity_active => 'Vybráno · příkazy dokončeny';

  @override
  String get space_activity_partial =>
      'Vybráno · některé příkazy nebyly dokončeny';

  @override
  String get space_activity_failed => 'Vybráno · příkazy selhaly';

  @override
  String get space_activity_interrupted => 'Vybráno · přerušeno';

  @override
  String get space_activity_pending => 'Odesílání';

  @override
  String get space_activity_details => 'Podrobnosti režimu';

  @override
  String get space_activity_security => 'Zabezpečení';

  @override
  String get space_activity_commands_sent => 'Příkazy dokončeny';

  @override
  String get space_activity_disabled => 'Vypnuto';

  @override
  String get space_activity_no_targets => 'Žádná odpovídající zařízení';

  @override
  String get space_activity_unsupported => 'Nepodporováno';

  @override
  String get space_activity_unconfirmed =>
      'Požadavek není potvrzen. Před dalším pokusem zkontrolujte aktuální výběr.';

  @override
  String get space_activity_conflict =>
      'Režim byl změněn jinde. Zkontrolujte obnovený výběr a zkuste to znovu.';

  @override
  String get space_activity_unavailable =>
      'Režimy se nepodařilo načíst. Pro pokračování obnovte data.';

  @override
  String get space_activity_outcome_notice =>
      'Jde o výsledky příkazů. Stav zařízení se může lišit. Ruční ovládání zruší výběr bez obnovení předchozího nastavení.';

  @override
  String get dewPointTitle => 'Rosný bod';

  @override
  String get dewPointBoundary =>
      'Jsou potřeba oba údaje. Není to teplota místnosti ani podlahy.';

  @override
  String get space_schedule_title => 'Časový plán';

  @override
  String get space_schedule_loading => 'Načítání plánu…';

  @override
  String get space_schedule_clock_uncertain =>
      'Čas se změnil; automatické spouštění je pozastaveno.';

  @override
  String get space_schedule_unavailable => 'Plán je nedostupný nebo zastavený.';

  @override
  String get space_schedule_manual => 'Ruční volba do příštího spuštění';

  @override
  String get space_schedule_current => 'Aktuální režim podle plánu';

  @override
  String get space_schedule_next => 'Příští změna';

  @override
  String get space_schedule_empty => 'Žádná další položka.';

  @override
  String get space_schedule_last_failed =>
      'Poslední plánovaný pokus selhal nebo byl přerušen. Zkontrolujte výsledky aktivity.';

  @override
  String get space_schedule_plan_only =>
      'Plánované časy nepotvrzují stav zařízení.';

  @override
  String get space_occupancy_title => 'Obsazenost místnosti';

  @override
  String get space_occupancy_occupied => 'Obsazeno';

  @override
  String get space_occupancy_vacant => 'Volno';

  @override
  String get space_occupancy_unknown => 'Obsazenost je neznámá nebo nedostupná';

  @override
  String get space_occupancy_manual =>
      'Ruční režim: automatika obsazenosti je pozastavena';

  @override
  String get space_occupancy_automatic => 'Automatika obsazenosti je zapnutá';

  @override
  String get space_automations_title => 'Automatizace';

  @override
  String get space_automations_on => 'Zapnuto';

  @override
  String get space_automations_off => 'Vypnuto';

  @override
  String get space_automations_suspended =>
      'Pozastaveno: spouštělo se příliš často';

  @override
  String get space_automations_invalid => 'Vyžaduje kontrolu v administraci';

  @override
  String get space_automations_last_failed => 'Poslední běh selhal';

  @override
  String get space_automations_toggle_failed =>
      'Automatizaci se nepodařilo přepnout. Zkuste to znovu.';

  @override
  String get space_automations_toggle_incomplete =>
      'Tato automatizace není dokončená a nelze ji zapnout.';

  @override
  String get space_automations_toggle_not_found =>
      'Tato automatizace už neexistuje.';

  @override
  String get state_loading => 'Načítání';

  @override
  String get state_not_configured_hint => 'Nastavte to v administraci.';

  @override
  String get outcome_setting => 'Nastavuje se';

  @override
  String get outcome_sent => 'Odesláno';

  @override
  String get outcome_completed => 'Dokončeno';

  @override
  String get outcome_partial => 'Částečně';

  @override
  String get outcome_failed => 'Selhalo';

  @override
  String get outcome_refused => 'Odmítnuto';

  @override
  String get outcome_superseded => 'Nahrazeno novějším požadavkem';

  @override
  String get outcome_not_confirmed => 'Nepotvrzeno';

  @override
  String get outcome_timed_out => 'Vypršel čas';

  @override
  String get outcome_refresh_before_retry => 'před opakováním obnovte';

  @override
  String get outcome_conflict => 'Změněno jinde';

  @override
  String get outcome_mixed => 'Smíšené';

  @override
  String get outcome_no_data => 'Žádná data';

  @override
  String get outcome_not_reporting => 'Nehlásí se';

  @override
  String outcome_last_update(String age) {
    return 'Poslední aktualizace před $age';
  }

  @override
  String get outcome_no_devices => 'Žádná zařízení';

  @override
  String get outcome_not_supported => 'Nepodporováno';

  @override
  String outcome_show_details(String label) {
    return '$label. Zobrazit podrobnosti';
  }

  @override
  String get outcome_details_note =>
      'Výsledky odeslaných příkazů, ne to, co zařízení dělají právě teď.';

  @override
  String sky_weather_open(String condition) {
    return 'Počasí, $condition. Otevřít předpověď';
  }

  @override
  String room_card_open(String title, String value) {
    return '$title, $value. Otevřít $title';
  }

  @override
  String get room_card_lower_target => 'Snížit cílovou teplotu';

  @override
  String get room_card_raise_target => 'Zvýšit cílovou teplotu';

  @override
  String room_card_climate_mode(String mode) {
    return 'Režim klimatu $mode. Změnit';
  }

  @override
  String get room_card_open_shading => 'Otevřít stínění';

  @override
  String get room_card_close_shading => 'Zavřít stínění';

  @override
  String get room_card_media_play => 'Přehrát';

  @override
  String get room_card_media_pause => 'Pozastavit';

  @override
  String get room_card_media_stop => 'Zastavit';

  @override
  String get room_mode_title => 'Režim místnosti';

  @override
  String get room_mode_unavailable => 'Režimy nejsou k dispozici';

  @override
  String room_mode_part_unfinished(String domain) {
    return '$domain nedokončeno';
  }

  @override
  String room_mode_button(String mode) {
    return 'Režim místnosti $mode. Změnit režim místnosti';
  }

  @override
  String room_mode_details_title(String mode) {
    return 'Režim místnosti: $mode';
  }

  @override
  String room_mode_retry(String mode) {
    return 'Zkusit znovu: $mode';
  }

  @override
  String get room_schedule_paused =>
      'Plán pozastaven · hodiny nejsou nastaveny';

  @override
  String room_schedule_failed(String mode, String time) {
    return '$mode v $time selhal';
  }

  @override
  String room_schedule_at(String mode, String time) {
    return '$mode v $time';
  }

  @override
  String get room_occupancy_unknown => 'Obsazenost neznámá';

  @override
  String get room_occupancy_manual => 'Ručně · automatika pozastavena';

  @override
  String get room_occupancy_automation_on => 'automatika zapnutá';

  @override
  String room_scene_run(String name) {
    return 'Spustit scénu $name';
  }

  @override
  String room_energy_open(String value) {
    return 'Energie, $value. Otevřít energii';
  }

  @override
  String room_card_idling_target(String temperature) {
    return 'V klidu, cíl $temperature';
  }

  @override
  String get room_overview_error_title => 'Místnost se nenačetla';

  @override
  String get room_overview_error_message =>
      'Brána odpověděla chybou. Hodiny a počasí fungují dál.';

  @override
  String get room_overview_try_again => 'Zkusit znovu';

  @override
  String get room_overview_empty_title => 'Není tu co ovládat';

  @override
  String get room_overview_empty_message =>
      'Světla, klima, stínění a média se tu objeví, jakmile budou v této místnosti.';

  @override
  String get room_overview_not_set_up_title => 'Místnost zatím není nastavená';

  @override
  String get room_overview_not_set_up_message =>
      'Přidejte do této místnosti zařízení v administraci a přiřaďte jim roli, pak se tu objeví.';

  @override
  String sky_room_readings(String readings) {
    return 'V místnosti: $readings';
  }

  @override
  String get lights_scenes_label => 'Světelné scény';

  @override
  String get lights_roles_title => 'Role světel';

  @override
  String lights_role_turn_on(String role) {
    return 'Zapnout $role';
  }

  @override
  String lights_role_turn_off(String role) {
    return 'Vypnout $role';
  }

  @override
  String lights_scene_run(String scene) {
    return 'Spustit scénu $scene';
  }

  @override
  String get lights_property_title => 'Vlastnost světla';

  @override
  String lights_property_choose(String property) {
    return '$property. Vybrat, co nastavit';
  }

  @override
  String get climate_aux_only_title =>
      'V této místnosti není topení ani chlazení';

  @override
  String get climate_aux_only_message =>
      'Vzduchová zařízení tu fungují samostatně.';

  @override
  String climate_aux_on_count(int on, int total) {
    return 'Zapnuto $on z $total';
  }

  @override
  String climate_aux_power(String name) {
    return 'Napájení: $name';
  }

  @override
  String climate_target_lower(String step) {
    return 'Snížit cíl o $step';
  }

  @override
  String climate_target_raise(String step) {
    return 'Zvýšit cíl o $step';
  }

  @override
  String get shading_roles_title => 'Role stínění';

  @override
  String shading_role_open(String role) {
    return 'Otevřít $role';
  }

  @override
  String shading_role_close(String role) {
    return 'Zavřít $role';
  }

  @override
  String get shading_group_label => 'Skupina stínění';

  @override
  String get shading_group_positions_differ => 'polohy se liší';

  @override
  String lights_role_lights(String role) {
    return 'Zobrazit světla: $role';
  }

  @override
  String domain_offline_count(int count) {
    return '$count offline';
  }

  @override
  String get deck_mode_status_matches => 'Odpovídá místnosti';

  @override
  String get deck_mode_status_last_applied => 'Naposledy použitý';

  @override
  String climate_open_device(String device) {
    return 'Otevřít $device';
  }

  @override
  String overlay_more_rows(int count) {
    return '+$count další';
  }

  @override
  String get overlay_try_again => 'Zkusit znovu';

  @override
  String get overlay_trying => 'Zkouším…';

  @override
  String get overlay_close => 'Zavřít';

  @override
  String get overlay_continue => 'Pokračovat';

  @override
  String get connection_banner_lost => 'Spojení ztraceno. Připojuji znovu';

  @override
  String get connection_reconnecting_title => 'Znovu se připojuji k bráně';

  @override
  String get connection_still_trying_title => 'Stále se pokouším připojit';

  @override
  String get connection_paused_message =>
      'Ovládání je pozastaveno. Hodnoty na obrazovce nemusí být aktuální.';

  @override
  String get connection_offline_title => 'Brána není dostupná';

  @override
  String connection_offline_message(String time) {
    return 'Spojení chybí déle než minutu. Naposledy připojeno v $time. Panel to dál zkouší na pozadí.';
  }

  @override
  String get connection_offline_message_unknown =>
      'Spojení chybí déle než minutu. Panel to dál zkouší na pozadí.';

  @override
  String get connection_gateway_setup => 'Nastavení brány';

  @override
  String get connection_auth_title => 'Brána tento panel už nepřijímá';

  @override
  String get connection_auth_message =>
      'Jeho přístup byl odebrán nebo byla brána resetována. Pro opětovné připojení panel znovu nastavte.';

  @override
  String get connection_auth_setup => 'Nastavit bránu';

  @override
  String get connection_network_title => 'Nelze se připojit k bráně';

  @override
  String get connection_network_message =>
      'Připojení k bráně selhalo. Zkontrolujte síť panelu a zda je brána zapnutá.';

  @override
  String get connection_server_title => 'Brána není dostupná';

  @override
  String get connection_server_message =>
      'Služba brány teď panel nemůže obsloužit. Možná se restartuje nebo probíhá údržba.';

  @override
  String get system_restart_running_title => 'Restartuji panel';

  @override
  String get system_gateway_restart_running_title => 'Restartuji bránu';

  @override
  String get system_restart_running_message =>
      'Potrvá to asi minutu. Zbytek domu dál funguje.';

  @override
  String get system_all_in_one_restart_running_message =>
      'Potrvá to asi minutu. Panel zároveň slouží jako brána, takže dům do jeho návratu nejde ovládat.';

  @override
  String get system_gateway_restart_running_message =>
      'Panel do návratu brány nemůže ovládat dům. Znovu se připojí sám.';

  @override
  String get system_power_off_running_title => 'Vypínám';

  @override
  String get system_gateway_power_off_running_title => 'Vypínám bránu';

  @override
  String get system_power_off_running_message =>
      'Obrazovka za pár sekund zhasne. Zbytek domu dál funguje.';

  @override
  String get system_all_in_one_power_off_running_message =>
      'Obrazovka za pár sekund zhasne. Panel zároveň slouží jako brána, takže dům nepůjde ovládat, dokud ho znovu nezapnete.';

  @override
  String get system_gateway_power_off_running_message =>
      'Panel nemůže ovládat dům, dokud bránu znovu nezapnete.';

  @override
  String get system_reset_running_title => 'Resetuji panel';

  @override
  String get system_gateway_reset_running_title => 'Resetuji bránu';

  @override
  String get system_reset_running_message =>
      'Nastavení tohoto panelu se mažou. Nechte ho zapnutý. Potrvá to asi dvě minuty.';

  @override
  String get system_all_in_one_reset_running_message =>
      'Nastavení tohoto panelu i brány, kterou provozuje, se mažou. Nechte ho zapnutý. Potrvá to asi dvě minuty.';

  @override
  String get system_gateway_reset_running_message =>
      'Nastavení brány se mažou. Nechte ji zapnutou.';

  @override
  String get system_reset_done_title => 'Panel byl resetován';

  @override
  String get system_gateway_reset_done_title => 'Brána byla resetována';

  @override
  String get system_reset_done_message => 'Znovu se zeptá na bránu a místnost.';

  @override
  String get system_all_in_one_reset_done_message =>
      'Panel i brána, kterou provozuje, mají zase tovární nastavení. Abyste mohli ovládat dům, nastavte je znovu.';

  @override
  String get system_gateway_reset_done_message =>
      'Brána má zase tovární nastavení. Až ji nastavíte, připojte k ní tento panel znovu.';

  @override
  String get system_restart_failed_title => 'Restart panelu selhal';

  @override
  String get system_gateway_restart_failed_title => 'Restart brány selhal';

  @override
  String get system_power_off_failed_title => 'Vypnutí panelu selhalo';

  @override
  String get system_gateway_power_off_failed_title => 'Vypnutí brány selhalo';

  @override
  String get system_action_failed_message =>
      'Akce skončila chybou dřív, než se dokončila.';

  @override
  String get system_reset_failed_title => 'Reset panelu se nedokončil';

  @override
  String get system_gateway_reset_failed_title => 'Reset brány se nedokončil';

  @override
  String get system_reset_failed_message =>
      'Některá nastavení už mohou být smazaná. Než budete pokračovat, zkontrolujte je.';

  @override
  String get system_gateway_reset_failed_message =>
      'Některá nastavení brány už mohou být smazaná. Než budete pokračovat, zkontrolujte je.';

  @override
  String get suggestion_dismiss => 'Zavřít';

  @override
  String get suggestion_apply_failed => 'Nepodařilo se to použít';

  @override
  String get suggestion_try_again => 'Zkusit znovu';

  @override
  String get security_ring_alarm => 'Poplach';

  @override
  String get security_ring_entry_delay => 'Příchodové zpoždění';

  @override
  String get security_ring_silenced => 'Poplach ztišen';

  @override
  String get security_ring_armed_home => 'Střeženo doma';

  @override
  String get security_ring_armed_away => 'Střeženo při odchodu';

  @override
  String get security_ring_armed_night => 'Střeženo v noci';

  @override
  String get security_ring_disarmed => 'Nestřeženo';

  @override
  String get security_ring_no_data => 'Bez dat';

  @override
  String security_ring_points_open(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count vstupů je otevřených',
      few: '$count vstupy jsou otevřené',
      one: '1 vstup je otevřený',
    );
    return '$_temp0';
  }

  @override
  String security_ring_points_closed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Všech $count vstupů zavřeno',
      few: 'Všechny $count vstupy zavřené',
      one: 'Vstup je zavřený',
    );
    return '$_temp0';
  }

  @override
  String security_tab_alerts_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Upozornění, $count nových',
      few: 'Upozornění, $count nová',
      one: 'Upozornění, 1 nové',
    );
    return '$_temp0';
  }

  @override
  String get security_point_open => 'Otevřeno';

  @override
  String get security_point_closed => 'Zavřeno';

  @override
  String get security_point_locked => 'Zamčeno';

  @override
  String get security_point_unlocked => 'Odemčeno';

  @override
  String get security_point_offline => 'Offline';

  @override
  String get security_point_no_data => 'Bez dat';

  @override
  String get security_points_empty_title => 'Žádné dveře ani okna';

  @override
  String get security_points_empty_message =>
      'Vstupy se zobrazí, když prostor má čidla dveří nebo oken.';

  @override
  String get security_alerts_empty_title => 'Žádná upozornění';

  @override
  String get security_alerts_empty_message => 'Nic nevyžaduje pozornost.';

  @override
  String get security_events_empty_title => 'Zatím se nic nestalo';

  @override
  String get security_events_empty_message =>
      'Zde se zobrazí změny střežení, poplachy a upozornění.';

  @override
  String get security_list_failed_title => 'Seznam se nenačetl';

  @override
  String get security_acknowledge => 'Potvrdit';

  @override
  String get security_acknowledge_all => 'Potvrdit vše';

  @override
  String get security_acknowledged => 'Potvrzeno';

  @override
  String security_acknowledge_alert(String alert) {
    return 'Potvrdit: $alert';
  }

  @override
  String get security_events_refresh => 'Obnovit události';

  @override
  String get security_back_to_alarm => 'Zpět na stav alarmu';

  @override
  String entry_locks_count(int locked, int total) {
    return 'Zamčeno $locked z $total';
  }

  @override
  String get entry_house_modes_not_set =>
      'Režimy domu: nastavte v administraci';

  @override
  String get thermostat_details => 'Podrobnosti';

  @override
  String get thermostat_details_show => 'Zobrazit podrobnosti';

  @override
  String get thermostat_details_hide => 'Skrýt podrobnosti';

  @override
  String get thermostat_details_now => 'Teď';

  @override
  String get thermostat_details_last_command => 'Poslední příkaz';

  @override
  String get thermostat_details_installers => 'Pro instalátory';

  @override
  String get thermostat_details_doing => 'Činnost';

  @override
  String get thermostat_details_target => 'Cíl';

  @override
  String get thermostat_details_mode => 'Režim';

  @override
  String get thermostat_details_room => 'Teplota v místnosti';

  @override
  String get thermostat_details_reported_mode => 'Režim na termostatu';

  @override
  String get thermostat_details_reported_heating => 'Cíl topení na termostatu';

  @override
  String get thermostat_details_reported_cooling =>
      'Cíl chlazení na termostatu';

  @override
  String get thermostat_details_last_report => 'Poslední hlášení';

  @override
  String get thermostat_details_request => 'Požadavek';

  @override
  String get thermostat_details_link => 'Propojení';

  @override
  String get thermostat_details_integration => 'Integrace';

  @override
  String get thermostat_details_regulation => 'Regulace';

  @override
  String get thermostat_details_reported => 'Hlášeno';

  @override
  String get thermostat_regulation_native => 'Samotným termostatem, v °C';

  @override
  String get thermostat_link_bound => 'Propojeno';

  @override
  String get thermostat_link_releasing => 'Uvolňuje se';

  @override
  String get thermostat_link_released => 'Uvolněno';

  @override
  String get thermostat_request_answered => 'Zodpovězeno';

  @override
  String get thermostat_request_interrupted => 'Přerušeno';

  @override
  String get thermostat_answer_accepted => 'Přijato';

  @override
  String get thermostat_answer_unknown => 'Bez odpovědi';

  @override
  String get thermostat_heating_target => 'Cíl topení';

  @override
  String get thermostat_cooling_target => 'Cíl chlazení';

  @override
  String get thermostat_activity_idle => 'Nečinný';

  @override
  String get thermostat_inside_range => 'V rozsahu · není co dělat';

  @override
  String thermostat_keeping_range(String low, String high) {
    return 'Udržuje $low–$high';
  }

  @override
  String get thermostat_sent_waiting => 'Odesláno · čeká se na termostat';

  @override
  String get thermostat_result_unknown => 'Výsledek neznámý';

  @override
  String get thermostat_note_stale =>
      'Termostat neposílá data. Ovládání je pozastavené.';

  @override
  String get thermostat_note_unknown =>
      'Termostat neodpověděl. Změna se možná neprovedla.';

  @override
  String get thermostat_note_refused => 'Termostat změnu odmítl.';

  @override
  String get thermostat_note_changed => 'Změněno mimo panel';

  @override
  String get thermostat_note_crossed =>
      'Cíl topení musí být pod cílem chlazení. Změňte ho a nastavte rozsah.';

  @override
  String get thermostat_note_start_range =>
      'Pro nastavení rozsahu nastavte cíl topení i cíl chlazení.';

  @override
  String get thermostat_reason_offline => 'Termostat je offline';

  @override
  String get thermostat_reason_link => 'Propojení s jednotkou není připravené';

  @override
  String get thermostat_reason_stale => 'Poslední hlášení je příliš staré';

  @override
  String get thermostat_reason_no_data => 'Termostat neposílá data';

  @override
  String get thermostat_reason_busy => 'Předchozí příkaz ještě běží';

  @override
  String get thermostat_note_unlinked =>
      'Termostat není propojený se svou jednotkou. Zkontrolujte ho v administraci.';

  @override
  String get thermostat_check_again => 'Zkontrolovat znovu';

  @override
  String get thermostat_turn_on => 'Zapnout';

  @override
  String thermostat_off_latch(String time) {
    return 'Vypnuto zde v $time. Zůstane vypnuté, dokud ho někdo nezapne.';
  }

  @override
  String get thermostat_presets_label => 'Předvolba komfortu';

  @override
  String get thermostat_override_label => 'Dočasná změna';

  @override
  String thermostat_override_holding(String temperature, String time) {
    return 'Drží $temperature do $time';
  }

  @override
  String thermostat_override_change(String label) {
    return '$label. Změnit dobu';
  }

  @override
  String thermostat_keep_for(String temperature) {
    return 'Držet $temperature po dobu';
  }

  @override
  String thermostat_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minut',
      few: '$count minuty',
      one: '1 minuta',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count hodin',
      few: '$count hodiny',
      one: '1 hodina',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_until(String duration, String time) {
    return '$duration · do $time';
  }

  @override
  String get thermostat_back => 'Zpět';

  @override
  String get thermostat_keep => 'Držet';

  @override
  String thermostat_rail_mode(String mode) {
    return 'Režim: $mode';
  }

  @override
  String thermostat_child_lock_state(String state) {
    return 'Dětský zámek: $state';
  }

  @override
  String get thermostat_off_latch_held =>
      'Vypnuto. Zůstane vypnuté, dokud ho někdo nezapne.';

  @override
  String get thermostat_presets_paused => 'Předvolby jsou pozastavené';

  @override
  String thermostat_members_on(String activity, int on, int total) {
    return '$activity · zapnuto $on z $total';
  }

  @override
  String thermostat_override_short(String temperature, String time) {
    return '$temperature do $time';
  }

  @override
  String thermostat_override_uncertain(String temperature) {
    return 'Drží $temperature · konec nepotvrzen';
  }

  @override
  String thermostat_rail_presets(String preset) {
    return 'Předvolba komfortu: $preset';
  }

  @override
  String get thermostat_note_floor =>
      'Podlaha je příliš teplá. Topení je vypnuté.';

  @override
  String get thermostat_note_locked =>
      'Ovládání je zamčené. Pro změny ho odemkněte.';

  @override
  String thermostat_paused_because(String reason) {
    return 'Pozastaveno · $reason';
  }

  @override
  String get thermostat_details_why => 'Proč';

  @override
  String get thermostat_details_controller => 'Regulátor';

  @override
  String get thermostat_details_floor => 'Teplota podlahy';

  @override
  String thermostat_details_member_floor(String name) {
    return '$name · podlaha';
  }

  @override
  String thermostat_details_member_dew(String name) {
    return '$name · rosný bod';
  }

  @override
  String get thermostat_details_sensor_room => 'Pokojové čidlo';

  @override
  String get thermostat_details_sensor_floor => 'Podlahové čidlo';

  @override
  String get thermostat_details_sensor_contact => 'Okenní kontakt';

  @override
  String get thermostat_controller_ready => 'Připraven';

  @override
  String get thermostat_controller_paused => 'Pozastaven';

  @override
  String get thermostat_controller_draft => 'Nenastaven';

  @override
  String get thermostat_controller_not_ready => 'Nepřipraven';

  @override
  String get thermostat_member_on => 'Zapnuto';

  @override
  String get thermostat_member_off => 'Vypnuto';

  @override
  String get thermostat_member_missing => 'Chybí';

  @override
  String get thermostat_member_unchecked => 'neověřeno';

  @override
  String get thermostat_guard_floor => 'ochrana podlahy';

  @override
  String get thermostat_guard_dew => 'ochrana rosného bodu';

  @override
  String thermostat_sensor_fresh(int seconds) {
    return 'Aktuální, před $seconds s';
  }

  @override
  String get thermostat_sensor_fresh_now => 'Aktuální';

  @override
  String get thermostat_sensor_stale => 'Příliš staré';

  @override
  String get thermostat_sensor_missing => 'Chybí';

  @override
  String get thermostat_sensor_unusable => 'Nepoužitelné';

  @override
  String get thermostat_why_off => 'Vypnuto';

  @override
  String get thermostat_why_window => 'Je otevřené okno';

  @override
  String get thermostat_why_dew => 'Ochrana rosného bodu';

  @override
  String get thermostat_why_floor => 'Podlaha je příliš teplá';

  @override
  String get thermostat_why_sensor => 'Čidlo neposílá data';

  @override
  String get thermostat_why_starting => 'Čeká se na spuštění systému';

  @override
  String get thermostat_why_setup => 'Potřebuje nastavit v administraci';

  @override
  String climate_comfort_badge(String preset) {
    return 'Předvolba komfortu: $preset. Změnit';
  }

  @override
  String get thermostat_details_relay => 'Relé';

  @override
  String get thermostat_override_end => 'Ukončit dočasnou změnu';

  @override
  String get thermostat_guard_sensor => 'čidlo bez dat';

  @override
  String get thermostat_guard_setup => 'potřebuje nastavit';

  @override
  String get energy_whole_home => 'Energie celého domu';

  @override
  String get energy_used_today => 'Spotřebováno dnes';

  @override
  String get energy_used_week => 'Spotřebováno tento týden';

  @override
  String get energy_used_month => 'Spotřebováno tento měsíc';

  @override
  String energy_state_used(String value) {
    return 'Spotřebováno $value';
  }

  @override
  String energy_net_exported(String value) {
    return '$value do sítě';
  }

  @override
  String energy_net_imported(String value) {
    return '$value ze sítě';
  }

  @override
  String get energy_loading_today => 'Načítání dneška';

  @override
  String get energy_loading_week => 'Načítání tohoto týdne';

  @override
  String get energy_loading_month => 'Načítání tohoto měsíce';

  @override
  String get energy_no_data_today => 'Pro dnešek nejsou data';

  @override
  String get energy_no_data_week => 'Pro tento týden nejsou data';

  @override
  String get energy_no_data_month => 'Pro tento měsíc nejsou data';

  @override
  String get energy_state_failed => 'Nepodařilo se načíst';

  @override
  String get energy_load_failed_title => 'Energie se nenačetla';

  @override
  String get energy_produced => 'Vyrobeno';

  @override
  String get energy_legend_used => 'Spotřeba';

  @override
  String get energy_comparison_same_short => 'Stejně';

  @override
  String get energy_no_data_title => 'Zatím žádná data o energii';

  @override
  String get energy_no_data_message => 'Za toto období nebylo nic zaznamenáno.';

  @override
  String energy_range_change(String range) {
    return 'Období: $range. Změnit';
  }

  @override
  String get energy_load_failed_message =>
      'Zkontrolujte připojení a zkuste to znovu.';

  @override
  String energy_net_surplus(String value) {
    return 'Přebytek $value';
  }

  @override
  String energy_net_deficit(String value) {
    return 'Schodek $value';
  }

  @override
  String get energy_legend_imported => 'Ze sítě';

  @override
  String get energy_legend_exported => 'Do sítě';

  @override
  String sensors_state_all_reporting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count senzorů',
      few: '$count senzory',
      one: '1 senzor',
    );
    return '$_temp0 · vše hlásí';
  }

  @override
  String sensors_state_not_reporting(int count, int silent) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count senzorů',
      few: '$count senzory',
      one: '1 senzor',
    );
    return '$_temp0 · nehlásí se: $silent';
  }

  @override
  String sensors_state_alerts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count výstrah',
      few: '$count výstrahy',
      one: '1 výstraha',
    );
    return '$_temp0';
  }

  @override
  String get sensors_filter_title => 'Zobrazit';

  @override
  String sensors_filter_change(String category) {
    return 'Filtr podle kategorie: $category';
  }

  @override
  String get sensors_filter_air_quality => 'Kvalita vzduchu';

  @override
  String get sensors_filter_presence => 'Přítomnost';

  @override
  String get sensors_load_failed_title => 'Senzory se nenačetly';

  @override
  String get media_check_again => 'Zkontrolovat znovu';

  @override
  String get media_load_failed_title => 'Média se nenačetla';

  @override
  String get media_state_reconnecting => 'Obnovování spojení';

  @override
  String get media_state_unavailable => 'Není k dispozici';

  @override
  String media_names_and(String names, String last) {
    return '$names a $last';
  }

  @override
  String media_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení neodpovědělo',
      few: '$count zařízení neodpověděla',
      one: '1 zařízení neodpovědělo',
    );
    return '$_temp0';
  }

  @override
  String media_offline_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení offline',
      one: '1 zařízení offline',
    );
    return '$_temp0';
  }

  @override
  String get media_turn_off_failed => 'Média se nevypnula';

  @override
  String get media_turn_everything_off => 'Vypnout vše';

  @override
  String get media_room_devices => 'Média v této místnosti';

  @override
  String media_room_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení',
      one: '1 zařízení',
    );
    return '$_temp0';
  }

  @override
  String get media_activity_title => 'Aktivita';

  @override
  String media_activity_change(String activity) {
    return 'Aktivita: $activity. Změnit';
  }

  @override
  String get media_playing_on => 'Přehrává se na';

  @override
  String media_source_named(String source) {
    return 'Zdroj $source';
  }

  @override
  String get media_step_done => 'Hotovo';

  @override
  String get media_step_working => 'Probíhá';

  @override
  String get media_step_waiting => 'Čeká';

  @override
  String get media_step_no_answer => 'Bez odpovědi';

  @override
  String get media_step_skipped => 'Přeskočeno';

  @override
  String media_step_power_on(String device) {
    return 'Zapnout $device';
  }

  @override
  String media_step_input(String input) {
    return 'Nastavit vstup na $input';
  }

  @override
  String media_step_volume(String volume) {
    return 'Nastavit hlasitost na $volume %';
  }

  @override
  String get media_details => 'Podrobnosti';

  @override
  String get media_role_display => 'Obraz';

  @override
  String get media_role_audio => 'Zvuk';

  @override
  String get media_role_source => 'Zdroj';

  @override
  String get media_progress => 'Pozice přehrávání';

  @override
  String media_progress_value(String position, String duration) {
    return '$position z $duration';
  }

  @override
  String get media_stop => 'Zastavit';

  @override
  String media_remote_for(String device) {
    return 'Ovladač pro $device';
  }

  @override
  String media_activity_not_started(String activityName) {
    return '$activityName: nepodařilo se spustit';
  }

  @override
  String media_activity_unconfirmed(String activityName) {
    return '$activityName: spuštění nepotvrzeno';
  }

  @override
  String get media_turn_off_unconfirmed => 'Vypnutí médií nepotvrzeno';

  @override
  String get media_gateway_error => 'Brána akci nedokončila';

  @override
  String get sensor_detail_reporting => 'Hlásí se';

  @override
  String sensor_detail_last_update(String time) {
    return 'Poslední údaj $time';
  }

  @override
  String sensor_detail_up_hour(String change) {
    return 'Za poslední hodinu o $change více';
  }

  @override
  String sensor_detail_down_hour(String change) {
    return 'Za poslední hodinu o $change méně';
  }

  @override
  String get sensor_detail_steady_hour => 'Poslední hodinu beze změny';

  @override
  String sensor_detail_since(String time) {
    return 'Od $time';
  }

  @override
  String get sensor_range_hour => 'Poslední hodina';

  @override
  String get sensor_range_day => 'Posledních 24 hodin';

  @override
  String get sensor_range_week => 'Posledních 7 dní';

  @override
  String get sensor_range_month => 'Posledních 30 dní';

  @override
  String get sensor_events_all => 'Všechny události';

  @override
  String get sensor_event_first => 'První známý údaj';

  @override
  String get sensor_history_unchanged => 'V tomto období není žádná změna';

  @override
  String get sensor_history_empty => 'Pro toto období není žádná historie';

  @override
  String get sensor_history_failed => 'Historie se nenačetla';

  @override
  String get device_state_running => 'Běží';

  @override
  String get device_state_idle => 'Nečinné';

  @override
  String get device_state_power_now => 'Aktuální příkon';

  @override
  String device_state_channels_count(int on, int total) {
    return '$on z $total';
  }

  @override
  String get device_state_channels_on => 'Zapnuté kanály';

  @override
  String device_state_channels_line(int on, int total) {
    return 'Zapnuto $on z $total';
  }

  @override
  String device_state_now(String value) {
    return 'Nyní $value';
  }

  @override
  String get device_state_fault => 'Porucha';

  @override
  String get device_state_none => 'Žádná';

  @override
  String get device_state_tamper => 'Neoprávněná manipulace';

  @override
  String get device_state_tampered => 'Narušeno';

  @override
  String get device_state_siren => 'Siréna';

  @override
  String get device_state_microphone => 'Mikrofon';

  @override
  String get device_state_last_event => 'Poslední událost';

  @override
  String get device_state_last_ring => 'Poslední zazvonění';

  @override
  String get device_state_properties => 'Vlastnosti';

  @override
  String get device_state_manufacturer => 'Výrobce';

  @override
  String get device_state_model => 'Model';

  @override
  String get device_state_serial => 'Sériové číslo';

  @override
  String get device_state_firmware => 'Firmware';

  @override
  String get device_state_hardware => 'Hardware';

  @override
  String get device_state_signal => 'Signál';

  @override
  String get device_state_connection => 'Připojení';

  @override
  String get device_state_connection_wired => 'Kabelem';

  @override
  String get device_state_mode_auto => 'Automaticky';

  @override
  String get device_state_mode_spot => 'Místní';

  @override
  String get device_state_mode_manual => 'Ručně';

  @override
  String get device_state_mode_scheduled => 'Podle plánu';

  @override
  String get input_event_pressed => 'Stisknuto';

  @override
  String get input_event_long => 'Dlouhý stisk';

  @override
  String get input_event_double => 'Dvojitý stisk';

  @override
  String get input_event_triple => 'Trojitý stisk';

  @override
  String get input_event_down => 'Drženo';

  @override
  String get input_event_up => 'Uvolněno';

  @override
  String get input_list => 'Vstupy';

  @override
  String input_read_only(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count vstupů',
      few: '$count vstupy',
      one: '1 vstup',
    );
    return 'Jen pro čtení · $_temp0';
  }

  @override
  String get valve_open_action => 'Otevřít ventil';

  @override
  String get valve_close_action => 'Zavřít ventil';

  @override
  String valve_open_confirm_title(String name) {
    return 'Otevřít $name?';
  }

  @override
  String get valve_open_confirm_message =>
      'Voda poteče hned po otevření ventilu.';

  @override
  String get sprinkler_run => 'Spustit';

  @override
  String sprinkler_run_minutes(int minutes) {
    return 'Spustit na $minutes min';
  }

  @override
  String sprinkler_run_confirm_title(String name) {
    return 'Spustit $name?';
  }

  @override
  String get sprinkler_run_confirm_message => 'Poběží, dokud ho nezastavíte.';

  @override
  String sprinkler_remaining(int minutes) {
    return 'zbývá $minutes min';
  }

  @override
  String get vacuum_start => 'Spustit';

  @override
  String get vacuum_cleaning => 'Uklízí';

  @override
  String get vacuum_vacuuming => 'Vysává';

  @override
  String get vacuum_mopping => 'Vytírá';

  @override
  String get vacuum_docking => 'Jede do doku';

  @override
  String input_number(int number) {
    return 'Vstup $number';
  }

  @override
  String device_state_channel_number(int number) {
    return 'Kanál $number';
  }

  @override
  String get camera_state_available => 'Dostupná';

  @override
  String get camera_state_in_use => 'Používá se';

  @override
  String get camera_state_unavailable => 'Nedostupná';

  @override
  String get camera_state_starting => 'Spouští se';

  @override
  String get camera_no_image => 'Bez obrazu';

  @override
  String get camera_under_a_minute_ago => 'před méně než minutou';

  @override
  String get camera_detection_person => 'Osoba';

  @override
  String get camera_detection_vehicle => 'Vozidlo';

  @override
  String get camera_detection_animal => 'Zvíře';

  @override
  String get camera_detection_package => 'Balík';

  @override
  String get camera_detection_license_plate => 'SPZ';

  @override
  String get camera_detection_face => 'Obličej';

  @override
  String get camera_detection_object => 'Objekt';

  @override
  String get camera_full_screen => 'Celá obrazovka';

  @override
  String doorbell_ringing(String time) {
    return 'Zvoní · $time';
  }

  @override
  String get doorbell_details => 'Podrobnosti';

  @override
  String get doorbell_dismiss => 'Zavřít';

  @override
  String get sensor_label_flow => 'Průtok';

  @override
  String get sensor_label_air_quality => 'Kvalita vzduchu';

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
  String get group_refresh => 'Obnovit';

  @override
  String get group_members => 'Členové';

  @override
  String get group_options => 'Možnosti';

  @override
  String group_count(int count) {
    return 'Skupina · $count zařízení';
  }

  @override
  String group_line_on(int count) {
    return 'Skupina · $count zařízení · zapnuto';
  }

  @override
  String group_line_off(int count) {
    return 'Skupina · $count zařízení · vypnuto';
  }

  @override
  String group_line_some_on(int count, int total) {
    return 'Skupina · zapnuto $count z $total';
  }

  @override
  String group_line_reporting(int count, int total) {
    return 'Skupina · hlásí $count z $total';
  }

  @override
  String group_value_for_all(String value) {
    return '$value pro všechny';
  }

  @override
  String get group_average => 'Průměr zapnutých světel';

  @override
  String get group_turn_on => 'Zapnout';

  @override
  String get group_turn_off => 'Vypnout';

  @override
  String group_lights_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count světel neodpovědělo',
      few: '$count světla neodpověděla',
      one: '1 světlo neodpovědělo',
    );
    return '$_temp0';
  }

  @override
  String group_devices_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zařízení neodpovědělo',
      few: '$count zařízení neodpověděla',
      one: '1 zařízení neodpovědělo',
    );
    return '$_temp0';
  }

  @override
  String group_not_completed(int count, int total) {
    return 'nedokončeno $count z $total';
  }

  @override
  String get group_moving => 'V pohybu';

  @override
  String get group_member_removed => 'Odebrané zařízení';

  @override
  String get group_member_unknown => 'Neznámé zařízení';

  @override
  String get group_reason_missing => 'Zařízení už neexistuje';

  @override
  String get group_reason_power_unknown => 'Nehlásí, zda je zapnuté';

  @override
  String get group_reason_no_report => 'Žádné nedávné hlášení';

  @override
  String get group_reason_incompatible => 'Neodpovídá skupině';

  @override
  String get group_reason_not_calibrated => 'Není zkalibrováno';

  @override
  String get group_reason_repair => 'Je třeba opravit v administraci';

  @override
  String get group_commands_some_off => 'Některé příkazy nejsou dostupné';

  @override
  String get group_commands_off => 'Příkazy nejsou dostupné';

  @override
  String get group_changed_note =>
      'Skupina byla změněna. Obnovte ji, abyste viděli aktuální stav.';

  @override
  String get group_load_failed => 'Skupinu se nepodařilo načíst';

  @override
  String get group_yes => 'Ano';

  @override
  String get group_no => 'Ne';

  @override
  String get virtual_measurement_quality_label => 'Kvalita';

  @override
  String get virtual_measurement_result => 'Výsledek';

  @override
  String get virtual_measurement_rounded => 'Zaokrouhleno na';

  @override
  String device_mode_named(String mode) {
    return 'Režim $mode';
  }

  @override
  String get device_target_humidity => 'Cílová vlhkost';

  @override
  String get device_water_tank_empty => 'Prázdná';

  @override
  String get device_water_tank_full => 'Plná';

  @override
  String get device_water_tank_empty_warning => 'Nádržka je prázdná';

  @override
  String get device_water_tank_full_warning => 'Nádržka je plná';

  @override
  String get device_filter_warning => 'Vyměňte filtr';

  @override
  String get thermostat_fan_speed => 'Rychlost ventilátoru';

  @override
  String thermostat_fan_state(String speed) {
    return 'ventilátor: $speed';
  }

  @override
  String thermostat_rail_fan(String speed) {
    return 'Rychlost ventilátoru: $speed';
  }

  @override
  String get heating_unit_output => 'Výkon';

  @override
  String get lock_unlock_action => 'Odemknout';

  @override
  String lock_unlock_confirm_title(String name) {
    return 'Odemknout $name?';
  }

  @override
  String lock_unlock_named(String name) {
    return 'Odemknout $name';
  }

  @override
  String master_rooms_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count místností',
      few: '$count místnosti',
      one: '1 místnost',
    );
    return '$_temp0';
  }

  @override
  String master_devices_online_of(int online, int total) {
    return 'Online $online z $total zařízení';
  }

  @override
  String get master_devices_online => 'Zařízení online';

  @override
  String master_room_online(int online, int total) {
    return '$online/$total online';
  }

  @override
  String get master_error_title => 'Domácnost se nenačetla';

  @override
  String get master_error_message =>
      'Brána odpověděla chybou. Zkuste to znovu, nebo přejeďte na Zabezpečení.';

  @override
  String get master_no_rooms_title => 'Zatím žádné místnosti';

  @override
  String get master_no_rooms_message =>
      'Přidejte místnosti v administraci a zobrazí se zde.';

  @override
  String get dashboard_empty_title => 'Zatím žádné dlaždice';

  @override
  String get dashboard_empty_message =>
      'Přidejte je na tuto stránku v administraci.';

  @override
  String get dashboard_cards_empty_title => 'Zatím žádné karty';

  @override
  String get dashboard_cards_empty_message =>
      'Přidejte je na tuto stránku v administraci.';

  @override
  String get dashboard_missing_title => 'Tato stránka už neexistuje';

  @override
  String get dashboard_missing_message =>
      'Byla odebrána v administraci. Přejeďte na jinou stránku.';

  @override
  String get tile_device_missing => 'Zařízení nenalezeno';

  @override
  String get tile_scene_missing => 'Scéna nenalezena';

  @override
  String get tile_unsupported => 'Neznámá dlaždice';

  @override
  String get tile_check_admin => 'Zkontrolujte v administraci';

  @override
  String get tile_scene_run => 'Spustit';

  @override
  String get tile_scene_running => 'Spouští se…';

  @override
  String get tile_scene_active => 'Aktivní';

  @override
  String get tile_scene_off => 'Vypnutá';

  @override
  String get tile_open_details => 'otevřít detail';

  @override
  String tile_weather_open(String condition, String temperature) {
    return 'Počasí, $condition, $temperature. Otevřít předpověď';
  }

  @override
  String get tile_weather_no_data => 'Bez údajů o počasí';

  @override
  String tile_weather_range(String high, String low) {
    return 'Max. $high · min. $low';
  }

  @override
  String get tile_forecast_open => 'Předpověď. Otevřít předpověď';

  @override
  String get settings_close => 'Zavřít nastavení';

  @override
  String get settings_display_settings_theme_light => 'Světlý';

  @override
  String get settings_display_settings_theme_dark => 'Tmavý';

  @override
  String settings_duration_seconds(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sekund',
      few: '$count sekundy',
      one: '1 sekunda',
    );
    return '$_temp0';
  }

  @override
  String settings_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minut',
      few: '$count minuty',
      one: '1 minuta',
    );
    return '$_temp0';
  }

  @override
  String get settings_voice_activation_no_microphone =>
      'Tento panel nemá mikrofon';

  @override
  String get settings_voice_activation_microphone_off =>
      'Mikrofon je vypnutý. Zapněte ho v nastavení Zvuk';

  @override
  String get settings_voice_activation_status_unavailable => 'Nedostupné';

  @override
  String get settings_voice_activation_status_paused => 'Pozastaveno';

  @override
  String get settings_weather_settings_no_locations_title =>
      'Žádná místa pro počasí';

  @override
  String get settings_weather_settings_no_locations_message =>
      'Přidejte místo v administraci a vyberte ho zde.';

  @override
  String get settings_weather_settings_error_title =>
      'Místa pro počasí se nenačetla';

  @override
  String get settings_weather_settings_error_message =>
      'Seznam se nepodařilo načíst. Zkuste to znovu.';

  @override
  String get settings_about_version => 'Verze';

  @override
  String settings_about_memory_value(String used, String total) {
    return '$used z $total MB';
  }

  @override
  String get settings_about_error_title => 'Údaje o panelu se nenačetly';

  @override
  String get settings_about_error_message =>
      'Nepodařilo se je načíst. Panel sám funguje dál.';

  @override
  String get settings_maintenance_restart_button => 'Restartovat';

  @override
  String get settings_maintenance_factory_reset_button => 'Obnovit';

  @override
  String get settings_maintenance_factory_reset_confirm => 'Obnovit panel';

  @override
  String get weather_detail_title => 'Počasí';

  @override
  String get weather_detail_not_configured_message =>
      'Přidejte místo pro počasí v administraci.';

  @override
  String get weather_detail_error_title => 'Počasí se nenačetlo';

  @override
  String get weather_detail_error_message =>
      'Nepodařilo se ho načíst. Zkuste to znovu.';

  @override
  String get weather_detail_no_data_message =>
      'Zobrazí se tu, až ho brána pošle.';

  @override
  String get weather_detail_feels_like => 'Pocitově';

  @override
  String get weather_detail_wind => 'Vítr';

  @override
  String get weather_detail_humidity => 'Vlhkost';

  @override
  String weather_detail_sunrise_at(String time) {
    return 'Východ $time';
  }

  @override
  String weather_detail_sunset_at(String time) {
    return 'Západ $time';
  }

  @override
  String get startup_loading_title => 'Spouštění';

  @override
  String get discovery_select_found => 'Tyto brány byly nalezeny ve vaší síti.';

  @override
  String get discovery_list_label => 'Brány';

  @override
  String get room_selection_hint =>
      'Zóny a panely pro celou domácnost se přiřazují v administraci.';

  @override
  String get room_selection_list_label => 'Místnosti';

  @override
  String get room_selection_check_again => 'Zkontrolovat znovu';

  @override
  String get room_selection_check_failed =>
      'Místnosti se nenačetly. Zkuste to znovu.';

  @override
  String get signage_default_title => 'Informační tabule';

  @override
  String get signage_announcements => 'Oznámení';

  @override
  String get signage_announcements_empty => 'Žádná aktuální oznámení';

  @override
  String get signage_announcements_empty_hint =>
      'Nová oznámení se zobrazí zde.';

  @override
  String get signage_announcements_not_set_up => 'Oznámení nejsou nastavena';
}
