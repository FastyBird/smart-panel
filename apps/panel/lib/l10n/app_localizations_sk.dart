// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Slovak (`sk`).
class AppLocalizationsSk extends AppLocalizations {
  AppLocalizationsSk([String locale = 'sk']) : super(locale);

  @override
  String get value_not_available => 'N/A';

  @override
  String get value_not_set => 'Nenastavené';

  @override
  String get value_loading => 'Načítanie';

  @override
  String get information => 'Informácia';

  @override
  String get warning => 'Varovanie';

  @override
  String get error => 'Chyba';

  @override
  String get action_failed => 'Akciu sa nepodarilo spracovať';

  @override
  String get action_retry => 'Opakovať';

  @override
  String domain_data_load_failed(String domain) {
    return 'Nepodarilo sa načítať $domain';
  }

  @override
  String get domain_data_load_failed_description =>
      'Nepodarilo sa načítať dáta. Skontrolujte pripojenie a skúste to znova.';

  @override
  String get domain_not_configured_subtitle => 'Nenakonfigurované';

  @override
  String get services_not_available => 'Služby nie sú k dispozícii';

  @override
  String get button_ok => 'OK';

  @override
  String get button_cancel => 'Zrušiť';

  @override
  String get button_close => 'Zavrieť';

  @override
  String get button_confirm => 'Potvrdiť';

  @override
  String get button_done => 'Hotovo';

  @override
  String get unit_system_default => 'Predvolené systémom';

  @override
  String get unit_celsius => 'Celzia (°C)';

  @override
  String get unit_fahrenheit => 'Fahrenheit (°F)';

  @override
  String get unit_wind_speed_ms => 'Metre za sekundu (m/s)';

  @override
  String get unit_wind_speed_kmh => 'Kilometre za hodinu (km/h)';

  @override
  String get unit_wind_speed_mph => 'Míle za hodinu (mph)';

  @override
  String get unit_wind_speed_knots => 'Uzly (kn)';

  @override
  String get unit_pressure_hpa => 'Hektopascal (hPa)';

  @override
  String get unit_pressure_mbar => 'Milibar (mbar)';

  @override
  String get unit_pressure_inhg => 'Palce ortuti (inHg)';

  @override
  String get unit_pressure_mmhg => 'Milimetre ortuti (mmHg)';

  @override
  String get unit_precipitation_mm => 'Milimetre (mm)';

  @override
  String get unit_precipitation_inches => 'Palce (in)';

  @override
  String get unit_distance_km => 'Kilometre (km)';

  @override
  String get unit_distance_miles => 'Míle (mi)';

  @override
  String get unit_distance_meters => 'Metre (m)';

  @override
  String get unit_distance_feet => 'Stopy (ft)';

  @override
  String get time_format_12h => '12 hodinový';

  @override
  String get time_format_24h => '24 hodinový';

  @override
  String get day_monday => 'Pondelok';

  @override
  String get day_tuesday => 'Utorok';

  @override
  String get day_wednesday => 'Streda';

  @override
  String get day_thursday => 'Štvrtok';

  @override
  String get day_friday => 'Piatok';

  @override
  String get day_saturday => 'Sobota';

  @override
  String get day_sunday => 'Nedeľa';

  @override
  String get day_monday_short => 'Po';

  @override
  String get day_tuesday_short => 'Ut';

  @override
  String get day_wednesday_short => 'St';

  @override
  String get day_thursday_short => 'Št';

  @override
  String get day_friday_short => 'Pi';

  @override
  String get day_saturday_short => 'So';

  @override
  String get day_sunday_short => 'Ne';

  @override
  String get message_error_device_not_found_title => 'Zariadenie nenájdené!';

  @override
  String get message_error_device_not_found_description =>
      'Požadované zariadenie sa nenašlo v aplikácii.';

  @override
  String get device_status_offline => 'Offline';

  @override
  String get device_offline_message => 'Zariadenie je offline';

  @override
  String get device_offline_title => 'Zariadenie je offline';

  @override
  String get device_offline_description =>
      'Nie je možné komunikovať s týmto zariadením. Skontrolujte, či je zariadenie zapnuté a pripojené k sieti.';

  @override
  String get device_offline_retry => 'Skúsiť znova';

  @override
  String device_offline_last_seen(String time) {
    return 'Naposledy videné $time';
  }

  @override
  String device_offline_line(String time) {
    return 'Offline · naposledy videné $time';
  }

  @override
  String get device_offline_paused =>
      'Ovládanie je pozastavené, kým sa zariadenie nevráti';

  @override
  String get device_offline_paused_short => 'Ovládanie pozastavené';

  @override
  String get device_channels => 'Kanály';

  @override
  String get device_detail_no_controls =>
      'Toto zariadenie nemá žiadne ovládanie';

  @override
  String get lighting_group_command => 'Príkaz skupine';

  @override
  String get media_status_paused => 'Pozastavené';

  @override
  String get media_status_stopped => 'Zastavené';

  @override
  String get media_muted => 'Stlmené';

  @override
  String get media_brightness => 'Jas';

  @override
  String get control_decrease => 'Znížiť';

  @override
  String get control_increase => 'Zvýšiť';

  @override
  String mode_chip_label(String title, String mode) {
    return '$title: $mode';
  }

  @override
  String get mode_title_lights => 'Režim svetiel';

  @override
  String get mode_title_climate => 'Režim klímy';

  @override
  String get mode_title_shading => 'Režim tienenia';

  @override
  String get mode_title_energy => 'Rozsah energie';

  @override
  String dial_now(String value) {
    return 'Teraz $value';
  }

  @override
  String get dial_heat_setpoint => 'Teplota kúrenia';

  @override
  String get dial_cool_setpoint => 'Teplota chladenia';

  @override
  String get dial_target_temperature => 'Cieľová teplota';

  @override
  String get dial_target_value => 'Cieľová hodnota';

  @override
  String get control_state_pending => 'Odosielanie';

  @override
  String get control_state_unconfirmed => 'Nepotvrdené';

  @override
  String devices_offline_skipped(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Preskočených $count offline zariadení',
      few: 'Preskočené $count offline zariadenia',
      one: 'Preskočené 1 offline zariadenie',
    );
    return '$_temp0';
  }

  @override
  String get all_devices_offline => 'Všetky zariadenia sú offline';

  @override
  String get time_ago_just_now => 'práve teraz';

  @override
  String time_ago_minutes(int count) {
    return 'pred $count min';
  }

  @override
  String time_ago_hours(int count) {
    return 'pred $count h';
  }

  @override
  String time_ago_days(int count) {
    return 'pred $count d';
  }

  @override
  String time_ago_medium_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'pred $count minútami',
      few: 'pred $count minútami',
      one: 'pred 1 minútou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'pred $count hodinami',
      few: 'pred $count hodinami',
      one: 'pred 1 hodinou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'pred $count dňami',
      few: 'pred $count dňami',
      one: 'pred 1 dňom',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'pred $count minútami',
      few: 'pred $count minútami',
      one: 'pred 1 minútou',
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
      other: '$minutes minútami',
      few: '$minutes minútami',
      one: '1 minútou',
    );
    return 'pred $_temp0 $_temp1';
  }

  @override
  String time_ago_full_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'pred $count hodinami',
      few: 'pred $count hodinami',
      one: 'pred 1 hodinou',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_days_hours(int days, int hours) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days dňami',
      few: '$days dňami',
      one: '1 dňom',
    );
    String _temp1 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours hodinami',
      few: '$hours hodinami',
      one: '1 hodinou',
    );
    return 'pred $_temp0 $_temp1';
  }

  @override
  String time_ago_full_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'pred $count dňami',
      few: 'pred $count dňami',
      one: 'pred 1 dňom',
    );
    return '$_temp0';
  }

  @override
  String get device_config_issue => 'Problém s konfiguráciou';

  @override
  String get device_details => 'Podrobnosti zariadenia';

  @override
  String get electrical_energy_consumption_title => 'Spotreba energie';

  @override
  String get electrical_energy_consumption_description =>
      'Celková spotreba energie v priebehu času.';

  @override
  String get electrical_energy_average_power_title => 'Priemerný výkon';

  @override
  String get electrical_energy_average_power_description =>
      'Priemerný odber výkonu za posledný interval hlásenia.';

  @override
  String get electrical_generation_production_title => 'Výroba energie';

  @override
  String get electrical_generation_production_description =>
      'Celková energia vyrobená zdrojom výroby.';

  @override
  String get electrical_generation_power_title => 'Výkon výroby';

  @override
  String get electrical_generation_power_description =>
      'Aktuálny výkon zo zdroja výroby.';

  @override
  String get electrical_power_current_title => 'Prúd';

  @override
  String get electrical_power_current_description => 'Koľko elektriny preteká.';

  @override
  String get electrical_power_voltage_title => 'Napätie';

  @override
  String get electrical_power_voltage_description => 'Sila elektriny.';

  @override
  String get electrical_power_power_title => 'Výkon';

  @override
  String get electrical_power_power_description =>
      'Koľko energie sa práve spotrebúva.';

  @override
  String get electrical_power_frequency_title => 'Frekvencia';

  @override
  String get electrical_power_frequency_description =>
      'Ako stabilná je elektrina.';

  @override
  String get electrical_power_over_current_title => 'Preťaženie prúdu';

  @override
  String get electrical_power_over_current_description =>
      'Varovanie: Príliš veľký prúd.';

  @override
  String get electrical_power_over_voltage_title => 'Prepätie';

  @override
  String get electrical_power_over_voltage_description =>
      'Varovanie: Elektrina je príliš silná.';

  @override
  String get electrical_power_over_power_title => 'Preťaženie výkonu';

  @override
  String get electrical_power_over_power_description =>
      'Varovanie: Spotreba energie je príliš vysoká.';

  @override
  String get light_state_on => 'Zapnuté';

  @override
  String get light_state_on_description => 'Svetlo svieti';

  @override
  String get light_state_off => 'Vypnuté';

  @override
  String get light_state_failed => 'Zlyhalo';

  @override
  String get light_state_off_description => 'Svetlo nesvieti';

  @override
  String get light_state_brightness_description => 'Aktuálny jas.';

  @override
  String get light_state_mixed_description => 'Zariadenia majú rôzne hodnoty.';

  @override
  String get light_state_syncing_description => 'Synchronizácia zariadení...';

  @override
  String get light_state_not_synced_description =>
      'Zariadenia nie sú synchronizované';

  @override
  String get light_role_main => 'Hlavné';

  @override
  String get light_role_task => 'Pracovné';

  @override
  String get light_role_ambient => 'Okolitné';

  @override
  String get light_role_accent => 'Akcentové';

  @override
  String get light_role_night => 'Nočné';

  @override
  String get light_role_other => 'Ostatné';

  @override
  String get light_role_hidden => 'Skryté';

  @override
  String get light_role_on_description => 'Svetlá svietia';

  @override
  String get light_role_off_description => 'Svetlá nesvietia';

  @override
  String get light_role_not_synced_description => 'Synchronizácia zlyhala';

  @override
  String get light_role_syncing_description => 'Prebieha synchronizácia';

  @override
  String get light_role_mixed_description => 'Svetlá majú rôzne hodnoty';

  @override
  String get light_state_out_of_sync => 'Nesynchronizované';

  @override
  String get light_mode_off => 'Vypnuté';

  @override
  String get light_mode_on => 'Zapnuté';

  @override
  String get light_mode_brightness => 'Jas';

  @override
  String get light_mode_color => 'Farba';

  @override
  String get light_mode_temperature => 'Teplota';

  @override
  String get light_mode_saturation => 'Sýtosť';

  @override
  String get light_mode_white => 'Biele';

  @override
  String get light_mode_swatches => 'Palety';

  @override
  String get lights_more_scenes => 'Viac scén';

  @override
  String get thermostat_state_title => 'Stav termostatu';

  @override
  String get thermostat_state_configured_temperature_description =>
      'Nastavená teplota.';

  @override
  String get thermostat_state_current_temperature_description =>
      'Aktuálna teplota miestnosti.';

  @override
  String get thermostat_state_current_humidity_description =>
      'Aktuálna vlhkosť miestnosti.';

  @override
  String get thermostat_child_lock_title => 'Detská poistka';

  @override
  String get thermostat_openings_state_title => 'Okno je otvorené.';

  @override
  String get thermostat_openings_state_description => 'Termostat je vypnutý.';

  @override
  String get contact_sensor_window => 'Okno';

  @override
  String get contact_sensor_open => 'Otvorené';

  @override
  String get contact_sensor_closed => 'Zatvorené';

  @override
  String get leak_sensor_detected => 'Detekovaný';

  @override
  String get leak_sensor_dry => 'Sucho';

  @override
  String get thermostat_lock_locked => 'Zamknuté';

  @override
  String get thermostat_lock_unlocked => 'Odomknuté';

  @override
  String get thermostat_mode_label => 'Režim';

  @override
  String get thermostat_mode_off => 'Vypnuté';

  @override
  String get thermostat_mode_heat => 'Kúrenie';

  @override
  String get thermostat_mode_cool => 'Chladenie';

  @override
  String get thermostat_mode_auto => 'Automaticky';

  @override
  String get thermostat_mode_manual => 'Ručne';

  @override
  String get thermostat_min => 'min';

  @override
  String get thermostat_max => 'max';

  @override
  String get thermostat_target_label => 'Cieľ';

  @override
  String get thermostat_state_off => 'Vypnuté';

  @override
  String get thermostat_state_heating => 'Kúrenie';

  @override
  String thermostat_state_heating_to(String temperature) {
    return 'Kúrenie na $temperature';
  }

  @override
  String get thermostat_state_cooling => 'Chladenie';

  @override
  String thermostat_state_cooling_to(String temperature) {
    return 'Chladenie na $temperature';
  }

  @override
  String get thermostat_state_idling => 'V pokoji';

  @override
  String thermostat_state_idle_at(String temperature) {
    return 'V pokoji na $temperature';
  }

  @override
  String get thermostat_with_invalid_configuration =>
      'Zariadenie termostatu je nesprávne nakonfigurované.';

  @override
  String get on_state_on => 'Zapnuté';

  @override
  String get on_state_off => 'Vypnuté';

  @override
  String get power_hint_tap_to_turn_on => 'Klepnutím zapnete';

  @override
  String get power_hint_tap_to_turn_off => 'Klepnutím vypnete';

  @override
  String get settings_general_settings_title => 'Nastavenia';

  @override
  String get settings_general_settings_button_display_settings => 'Displej';

  @override
  String get settings_general_settings_button_language_settings => 'Jazyk';

  @override
  String get settings_general_settings_button_audio_settings => 'Zvuk';

  @override
  String get settings_general_settings_button_weather_settings => 'Počasie';

  @override
  String get settings_general_settings_button_about => 'O aplikácii';

  @override
  String get settings_general_settings_button_maintenance => 'Údržba';

  @override
  String get settings_general_settings_button_voice_activation =>
      'Hlasová aktivácia';

  @override
  String get settings_voice_activation_settings_title => 'Hlasová aktivácia';

  @override
  String get settings_voice_activation_enable_label => 'Aktivačná fráza';

  @override
  String get settings_voice_activation_enable_description =>
      'Odošle reč po tejto fráze';

  @override
  String get settings_voice_activation_manual => 'Použite mikrofón v Buddy';

  @override
  String get settings_voice_activation_model_failed =>
      'Chyba modelu. Použite mikrofón v Buddy';

  @override
  String get settings_voice_activation_input_failed =>
      'Overte prístup k mikrofónu';

  @override
  String get settings_voice_activation_status_label => 'Stav';

  @override
  String get settings_voice_activation_status_stopped => 'Zastavené';

  @override
  String get settings_voice_activation_status_listening => 'Počúva';

  @override
  String get settings_voice_activation_status_recording => 'Nahráva';

  @override
  String get settings_voice_activation_status_processing => 'Spracúva';

  @override
  String get settings_weather_settings_title => 'Počasie';

  @override
  String get settings_maintenance_title => 'Údržba';

  @override
  String get settings_maintenance_restart_title => 'Reštartovať panel';

  @override
  String get settings_maintenance_restart_description =>
      'Reštartuje sa aj brána na ňom';

  @override
  String get settings_maintenance_restart_confirm_title =>
      'Reštartovať tento panel?';

  @override
  String get settings_maintenance_restart_confirm_description =>
      'Reštartuje sa aj brána na ňom, takže dom asi minútu nepôjde ovládať.';

  @override
  String get settings_maintenance_power_off_title => 'Vypnúť';

  @override
  String get settings_maintenance_power_off_description =>
      'Zastaví sa aj brána. Znova sa zapne až po odpojení a opätovnom pripojení napájania';

  @override
  String get settings_maintenance_power_off_confirm_title =>
      'Vypnúť tento panel?';

  @override
  String get settings_maintenance_power_off_confirm_description =>
      'Zastaví sa aj brána na ňom, takže dom nepôjde ovládať, kým sa znova nezapne. Zapne sa až po odpojení a opätovnom pripojení napájania.';

  @override
  String get settings_maintenance_factory_reset_title =>
      'Továrenské nastavenia';

  @override
  String get settings_maintenance_factory_reset_description =>
      'Vymaže panel aj jeho bránu';

  @override
  String get settings_maintenance_factory_reset_confirm_title =>
      'Obnoviť tento panel?';

  @override
  String get settings_maintenance_factory_reset_confirm_description =>
      'Vymaže všetky údaje na tomto paneli aj na jeho bráne. Nedá sa to vrátiť.';

  @override
  String get android_home_title => 'Plocha Androidu';

  @override
  String get android_home_choose => 'Vybrať';

  @override
  String get android_home_offer =>
      'Ponúknuť Smart Panel ako plochu? Vyberte ho v Androide. Pre návrat tu vyberte pôvodnú aplikáciu.';

  @override
  String get android_home_locked => 'Plocha Androidu po odomknutí';

  @override
  String get android_home_unavailable => 'Nastavenia plochy sú nedostupné';

  @override
  String get startup_retry_message =>
      'Panel sa ďalej pokúša pripojiť. Skontrolujte sieť a bránu.';

  @override
  String get startup_gateway_changed =>
      'Adresa pôvodnej brány chýba alebo sa zmenila. Spárujte panel znova.';

  @override
  String get startup_forget_failed =>
      'Párovanie sa nepodarilo odstrániť. Skúste nastavenie znova.';

  @override
  String get startup_registration_closed =>
      'V administrácii zapnite „Povoliť pripojenie“ a skúste to znova.';

  @override
  String get startup_registration_conflict =>
      'Panel už je zaregistrovaný. Požiadajte správcu o kontrolu registrácie.';

  @override
  String get startup_forget_gateway =>
      'Zabudnúť bránu a znova spárovať panel? Obnoví sa aj predvolený jazyk, motív, farba zvýraznenia a nastavenie vypínania displeja.';

  @override
  String get settings_maintenance_system_heading => 'Systém';

  @override
  String get settings_maintenance_danger_heading => 'Nebezpečné';

  @override
  String get settings_maintenance_restart_display_description =>
      'Reštartuje sa len tento displej';

  @override
  String get settings_maintenance_restart_display_confirm_title =>
      'Reštartovať tento panel?';

  @override
  String get settings_maintenance_restart_display_confirm_description =>
      'Reštartuje sa len tento displej. Trvá to asi minútu.';

  @override
  String get settings_maintenance_power_off_display_description =>
      'Znova sa zapne až po odpojení a opätovnom pripojení napájania';

  @override
  String get settings_maintenance_power_off_display_confirm_title =>
      'Vypnúť tento panel?';

  @override
  String get settings_maintenance_power_off_display_confirm_description =>
      'Znova sa zapne až po odpojení a opätovnom pripojení napájania. Zvyšok domu funguje ďalej.';

  @override
  String get settings_maintenance_factory_reset_display_description =>
      'Opustí bránu a zabudne miestnosť';

  @override
  String get settings_maintenance_factory_reset_display_confirm_title =>
      'Obnoviť tento panel?';

  @override
  String get settings_maintenance_factory_reset_display_confirm_description =>
      'Opustí bránu, zabudne svoju miestnosť a vymaže všetky údaje na tomto paneli. Zariadenia zostanú bez zmeny. Nedá sa to vrátiť.';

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
  String get settings_display_settings_theme_mode_title => 'Motív';

  @override
  String get settings_display_settings_accent_title => 'Farba zvýraznenia';

  @override
  String get settings_display_settings_accent_preview => 'Náhľad';

  @override
  String get settings_display_settings_accent_preview_button => 'Potvrdiť';

  @override
  String get settings_display_settings_accent_preview_chip => 'Vybrané';

  @override
  String get accent_blue => 'Modrá';

  @override
  String get accent_teal => 'Modrozelená';

  @override
  String get accent_sage => 'Šalviová';

  @override
  String get accent_terracotta => 'Terakotová';

  @override
  String get accent_rose => 'Ružová';

  @override
  String get accent_violet => 'Fialová';

  @override
  String get accent_sand => 'Piesková';

  @override
  String get accent_graphite => 'Grafitová';

  @override
  String get settings_display_settings_brightness_title => 'Jas';

  @override
  String get settings_display_settings_screen_lock_title =>
      'Oneskorenie zámku obrazovky';

  @override
  String get settings_display_settings_screen_saver_title => 'Šetrič obrazovky';

  @override
  String get settings_display_settings_screen_saver_description =>
      'Preklápacie hodiny po oneskorení zámku';

  @override
  String get settings_display_settings_doorbell_overlay_title =>
      'Zobraziť zvonenie pri dverách';

  @override
  String get settings_display_settings_doorbell_overlay_description =>
      'Keď niekto zazvoní, prebudiť displej a zobraziť kameru zvončeka.';

  @override
  String get settings_display_settings_screen_power_off_title =>
      'Vypnutie obrazovky';

  @override
  String get settings_display_settings_screen_power_off_description =>
      'Vypnúť displej po uzamknutí obrazovky.';

  @override
  String get settings_display_settings_unit_overrides_section => 'Jednotky';

  @override
  String get settings_display_settings_temperature_unit_title => 'Teplota';

  @override
  String get settings_display_settings_wind_speed_unit_title => 'Vietor';

  @override
  String get settings_display_settings_pressure_unit_title => 'Tlak';

  @override
  String get settings_display_settings_precipitation_unit_title => 'Zrážky';

  @override
  String get settings_display_settings_distance_unit_title => 'Vzdialenosť';

  @override
  String get settings_audio_settings_title => 'Zvuk';

  @override
  String get settings_audio_settings_speaker_title => 'Reproduktor';

  @override
  String get settings_audio_settings_speaker_volume_title => 'Hlasitosť';

  @override
  String get settings_audio_settings_microphone_title => 'Mikrofón';

  @override
  String get settings_audio_settings_microphone_volume_title => 'Úroveň vstupu';

  @override
  String get settings_audio_settings_no_support =>
      'Tento displej nepodporuje zvukový vstup ani výstup.';

  @override
  String get settings_about_title => 'O aplikácii';

  @override
  String get settings_about_developed_by_heading => 'Vývojár';

  @override
  String get settings_about_license_heading => 'Licencia';

  @override
  String get settings_about_show_license_button => 'Zobraziť';

  @override
  String get settings_about_ip_address_title => 'IP adresa';

  @override
  String get settings_about_mac_address_title => 'MAC adresa';

  @override
  String get settings_about_cpu_usage_title => 'CPU';

  @override
  String get settings_about_memory_usage_title => 'Pamäť';

  @override
  String get weather_forecast_title => 'Predpoveď počasia';

  @override
  String get weather_forecast_feels_like => 'Pocitová teplota:';

  @override
  String get weather_forecast_humidity => 'Vlhkosť:';

  @override
  String get weather_detail_rain => 'Dážď';

  @override
  String get weather_detail_snow => 'Sneh';

  @override
  String get weather_detail_sunrise => 'Východ slnka';

  @override
  String get weather_detail_sunset => 'Západ slnka';

  @override
  String get weather_detail_forecast => 'Predpoveď';

  @override
  String get weather_detail_not_configured => 'Počasie nie je nastavené';

  @override
  String get weather_detail_today => 'Dnes';

  @override
  String get weather_detail_hourly_forecast => 'Hodinová predpoveď';

  @override
  String get weather_condition_thunderstorm_with_light_rain =>
      'Búrka s ľahkým dažďom';

  @override
  String get weather_condition_thunderstorm_with_rain => 'Búrka s dažďom';

  @override
  String get weather_condition_thunderstorm_with_heavy_rain =>
      'Búrka s prudkým dažďom';

  @override
  String get weather_condition_light_thunderstorm => 'Slabá búrka';

  @override
  String get weather_condition_thunderstorm => 'Búrka';

  @override
  String get weather_condition_heavy_thunderstorm => 'Silná búrka';

  @override
  String get weather_condition_ragged_thunderstorm => 'Nepravidelná búrka';

  @override
  String get weather_condition_thunderstorm_with_light_drizzle =>
      'Búrka s ľahkým mrholením';

  @override
  String get weather_condition_thunderstorm_with_drizzle => 'Búrka s mrholením';

  @override
  String get weather_condition_thunderstorm_with_heavy_drizzle =>
      'Búrka s hustým mrholením';

  @override
  String get weather_condition_light_intensity_drizzle => 'Ľahké mrholenie';

  @override
  String get weather_condition_drizzle => 'Mrholenie';

  @override
  String get weather_condition_heavy_intensity_drizzle => 'Husté mrholenie';

  @override
  String get weather_condition_light_intensity_drizzle_rain =>
      'Ľahké mrholenie prechádzajúce do dažďa';

  @override
  String get weather_condition_drizzle_rain => 'Mrholenie s dažďom';

  @override
  String get weather_condition_heavy_intensity_drizzle_rain =>
      'Husté mrholenie prechádzajúce do dažďa';

  @override
  String get weather_condition_shower_rain_and_drizzle =>
      'Prehánky s mrholením';

  @override
  String get weather_condition_heavy_shower_rain_and_drizzle =>
      'Silné prehánky s mrholením';

  @override
  String get weather_condition_shower_drizzle => 'Prehánkové mrholenie';

  @override
  String get weather_condition_light_rain => 'Ľahký dážď';

  @override
  String get weather_condition_moderate_rain => 'Mierny dážď';

  @override
  String get weather_condition_heavy_intensity_rain => 'Silný dážď';

  @override
  String get weather_condition_very_heavy_rain => 'Veľmi silný dážď';

  @override
  String get weather_condition_extreme_rain => 'Extrémny dážď';

  @override
  String get weather_condition_freezing_rain => 'Mrznúci dážď';

  @override
  String get weather_condition_light_intensity_shower_rain =>
      'Ľahké dažďové prehánky';

  @override
  String get weather_condition_shower_rain => 'Dažďové prehánky';

  @override
  String get weather_condition_heavy_intensity_shower_rain =>
      'Silné dažďové prehánky';

  @override
  String get weather_condition_ragged_shower_rain =>
      'Nepravidelné dažďové prehánky';

  @override
  String get weather_condition_light_snow => 'Ľahký sneh';

  @override
  String get weather_condition_snow => 'Sneh';

  @override
  String get weather_condition_heavy_snow => 'Silný sneh';

  @override
  String get weather_condition_sleet => 'Snehová krúpava';

  @override
  String get weather_condition_light_shower_sleet =>
      'Ľahké prehánky so snehovou krúpavou';

  @override
  String get weather_condition_shower_sleet => 'Prehánky so snehovou krúpavou';

  @override
  String get weather_condition_light_rain_and_snow => 'Ľahký dážď so snehom';

  @override
  String get weather_condition_rain_and_snow => 'Dážď so snehom';

  @override
  String get weather_condition_light_shower_snow => 'Ľahké snehové prehánky';

  @override
  String get weather_condition_shower_snow => 'Snehové prehánky';

  @override
  String get weather_condition_heavy_shower_snow => 'Silné snehové prehánky';

  @override
  String get weather_condition_mist => 'Hmla';

  @override
  String get weather_condition_smoke => 'Dym';

  @override
  String get weather_condition_haze => 'Opar';

  @override
  String get weather_condition_fog => 'Hustá hmla';

  @override
  String get weather_condition_sand => 'Piesok';

  @override
  String get weather_condition_dust => 'Prach';

  @override
  String get weather_condition_volcanic_ash => 'Sopečný popol';

  @override
  String get weather_condition_squalls => 'Nárazový vietor';

  @override
  String get weather_condition_tornado => 'Tornádo';

  @override
  String get weather_condition_clear_sky => 'Jasná obloha';

  @override
  String get weather_condition_few_clouds => 'Málo oblačnosti';

  @override
  String get weather_condition_scattered_clouds => 'Rozptýlená oblačnosť';

  @override
  String get weather_condition_broken_clouds => 'Polojasno';

  @override
  String get weather_condition_overcast_clouds => 'Zamračené';

  @override
  String get weather_condition_unknown => 'Neznáme';

  @override
  String get discovery_searching_title => 'Hľadanie brány';

  @override
  String discovery_found_count(int count) {
    return 'Zatiaľ nájdené: $count';
  }

  @override
  String get discovery_select_title => 'Vyberte bránu';

  @override
  String get discovery_not_found_title => 'Nenašla sa žiadna brána';

  @override
  String get discovery_not_found_description =>
      'Skontrolujte, či je brána zapnutá a v rovnakej sieti ako tento panel.';

  @override
  String get discovery_error_title => 'Hľadanie sa nedokončilo';

  @override
  String get discovery_error_description =>
      'Skontrolujte sieťové pripojenie panelu a skúste to znova.';

  @override
  String get discovery_connecting_title => 'Pripájanie';

  @override
  String get discovery_manual_entry_title => 'Zadajte adresu brány';

  @override
  String get discovery_manual_entry_hint => '192.168.1.100:3000';

  @override
  String get discovery_manual_entry_label => 'Adresa brány';

  @override
  String get discovery_manual_entry_help =>
      'Napríklad 192.168.1.100:3000 alebo gateway.local.';

  @override
  String get discovery_validation_empty => 'Prosím zadajte adresu brány';

  @override
  String get discovery_validation_invalid =>
      'Neplatná adresa. Zadajte platnú IP adresu alebo hostname.';

  @override
  String get discovery_button_back => 'Späť';

  @override
  String get discovery_button_connect => 'Pripojiť';

  @override
  String get discovery_button_rescan => 'Hľadať znova';

  @override
  String get discovery_button_try_again => 'Skúsiť znova';

  @override
  String get discovery_button_manual => 'Zadať adresu';

  @override
  String get discovery_button_cancel => 'Zrušiť';

  @override
  String get room_selection_title => 'V ktorej miestnosti je tento panel?';

  @override
  String get room_selection_button_confirm => 'Potvrdiť';

  @override
  String get room_selection_saving => 'Ukladanie';

  @override
  String get room_selection_error => 'Miestnosť sa neuložila. Skúste to znova.';

  @override
  String get room_selection_empty_title => 'Zatiaľ žiadne miestnosti';

  @override
  String get room_selection_empty_description =>
      'Vytvorte miestnosť v administrácii a skontrolujte to znova.';

  @override
  String get action_success => 'Akcia bola úspešne dokončená';

  @override
  String get space_lighting_controls_title => 'Ovládanie osvetlenia';

  @override
  String get space_lighting_mode_off => 'Vyp';

  @override
  String get space_lighting_mode_work => 'Práca';

  @override
  String get space_lighting_mode_relax => 'Relaxačný';

  @override
  String get space_lighting_mode_night => 'Noc';

  @override
  String get space_devices_title => 'Zariadenia';

  @override
  String get space_devices_placeholder =>
      'Zariadenia v tejto miestnosti sa zobrazia tu';

  @override
  String get space_climate_controls_title => 'Klimatizácia';

  @override
  String get space_climate_current_label => 'Aktuálna';

  @override
  String get space_climate_target_label => 'Cieľová';

  @override
  String get climate_role_auxiliary => 'Pomocné';

  @override
  String get climate_tap_for_details => 'Klepnite pre detaily';

  @override
  String get climate_role_ventilation => 'Vetranie';

  @override
  String get climate_role_humidity => 'Ovládanie vlhkosti';

  @override
  String get climate_role_other => 'Ostatné zariadenia';

  @override
  String get space_suggestion_applied => 'Návrh bol aplikovaný';

  @override
  String get space_suggestion_dismissed => 'Návrh bol zamietnutý';

  @override
  String get space_undo_success => 'Akcia bola vrátená';

  @override
  String get space_undo_button => 'Späť';

  @override
  String get space_empty_state_title => 'Displej je pripravený';

  @override
  String space_empty_state_description(String spaceName) {
    return 'Pre pridanie zariadení a ovládacích prvkov nastavte \"$spaceName\" cez administráciu.';
  }

  @override
  String get space_sensors_only_title => 'Iba senzory';

  @override
  String get space_sensors_only_description =>
      'Táto miestnosť má iba senzory — žiadne ovládateľné zariadenia';

  @override
  String get house_overview_no_spaces_title =>
      'Žiadne miestnosti nie sú nakonfigurované';

  @override
  String get house_overview_no_spaces_description =>
      'Vytvorte miestnosti cez administráciu, aby sa tu zobrazili';

  @override
  String get house_overview_no_space_page =>
      'Pre túto miestnosť nie je nakonfigurovaná stránka';

  @override
  String get house_overview_tap_to_view => 'Klepnutím zobrazíte';

  @override
  String get house_modes_home => 'Doma';

  @override
  String get house_modes_home_description => 'Normálna prevádzka doma';

  @override
  String get house_modes_away => 'Preč';

  @override
  String get house_modes_away_description => 'Mimo domova';

  @override
  String get house_modes_night => 'Noc';

  @override
  String get house_modes_night_description => 'Nočné nastavenia';

  @override
  String get house_modes_changed_success => 'Režim domu bol úspešne zmenený';

  @override
  String get house_modes_changed_error => 'Zmena režimu domu sa nepodarila';

  @override
  String get house_modes_confirm_title => 'Potvrdiť zmenu režimu';

  @override
  String get house_modes_confirm_away_description =>
      'Naozaj chcete nastaviť dom do režimu Preč? To môže ovplyvniť pravidlá automatizácie a nastavenia zabezpečenia.';

  @override
  String get space_scenes_title => 'Rýchle scény';

  @override
  String get space_scene_triggered => 'Scéna aktivovaná';

  @override
  String get space_scene_partial_success => 'Scéna čiastočne aktivovaná';

  @override
  String get space_scene_unconfirmed =>
      'Aktivácia scény nie je potvrdená. Môže ešte prebiehať, pred ďalším pokusom ju skontrolujte.';

  @override
  String get window_covering_status_open => 'Otvorené';

  @override
  String get window_covering_status_closed => 'Zatvorené';

  @override
  String get window_covering_status_opening => 'Otváranie';

  @override
  String get window_covering_status_closing => 'Zatváranie';

  @override
  String get window_covering_status_stopped => 'Zastavené';

  @override
  String get window_covering_type_curtain => 'Záclona';

  @override
  String get window_covering_type_blind => 'Žalúzia';

  @override
  String get window_covering_type_roller => 'Roleta';

  @override
  String get window_covering_type_outdoor_blind => 'Vonkajšia žalúzia';

  @override
  String get window_covering_type_venetian_blind => 'Benátska žalúzia';

  @override
  String get window_covering_type_vertical_blind => 'Vertikálna žalúzia';

  @override
  String get window_covering_type_shutter => 'Okenica';

  @override
  String get window_covering_type_awning => 'Markíza';

  @override
  String get window_covering_command_open => 'Otvoriť';

  @override
  String get window_covering_command_close => 'Zatvoriť';

  @override
  String get window_covering_command_stop => 'Zastaviť';

  @override
  String get window_covering_position_label => 'Pozícia';

  @override
  String get window_covering_position_description => 'Aktuálna pozícia';

  @override
  String get window_covering_tilt_label => 'Náklon';

  @override
  String get window_covering_tilt_description => 'Úprava uhla lamiel';

  @override
  String get window_covering_obstruction_warning => 'Zistená prekážka';

  @override
  String get window_covering_fault_warning => 'Zistená porucha';

  @override
  String get window_covering_preset_morning => 'Ráno';

  @override
  String get window_covering_preset_day => 'Deň';

  @override
  String get window_covering_preset_evening => 'Večer';

  @override
  String get window_covering_preset_night => 'Noc';

  @override
  String get window_covering_preset_privacy => 'Súkromie';

  @override
  String get window_covering_preset_away => 'Preč';

  @override
  String get window_covering_presets_label => 'Predvoľby';

  @override
  String get window_covering_channels_label => 'Žalúzie';

  @override
  String get window_covering_info_status => 'Stav';

  @override
  String get window_covering_info_obstruction => 'Prekážka';

  @override
  String get window_covering_obstruction_detected => 'Zistená';

  @override
  String get window_covering_obstruction_clear => 'Voľno';

  @override
  String window_covering_position_open_percent(int position) {
    return '$position% Otvorené';
  }

  @override
  String get battery_title => 'Batéria';

  @override
  String get button_retry => 'Opakovať';

  @override
  String get button_sync_all => 'Synchronizovať všetko';

  @override
  String get system_view_room => 'Miestnosť';

  @override
  String get system_view_master => 'Domov';

  @override
  String get deck_nav_more => 'Viac';

  @override
  String get deck_all_pages => 'Všetky stránky';

  @override
  String get deck_settings => 'Nastavenia';

  @override
  String get deck_open_settings => 'Otvoriť nastavenia';

  @override
  String get system_view_entry => 'Vstup';

  @override
  String get domain_lights => 'Svetlá';

  @override
  String get domain_lights_other => 'Ostatné svetlá';

  @override
  String get domain_lights_empty_title => 'Osvetlenie nenastavené';

  @override
  String get domain_lights_empty_description =>
      'Roly osvetlenia neboli pre túto miestnosť nastavené. Nakonfigurujte roly v administrácii.';

  @override
  String domain_lights_count_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count svetiel zapnutých',
      few: '$count svetlá zapnuté',
      one: '1 svetlo zapnuté',
    );
    return '$_temp0';
  }

  @override
  String get domain_lights_all_off => 'všetko vypnuté';

  @override
  String get domain_lights_all_on => 'všetko zapnuté';

  @override
  String get domain_lights_button_all_off => 'Všetko vypnúť';

  @override
  String get domain_lights_button_all_on => 'Všetko zapnúť';

  @override
  String get domain_lights_syncing => 'synchronizujem';

  @override
  String get domain_lights_unsynced => 'nesynchronizované';

  @override
  String get domain_lights_mixed => 'rôzne hodnoty';

  @override
  String get domain_climate => 'Klíma';

  @override
  String get domain_climate_empty_title => 'Klíma nenastavená';

  @override
  String get domain_climate_empty_description =>
      'V tejto miestnosti nie sú nastavené žiadne termostaty ani klimatizácie. Pridajte klimatické zariadenia v administrácii.';

  @override
  String get domain_media => 'Médiá';

  @override
  String media_devices_summary(Object count) {
    return '$count zariadení';
  }

  @override
  String media_devices_summary_on(Object count, Object on) {
    return '$count zariadení • $on zapnutých';
  }

  @override
  String get media_modes_title => 'Režimy';

  @override
  String get media_action_power_on => 'Zapnúť';

  @override
  String get media_action_power_off => 'Vypnúť';

  @override
  String get media_action_mute => 'Stlmiť';

  @override
  String get media_action_unmute => 'Zrušiť stlmenie';

  @override
  String get media_mode_background => 'Pozadie';

  @override
  String get media_mode_focused => 'Sústredenie';

  @override
  String get media_mode_party => 'Párty';

  @override
  String get media_roles_title => 'Roly';

  @override
  String media_role_summary(Object on, Object total) {
    return '$on z $total zapnutých';
  }

  @override
  String get media_roles_unassigned => 'Nepriradené zariadenia';

  @override
  String get media_role_primary => 'Primárne';

  @override
  String get media_role_secondary => 'Sekundárne';

  @override
  String get media_role_background => 'Pozadie';

  @override
  String get media_role_gaming => 'Hranie';

  @override
  String get media_role_hidden => 'Skryté';

  @override
  String get media_capability_power => 'Napájanie';

  @override
  String get media_capability_volume => 'Hlasitosť';

  @override
  String get media_capability_mute => 'Stlmenie';

  @override
  String get media_capability_none => 'Bez schopností';

  @override
  String get media_no_endpoints_title =>
      'V tejto miestnosti nie sú mediálne zariadenia';

  @override
  String get media_no_endpoints_description =>
      'Pridajte do tejto miestnosti televízor alebo reproduktor v administrácii.';

  @override
  String get media_ws_offline_title => 'Médiá potrebujú živé spojenie';

  @override
  String get media_ws_offline_description =>
      'Panel sa znova pripája k bráne. Prehrávanie na zariadeniach to neovplyvní.';

  @override
  String get domain_sensors => 'Senzory';

  @override
  String get domain_energy => 'Energia';

  @override
  String get energy_consumption => 'Spotreba';

  @override
  String get energy_production => 'Výroba';

  @override
  String get energy_net => 'Čistá';

  @override
  String get energy_range_today => 'Dnes';

  @override
  String get energy_range_week => 'Týždeň';

  @override
  String get energy_range_month => 'Mesiac';

  @override
  String get energy_top_consumers => 'Najväčší spotrebitelia';

  @override
  String get energy_chart_title => 'Spotreba v čase';

  @override
  String get energy_summary_title => 'Prehľad';

  @override
  String get energy_unit_kwh => 'kWh';

  @override
  String get energy_empty_title => 'Žiadne dáta o energii';

  @override
  String get energy_empty_description =>
      'V tomto priestore nie sú žiadne zariadenia pre monitoring energie';

  @override
  String get energy_load_failed => 'Nepodarilo sa načítať dáta o energii';

  @override
  String get energy_consumed_today => 'Celková spotreba energie dnes';

  @override
  String get energy_consumed_week => 'Celková spotreba energie tento týždeň';

  @override
  String get energy_consumed_month => 'Celková spotreba energie tento mesiac';

  @override
  String get energy_comparison_vs_yesterday => 'oproti včerajšku';

  @override
  String get energy_comparison_vs_last_week => 'oproti minulému týždňu';

  @override
  String get energy_comparison_vs_last_month => 'oproti minulému mesiacu';

  @override
  String energy_comparison_same(String period) {
    return 'Rovnako ako $period';
  }

  @override
  String get energy_period_yesterday => 'včera';

  @override
  String get energy_period_last_week => 'minulý týždeň';

  @override
  String get energy_period_last_month => 'minulý mesiac';

  @override
  String energy_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return '$_temp0';
  }

  @override
  String get device_category_lighting => 'Osvetlenie';

  @override
  String get device_category_climate => 'Klíma';

  @override
  String get device_category_sensors => 'Senzory';

  @override
  String get device_category_media => 'Médiá';

  @override
  String get master_rooms => 'Miestnosti';

  @override
  String get master_scenes => 'Scény';

  @override
  String get entry_mode_activated => 'Režim aktivovaný';

  @override
  String get entry_house_modes => 'Režimy domu';

  @override
  String get entry_mode_home => 'Doma';

  @override
  String get entry_mode_away => 'Preč';

  @override
  String get entry_mode_night => 'Noc';

  @override
  String get entry_mode_movie => 'Film';

  @override
  String get entry_security => 'Zabezpečenie';

  @override
  String get entry_no_security_devices =>
      'Žiadne bezpečnostné zariadenia nie sú nakonfigurované';

  @override
  String get entry_locks => 'Zámky';

  @override
  String get entry_cameras => 'Kamery';

  @override
  String get air_quality_level_excellent => 'Vynikajúca';

  @override
  String get air_quality_level_good => 'Dobrá';

  @override
  String get air_quality_level_fair => 'Prijateľná';

  @override
  String get air_quality_level_inferior => 'Horšia';

  @override
  String get air_quality_level_poor => 'Zlá';

  @override
  String get air_quality_level_unknown => 'Neznáma';

  @override
  String get aqi_label_good => 'Dobrá';

  @override
  String get aqi_label_moderate => 'Stredná';

  @override
  String get aqi_label_unhealthy_sensitive => 'Nezdravá (citliví)';

  @override
  String get aqi_label_unhealthy => 'Nezdravá';

  @override
  String get aqi_label_very_unhealthy => 'Veľmi nezdravá';

  @override
  String get aqi_label_hazardous => 'Nebezpečná';

  @override
  String get particulate_label_pm1 => 'PM1';

  @override
  String get particulate_label_pm25 => 'PM2,5';

  @override
  String get particulate_label_pm10 => 'PM10';

  @override
  String get sensor_enum_voc_level_low => 'Nízka';

  @override
  String get sensor_enum_voc_level_low_long => 'Nízka úroveň VOC';

  @override
  String get sensor_enum_voc_level_medium => 'Str.';

  @override
  String get sensor_enum_voc_level_medium_long => 'Stredná úroveň VOC';

  @override
  String get sensor_enum_voc_level_high => 'Vys.';

  @override
  String get sensor_enum_voc_level_high_long => 'Vysoká úroveň VOC';

  @override
  String get fan_mode_auto => 'Automatický';

  @override
  String get fan_mode_manual => 'Ručný';

  @override
  String get fan_mode_eco => 'Eko';

  @override
  String get fan_mode_sleep => 'Spánok';

  @override
  String get fan_mode_natural => 'Prirodzený';

  @override
  String get fan_mode_turbo => 'Turbo';

  @override
  String get fan_speed_off => 'Vypnuté';

  @override
  String get fan_speed_low => 'Nízke';

  @override
  String get fan_speed_medium => 'Stredné';

  @override
  String get fan_speed_high => 'Vysoké';

  @override
  String get fan_speed_turbo => 'Turbo';

  @override
  String get fan_speed_auto => 'Automaticky';

  @override
  String get fan_timer_off => 'Vypnuté';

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
  String get fan_direction_clockwise => 'V smere';

  @override
  String get fan_direction_counter_clockwise => 'Proti smeru';

  @override
  String get filter_status_good => 'Dobrý';

  @override
  String get filter_status_replace_soon => 'Čoskoro';

  @override
  String get filter_status_replace_now => 'Vymeniť';

  @override
  String get filter_status_unknown => 'Neznámy';

  @override
  String get dehumidifier_mode_auto => 'Automatický';

  @override
  String get dehumidifier_mode_manual => 'Ručný';

  @override
  String get dehumidifier_mode_continuous => 'Kontinuálny';

  @override
  String get dehumidifier_mode_laundry => 'Sušenie bielizne';

  @override
  String get dehumidifier_mode_quiet => 'Tichý';

  @override
  String get dehumidifier_status_idle => 'Nečinný';

  @override
  String get dehumidifier_status_dehumidifying => 'Odvlhčuje';

  @override
  String get dehumidifier_status_defrosting => 'Odmrazuje';

  @override
  String get dehumidifier_defrost => 'Odmrazovanie';

  @override
  String get dehumidifier_defrost_active => 'Odmrazuje';

  @override
  String get humidifier_mode_auto => 'Automatický';

  @override
  String get humidifier_mode_manual => 'Ručný';

  @override
  String get humidifier_mode_sleep => 'Spánok';

  @override
  String get humidifier_mode_baby => 'Detský';

  @override
  String get humidifier_status_humidifying => 'Zvlhčuje';

  @override
  String get humidifier_mist_level => 'Úroveň hmly';

  @override
  String get humidifier_mist_level_off => 'Vypnuté';

  @override
  String get humidifier_mist_level_low => 'Nízka';

  @override
  String get humidifier_mist_level_medium => 'Stredná';

  @override
  String get humidifier_mist_level_high => 'Vysoká';

  @override
  String get humidifier_water_tank => 'Nádrž';

  @override
  String get humidifier_warm_mist => 'Teplá para';

  @override
  String get device_current_humidity => 'Aktuálna';

  @override
  String get device_current_temperature => 'Teplota';

  @override
  String get device_fan_speed => 'Rýchlosť';

  @override
  String get device_fan_mode => 'Režim ventilátora';

  @override
  String get device_fan_timer => 'Časovač ventilátora';

  @override
  String get device_fan_lock => 'Poistka ventilátora';

  @override
  String get device_timer => 'Časovač';

  @override
  String get device_timer_other => 'Iný čas';

  @override
  String get device_child_lock => 'Detská poistka';

  @override
  String get device_oscillation => 'Oscilácia';

  @override
  String get device_direction => 'Smer';

  @override
  String get device_natural_breeze => 'Prírodný vánok';

  @override
  String get air_quality_healthy => 'Zdravý';

  @override
  String get air_quality_unhealthy => 'Nezdravý';

  @override
  String get gas_detected => 'Detekovaný';

  @override
  String get gas_clear => 'Čistý';

  @override
  String get gas_level_low => 'Nízky';

  @override
  String get gas_level_medium => 'Stredný';

  @override
  String get gas_level_high => 'Vysoký';

  @override
  String get device_humidity => 'Vlhkosť';

  @override
  String get device_air_quality_index => 'Index kvality vzduchu';

  @override
  String get device_temperature => 'Teplota';

  @override
  String get device_sensors => 'Senzory';

  @override
  String get device_controls => 'Ovládanie';

  @override
  String duration_format_hours_minutes(int hours, int minutes) {
    return '$hours h $minutes min';
  }

  @override
  String duration_format_hours(int hours) {
    return '$hours h';
  }

  @override
  String duration_format_minutes(int minutes) {
    return '$minutes min';
  }

  @override
  String get media_playing => 'Prehráva';

  @override
  String get media_idle => 'Nečinný';

  @override
  String get media_standby => 'Pohotovosť';

  @override
  String get media_volume => 'Hlasitosť';

  @override
  String get media_source => 'Zdroj';

  @override
  String get media_queue => 'Fronta';

  @override
  String get media_up_next => 'Ďalší';

  @override
  String get media_other_devices => 'Ostatné zariadenia';

  @override
  String get device_status_standby => 'Pohotovosť';

  @override
  String get device_status_active => 'Aktívny';

  @override
  String get device_status_inactive => 'Neaktívny';

  @override
  String get climate_devices_section => 'Klimatizačné zariadenia';

  @override
  String get climate_more_sensors => 'Viac senzorov';

  @override
  String get domain_shading => 'Tienenie';

  @override
  String get domain_shading_empty_title => 'Tienenie nenastavené';

  @override
  String get domain_shading_empty_description =>
      'Roly tienenia neboli pre túto miestnosť nastavené. Nakonfigurujte roly v administrácii.';

  @override
  String get shading_modes_title => 'Režimy';

  @override
  String get shading_devices_title => 'Zariadenia';

  @override
  String shading_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return '$_temp0';
  }

  @override
  String get shading_action_open => 'Otvoriť';

  @override
  String get shading_action_close => 'Zavrieť';

  @override
  String get shading_action_stop => 'Zastaviť';

  @override
  String get shading_state_open => 'Otvorené';

  @override
  String get shading_state_closed => 'Zatvorené';

  @override
  String shading_state_partial(int position) {
    return '$position% otvorené';
  }

  @override
  String get shading_position => 'Pozícia';

  @override
  String get shading_tap_for_controls => 'Klepnite pre ovládanie';

  @override
  String get shading_hide_controls => 'Skryť ovládanie';

  @override
  String get covers_mode_open => 'Otvorené';

  @override
  String get covers_mode_closed => 'Zatvorené';

  @override
  String get covers_mode_privacy => 'Súkromie';

  @override
  String get covers_mode_daylight => 'Denné svetlo';

  @override
  String get domain_mode_custom => 'Vlastné';

  @override
  String get covers_role_primary => 'Hlavné';

  @override
  String get covers_role_blackout => 'Zatemnenie';

  @override
  String get covers_role_sheer => 'Záclony';

  @override
  String get covers_role_outdoor => 'Vonkajšie';

  @override
  String get covers_role_hidden => 'Skryté';

  @override
  String get cover_type_curtain => 'Záclona';

  @override
  String get cover_type_blind => 'Žalúzia';

  @override
  String get cover_type_roller => 'Roleta';

  @override
  String get cover_type_outdoor_blind => 'Vonkajšia žalúzia';

  @override
  String get cover_type_cover => 'Krytina';

  @override
  String get light_preset_candle => 'Sviečka';

  @override
  String get light_preset_warm => 'Teplá';

  @override
  String get light_preset_daylight => 'Denné svetlo';

  @override
  String get light_preset_cool => 'Studená';

  @override
  String get light_preset_warm_white => 'Teplá biela';

  @override
  String get light_preset_neutral => 'Neutrálna';

  @override
  String get light_preset_cool_white => 'Studená biela';

  @override
  String get light_color_red => 'Červená';

  @override
  String get light_color_orange => 'Oranžová';

  @override
  String get light_color_yellow => 'Žltá';

  @override
  String get light_color_green => 'Zelená';

  @override
  String get light_color_cyan => 'Azúrová';

  @override
  String get light_color_blue => 'Modrá';

  @override
  String get light_color_purple => 'Fialová';

  @override
  String get light_color_pink => 'Ružová';

  @override
  String get light_color_violet => 'Fialová';

  @override
  String get light_color_white => 'Biela';

  @override
  String get light_cap_brightness => 'Jas';

  @override
  String get light_cap_color_temp => 'Teplota';

  @override
  String get light_cap_hue => 'Odtieň';

  @override
  String get light_cap_saturation => 'Sýtosť';

  @override
  String get light_cap_white => 'Biela';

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
  String get connection_recovery_connected => 'Pripojené';

  @override
  String get sensor_enum_illuminance_bright => 'Jasno';

  @override
  String get sensor_enum_illuminance_bright_long => 'Jasno';

  @override
  String get sensor_enum_illuminance_moderate => 'Stredné';

  @override
  String get sensor_enum_illuminance_moderate_long => 'Stredné osvetlenie';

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
  String get sensor_enum_gas_status_normal_long => 'Normálny';

  @override
  String get sensor_enum_gas_status_warning => 'Var.';

  @override
  String get sensor_enum_gas_status_warning_long => 'Varovanie';

  @override
  String get sensor_enum_gas_status_alarm => 'Alarm';

  @override
  String get sensor_enum_gas_status_alarm_long => 'Alarm plynu';

  @override
  String get sensor_enum_leak_level_low => 'Nízky';

  @override
  String get sensor_enum_leak_level_low_long => 'Nízky únik';

  @override
  String get sensor_enum_leak_level_medium => 'Str.';

  @override
  String get sensor_enum_leak_level_medium_long => 'Stredný únik';

  @override
  String get sensor_enum_leak_level_high => 'Vys.';

  @override
  String get sensor_enum_leak_level_high_long => 'Závažný únik';

  @override
  String get sensor_enum_battery_level_critical => 'Krit.';

  @override
  String get sensor_enum_battery_level_critical_long => 'Kritická';

  @override
  String get sensor_enum_battery_level_low => 'Nízka';

  @override
  String get sensor_enum_battery_level_low_long => 'Nízka';

  @override
  String get sensor_enum_battery_level_medium => 'Str.';

  @override
  String get sensor_enum_battery_level_medium_long => 'Stredná';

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
  String get sensor_enum_battery_status_ok_long => 'Batéria OK';

  @override
  String get sensor_enum_battery_status_low => 'Nízka';

  @override
  String get sensor_enum_battery_status_low_long => 'Nízka batéria';

  @override
  String get sensor_enum_battery_status_charging => 'Nabíja';

  @override
  String get sensor_enum_battery_status_charging_long => 'Nabíjanie';

  @override
  String get sensor_enum_alarm_alarm_idle => 'Pokoj';

  @override
  String get sensor_enum_alarm_alarm_idle_long => 'Alarm v pokoji';

  @override
  String get sensor_enum_alarm_alarm_pending => 'Čaká';

  @override
  String get sensor_enum_alarm_alarm_pending_long => 'Alarm čaká';

  @override
  String get sensor_enum_alarm_alarm_triggered => 'Spuš.';

  @override
  String get sensor_enum_alarm_alarm_triggered_long => 'Alarm spustený';

  @override
  String get sensor_enum_alarm_alarm_silenced => 'Ticho';

  @override
  String get sensor_enum_alarm_alarm_silenced_long => 'Alarm stíšený';

  @override
  String get sensor_enum_alarm_disarmed => 'Vyp.';

  @override
  String get sensor_enum_alarm_disarmed_long => 'Deaktivovaný';

  @override
  String get sensor_enum_alarm_armed_home => 'Doma';

  @override
  String get sensor_enum_alarm_armed_home_long => 'Aktívny doma';

  @override
  String get sensor_enum_alarm_armed_away => 'Preč';

  @override
  String get sensor_enum_alarm_armed_away_long => 'Aktívny preč';

  @override
  String get sensor_enum_alarm_armed_night => 'Noc';

  @override
  String get sensor_enum_alarm_armed_night_long => 'Aktívny noc';

  @override
  String get sensor_enum_filter_good => 'Dobrý';

  @override
  String get sensor_enum_filter_good_long => 'Filter dobrý';

  @override
  String get sensor_enum_filter_replace_soon => 'Čoskoro';

  @override
  String get sensor_enum_filter_replace_soon_long => 'Čoskoro vymeniť';

  @override
  String get sensor_enum_filter_replace_now => 'Teraz!';

  @override
  String get sensor_enum_filter_replace_now_long => 'Vymeniť teraz';

  @override
  String get sensor_enum_door_opened => 'Otv.';

  @override
  String get sensor_enum_door_opened_long => 'Dvere otvorené';

  @override
  String get sensor_enum_door_closed => 'Zatv.';

  @override
  String get sensor_enum_door_closed_long => 'Dvere zatvorené';

  @override
  String get sensor_enum_door_opening => 'Otv.';

  @override
  String get sensor_enum_door_opening_long => 'Dvere sa otvárajú';

  @override
  String get sensor_enum_door_closing => 'Zatv.';

  @override
  String get sensor_enum_door_closing_long => 'Dvere sa zatvárajú';

  @override
  String get sensor_enum_door_stopped => 'Stop';

  @override
  String get sensor_enum_door_stopped_long => 'Dvere zastavené';

  @override
  String get sensor_enum_lock_locked => 'Zamk.';

  @override
  String get sensor_enum_lock_locked_long => 'Zamknuté';

  @override
  String get sensor_enum_lock_unlocked => 'Otv.';

  @override
  String get sensor_enum_lock_unlocked_long => 'Odomknuté';

  @override
  String get sensor_enum_camera_available => 'Zap.';

  @override
  String get sensor_enum_camera_available_long => 'Kamera dostupná';

  @override
  String get sensor_enum_camera_in_use => 'Použ.';

  @override
  String get sensor_enum_camera_in_use_long => 'Kamera používaná';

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
  String get sensor_enum_camera_initializing_long => 'Kamera sa inicializuje';

  @override
  String get sensor_enum_camera_error => 'Chyba';

  @override
  String get sensor_enum_camera_error_long => 'Chyba kamery';

  @override
  String get sensor_enum_device_info_connected => 'Zap.';

  @override
  String get sensor_enum_device_info_connected_long => 'Pripojené';

  @override
  String get sensor_enum_device_info_disconnected => 'Vyp.';

  @override
  String get sensor_enum_device_info_disconnected_long => 'Odpojené';

  @override
  String get sensor_enum_device_info_init => 'Init';

  @override
  String get sensor_enum_device_info_init_long => 'Inicializácia';

  @override
  String get sensor_enum_device_info_ready => 'Pripr.';

  @override
  String get sensor_enum_device_info_ready_long => 'Pripravené';

  @override
  String get sensor_enum_device_info_running => 'Beží';

  @override
  String get sensor_enum_device_info_running_long => 'Beží';

  @override
  String get sensor_enum_device_info_sleeping => 'Spí';

  @override
  String get sensor_enum_device_info_sleeping_long => 'Spí';

  @override
  String get sensor_enum_device_info_stopped => 'Stop';

  @override
  String get sensor_enum_device_info_stopped_long => 'Zastavené';

  @override
  String get sensor_enum_device_info_lost => 'Str.';

  @override
  String get sensor_enum_device_info_lost_long => 'Spojenie stratené';

  @override
  String get sensor_enum_device_info_alert => 'Alarm';

  @override
  String get sensor_enum_device_info_alert_long => 'Alarm';

  @override
  String get sensor_enum_device_info_unknown => 'N/A';

  @override
  String get sensor_enum_device_info_unknown_long => 'Neznámy';

  @override
  String get sensor_freshness_live => 'Naživo';

  @override
  String get sensor_freshness_stale => 'Zastarané';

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
  String get media_input_cable => 'Kábel';

  @override
  String get media_input_satellite => 'Satelit';

  @override
  String get media_input_antenna => 'Anténa';

  @override
  String get media_input_av1 => 'AV 1';

  @override
  String get media_input_av2 => 'AV 2';

  @override
  String get media_input_component => 'Komponentný';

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
  String get media_input_other => 'Ostatné';

  @override
  String get media_off_subtitle => 'Nič sa neprehráva. Vyberte aktivitu.';

  @override
  String get media_not_configured_title => 'Médiá nie sú nastavené';

  @override
  String get media_not_configured_description =>
      'V administrácii vyberte, ktoré zariadenia jednotlivé aktivity používajú.';

  @override
  String media_starting_activity(String activityName) {
    return 'Spúšťanie: $activityName';
  }

  @override
  String media_activity_failed(String activityName) {
    return '$activityName: spustené s problémom';
  }

  @override
  String get media_activity_retry => 'Opakovať';

  @override
  String get media_warning_steps_had_issues => 'Niektoré kroky mali problémy';

  @override
  String get media_remote => 'Ovládanie';

  @override
  String get media_remote_control => 'Diaľkové ovládanie';

  @override
  String media_volume_percent(int volume) {
    return '$volume %';
  }

  @override
  String get media_activity_watch => 'Sledovať';

  @override
  String get media_activity_listen => 'Počúvať';

  @override
  String get media_activity_gaming => 'Hranie';

  @override
  String get media_activity_background => 'Pozadie';

  @override
  String get media_activity_off => 'Vyp';

  @override
  String get media_status_stopping => 'Vypínanie';

  @override
  String get media_remote_up => 'Hore';

  @override
  String get media_remote_down => 'Dole';

  @override
  String get media_remote_left => 'Vľavo';

  @override
  String get media_remote_right => 'Vpravo';

  @override
  String get media_remote_ok => 'OK';

  @override
  String get media_remote_back => 'Späť';

  @override
  String get media_remote_exit => 'Koniec';

  @override
  String get media_remote_info => 'Info';

  @override
  String get media_remote_rewind => 'Spätne';

  @override
  String get media_remote_fast_forward => 'Vpred';

  @override
  String get media_remote_play => 'Prehrať';

  @override
  String get media_remote_pause => 'Pauza';

  @override
  String get media_remote_next => 'Ďalší';

  @override
  String get media_remote_prev => 'Predchádzajúci';

  @override
  String get media_detail_connection_lost => 'Spojenie stratené';

  @override
  String get media_detail_connection_lost_description =>
      'Ovládanie médií vyžaduje aktívne WebSocket pripojenie.';

  @override
  String get media_detail_go_back => 'Späť';

  @override
  String get media_detail_section_display => 'Displej';

  @override
  String get media_detail_section_audio => 'Zvuk';

  @override
  String get media_detail_section_source => 'Zdroj';

  @override
  String get media_detail_section_remote => 'Diaľkové ovládanie';

  @override
  String get media_detail_input => 'Vstup';

  @override
  String get media_detail_select => 'Vybrať';

  @override
  String get media_detail_now_playing => 'Práve hrá';

  @override
  String get media_detail_no_track_info =>
      'Informácie o skladbe nie sú k dispozícii';

  @override
  String get media_detail_home => 'Domov';

  @override
  String get media_detail_menu => 'Menu';

  @override
  String get media_playback => 'Prehrávanie';

  @override
  String get filter_all => 'Všetko';

  @override
  String get sensor_state_detected => 'Detekované';

  @override
  String get sensor_state_not_detected => 'Nedetekované';

  @override
  String get sensor_state_clear => 'V poriadku';

  @override
  String get sensor_state_open => 'Otvorené';

  @override
  String get sensor_state_closed => 'Zatvorené';

  @override
  String get sensor_state_active => 'Aktívne';

  @override
  String get sensor_state_inactive => 'Neaktívne';

  @override
  String get sensor_state_occupied => 'Obsadené';

  @override
  String get sensor_state_unoccupied => 'Neobsadené';

  @override
  String get sensor_state_smoke_detected => 'Detekovaný dym';

  @override
  String get sensor_state_gas_detected => 'Detekovaný plyn';

  @override
  String get sensor_state_leak_detected => 'Detekovaný únik';

  @override
  String get sensor_state_co_detected => 'Detekovaný CO';

  @override
  String get sensor_label_temperature => 'Teplota';

  @override
  String get sensor_label_humidity => 'Vlhkosť';

  @override
  String get sensor_label_pressure => 'Tlak';

  @override
  String get sensor_label_illuminance => 'Osvetlenie';

  @override
  String get sensor_label_carbon_dioxide => 'Oxid uhličitý';

  @override
  String get sensor_label_carbon_monoxide => 'Oxid uhoľnatý';

  @override
  String get sensor_label_ozone => 'Ozón';

  @override
  String get sensor_label_nitrogen_dioxide => 'Oxid dusičitý';

  @override
  String get sensor_label_sulphur_dioxide => 'Oxid siričitý';

  @override
  String get sensor_label_voc => 'VOC';

  @override
  String get sensor_label_particulate_matter => 'Pevné častice';

  @override
  String get sensor_label_motion => 'Pohyb';

  @override
  String get sensor_label_object_detection => 'Detekcia objektov';

  @override
  String get sensor_label_sound_detection => 'Detekcia zvuku';

  @override
  String get sensor_label_occupancy => 'Prítomnosť';

  @override
  String get sensor_label_contact => 'Kontakt';

  @override
  String get sensor_label_leak => 'Únik';

  @override
  String get sensor_label_smoke => 'Dym';

  @override
  String get sensor_label_battery => 'Batéria';

  @override
  String get sensor_label_alarm => 'Alarm';

  @override
  String get sensor_label_door => 'Dvere';

  @override
  String get sensor_label_lock => 'Zámok';

  @override
  String get sensor_label_camera => 'Kamera';

  @override
  String get sensor_label_filter => 'Filter';

  @override
  String get sensor_label_device_info => 'Info o zariadení';

  @override
  String get sensor_label_gas => 'Plyn';

  @override
  String get sensor_label_electrical_energy => 'Energia';

  @override
  String get sensor_label_electrical_generation => 'Výroba';

  @override
  String get sensor_label_electrical_power => 'Výkon';

  @override
  String get sensor_alert_high_level => 'Vysoká úroveň';

  @override
  String get sensor_alert_low_battery => 'Slabá batéria';

  @override
  String get sensor_alert_charging => 'Nabíjanie';

  @override
  String get sensor_category_temperature => 'Teplota';

  @override
  String get sensor_category_humidity => 'Vlhkosť';

  @override
  String get sensor_category_air_quality => 'Kvalita vzduchu';

  @override
  String get sensor_category_motion => 'Pohyb';

  @override
  String get sensor_category_safety => 'Bezpečnosť';

  @override
  String get sensor_category_light => 'Svetlo';

  @override
  String get sensor_category_energy => 'Energia';

  @override
  String get sensor_ui_event_log => 'História udalostí';

  @override
  String get sensor_ui_current => 'Aktuálna';

  @override
  String get sensor_ui_min => 'Min';

  @override
  String get sensor_ui_max => 'Max';

  @override
  String get sensor_ui_avg => 'Priem';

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
  String get sensor_empty_no_data => 'Žiadne dáta';

  @override
  String get sensor_status_loading => 'Načítanie dát...';

  @override
  String get sensor_status_failed => 'Načítanie dát zlyhalo';

  @override
  String get sensor_status_retry => 'Opakovať';

  @override
  String get sensors_domain_empty_title => 'Senzory nenastavené';

  @override
  String get sensors_domain_empty_description =>
      'Roly senzorov neboli pre túto miestnosť nastavené. Nakonfigurujte priradenie senzorov v administrácii.';

  @override
  String get sensors_domain_all_sensors => 'Všetky senzory';

  @override
  String get domain_security => 'Zabezpečenie';

  @override
  String get security_tab_entry_points => 'Vstupné body';

  @override
  String get security_tab_alerts => 'Upozornenia';

  @override
  String get security_tab_events => 'Udalosti';

  @override
  String get security_events_load_failed => 'Nepodarilo sa načítať udalosti';

  @override
  String get security_alert_type_intrusion => 'Detekovaný prienik';

  @override
  String get security_alert_type_entry_open => 'Vstup otvorený';

  @override
  String get security_alert_type_smoke => 'Detekovaný dym';

  @override
  String get security_alert_type_co => 'Detekovaný CO';

  @override
  String get security_alert_type_water_leak => 'Únik vody';

  @override
  String get security_alert_type_gas => 'Detekovaný plyn';

  @override
  String get security_alert_type_tamper => 'Detekovaná manipulácia';

  @override
  String get security_alert_type_fault => 'Chyba systému';

  @override
  String get security_alert_type_device_offline => 'Zariadenie offline';

  @override
  String get security_alert_type_unknown => 'Neznámy';

  @override
  String get security_event_alert_raised => 'Upozornenie vyvolané';

  @override
  String get security_event_alert_resolved => 'Upozornenie vyriešené';

  @override
  String get security_event_alert_acknowledged => 'Upozornenie potvrdené';

  @override
  String get security_event_alarm_state_changed => 'Stav alarmu zmenený';

  @override
  String get security_event_arming_mode_changed => 'Režim zabezpečenia zmenený';

  @override
  String security_event_title_alert_raised(String alertType) {
    return 'Upozornenie vyvolané: $alertType';
  }

  @override
  String security_event_title_alert_resolved(String alertType) {
    return 'Upozornenie vyriešené: $alertType';
  }

  @override
  String security_event_title_alert_acknowledged(String alertType) {
    return 'Upozornenie potvrdené: $alertType';
  }

  @override
  String security_event_title_alarm_state_changed(String from, String to) {
    return 'Stav alarmu zmenený: $from → $to';
  }

  @override
  String security_event_title_arming_mode_changed(String from, String to) {
    return 'Režim zabezpečenia zmenený: $from → $to';
  }

  @override
  String security_state_transition(String from, String to) {
    return '$from → $to';
  }

  @override
  String get security_overlay_alarm_triggered => 'Alarm spustený';

  @override
  String get security_overlay_default_title => 'Bezpečnostné upozornenie';

  @override
  String get security_overlay_acknowledge => 'Potvrdiť';

  @override
  String get security_overlay_open_security => 'Otvoriť zabezpečenie';

  @override
  String get room_overview_no_room =>
      'K tomuto displeju nie je priradená žiadna miestnosť';

  @override
  String get room_overview_display_not_configured =>
      'Displej nie je nakonfigurovaný';

  @override
  String get room_overview_load_failed =>
      'Nepodarilo sa načítať dáta miestnosti';

  @override
  String room_overview_lights_active(int lightsOn, int totalLights) {
    return '$lightsOn z $totalLights aktívnych';
  }

  @override
  String room_overview_light_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count svetiel',
      few: '$count svetlá',
      one: '1 svetlo',
    );
    return '$_temp0';
  }

  @override
  String room_overview_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return '$_temp0';
  }

  @override
  String room_overview_reading_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count meraní',
      few: '$count merania',
      one: '1 meranie',
    );
    return '$_temp0';
  }

  @override
  String get room_overview_action_failed => 'Akcia zlyhala';

  @override
  String get suggested_action_turn_off_lights => 'Vypnúť svetlá';

  @override
  String get suggested_action_movie_mode => 'Režim filmu';

  @override
  String get suggested_action_night_mode => 'Nočný režim';

  @override
  String get shading_fully_closed => 'Úplne zatvorené';

  @override
  String get shading_fully_open => 'Úplne otvorené';

  @override
  String get sensor_label_light => 'Svetlo';

  @override
  String get settings_save_failed => 'Uloženie nastavení zlyhalo.';

  @override
  String get app_error_failed_to_start => 'Panel sa nepodarilo spustiť';

  @override
  String get app_error_unexpected =>
      'Reštart to zvyčajne vyrieši. Ak sa to opakuje, skontrolujte bránu.';

  @override
  String get app_error_restart_button => 'Reštartovať';

  @override
  String get app_error_permit_join_hint =>
      'Požiadajte administrátora, aby v administrácii zapol \"Permit join\", a potom panel reštartujte.';

  @override
  String get app_error_connection_failed_stored =>
      'Nepodarilo sa pripojiť k uloženému serveru.';

  @override
  String app_error_connection_failed_backend(String name, String address) {
    return 'Nepodarilo sa pripojiť k $name na $address';
  }

  @override
  String get app_error_snapshot_unsupported =>
      'Na načítanie tohto displeja aktualizujte bránu.';

  @override
  String get app_error_initialization_failed =>
      'Inicializácia pripojenia k serveru zlyhala.';

  @override
  String app_error_connection_failed_url(String url) {
    return 'Nepodarilo sa pripojiť k $url';
  }

  @override
  String get deck_empty_title => 'Žiadne stránky nie sú nakonfigurované';

  @override
  String get deck_empty_description =>
      'Nakonfigurujte si dashboard v administrácii.';

  @override
  String get alert_banner_view_button => 'Zobraziť';

  @override
  String get sensor_chart_label_now => 'Teraz';

  @override
  String get room_name_fallback => 'Miestnosť';

  @override
  String get weather_tile_not_configured => 'Nie je nakonfigurované';

  @override
  String entry_cameras_status_active(int count) {
    return '$count aktívnych';
  }

  @override
  String get buddy_dismiss => 'Zavrieť';

  @override
  String get buddy_apply => 'Použiť';

  @override
  String get buddy_got_it => 'Rozumiem';

  @override
  String get buddy_empty_state_message =>
      'Buddy vám povie, čo je zapnuté, a zmení to za vás.';

  @override
  String get buddy_init_failed_message => 'Buddy sa nespustil.';

  @override
  String get buddy_provider_not_configured_description =>
      'Asistent ešte nie je nastavený. Vyberte poskytovateľa v administrácii.';

  @override
  String get buddy_thinking => 'Premýšľam';

  @override
  String get buddy_hint_default => 'Opýtajte sa Buddyho';

  @override
  String get buddy_error_load_conversations =>
      'Nepodarilo sa načítať konverzácie';

  @override
  String get buddy_error_create_conversation =>
      'Nepodarilo sa vytvoriť konverzáciu';

  @override
  String get buddy_error_load_messages => 'Nepodarilo sa načítať správy';

  @override
  String get buddy_error_send_message => 'Nepodarilo sa odoslať správu';

  @override
  String get buddy_error_provider_not_configured =>
      'AI poskytovateľ nie je nakonfigurovaný';

  @override
  String get buddy_error_request_timeout =>
      'Požiadavka vypršala. Skúste to prosím znova.';

  @override
  String get buddy_error_connection_error =>
      'Chyba pripojenia. Skontrolujte prosím sieť.';

  @override
  String get buddy_error_already_answered =>
      'Buddy už na túto správu odpovedal. Ak ju odošlete znova, vykoná sa ešte raz.';

  @override
  String get buddy_error_actions_may_have_run =>
      'Niektoré akcie už mohli prebehnúť. Pred ďalším odoslaním overte stav.';

  @override
  String get buddy_error_generic =>
      'Niečo sa pokazilo. Skúste to prosím znova.';

  @override
  String get buddy_recording_too_short =>
      'Nahrávka je príliš krátka. Podržte dlhšie.';

  @override
  String get buddy_recording_permission_error =>
      'Nie je možné spustiť nahrávanie. Skontrolujte oprávnenia mikrofónu.';

  @override
  String get buddy_voice_listening => 'Počúvam';

  @override
  String buddy_voice_recording_progress(String time) {
    return 'Nahrávam $time';
  }

  @override
  String get buddy_voice_processing => 'Spracúvam';

  @override
  String get buddy_voice_transcribing => 'Prepisujem zvuk...';

  @override
  String get buddy_state_ready => 'Pripravený';

  @override
  String get buddy_state_thinking => 'Premýšľa';

  @override
  String get buddy_state_loading => 'Načítava sa';

  @override
  String get buddy_state_not_set_up => 'Nenastavené';

  @override
  String get buddy_state_not_available => 'Nedostupné';

  @override
  String get buddy_state_connection_problem => 'Problém s pripojením';

  @override
  String get buddy_new_conversation => 'Nová konverzácia';

  @override
  String get buddy_loading_conversation => 'Načítavam konverzáciu';

  @override
  String get buddy_not_sent => 'Buddy neodpovedal.';

  @override
  String get buddy_conversation_label => 'Konverzácia';

  @override
  String get buddy_hint_unavailable => 'Nedostupné';

  @override
  String get buddy_speak => 'Hovoriť';

  @override
  String get buddy_send => 'Odoslať';

  @override
  String get buddy_starter_whats_on => 'Čo je teraz zapnuté?';

  @override
  String get buddy_starter_windows => 'Je otvorené nejaké okno?';

  @override
  String get buddy_starter_temperature => 'Aké je teplo vnútri?';

  @override
  String get buddy_empty_title => 'Opýtajte sa na svoj domov';

  @override
  String get buddy_open => 'Otvoriť Buddyho';

  @override
  String get buddy_read_aloud => 'Prečítať nahlas';

  @override
  String get buddy_stop_reading => 'Zastaviť čítanie';

  @override
  String get buddy_voice_send_now => 'Odoslať hneď';

  @override
  String get buddy_voice_working => 'Pracujem na tom';

  @override
  String buddy_voice_stops_in(String time) {
    return 'Samo sa zastaví o $time';
  }

  @override
  String get buddy_voice_one_moment => 'Okamih';

  @override
  String get security_events_error_unexpected_response => 'Neočakávaná odpoveď';

  @override
  String media_activation_step_fallback(int index) {
    return 'Krok $index';
  }

  @override
  String get intent_error_deck_not_initialized => 'Deck nie je inicializovaný';

  @override
  String get intent_error_deck_item_not_found => 'Položka decku nenájdená';

  @override
  String get intent_error_no_home_item => 'Domovská položka nie je dostupná';

  @override
  String get intent_error_scenes_not_available => 'Služba scén nie je dostupná';

  @override
  String get intent_error_scene_activation_failed =>
      'Nepodarilo sa aktivovať scénu';

  @override
  String get intent_error_scene_activation_error => 'Chyba pri aktivácii scény';

  @override
  String get intent_error_device_repo_not_available =>
      'Repozitár vlastností zariadení nie je dostupný';

  @override
  String get intent_error_set_property_failed =>
      'Nepodarilo sa nastaviť hodnotu vlastnosti';

  @override
  String get intent_error_set_property_error =>
      'Chyba pri nastavení hodnoty vlastnosti';

  @override
  String get intent_error_toggle_device_failed =>
      'Nepodarilo sa prepnúť zariadenie';

  @override
  String get intent_error_toggle_device_error =>
      'Chyba pri prepínaní zariadenia';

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
  String get virtual_measurement_state_good => 'V poriadku';

  @override
  String get virtual_measurement_state_degraded => 'Znížená kvalita';

  @override
  String get virtual_measurement_state_input_degraded => 'Znížená kvalita';

  @override
  String get virtual_measurement_state_unavailable => 'Nedostupné';

  @override
  String get virtual_measurement_state_runtime_unavailable => 'Nedostupné';

  @override
  String get virtual_measurement_state_ready => 'Pripravené';

  @override
  String get virtual_measurement_state_configured => 'Pripravené';

  @override
  String get virtual_measurement_state_missing => 'Zdroj chýba';

  @override
  String get virtual_measurement_state_incompatible => 'Nekompatibilné meranie';

  @override
  String get virtual_measurement_state_incompatible_source =>
      'Nekompatibilné meranie';

  @override
  String get virtual_measurement_state_incompatible_output =>
      'Nekompatibilné meranie';

  @override
  String get virtual_measurement_state_incompatible_ntc_semantics =>
      'Nekompatibilné meranie';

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
  String get virtual_measurement_state_stale => 'Vzorka vypršala';

  @override
  String get virtual_measurement_state_expired => 'Vzorka vypršala';

  @override
  String get virtual_measurement_state_disabled => 'Zakázané';

  @override
  String get virtual_measurement_state_output_disabled => 'Zakázané';

  @override
  String get virtual_measurement_state_quorum_lost =>
      'Nedostatok platných vstupov';

  @override
  String get virtual_measurement_state_invalid_policy =>
      'Neplatná konfigurácia';

  @override
  String get virtual_measurement_state_invalid_configuration =>
      'Neplatná konfigurácia';

  @override
  String get virtual_measurement_state_awaiting_fresh_sample =>
      'Čakanie na čerstvú vzorku';

  @override
  String get virtual_measurement_state_runtime_error => 'Chyba behu';

  @override
  String get virtual_measurement_state_graph_quarantined =>
      'Graf závislostí v karanténe';

  @override
  String get virtual_measurement_state_input_out_of_range =>
      'Hodnota mimo rozsahu';

  @override
  String get virtual_measurement_state_output_out_of_range =>
      'Hodnota mimo rozsahu';

  @override
  String get virtual_measurement_state_invalid_domain =>
      'Mimo matematického oboru';

  @override
  String get virtual_measurement_state_producer_disposed =>
      'Producent zastavený';

  @override
  String get virtual_measurement_state_unknown => 'Neznáma diagnostika';

  @override
  String get climate_temperature_coverage_conflict =>
      'Teplotné senzory miestnosti sa prekrývajú. V nastavení účasti na klíme miestnosti vyberte jedného zástupcu.';

  @override
  String get climate_temperature_coverage_unavailable =>
      'Teplotu miestnosti nemožno určiť. Skontrolujte nastavenie a dostupnosť senzorov.';

  @override
  String get virtual_measurement_state_outlier => 'Odľahlá hodnota vylúčená';

  @override
  String get virtual_measurement_state_insufficient_comparison_cohort =>
      'Nedostatok zdrojov na porovnanie';

  @override
  String get virtual_measurement_state_unknown_members =>
      'Neznámi členovia bránia výsledku';

  @override
  String virtual_measurement_weight(String weight) {
    return 'Váha $weight';
  }

  @override
  String get virtual_measurement_true => 'Detegované';

  @override
  String get virtual_measurement_false => 'Nedetegované';

  @override
  String get groupActualFeedback => 'Nahlásený fyzický stav';

  @override
  String get groupReload => 'Znovu načítať / pripojiť';

  @override
  String get groupUncertain =>
      'Výsledok príkazu nie je istý. Pred ďalším pokusom načítajte skutočný stav.';

  @override
  String get groupUnknown => 'Neznáme';

  @override
  String get groupMixed => 'Zmiešané';

  @override
  String get groupOn => 'Zapnuté';

  @override
  String get groupOff => 'Vypnuté';

  @override
  String get groupUnavailable => 'Nedostupné';

  @override
  String get groupOpen => 'Otvoriť';

  @override
  String get groupClose => 'Zatvoriť';

  @override
  String get groupStop => 'Zastaviť';

  @override
  String get groupReadinessUnavailable =>
      'Pripravenosť príkazu nie je dostupná';

  @override
  String get groupCoverMeaning =>
      'OTVORIŤ/ZATVORIŤ potvrdzuje začiatok pohybu alebo dosiahnutú krajnú polohu, nie celý pohyb. STOP vyžaduje kvalifikované potvrdenie zastavenia.';

  @override
  String groupCommandOutcome(String status) {
    return 'Príkaz skupiny: $status';
  }

  @override
  String get groupPending => 'Čaká sa';

  @override
  String get groupConfirmed => 'Potvrdené';

  @override
  String get groupPartial => 'Čiastočné';

  @override
  String get groupFailed => 'Zlyhalo';

  @override
  String get groupSuperseded => 'Nahradené';

  @override
  String get groupTimedOut => 'Vypršal čas';

  @override
  String get groupFieldOn => 'Napájanie';

  @override
  String get groupFieldSpeed => 'Rýchlosť';

  @override
  String get groupFieldSwing => 'Otáčanie';

  @override
  String get groupFieldDirection => 'Smer';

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
  String get groupFieldInUse => 'Používa sa';

  @override
  String get groupFieldBrightness => 'Jas';

  @override
  String get groupFieldSaturation => 'Sýtosť';

  @override
  String get groupOpenAll => 'Otvoriť všetko';

  @override
  String get groupCloseAll => 'Zavrieť všetko';

  @override
  String get groupStopAll => 'Zastaviť všetko';

  @override
  String get thermostatComfortComfort => 'Komfort';

  @override
  String get thermostatComfortEco => 'Úsporný';

  @override
  String get thermostatComfortAway => 'Neprítomnosť';

  @override
  String get space_activity_title => 'Režimy';

  @override
  String get space_activity_work => 'Práca';

  @override
  String get space_activity_relax => 'Oddych';

  @override
  String get space_activity_sleep => 'Spánok';

  @override
  String get space_activity_entertainment => 'Zábava';

  @override
  String get space_activity_away => 'Preč';

  @override
  String get space_activity_manual => 'Ručne';

  @override
  String get space_activity_active => 'Vybrané · príkazy dokončené';

  @override
  String get space_activity_partial =>
      'Vybrané · niektoré príkazy sa nedokončili';

  @override
  String get space_activity_failed => 'Vybrané · príkazy zlyhali';

  @override
  String get space_activity_interrupted => 'Vybrané · prerušené';

  @override
  String get space_activity_pending => 'Odosielanie';

  @override
  String get space_activity_details => 'Podrobnosti režimu';

  @override
  String get space_activity_security => 'Zabezpečenie';

  @override
  String get space_activity_commands_sent => 'Príkazy dokončené';

  @override
  String get space_activity_disabled => 'Vypnuté';

  @override
  String get space_activity_no_targets => 'Žiadne zodpovedajúce zariadenia';

  @override
  String get space_activity_unsupported => 'Nepodporované';

  @override
  String get space_activity_unconfirmed =>
      'Požiadavka nie je potvrdená. Pred ďalším pokusom skontrolujte aktuálny výber.';

  @override
  String get space_activity_conflict =>
      'Režim bol zmenený inde. Skontrolujte obnovený výber a skúste znova.';

  @override
  String get space_activity_unavailable =>
      'Režimy sa nepodarilo načítať. Obnovte údaje.';

  @override
  String get space_activity_outcome_notice =>
      'Ide o výsledky príkazov. Stav zariadení sa môže líšiť. Ručné ovládanie zruší výber bez obnovenia predošlých nastavení.';

  @override
  String get dewPointTitle => 'Rosný bod';

  @override
  String get dewPointBoundary =>
      'Sú potrebné oba údaje. Nie je to teplota miestnosti ani podlahy.';

  @override
  String get space_schedule_title => 'Časový plán';

  @override
  String get space_schedule_loading => 'Načítanie plánu…';

  @override
  String get space_schedule_clock_uncertain =>
      'Čas sa zmenil; automatické spúšťanie je pozastavené.';

  @override
  String get space_schedule_unavailable =>
      'Plán je nedostupný alebo zastavený.';

  @override
  String get space_schedule_manual => 'Ručná voľba do ďalšieho spustenia';

  @override
  String get space_schedule_current => 'Aktuálny režim podľa plánu';

  @override
  String get space_schedule_next => 'Ďalšia zmena';

  @override
  String get space_schedule_empty => 'Žiadna ďalšia položka.';

  @override
  String get space_schedule_last_failed =>
      'Posledný plánovaný pokus zlyhal alebo bol prerušený. Skontrolujte výsledky aktivity.';

  @override
  String get space_schedule_plan_only =>
      'Plánované časy nepotvrdzujú stav zariadenia.';

  @override
  String get space_occupancy_title => 'Obsadenosť miestnosti';

  @override
  String get space_occupancy_occupied => 'Obsadené';

  @override
  String get space_occupancy_vacant => 'Voľné';

  @override
  String get space_occupancy_unknown =>
      'Obsadenosť je neznáma alebo nedostupná';

  @override
  String get space_occupancy_manual =>
      'Ručný režim: automatika obsadenosti je pozastavená';

  @override
  String get space_occupancy_automatic => 'Automatika obsadenosti je zapnutá';

  @override
  String get space_automations_title => 'Automatizácie';

  @override
  String get space_automations_on => 'Zapnutá';

  @override
  String get space_automations_off => 'Vypnutá';

  @override
  String get space_automations_suspended =>
      'Pozastavená: spúšťala sa príliš často';

  @override
  String get space_automations_invalid => 'Vyžaduje kontrolu v administrácii';

  @override
  String get space_automations_last_failed => 'Posledné spustenie zlyhalo';

  @override
  String get space_automations_toggle_failed =>
      'Automatizáciu sa nepodarilo prepnúť. Skúste to znova.';

  @override
  String get space_automations_toggle_incomplete =>
      'Táto automatizácia nie je dokončená a nedá sa zapnúť.';

  @override
  String get space_automations_toggle_not_found =>
      'Táto automatizácia už neexistuje.';

  @override
  String get state_loading => 'Načítava sa';

  @override
  String get state_not_configured_hint => 'Nastavte to v administrácii.';

  @override
  String get outcome_setting => 'Nastavuje sa';

  @override
  String get outcome_sent => 'Odoslané';

  @override
  String get outcome_completed => 'Dokončené';

  @override
  String get outcome_partial => 'Čiastočne';

  @override
  String get outcome_failed => 'Zlyhalo';

  @override
  String get outcome_refused => 'Odmietnuté';

  @override
  String get outcome_superseded => 'Nahradené novšou požiadavkou';

  @override
  String get outcome_not_confirmed => 'Nepotvrdené';

  @override
  String get outcome_timed_out => 'Vypršal čas';

  @override
  String get outcome_refresh_before_retry => 'pred opakovaním obnovte';

  @override
  String get outcome_conflict => 'Zmenené inde';

  @override
  String get outcome_mixed => 'Zmiešané';

  @override
  String get outcome_no_data => 'Žiadne údaje';

  @override
  String get outcome_not_reporting => 'Nehlási sa';

  @override
  String outcome_last_update(String age) {
    return 'Posledná aktualizácia pred $age';
  }

  @override
  String get outcome_no_devices => 'Žiadne zariadenia';

  @override
  String get outcome_not_supported => 'Nepodporované';

  @override
  String outcome_show_details(String label) {
    return '$label. Zobraziť podrobnosti';
  }

  @override
  String get outcome_details_note =>
      'Výsledky odoslaných príkazov, nie to, čo zariadenia robia práve teraz.';

  @override
  String sky_weather_open(String condition) {
    return 'Počasie, $condition. Otvoriť predpoveď';
  }

  @override
  String room_card_open(String title, String value) {
    return '$title, $value. Otvoriť $title';
  }

  @override
  String get room_card_lower_target => 'Znížiť cieľovú teplotu';

  @override
  String get room_card_raise_target => 'Zvýšiť cieľovú teplotu';

  @override
  String room_card_climate_mode(String mode) {
    return 'Režim klímy $mode. Zmeniť';
  }

  @override
  String get room_card_open_shading => 'Otvoriť tienenie';

  @override
  String get room_card_close_shading => 'Zatvoriť tienenie';

  @override
  String get room_card_media_play => 'Prehrať';

  @override
  String get room_card_media_pause => 'Pozastaviť';

  @override
  String get room_card_media_stop => 'Zastaviť';

  @override
  String get room_mode_title => 'Režim miestnosti';

  @override
  String get room_mode_unavailable => 'Režimy nie sú k dispozícii';

  @override
  String room_mode_part_unfinished(String domain) {
    return '$domain nedokončené';
  }

  @override
  String room_mode_button(String mode) {
    return 'Režim miestnosti $mode. Zmeniť režim miestnosti';
  }

  @override
  String room_mode_details_title(String mode) {
    return 'Režim miestnosti: $mode';
  }

  @override
  String room_mode_retry(String mode) {
    return 'Skúsiť znova: $mode';
  }

  @override
  String get room_schedule_paused =>
      'Plán pozastavený · hodiny nie sú nastavené';

  @override
  String room_schedule_failed(String mode, String time) {
    return '$mode o $time zlyhal';
  }

  @override
  String room_schedule_at(String mode, String time) {
    return '$mode o $time';
  }

  @override
  String get room_occupancy_unknown => 'Obsadenosť neznáma';

  @override
  String get room_occupancy_manual => 'Ručne · automatika pozastavená';

  @override
  String get room_occupancy_automation_on => 'automatika zapnutá';

  @override
  String room_scene_run(String name) {
    return 'Spustiť scénu $name';
  }

  @override
  String room_energy_open(String value) {
    return 'Energia, $value. Otvoriť energiu';
  }

  @override
  String room_card_idling_target(String temperature) {
    return 'V pokoji, cieľ $temperature';
  }

  @override
  String get room_overview_error_title => 'Miestnosť sa nenačítala';

  @override
  String get room_overview_error_message =>
      'Brána odpovedala chybou. Hodiny a počasie fungujú ďalej.';

  @override
  String get room_overview_try_again => 'Skúsiť znova';

  @override
  String get room_overview_empty_title => 'Nie je tu čo ovládať';

  @override
  String get room_overview_empty_message =>
      'Svetlá, klíma, tienenie a médiá sa tu objavia, keď budú v tejto miestnosti.';

  @override
  String get room_overview_not_set_up_title =>
      'Miestnosť ešte nie je nastavená';

  @override
  String get room_overview_not_set_up_message =>
      'Pridajte do tejto miestnosti zariadenia v administrácii a priraďte im rolu, potom sa tu objavia.';

  @override
  String sky_room_readings(String readings) {
    return 'V miestnosti: $readings';
  }

  @override
  String get lights_scenes_label => 'Svetelné scény';

  @override
  String get lights_roles_title => 'Role svetiel';

  @override
  String lights_role_turn_on(String role) {
    return 'Zapnúť $role';
  }

  @override
  String lights_role_turn_off(String role) {
    return 'Vypnúť $role';
  }

  @override
  String lights_scene_run(String scene) {
    return 'Spustiť scénu $scene';
  }

  @override
  String get lights_property_title => 'Vlastnosť svetla';

  @override
  String lights_property_choose(String property) {
    return '$property. Vybrať, čo nastaviť';
  }

  @override
  String get climate_aux_only_title =>
      'V tejto miestnosti nie je kúrenie ani chladenie';

  @override
  String get climate_aux_only_message =>
      'Vzduchové zariadenia tu fungujú samostatne.';

  @override
  String climate_aux_on_count(int on, int total) {
    return 'Zapnuté $on z $total';
  }

  @override
  String climate_aux_power(String name) {
    return 'Napájanie: $name';
  }

  @override
  String climate_target_lower(String step) {
    return 'Znížiť cieľ o $step';
  }

  @override
  String climate_target_raise(String step) {
    return 'Zvýšiť cieľ o $step';
  }

  @override
  String get shading_roles_title => 'Role tienenia';

  @override
  String shading_role_open(String role) {
    return 'Otvoriť $role';
  }

  @override
  String shading_role_close(String role) {
    return 'Zatvoriť $role';
  }

  @override
  String get shading_group_label => 'Skupina tienenia';

  @override
  String get shading_group_positions_differ => 'polohy sa líšia';

  @override
  String lights_role_lights(String role) {
    return 'Zobraziť svetlá: $role';
  }

  @override
  String domain_offline_count(int count) {
    return '$count offline';
  }

  @override
  String get deck_mode_status_matches => 'Zodpovedá miestnosti';

  @override
  String get deck_mode_status_last_applied => 'Naposledy použitý';

  @override
  String climate_open_device(String device) {
    return 'Otvoriť $device';
  }

  @override
  String overlay_more_rows(int count) {
    return '+$count ďalšie';
  }

  @override
  String get overlay_try_again => 'Skúsiť znova';

  @override
  String get overlay_trying => 'Skúšam…';

  @override
  String get overlay_close => 'Zavrieť';

  @override
  String get overlay_continue => 'Pokračovať';

  @override
  String get connection_banner_lost => 'Spojenie stratené. Pripájam znova';

  @override
  String get connection_reconnecting_title => 'Znova sa pripájam k bráne';

  @override
  String get connection_still_trying_title => 'Stále sa pokúšam pripojiť';

  @override
  String get connection_paused_message =>
      'Ovládanie je pozastavené. Hodnoty na obrazovke nemusia byť aktuálne.';

  @override
  String get connection_offline_title => 'Brána nie je dostupná';

  @override
  String connection_offline_message(String time) {
    return 'Spojenie chýba viac ako minútu. Naposledy pripojené o $time. Panel to stále skúša na pozadí.';
  }

  @override
  String get connection_offline_message_unknown =>
      'Spojenie chýba viac ako minútu. Panel to stále skúša na pozadí.';

  @override
  String get connection_gateway_setup => 'Nastavenie brány';

  @override
  String get connection_auth_title => 'Brána tento panel už neprijíma';

  @override
  String get connection_auth_message =>
      'Jeho prístup bol odobratý alebo bola brána resetovaná. Na opätovné pripojenie panel znova nastavte.';

  @override
  String get connection_auth_setup => 'Nastaviť bránu';

  @override
  String get connection_network_title => 'Nedá sa pripojiť k bráne';

  @override
  String get connection_network_message =>
      'Pripojenie k bráne zlyhalo. Skontrolujte sieť panelu a či je brána zapnutá.';

  @override
  String get connection_server_title => 'Brána nie je dostupná';

  @override
  String get connection_server_message =>
      'Služba brány teraz panel nemôže obslúžiť. Možno sa reštartuje alebo prebieha údržba.';

  @override
  String get system_restart_running_title => 'Reštartujem panel';

  @override
  String get system_gateway_restart_running_title => 'Reštartujem bránu';

  @override
  String get system_restart_running_message =>
      'Potrvá to asi minútu. Zvyšok domu ďalej funguje.';

  @override
  String get system_all_in_one_restart_running_message =>
      'Potrvá to asi minútu. Panel zároveň slúži ako brána, takže dom sa do jeho návratu nedá ovládať.';

  @override
  String get system_gateway_restart_running_message =>
      'Kým sa brána nevráti, panel nemôže ovládať dom. Znova sa pripojí sám.';

  @override
  String get system_power_off_running_title => 'Vypínam';

  @override
  String get system_gateway_power_off_running_title => 'Vypínam bránu';

  @override
  String get system_power_off_running_message =>
      'Obrazovka o pár sekúnd zhasne. Zvyšok domu ďalej funguje.';

  @override
  String get system_all_in_one_power_off_running_message =>
      'Obrazovka o pár sekúnd zhasne. Panel zároveň slúži ako brána, takže dom sa nedá ovládať, kým ho znova nezapnete.';

  @override
  String get system_gateway_power_off_running_message =>
      'Panel nemôže ovládať dom, kým bránu znova nezapnete.';

  @override
  String get system_reset_running_title => 'Resetujem panel';

  @override
  String get system_gateway_reset_running_title => 'Resetujem bránu';

  @override
  String get system_reset_running_message =>
      'Nastavenia tohto panela sa mažú. Nechajte ho zapnutý. Potrvá to asi dve minúty.';

  @override
  String get system_all_in_one_reset_running_message =>
      'Nastavenia tohto panela aj brány, ktorú prevádzkuje, sa mažú. Nechajte ho zapnutý. Potrvá to asi dve minúty.';

  @override
  String get system_gateway_reset_running_message =>
      'Nastavenia brány sa mažú. Nechajte ju zapnutú.';

  @override
  String get system_reset_done_title => 'Panel bol resetovaný';

  @override
  String get system_gateway_reset_done_title => 'Brána bola resetovaná';

  @override
  String get system_reset_done_message =>
      'Znova sa opýta na bránu a miestnosť.';

  @override
  String get system_all_in_one_reset_done_message =>
      'Panel aj brána, ktorú prevádzkuje, majú znova výrobné nastavenia. Ak chcete ovládať dom, nastavte ich znova.';

  @override
  String get system_gateway_reset_done_message =>
      'Brána má znova výrobné nastavenia. Keď ju nastavíte, pripojte k nej tento panel znova.';

  @override
  String get system_restart_failed_title => 'Reštart panelu zlyhal';

  @override
  String get system_gateway_restart_failed_title => 'Reštart brány zlyhal';

  @override
  String get system_power_off_failed_title => 'Vypnutie panelu zlyhalo';

  @override
  String get system_gateway_power_off_failed_title => 'Vypnutie brány zlyhalo';

  @override
  String get system_action_failed_message =>
      'Akcia skončila chybou skôr, než sa dokončila.';

  @override
  String get system_reset_failed_title => 'Reset panelu sa nedokončil';

  @override
  String get system_gateway_reset_failed_title => 'Reset brány sa nedokončil';

  @override
  String get system_reset_failed_message =>
      'Niektoré nastavenia už môžu byť vymazané. Skôr než budete pokračovať, skontrolujte ich.';

  @override
  String get system_gateway_reset_failed_message =>
      'Niektoré nastavenia brány už môžu byť vymazané. Skôr než budete pokračovať, skontrolujte ich.';

  @override
  String get suggestion_dismiss => 'Zavrieť';

  @override
  String get suggestion_apply_failed => 'Nepodarilo sa to použiť';

  @override
  String get suggestion_try_again => 'Skúsiť znova';

  @override
  String get security_ring_alarm => 'Poplach';

  @override
  String get security_ring_entry_delay => 'Príchodové oneskorenie';

  @override
  String get security_ring_silenced => 'Poplach stíšený';

  @override
  String get security_ring_armed_home => 'Strážené doma';

  @override
  String get security_ring_armed_away => 'Strážené pri odchode';

  @override
  String get security_ring_armed_night => 'Strážené v noci';

  @override
  String get security_ring_disarmed => 'Nestrážené';

  @override
  String get security_ring_no_data => 'Bez údajov';

  @override
  String security_ring_points_open(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count vstupov je otvorených',
      few: '$count vstupy sú otvorené',
      one: '1 vstup je otvorený',
    );
    return '$_temp0';
  }

  @override
  String security_ring_points_closed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Všetkých $count vstupov zatvorených',
      few: 'Všetky $count vstupy zatvorené',
      one: 'Vstup je zatvorený',
    );
    return '$_temp0';
  }

  @override
  String security_tab_alerts_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Upozornenia, $count nových',
      few: 'Upozornenia, $count nové',
      one: 'Upozornenia, 1 nové',
    );
    return '$_temp0';
  }

  @override
  String get security_point_open => 'Otvorené';

  @override
  String get security_point_closed => 'Zatvorené';

  @override
  String get security_point_locked => 'Zamknuté';

  @override
  String get security_point_unlocked => 'Odomknuté';

  @override
  String get security_point_offline => 'Offline';

  @override
  String get security_point_no_data => 'Bez údajov';

  @override
  String get security_points_empty_title => 'Žiadne dvere ani okná';

  @override
  String get security_points_empty_message =>
      'Vstupy sa zobrazia, keď priestor má snímače dverí alebo okien.';

  @override
  String get security_alerts_empty_title => 'Žiadne upozornenia';

  @override
  String get security_alerts_empty_message => 'Nič nevyžaduje pozornosť.';

  @override
  String get security_events_empty_title => 'Zatiaľ sa nič nestalo';

  @override
  String get security_events_empty_message =>
      'Tu sa zobrazia zmeny stráženia, poplachy a upozornenia.';

  @override
  String get security_list_failed_title => 'Zoznam sa nenačítal';

  @override
  String get security_acknowledge => 'Potvrdiť';

  @override
  String get security_acknowledge_all => 'Potvrdiť všetky';

  @override
  String get security_acknowledged => 'Potvrdené';

  @override
  String security_acknowledge_alert(String alert) {
    return 'Potvrdiť: $alert';
  }

  @override
  String get security_events_refresh => 'Obnoviť udalosti';

  @override
  String get security_back_to_alarm => 'Späť na stav alarmu';

  @override
  String entry_locks_count(int locked, int total) {
    return 'Zamknuté $locked z $total';
  }

  @override
  String get entry_house_modes_not_set =>
      'Režimy domu: nastavte v administrácii';

  @override
  String get thermostat_details => 'Podrobnosti';

  @override
  String get thermostat_details_show => 'Zobraziť podrobnosti';

  @override
  String get thermostat_details_hide => 'Skryť podrobnosti';

  @override
  String get thermostat_details_now => 'Teraz';

  @override
  String get thermostat_details_last_command => 'Posledný príkaz';

  @override
  String get thermostat_details_installers => 'Pre inštalatérov';

  @override
  String get thermostat_details_doing => 'Činnosť';

  @override
  String get thermostat_details_target => 'Cieľ';

  @override
  String get thermostat_details_mode => 'Režim';

  @override
  String get thermostat_details_room => 'Teplota v miestnosti';

  @override
  String get thermostat_details_reported_mode => 'Režim na termostate';

  @override
  String get thermostat_details_reported_heating =>
      'Cieľ kúrenia na termostate';

  @override
  String get thermostat_details_reported_cooling =>
      'Cieľ chladenia na termostate';

  @override
  String get thermostat_details_last_report => 'Posledné hlásenie';

  @override
  String get thermostat_details_request => 'Požiadavka';

  @override
  String get thermostat_details_link => 'Prepojenie';

  @override
  String get thermostat_details_integration => 'Integrácia';

  @override
  String get thermostat_details_regulation => 'Regulácia';

  @override
  String get thermostat_details_reported => 'Hlásené';

  @override
  String get thermostat_regulation_native => 'Samotným termostatom, v °C';

  @override
  String get thermostat_link_bound => 'Prepojené';

  @override
  String get thermostat_link_releasing => 'Uvoľňuje sa';

  @override
  String get thermostat_link_released => 'Uvoľnené';

  @override
  String get thermostat_request_answered => 'Zodpovedané';

  @override
  String get thermostat_request_interrupted => 'Prerušené';

  @override
  String get thermostat_answer_accepted => 'Prijaté';

  @override
  String get thermostat_answer_unknown => 'Bez odpovede';

  @override
  String get thermostat_heating_target => 'Cieľ kúrenia';

  @override
  String get thermostat_cooling_target => 'Cieľ chladenia';

  @override
  String get thermostat_activity_idle => 'Nečinný';

  @override
  String get thermostat_inside_range => 'V rozsahu · nie je čo robiť';

  @override
  String thermostat_keeping_range(String low, String high) {
    return 'Udržiava $low–$high';
  }

  @override
  String get thermostat_sent_waiting => 'Odoslané · čaká sa na termostat';

  @override
  String get thermostat_result_unknown => 'Výsledok neznámy';

  @override
  String get thermostat_note_stale =>
      'Termostat neposiela údaje. Ovládanie je pozastavené.';

  @override
  String get thermostat_note_unknown =>
      'Termostat neodpovedal. Zmena sa možno nevykonala.';

  @override
  String get thermostat_note_refused => 'Termostat zmenu odmietol.';

  @override
  String get thermostat_note_changed => 'Zmenené mimo panela';

  @override
  String get thermostat_note_crossed =>
      'Cieľ kúrenia musí byť pod cieľom chladenia. Zmeňte ho a nastavte rozsah.';

  @override
  String get thermostat_note_start_range =>
      'Na nastavenie rozsahu nastavte cieľ kúrenia aj cieľ chladenia.';

  @override
  String get thermostat_reason_offline => 'Termostat je offline';

  @override
  String get thermostat_reason_link =>
      'Prepojenie s jednotkou nie je pripravené';

  @override
  String get thermostat_reason_stale => 'Posledné hlásenie je príliš staré';

  @override
  String get thermostat_reason_no_data => 'Termostat neposiela údaje';

  @override
  String get thermostat_reason_busy => 'Predchádzajúci príkaz ešte prebieha';

  @override
  String get thermostat_note_unlinked =>
      'Termostat nie je prepojený so svojou jednotkou. Skontrolujte ho v administrácii.';

  @override
  String get thermostat_check_again => 'Skontrolovať znova';

  @override
  String get thermostat_turn_on => 'Zapnúť';

  @override
  String thermostat_off_latch(String time) {
    return 'Vypnuté tu o $time. Zostane vypnuté, kým ho niekto nezapne.';
  }

  @override
  String get thermostat_presets_label => 'Predvoľba komfortu';

  @override
  String get thermostat_override_label => 'Dočasná zmena';

  @override
  String thermostat_override_holding(String temperature, String time) {
    return 'Drží $temperature do $time';
  }

  @override
  String thermostat_override_change(String label) {
    return '$label. Zmeniť dobu';
  }

  @override
  String thermostat_keep_for(String temperature) {
    return 'Držať $temperature počas';
  }

  @override
  String thermostat_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minút',
      few: '$count minúty',
      one: '1 minúta',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count hodín',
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
  String get thermostat_back => 'Späť';

  @override
  String get thermostat_keep => 'Držať';

  @override
  String thermostat_rail_mode(String mode) {
    return 'Režim: $mode';
  }

  @override
  String thermostat_child_lock_state(String state) {
    return 'Detský zámok: $state';
  }

  @override
  String get thermostat_off_latch_held =>
      'Vypnuté. Zostane vypnuté, kým ho niekto nezapne.';

  @override
  String get thermostat_presets_paused => 'Predvoľby sú pozastavené';

  @override
  String thermostat_members_on(String activity, int on, int total) {
    return '$activity · zapnuté $on z $total';
  }

  @override
  String thermostat_override_short(String temperature, String time) {
    return '$temperature do $time';
  }

  @override
  String thermostat_override_uncertain(String temperature) {
    return 'Drží $temperature · koniec nepotvrdený';
  }

  @override
  String thermostat_rail_presets(String preset) {
    return 'Predvoľba komfortu: $preset';
  }

  @override
  String get thermostat_note_floor =>
      'Podlaha je príliš teplá. Kúrenie je vypnuté.';

  @override
  String get thermostat_note_locked =>
      'Ovládanie je zamknuté. Na zmeny ho odomknite.';

  @override
  String thermostat_paused_because(String reason) {
    return 'Pozastavené · $reason';
  }

  @override
  String get thermostat_details_why => 'Prečo';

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
  String get thermostat_details_sensor_room => 'Izbový snímač';

  @override
  String get thermostat_details_sensor_floor => 'Podlahový snímač';

  @override
  String get thermostat_details_sensor_contact => 'Okenný kontakt';

  @override
  String get thermostat_controller_ready => 'Pripravený';

  @override
  String get thermostat_controller_paused => 'Pozastavený';

  @override
  String get thermostat_controller_draft => 'Nenastavený';

  @override
  String get thermostat_controller_not_ready => 'Nepripravený';

  @override
  String get thermostat_member_on => 'Zapnuté';

  @override
  String get thermostat_member_off => 'Vypnuté';

  @override
  String get thermostat_member_missing => 'Chýba';

  @override
  String get thermostat_member_unchecked => 'neoverené';

  @override
  String get thermostat_guard_floor => 'ochrana podlahy';

  @override
  String get thermostat_guard_dew => 'ochrana rosného bodu';

  @override
  String thermostat_sensor_fresh(int seconds) {
    return 'Aktuálne, pred $seconds s';
  }

  @override
  String get thermostat_sensor_fresh_now => 'Aktuálne';

  @override
  String get thermostat_sensor_stale => 'Príliš staré';

  @override
  String get thermostat_sensor_missing => 'Chýba';

  @override
  String get thermostat_sensor_unusable => 'Nepoužiteľné';

  @override
  String get thermostat_why_off => 'Vypnuté';

  @override
  String get thermostat_why_window => 'Je otvorené okno';

  @override
  String get thermostat_why_dew => 'Ochrana rosného bodu';

  @override
  String get thermostat_why_floor => 'Podlaha je príliš teplá';

  @override
  String get thermostat_why_sensor => 'Snímač neposiela dáta';

  @override
  String get thermostat_why_starting => 'Čaká sa na spustenie systému';

  @override
  String get thermostat_why_setup => 'Treba nastaviť v administrácii';

  @override
  String climate_comfort_badge(String preset) {
    return 'Predvoľba komfortu: $preset. Zmeniť';
  }

  @override
  String get thermostat_details_relay => 'Relé';

  @override
  String get thermostat_override_end => 'Ukončiť dočasnú zmenu';

  @override
  String get thermostat_guard_sensor => 'snímač bez dát';

  @override
  String get thermostat_guard_setup => 'treba nastaviť';

  @override
  String get energy_whole_home => 'Energia celého domu';

  @override
  String get energy_used_today => 'Spotrebované dnes';

  @override
  String get energy_used_week => 'Spotrebované tento týždeň';

  @override
  String get energy_used_month => 'Spotrebované tento mesiac';

  @override
  String energy_state_used(String value) {
    return 'Spotrebované $value';
  }

  @override
  String energy_net_exported(String value) {
    return '$value do siete';
  }

  @override
  String energy_net_imported(String value) {
    return '$value zo siete';
  }

  @override
  String get energy_loading_today => 'Načítava sa dnešok';

  @override
  String get energy_loading_week => 'Načítava sa tento týždeň';

  @override
  String get energy_loading_month => 'Načítava sa tento mesiac';

  @override
  String get energy_no_data_today => 'Pre dnešok nie sú údaje';

  @override
  String get energy_no_data_week => 'Pre tento týždeň nie sú údaje';

  @override
  String get energy_no_data_month => 'Pre tento mesiac nie sú údaje';

  @override
  String get energy_state_failed => 'Nepodarilo sa načítať';

  @override
  String get energy_load_failed_title => 'Energia sa nenačítala';

  @override
  String get energy_produced => 'Vyrobené';

  @override
  String get energy_legend_used => 'Spotreba';

  @override
  String get energy_comparison_same_short => 'Rovnako';

  @override
  String get energy_no_data_title => 'Zatiaľ žiadne údaje o energii';

  @override
  String get energy_no_data_message => 'Za toto obdobie sa nič nezaznamenalo.';

  @override
  String energy_range_change(String range) {
    return 'Obdobie: $range. Zmeniť';
  }

  @override
  String get energy_load_failed_message =>
      'Skontrolujte pripojenie a skúste to znova.';

  @override
  String energy_net_surplus(String value) {
    return 'Prebytok $value';
  }

  @override
  String energy_net_deficit(String value) {
    return 'Deficit $value';
  }

  @override
  String get energy_legend_imported => 'Zo siete';

  @override
  String get energy_legend_exported => 'Do siete';

  @override
  String sensors_state_all_reporting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count senzorov',
      few: '$count senzory',
      one: '1 senzor',
    );
    return '$_temp0 · všetko hlási';
  }

  @override
  String sensors_state_not_reporting(int count, int silent) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count senzorov',
      few: '$count senzory',
      one: '1 senzor',
    );
    return '$_temp0 · nehlási sa: $silent';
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
  String get sensors_filter_title => 'Zobraziť';

  @override
  String sensors_filter_change(String category) {
    return 'Filter podľa kategórie: $category';
  }

  @override
  String get sensors_filter_air_quality => 'Kvalita vzduchu';

  @override
  String get sensors_filter_presence => 'Prítomnosť';

  @override
  String get sensors_load_failed_title => 'Senzory sa nenačítali';

  @override
  String get media_check_again => 'Skontrolovať znova';

  @override
  String get media_load_failed_title => 'Médiá sa nenačítali';

  @override
  String get media_state_reconnecting => 'Obnovovanie spojenia';

  @override
  String get media_state_unavailable => 'Nie je k dispozícii';

  @override
  String media_names_and(String names, String last) {
    return '$names a $last';
  }

  @override
  String media_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení neodpovedalo',
      few: '$count zariadenia neodpovedali',
      one: '1 zariadenie neodpovedalo',
    );
    return '$_temp0';
  }

  @override
  String media_offline_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení offline',
      few: '$count zariadenia offline',
      one: '1 zariadenie offline',
    );
    return '$_temp0';
  }

  @override
  String get media_turn_off_failed => 'Médiá sa nevypli';

  @override
  String get media_turn_everything_off => 'Vypnúť všetko';

  @override
  String get media_room_devices => 'Médiá v tejto miestnosti';

  @override
  String media_room_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return '$_temp0';
  }

  @override
  String get media_activity_title => 'Aktivita';

  @override
  String media_activity_change(String activity) {
    return 'Aktivita: $activity. Zmeniť';
  }

  @override
  String get media_playing_on => 'Prehráva sa na';

  @override
  String media_source_named(String source) {
    return 'Zdroj $source';
  }

  @override
  String get media_step_done => 'Hotovo';

  @override
  String get media_step_working => 'Prebieha';

  @override
  String get media_step_waiting => 'Čaká';

  @override
  String get media_step_no_answer => 'Bez odpovede';

  @override
  String get media_step_skipped => 'Preskočené';

  @override
  String media_step_power_on(String device) {
    return 'Zapnúť $device';
  }

  @override
  String media_step_input(String input) {
    return 'Nastaviť vstup na $input';
  }

  @override
  String media_step_volume(String volume) {
    return 'Nastaviť hlasitosť na $volume %';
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
  String get media_progress => 'Pozícia prehrávania';

  @override
  String media_progress_value(String position, String duration) {
    return '$position z $duration';
  }

  @override
  String get media_stop => 'Zastaviť';

  @override
  String media_remote_for(String device) {
    return 'Ovládač pre $device';
  }

  @override
  String media_activity_not_started(String activityName) {
    return '$activityName: nepodarilo sa spustiť';
  }

  @override
  String media_activity_unconfirmed(String activityName) {
    return '$activityName: spustenie nepotvrdené';
  }

  @override
  String get media_turn_off_unconfirmed => 'Vypnutie médií nepotvrdené';

  @override
  String get media_gateway_error => 'Brána akciu nedokončila';

  @override
  String get sensor_detail_reporting => 'Hlási sa';

  @override
  String sensor_detail_last_update(String time) {
    return 'Posledný údaj $time';
  }

  @override
  String sensor_detail_up_hour(String change) {
    return 'Za poslednú hodinu o $change viac';
  }

  @override
  String sensor_detail_down_hour(String change) {
    return 'Za poslednú hodinu o $change menej';
  }

  @override
  String get sensor_detail_steady_hour => 'Poslednú hodinu bez zmeny';

  @override
  String sensor_detail_since(String time) {
    return 'Od $time';
  }

  @override
  String get sensor_range_hour => 'Posledná hodina';

  @override
  String get sensor_range_day => 'Posledných 24 hodín';

  @override
  String get sensor_range_week => 'Posledných 7 dní';

  @override
  String get sensor_range_month => 'Posledných 30 dní';

  @override
  String get sensor_events_all => 'Všetky udalosti';

  @override
  String get sensor_event_first => 'Prvý známy údaj';

  @override
  String get sensor_history_unchanged => 'V tomto období nie je žiadna zmena';

  @override
  String get sensor_history_empty => 'Pre toto obdobie nie je žiadna história';

  @override
  String get sensor_history_failed => 'História sa nenačítala';

  @override
  String get device_state_running => 'Beží';

  @override
  String get device_state_idle => 'Nečinné';

  @override
  String get device_state_power_now => 'Aktuálny príkon';

  @override
  String device_state_channels_count(int on, int total) {
    return '$on z $total';
  }

  @override
  String get device_state_channels_on => 'Zapnuté kanály';

  @override
  String device_state_channels_line(int on, int total) {
    return 'Zapnuté $on z $total';
  }

  @override
  String device_state_now(String value) {
    return 'Teraz $value';
  }

  @override
  String get device_state_fault => 'Porucha';

  @override
  String get device_state_none => 'Žiadna';

  @override
  String get device_state_tamper => 'Neoprávnená manipulácia';

  @override
  String get device_state_tampered => 'Narušené';

  @override
  String get device_state_siren => 'Siréna';

  @override
  String get device_state_microphone => 'Mikrofón';

  @override
  String get device_state_last_event => 'Posledná udalosť';

  @override
  String get device_state_last_ring => 'Posledné zazvonenie';

  @override
  String get device_state_properties => 'Vlastnosti';

  @override
  String get device_state_manufacturer => 'Výrobca';

  @override
  String get device_state_model => 'Model';

  @override
  String get device_state_serial => 'Sériové číslo';

  @override
  String get device_state_firmware => 'Firmvér';

  @override
  String get device_state_hardware => 'Hardvér';

  @override
  String get device_state_signal => 'Signál';

  @override
  String get device_state_connection => 'Pripojenie';

  @override
  String get device_state_connection_wired => 'Káblom';

  @override
  String get device_state_mode_auto => 'Automaticky';

  @override
  String get device_state_mode_spot => 'Miestne';

  @override
  String get device_state_mode_manual => 'Ručne';

  @override
  String get device_state_mode_scheduled => 'Podľa plánu';

  @override
  String get input_event_pressed => 'Stlačené';

  @override
  String get input_event_long => 'Dlhé stlačenie';

  @override
  String get input_event_double => 'Dvojité stlačenie';

  @override
  String get input_event_triple => 'Trojité stlačenie';

  @override
  String get input_event_down => 'Držané';

  @override
  String get input_event_up => 'Uvoľnené';

  @override
  String get input_list => 'Vstupy';

  @override
  String input_read_only(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count vstupov',
      few: '$count vstupy',
      one: '1 vstup',
    );
    return 'Len na čítanie · $_temp0';
  }

  @override
  String get valve_open_action => 'Otvoriť ventil';

  @override
  String get valve_close_action => 'Zatvoriť ventil';

  @override
  String valve_open_confirm_title(String name) {
    return 'Otvoriť $name?';
  }

  @override
  String get valve_open_confirm_message =>
      'Voda potečie hneď po otvorení ventilu.';

  @override
  String get sprinkler_run => 'Spustiť';

  @override
  String sprinkler_run_minutes(int minutes) {
    return 'Spustiť na $minutes min';
  }

  @override
  String sprinkler_run_confirm_title(String name) {
    return 'Spustiť $name?';
  }

  @override
  String get sprinkler_run_confirm_message => 'Pobeží, kým ho nezastavíte.';

  @override
  String sprinkler_remaining(int minutes) {
    return 'zostáva $minutes min';
  }

  @override
  String get vacuum_start => 'Spustiť';

  @override
  String get vacuum_cleaning => 'Upratuje';

  @override
  String get vacuum_vacuuming => 'Vysáva';

  @override
  String get vacuum_mopping => 'Umýva podlahu';

  @override
  String get vacuum_docking => 'Ide do doku';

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
  String get camera_state_in_use => 'Používa sa';

  @override
  String get camera_state_unavailable => 'Nedostupná';

  @override
  String get camera_state_starting => 'Spúšťa sa';

  @override
  String get camera_no_image => 'Bez obrazu';

  @override
  String get camera_under_a_minute_ago => 'pred menej ako minútou';

  @override
  String get camera_detection_person => 'Osoba';

  @override
  String get camera_detection_vehicle => 'Vozidlo';

  @override
  String get camera_detection_animal => 'Zviera';

  @override
  String get camera_detection_package => 'Balík';

  @override
  String get camera_detection_license_plate => 'EČV';

  @override
  String get camera_detection_face => 'Tvár';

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
  String get doorbell_dismiss => 'Zavrieť';

  @override
  String get sensor_label_flow => 'Prietok';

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
  String get group_refresh => 'Obnoviť';

  @override
  String get group_members => 'Členovia';

  @override
  String get group_options => 'Možnosti';

  @override
  String group_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return 'Skupina · $_temp0';
  }

  @override
  String group_line_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return 'Skupina · $_temp0 · zapnuté';
  }

  @override
  String group_line_off(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení',
      few: '$count zariadenia',
      one: '1 zariadenie',
    );
    return 'Skupina · $_temp0 · vypnuté';
  }

  @override
  String group_line_some_on(int count, int total) {
    return 'Skupina · zapnuté $count z $total';
  }

  @override
  String group_line_reporting(int count, int total) {
    return 'Skupina · hlási $count z $total';
  }

  @override
  String group_value_for_all(String value) {
    return '$value pre všetky';
  }

  @override
  String get group_average => 'Priemer zapnutých svetiel';

  @override
  String get group_turn_on => 'Zapnúť';

  @override
  String get group_turn_off => 'Vypnúť';

  @override
  String group_lights_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count svetiel neodpovedalo',
      few: '$count svetlá neodpovedali',
      one: '1 svetlo neodpovedalo',
    );
    return '$_temp0';
  }

  @override
  String group_devices_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count zariadení neodpovedalo',
      few: '$count zariadenia neodpovedali',
      one: '1 zariadenie neodpovedalo',
    );
    return '$_temp0';
  }

  @override
  String group_not_completed(int count, int total) {
    return 'nedokončené $count z $total';
  }

  @override
  String get group_moving => 'V pohybe';

  @override
  String get group_member_removed => 'Odstránené zariadenie';

  @override
  String get group_member_unknown => 'Neznáme zariadenie';

  @override
  String get group_reason_missing => 'Zariadenie už neexistuje';

  @override
  String get group_reason_power_unknown => 'Nehlási, či je zapnuté';

  @override
  String get group_reason_no_report => 'Žiadne nedávne hlásenie';

  @override
  String get group_reason_incompatible => 'Nezodpovedá skupine';

  @override
  String get group_reason_not_calibrated => 'Nie je kalibrované';

  @override
  String get group_reason_repair => 'Treba opraviť v administrácii';

  @override
  String get group_commands_some_off => 'Niektoré príkazy nie sú dostupné';

  @override
  String get group_commands_off => 'Príkazy nie sú dostupné';

  @override
  String get group_changed_note =>
      'Skupina bola zmenená. Obnovte ju, aby ste videli aktuálny stav.';

  @override
  String get group_load_failed => 'Skupinu sa nepodarilo načítať';

  @override
  String get group_yes => 'Áno';

  @override
  String get group_no => 'Nie';

  @override
  String get virtual_measurement_quality_label => 'Kvalita';

  @override
  String get virtual_measurement_result => 'Výsledok';

  @override
  String get virtual_measurement_rounded => 'Zaokrúhlené na';

  @override
  String device_mode_named(String mode) {
    return 'Režim $mode';
  }

  @override
  String get device_target_humidity => 'Cieľová vlhkosť';

  @override
  String get device_water_tank_empty => 'Prázdna';

  @override
  String get device_water_tank_full => 'Plná';

  @override
  String get device_water_tank_empty_warning => 'Nádrž je prázdna';

  @override
  String get device_water_tank_full_warning => 'Nádrž je plná';

  @override
  String get device_filter_warning => 'Vymeňte filter';

  @override
  String get thermostat_fan_speed => 'Rýchlosť ventilátora';

  @override
  String thermostat_fan_state(String speed) {
    return 'ventilátor: $speed';
  }

  @override
  String thermostat_rail_fan(String speed) {
    return 'Rýchlosť ventilátora: $speed';
  }

  @override
  String get heating_unit_output => 'Výkon';

  @override
  String get lock_unlock_action => 'Odomknúť';

  @override
  String lock_unlock_confirm_title(String name) {
    return 'Odomknúť $name?';
  }

  @override
  String lock_unlock_named(String name) {
    return 'Odomknúť $name';
  }

  @override
  String master_rooms_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count miestností',
      few: '$count miestnosti',
      one: '1 miestnosť',
    );
    return '$_temp0';
  }

  @override
  String master_devices_online_of(int online, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: '$total zariadení',
      one: '1 zariadenia',
    );
    return 'Online $online z $_temp0';
  }

  @override
  String get master_devices_online => 'Zariadenia online';

  @override
  String master_room_online(int online, int total) {
    return '$online/$total online';
  }

  @override
  String get master_error_title => 'Domácnosť sa nenačítala';

  @override
  String get master_error_message =>
      'Brána odpovedala chybou. Skúste to znova alebo prejdite na Zabezpečenie.';

  @override
  String get master_no_rooms_title => 'Zatiaľ žiadne miestnosti';

  @override
  String get master_no_rooms_message =>
      'Pridajte miestnosti v administrácii a zobrazia sa tu.';

  @override
  String get dashboard_empty_title => 'Zatiaľ žiadne dlaždice';

  @override
  String get dashboard_empty_message =>
      'Pridajte ich na túto stránku v administrácii.';

  @override
  String get dashboard_cards_empty_title => 'Zatiaľ žiadne karty';

  @override
  String get dashboard_cards_empty_message =>
      'Pridajte ich na túto stránku v administrácii.';

  @override
  String get dashboard_missing_title => 'Táto stránka už neexistuje';

  @override
  String get dashboard_missing_message =>
      'Bola odstránená v administrácii. Potiahnite na inú stránku.';

  @override
  String get tile_device_missing => 'Zariadenie sa nenašlo';

  @override
  String get tile_scene_missing => 'Scéna sa nenašla';

  @override
  String get tile_unsupported => 'Neznáma dlaždica';

  @override
  String get tile_check_admin => 'Skontrolujte v administrácii';

  @override
  String get tile_scene_run => 'Spustiť';

  @override
  String get tile_scene_running => 'Spúšťa sa…';

  @override
  String get tile_scene_active => 'Aktívna';

  @override
  String get tile_scene_off => 'Vypnutá';

  @override
  String get tile_open_details => 'otvoriť detail';

  @override
  String tile_weather_open(String condition, String temperature) {
    return 'Počasie, $condition, $temperature. Otvoriť predpoveď';
  }

  @override
  String get tile_weather_no_data => 'Bez údajov o počasí';

  @override
  String tile_weather_range(String high, String low) {
    return 'Max. $high · min. $low';
  }

  @override
  String get tile_forecast_open => 'Predpoveď. Otvoriť predpoveď';

  @override
  String get settings_close => 'Zavrieť nastavenia';

  @override
  String get settings_display_settings_theme_light => 'Svetlý';

  @override
  String get settings_display_settings_theme_dark => 'Tmavý';

  @override
  String settings_duration_seconds(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sekúnd',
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
      other: '$count minút',
      few: '$count minúty',
      one: '1 minúta',
    );
    return '$_temp0';
  }

  @override
  String get settings_voice_activation_no_microphone =>
      'Tento panel nemá mikrofón';

  @override
  String get settings_voice_activation_microphone_off =>
      'Mikrofón je vypnutý. Zapnite ho v nastavení Zvuk';

  @override
  String get settings_voice_activation_status_unavailable => 'Nedostupné';

  @override
  String get settings_voice_activation_status_paused => 'Pozastavené';

  @override
  String get settings_weather_settings_no_locations_title =>
      'Žiadne miesta pre počasie';

  @override
  String get settings_weather_settings_no_locations_message =>
      'Pridajte miesto v administrácii a vyberte ho tu.';

  @override
  String get settings_weather_settings_error_title =>
      'Miesta pre počasie sa nenačítali';

  @override
  String get settings_weather_settings_error_message =>
      'Zoznam sa nepodarilo načítať. Skúste to znova.';

  @override
  String get settings_about_version => 'Verzia';

  @override
  String settings_about_memory_value(String used, String total) {
    return '$used z $total MB';
  }

  @override
  String get settings_about_error_title => 'Údaje o paneli sa nenačítali';

  @override
  String get settings_about_error_message =>
      'Nepodarilo sa ich načítať. Panel sám funguje ďalej.';

  @override
  String get settings_maintenance_restart_button => 'Reštartovať';

  @override
  String get settings_maintenance_factory_reset_button => 'Obnoviť';

  @override
  String get settings_maintenance_factory_reset_confirm => 'Obnoviť panel';

  @override
  String get weather_detail_title => 'Počasie';

  @override
  String get weather_detail_not_configured_message =>
      'Pridajte miesto pre počasie v administrácii.';

  @override
  String get weather_detail_error_title => 'Počasie sa nenačítalo';

  @override
  String get weather_detail_error_message =>
      'Nepodarilo sa ho načítať. Skúste to znova.';

  @override
  String get weather_detail_no_data_message =>
      'Zobrazí sa tu, keď ho brána pošle.';

  @override
  String get weather_detail_feels_like => 'Pocitovo';

  @override
  String get weather_detail_wind => 'Vietor';

  @override
  String get weather_detail_humidity => 'Vlhkosť';

  @override
  String weather_detail_sunrise_at(String time) {
    return 'Východ $time';
  }

  @override
  String weather_detail_sunset_at(String time) {
    return 'Západ $time';
  }

  @override
  String get startup_loading_title => 'Spúšťanie';

  @override
  String get discovery_select_found => 'Tieto brány sa našli vo vašej sieti.';

  @override
  String get discovery_list_label => 'Brány';

  @override
  String get room_selection_hint =>
      'Zóny a panely pre celú domácnosť sa priraďujú v administrácii.';

  @override
  String get room_selection_list_label => 'Miestnosti';

  @override
  String get room_selection_check_again => 'Skontrolovať znova';

  @override
  String get room_selection_check_failed =>
      'Miestnosti sa nenačítali. Skúste to znova.';

  @override
  String get signage_default_title => 'Informačná tabuľa';

  @override
  String get signage_announcements => 'Oznamy';

  @override
  String get signage_announcements_empty => 'Žiadne aktuálne oznamy';

  @override
  String get signage_announcements_empty_hint => 'Nové oznamy sa zobrazia tu.';

  @override
  String get signage_announcements_not_set_up => 'Oznamy nie sú nastavené';
}
