// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Polish (`pl`).
class AppLocalizationsPl extends AppLocalizations {
  AppLocalizationsPl([String locale = 'pl']) : super(locale);

  @override
  String get value_not_available => 'N/D';

  @override
  String get value_not_set => 'Nie ustawiono';

  @override
  String get value_loading => 'Ładowanie';

  @override
  String get information => 'Informacja';

  @override
  String get warning => 'Ostrzeżenie';

  @override
  String get error => 'Błąd';

  @override
  String get action_failed => 'Nie udało się przetworzyć akcji';

  @override
  String get action_retry => 'Ponów';

  @override
  String domain_data_load_failed(String domain) {
    return 'Nie udało się załadować $domain';
  }

  @override
  String get domain_data_load_failed_description =>
      'Nie udało się pobrać danych. Sprawdź połączenie i spróbuj ponownie.';

  @override
  String get domain_not_configured_subtitle => 'Nie skonfigurowano';

  @override
  String get services_not_available => 'Usługi niedostępne';

  @override
  String get button_ok => 'OK';

  @override
  String get button_cancel => 'Anuluj';

  @override
  String get button_close => 'Zamknij';

  @override
  String get button_confirm => 'Potwierdź';

  @override
  String get button_done => 'Gotowe';

  @override
  String get unit_system_default => 'Domyślne systemowe';

  @override
  String get unit_celsius => 'Celsjusz (°C)';

  @override
  String get unit_fahrenheit => 'Fahrenheita (°F)';

  @override
  String get unit_wind_speed_ms => 'Metry na sekundę (m/s)';

  @override
  String get unit_wind_speed_kmh => 'Kilometry na godzinę (km/h)';

  @override
  String get unit_wind_speed_mph => 'Mile na godzinę (mph)';

  @override
  String get unit_wind_speed_knots => 'Węzły (kn)';

  @override
  String get unit_pressure_hpa => 'Hektopaskal (hPa)';

  @override
  String get unit_pressure_mbar => 'Milibar (mbar)';

  @override
  String get unit_pressure_inhg => 'Cale słupa rtęci (inHg)';

  @override
  String get unit_pressure_mmhg => 'Milimetry słupa rtęci (mmHg)';

  @override
  String get unit_precipitation_mm => 'Milimetry (mm)';

  @override
  String get unit_precipitation_inches => 'Cale (in)';

  @override
  String get unit_distance_km => 'Kilometry (km)';

  @override
  String get unit_distance_miles => 'Mile (mi)';

  @override
  String get unit_distance_meters => 'Metry (m)';

  @override
  String get unit_distance_feet => 'Stopy (ft)';

  @override
  String get time_format_12h => '12-godzinny';

  @override
  String get time_format_24h => '24-godzinny';

  @override
  String get day_monday => 'Poniedziałek';

  @override
  String get day_tuesday => 'Wtorek';

  @override
  String get day_wednesday => 'Środa';

  @override
  String get day_thursday => 'Czwartek';

  @override
  String get day_friday => 'Piątek';

  @override
  String get day_saturday => 'Sobota';

  @override
  String get day_sunday => 'Niedziela';

  @override
  String get day_monday_short => 'Pn';

  @override
  String get day_tuesday_short => 'Wt';

  @override
  String get day_wednesday_short => 'Śr';

  @override
  String get day_thursday_short => 'Cz';

  @override
  String get day_friday_short => 'Pt';

  @override
  String get day_saturday_short => 'So';

  @override
  String get day_sunday_short => 'Nd';

  @override
  String get message_error_device_not_found_title =>
      'Nie znaleziono urządzenia!';

  @override
  String get message_error_device_not_found_description =>
      'Żądane urządzenie nie zostało znalezione w aplikacji.';

  @override
  String get device_status_offline => 'Rozłączony';

  @override
  String get device_offline_message => 'Urządzenie jest offline';

  @override
  String get device_offline_title => 'Urządzenie offline';

  @override
  String get device_offline_description =>
      'Nie można komunikować się z tym urządzeniem. Sprawdź, czy urządzenie jest włączone i połączone z siecią.';

  @override
  String get device_offline_retry => 'Ponów połączenie';

  @override
  String device_offline_last_seen(String time) {
    return 'Ostatnio widziano $time';
  }

  @override
  String device_offline_line(String time) {
    return 'Rozłączony · ostatnio widziano $time';
  }

  @override
  String get device_offline_paused =>
      'Sterowanie jest wstrzymane do powrotu urządzenia';

  @override
  String get device_offline_paused_short => 'Sterowanie wstrzymane';

  @override
  String get device_channels => 'Kanały';

  @override
  String get device_detail_no_controls => 'To urządzenie nie ma sterowania';

  @override
  String get lighting_group_command => 'Polecenie grupy';

  @override
  String get media_status_paused => 'Wstrzymano';

  @override
  String get media_status_stopped => 'Zatrzymano';

  @override
  String get media_muted => 'Wyciszono';

  @override
  String get media_brightness => 'Jasność';

  @override
  String get control_decrease => 'Zmniejsz';

  @override
  String get control_increase => 'Zwiększ';

  @override
  String mode_chip_label(String title, String mode) {
    return '$title: $mode';
  }

  @override
  String get mode_title_lights => 'Tryb świateł';

  @override
  String get mode_title_climate => 'Tryb klimatu';

  @override
  String get mode_title_shading => 'Tryb zacienienia';

  @override
  String get mode_title_energy => 'Zakres energii';

  @override
  String dial_now(String value) {
    return 'Teraz $value';
  }

  @override
  String get dial_heat_setpoint => 'Temperatura grzania';

  @override
  String get dial_cool_setpoint => 'Temperatura chłodzenia';

  @override
  String get dial_target_temperature => 'Temperatura docelowa';

  @override
  String get dial_target_value => 'Wartość docelowa';

  @override
  String get control_state_pending => 'Wysyłanie';

  @override
  String get control_state_unconfirmed => 'Niepotwierdzone';

  @override
  String devices_offline_skipped(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Pominięto $count urządzeń offline',
      many: 'Pominięto $count urządzeń offline',
      few: 'Pominięto $count urządzenia offline',
      one: 'Pominięto 1 urządzenie offline',
    );
    return '$_temp0';
  }

  @override
  String get all_devices_offline => 'Wszystkie urządzenia są offline';

  @override
  String get time_ago_just_now => 'właśnie teraz';

  @override
  String time_ago_minutes(int count) {
    return '$count min temu';
  }

  @override
  String time_ago_hours(int count) {
    return '$count godz. temu';
  }

  @override
  String time_ago_days(int count) {
    return '$count dn. temu';
  }

  @override
  String time_ago_medium_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minut temu',
      many: '$count minut temu',
      few: '$count minuty temu',
      one: '1 minutę temu',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count godzin temu',
      many: '$count godzin temu',
      few: '$count godziny temu',
      one: '1 godzinę temu',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dni temu',
      many: '$count dni temu',
      few: '$count dni temu',
      one: '1 dzień temu',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minut temu',
      many: '$count minut temu',
      few: '$count minuty temu',
      one: '1 minutę temu',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_hours_minutes(int hours, int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours godzin',
      many: '$hours godzin',
      few: '$hours godziny',
      one: '1 godzinę',
    );
    String _temp1 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: '$minutes minut',
      many: '$minutes minut',
      few: '$minutes minuty',
      one: '1 minutę',
    );
    return '$_temp0 $_temp1 temu';
  }

  @override
  String time_ago_full_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count godzin temu',
      many: '$count godzin temu',
      few: '$count godziny temu',
      one: '1 godzinę temu',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_days_hours(int days, int hours) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days dni',
      many: '$days dni',
      few: '$days dni',
      one: '1 dzień',
    );
    String _temp1 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours godzin',
      many: '$hours godzin',
      few: '$hours godziny',
      one: '1 godzinę',
    );
    return '$_temp0 $_temp1 temu';
  }

  @override
  String time_ago_full_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dni temu',
      many: '$count dni temu',
      few: '$count dni temu',
      one: '1 dzień temu',
    );
    return '$_temp0';
  }

  @override
  String get device_config_issue => 'Problem z konfiguracją';

  @override
  String get device_details => 'Szczegóły urządzenia';

  @override
  String get electrical_energy_consumption_title => 'Zużycie energii';

  @override
  String get electrical_energy_consumption_description =>
      'Całkowite zużycie energii w czasie.';

  @override
  String get electrical_energy_average_power_title => 'Średnia moc';

  @override
  String get electrical_energy_average_power_description =>
      'Średni pobór mocy w ostatnim okresie raportowania.';

  @override
  String get electrical_generation_production_title => 'Produkcja energii';

  @override
  String get electrical_generation_production_description =>
      'Całkowita energia wyprodukowana przez źródło.';

  @override
  String get electrical_generation_power_title => 'Moc produkcji';

  @override
  String get electrical_generation_power_description =>
      'Bieżąca moc wyjściowa ze źródła produkcji.';

  @override
  String get electrical_power_current_title => 'Natężenie';

  @override
  String get electrical_power_current_description => 'Ile prądu płynie.';

  @override
  String get electrical_power_voltage_title => 'Napięcie';

  @override
  String get electrical_power_voltage_description =>
      'Siła prądu elektrycznego.';

  @override
  String get electrical_power_power_title => 'Moc';

  @override
  String get electrical_power_power_description =>
      'Ile energii jest aktualnie zużywane.';

  @override
  String get electrical_power_frequency_title => 'Częstotliwość';

  @override
  String get electrical_power_frequency_description =>
      'Jak stabilny jest prąd.';

  @override
  String get electrical_power_over_current_title => 'Przeciążenie prądowe';

  @override
  String get electrical_power_over_current_description =>
      'Ostrzeżenie: Zbyt duży przepływ prądu.';

  @override
  String get electrical_power_over_voltage_title => 'Przepięcie';

  @override
  String get electrical_power_over_voltage_description =>
      'Ostrzeżenie: Napięcie jest zbyt wysokie.';

  @override
  String get electrical_power_over_power_title => 'Przeciążenie mocy';

  @override
  String get electrical_power_over_power_description =>
      'Ostrzeżenie: Zużycie mocy jest zbyt wysokie.';

  @override
  String get light_state_on => 'Wł.';

  @override
  String get light_state_on_description => 'Światło jest włączone';

  @override
  String get light_state_off => 'Wył.';

  @override
  String get light_state_failed => 'Błąd';

  @override
  String get light_state_off_description => 'Światło jest wyłączone';

  @override
  String get light_state_brightness_description => 'Bieżąca jasność.';

  @override
  String get light_state_mixed_description => 'Urządzenia mają różne wartości.';

  @override
  String get light_state_syncing_description => 'Synchronizacja urządzeń...';

  @override
  String get light_state_not_synced_description =>
      'Urządzenia nie są zsynchronizowane';

  @override
  String get light_role_main => 'Główne';

  @override
  String get light_role_task => 'Robocze';

  @override
  String get light_role_ambient => 'Nastrojowe';

  @override
  String get light_role_accent => 'Akcentowe';

  @override
  String get light_role_night => 'Nocne';

  @override
  String get light_role_other => 'Inne';

  @override
  String get light_role_hidden => 'Ukryte';

  @override
  String get light_role_on_description => 'Światła są włączone';

  @override
  String get light_role_off_description => 'Światła są wyłączone';

  @override
  String get light_role_not_synced_description =>
      'Synchronizacja nie powiodła się';

  @override
  String get light_role_syncing_description => 'Trwa synchronizacja';

  @override
  String get light_role_mixed_description => 'Światła mają różne wartości';

  @override
  String get light_state_out_of_sync => 'Niezsynchronizowane';

  @override
  String get light_mode_off => 'Wył';

  @override
  String get light_mode_on => 'Wł';

  @override
  String get light_mode_brightness => 'Jasność';

  @override
  String get light_mode_color => 'Kolor';

  @override
  String get light_mode_temperature => 'Temperatura';

  @override
  String get light_mode_saturation => 'Nasycenie';

  @override
  String get light_mode_white => 'Biały';

  @override
  String get light_mode_swatches => 'Palety';

  @override
  String get lights_more_scenes => 'Więcej scen';

  @override
  String get thermostat_state_title => 'Stan termostatu';

  @override
  String get thermostat_state_configured_temperature_description =>
      'Ustawiona temperatura.';

  @override
  String get thermostat_state_current_temperature_description =>
      'Aktualna temperatura pomieszczenia.';

  @override
  String get thermostat_state_current_humidity_description =>
      'Aktualna wilgotność pomieszczenia.';

  @override
  String get thermostat_child_lock_title => 'Blokada rodzicielska';

  @override
  String get thermostat_openings_state_title => 'Okno jest otwarte.';

  @override
  String get thermostat_openings_state_description =>
      'Termostat jest wyłączony.';

  @override
  String get contact_sensor_window => 'Okno';

  @override
  String get contact_sensor_open => 'Otwarte';

  @override
  String get contact_sensor_closed => 'Zamknięte';

  @override
  String get leak_sensor_detected => 'Wykryto';

  @override
  String get leak_sensor_dry => 'Sucho';

  @override
  String get thermostat_lock_locked => 'Zablokowane';

  @override
  String get thermostat_lock_unlocked => 'Odblokowane';

  @override
  String get thermostat_mode_label => 'Tryb';

  @override
  String get thermostat_mode_off => 'Wył';

  @override
  String get thermostat_mode_heat => 'Grzanie';

  @override
  String get thermostat_mode_cool => 'Chłodzenie';

  @override
  String get thermostat_mode_auto => 'Automatyczny';

  @override
  String get thermostat_mode_manual => 'Ręczny';

  @override
  String get thermostat_min => 'min';

  @override
  String get thermostat_max => 'maks';

  @override
  String get thermostat_target_label => 'Docelowa';

  @override
  String get thermostat_state_off => 'Wył';

  @override
  String get thermostat_state_heating => 'Grzanie';

  @override
  String thermostat_state_heating_to(String temperature) {
    return 'Grzanie do $temperature';
  }

  @override
  String get thermostat_state_cooling => 'Chłodzenie';

  @override
  String thermostat_state_cooling_to(String temperature) {
    return 'Chłodzenie do $temperature';
  }

  @override
  String get thermostat_state_idling => 'Bezczynny';

  @override
  String thermostat_state_idle_at(String temperature) {
    return 'Bezczynny przy $temperature';
  }

  @override
  String get thermostat_with_invalid_configuration =>
      'To urządzenie termostatu jest nieprawidłowo skonfigurowane.';

  @override
  String get on_state_on => 'Wł';

  @override
  String get on_state_off => 'Wył';

  @override
  String get power_hint_tap_to_turn_on => 'Dotknij, aby włączyć';

  @override
  String get power_hint_tap_to_turn_off => 'Dotknij, aby wyłączyć';

  @override
  String get settings_general_settings_title => 'Ustawienia';

  @override
  String get settings_general_settings_button_display_settings => 'Wyświetlacz';

  @override
  String get settings_general_settings_button_language_settings => 'Język';

  @override
  String get settings_general_settings_button_audio_settings => 'Dźwięk';

  @override
  String get settings_general_settings_button_weather_settings => 'Pogoda';

  @override
  String get settings_general_settings_button_about => 'O aplikacji';

  @override
  String get settings_general_settings_button_maintenance => 'Konserwacja';

  @override
  String get settings_general_settings_button_voice_activation =>
      'Aktywacja głosowa';

  @override
  String get settings_voice_activation_settings_title => 'Aktywacja głosowa';

  @override
  String get settings_voice_activation_enable_label => 'Hasło głosowe';

  @override
  String get settings_voice_activation_enable_description =>
      'Wysyła mowę po tym haśle';

  @override
  String get settings_voice_activation_manual => 'Użyj mikrofonu w Buddy';

  @override
  String get settings_voice_activation_model_failed =>
      'Błąd modelu. Użyj mikrofonu w Buddy';

  @override
  String get settings_voice_activation_input_failed =>
      'Sprawdź dostęp do mikrofonu';

  @override
  String get settings_voice_activation_status_label => 'Stan';

  @override
  String get settings_voice_activation_status_stopped => 'Zatrzymano';

  @override
  String get settings_voice_activation_status_listening => 'Nasłuchuje';

  @override
  String get settings_voice_activation_status_recording => 'Nagrywa';

  @override
  String get settings_voice_activation_status_processing => 'Przetwarza';

  @override
  String get settings_weather_settings_title => 'Pogoda';

  @override
  String get settings_maintenance_title => 'Konserwacja';

  @override
  String get settings_maintenance_restart_title => 'Uruchom ponownie panel';

  @override
  String get settings_maintenance_restart_description =>
      'Bramka na nim też uruchomi się ponownie';

  @override
  String get settings_maintenance_restart_confirm_title =>
      'Uruchomić ponownie ten panel?';

  @override
  String get settings_maintenance_restart_confirm_description =>
      'Bramka na nim też uruchomi się ponownie, więc przez około minutę domem nie da się sterować.';

  @override
  String get settings_maintenance_power_off_title => 'Wyłącz';

  @override
  String get settings_maintenance_power_off_description =>
      'Bramka też się zatrzyma. Uruchomi się dopiero po odłączeniu i ponownym podłączeniu zasilania';

  @override
  String get settings_maintenance_power_off_confirm_title =>
      'Wyłączyć ten panel?';

  @override
  String get settings_maintenance_power_off_confirm_description =>
      'Bramka na nim też się zatrzyma, więc domem nie da się sterować, dopóki nie zostanie włączony. Uruchomi się dopiero po odłączeniu i ponownym podłączeniu zasilania.';

  @override
  String get settings_maintenance_factory_reset_title => 'Ustawienia fabryczne';

  @override
  String get settings_maintenance_factory_reset_description =>
      'Czyści panel i jego bramkę';

  @override
  String get settings_maintenance_factory_reset_confirm_title =>
      'Zresetować ten panel?';

  @override
  String get settings_maintenance_factory_reset_confirm_description =>
      'Usuwa wszystkie dane z tego panelu i jego bramki. Tego nie można cofnąć.';

  @override
  String get android_home_title => 'Ekran główny';

  @override
  String get android_home_choose => 'Wybierz';

  @override
  String get android_home_offer =>
      'Dodać Smart Panel do listy aplikacji ekranu głównego? Wybierz go w Androidzie. Aby wrócić, wybierz tu poprzednią aplikację.';

  @override
  String get android_home_locked => 'Ekran główny Androida po odblokowaniu';

  @override
  String get android_home_unavailable =>
      'Ustawienia ekranu głównego niedostępne';

  @override
  String get startup_retry_message =>
      'Panel nadal próbuje się połączyć. Sprawdź sieć i bramę.';

  @override
  String get startup_gateway_changed =>
      'Brakuje zapisanego adresu bramy lub adres się zmienił. Sparuj panel ponownie.';

  @override
  String get startup_forget_failed =>
      'Nie udało się usunąć parowania. Ponów konfigurację.';

  @override
  String get startup_registration_closed =>
      'Włącz „Zezwól na dołączanie” w aplikacji administracyjnej i spróbuj ponownie.';

  @override
  String get startup_registration_conflict =>
      'Ten panel jest już zarejestrowany. Poproś administratora o sprawdzenie rejestracji.';

  @override
  String get startup_forget_gateway =>
      'Zapomnieć bramę i ponownie sparować panel? Spowoduje to też przywrócenie domyślnego języka, motywu, koloru akcentu i ustawień wyłączania ekranu.';

  @override
  String get settings_maintenance_system_heading => 'System';

  @override
  String get settings_maintenance_danger_heading => 'Niebezpieczne';

  @override
  String get settings_maintenance_restart_display_description =>
      'Uruchomi się ponownie tylko ten wyświetlacz';

  @override
  String get settings_maintenance_restart_display_confirm_title =>
      'Uruchomić ponownie ten panel?';

  @override
  String get settings_maintenance_restart_display_confirm_description =>
      'Uruchomi się ponownie tylko ten wyświetlacz. Trwa to około minuty.';

  @override
  String get settings_maintenance_power_off_display_description =>
      'Uruchomi się dopiero po odłączeniu i ponownym podłączeniu zasilania';

  @override
  String get settings_maintenance_power_off_display_confirm_title =>
      'Wyłączyć ten panel?';

  @override
  String get settings_maintenance_power_off_display_confirm_description =>
      'Uruchomi się dopiero po odłączeniu i ponownym podłączeniu zasilania. Reszta domu działa dalej.';

  @override
  String get settings_maintenance_factory_reset_display_description =>
      'Opuszcza bramkę i zapomina pomieszczenie';

  @override
  String get settings_maintenance_factory_reset_display_confirm_title =>
      'Zresetować ten panel?';

  @override
  String get settings_maintenance_factory_reset_display_confirm_description =>
      'Opuści bramkę, zapomni swoje pomieszczenie i usunie wszystkie dane z tego panelu. Urządzenia pozostaną bez zmian. Tego nie można cofnąć.';

  @override
  String get settings_language_settings_title => 'Język';

  @override
  String get settings_language_settings_language_title => 'Język';

  @override
  String get settings_language_settings_timezone_title => 'Strefa czasowa';

  @override
  String get settings_language_settings_time_format_title => 'Format czasu';

  @override
  String get settings_language_settings_number_format_title => 'Format liczb';

  @override
  String get number_format_comma_dot => '1,234.56';

  @override
  String get number_format_dot_comma => '1.234,56';

  @override
  String get number_format_space_comma => '1 234,56';

  @override
  String get number_format_none => '1234,56';

  @override
  String get settings_display_settings_title => 'Wyświetlacz';

  @override
  String get settings_display_settings_theme_mode_title => 'Motyw';

  @override
  String get settings_display_settings_accent_title => 'Kolor akcentu';

  @override
  String get settings_display_settings_accent_preview => 'Podgląd';

  @override
  String get settings_display_settings_accent_preview_button => 'Potwierdź';

  @override
  String get settings_display_settings_accent_preview_chip => 'Wybrane';

  @override
  String get accent_blue => 'Niebieski';

  @override
  String get accent_teal => 'Morski';

  @override
  String get accent_sage => 'Szałwiowy';

  @override
  String get accent_terracotta => 'Terakota';

  @override
  String get accent_rose => 'Różany';

  @override
  String get accent_violet => 'Fioletowy';

  @override
  String get accent_sand => 'Piaskowy';

  @override
  String get accent_graphite => 'Grafitowy';

  @override
  String get settings_display_settings_brightness_title => 'Jasność';

  @override
  String get settings_display_settings_screen_lock_title =>
      'Opóźnienie blokady ekranu';

  @override
  String get settings_display_settings_screen_saver_title => 'Wygaszacz ekranu';

  @override
  String get settings_display_settings_screen_saver_description =>
      'Zegar klapkowy po czasie blokady';

  @override
  String get settings_display_settings_doorbell_overlay_title =>
      'Pokazuj dzwonek do drzwi';

  @override
  String get settings_display_settings_doorbell_overlay_description =>
      'Wybudź wyświetlacz i pokaż kamerę dzwonka, gdy ktoś zadzwoni.';

  @override
  String get settings_display_settings_screen_power_off_title =>
      'Wyłączanie ekranu';

  @override
  String get settings_display_settings_screen_power_off_description =>
      'Wyłącz wyświetlacz po zablokowaniu ekranu.';

  @override
  String get settings_display_settings_unit_overrides_section => 'Jednostki';

  @override
  String get settings_display_settings_temperature_unit_title => 'Temperatura';

  @override
  String get settings_display_settings_wind_speed_unit_title => 'Wiatr';

  @override
  String get settings_display_settings_pressure_unit_title => 'Ciśnienie';

  @override
  String get settings_display_settings_precipitation_unit_title => 'Opady';

  @override
  String get settings_display_settings_distance_unit_title => 'Odległość';

  @override
  String get settings_audio_settings_title => 'Dźwięk';

  @override
  String get settings_audio_settings_speaker_title => 'Głośnik';

  @override
  String get settings_audio_settings_speaker_volume_title => 'Głośność';

  @override
  String get settings_audio_settings_microphone_title => 'Mikrofon';

  @override
  String get settings_audio_settings_microphone_volume_title =>
      'Poziom wejścia';

  @override
  String get settings_audio_settings_no_support =>
      'Ten wyświetlacz nie obsługuje wejścia ani wyjścia dźwięku.';

  @override
  String get settings_about_title => 'O aplikacji';

  @override
  String get settings_about_developed_by_heading => 'Twórca';

  @override
  String get settings_about_license_heading => 'Licencja';

  @override
  String get settings_about_show_license_button => 'Pokaż';

  @override
  String get settings_about_ip_address_title => 'Adres IP';

  @override
  String get settings_about_mac_address_title => 'Adres MAC';

  @override
  String get settings_about_cpu_usage_title => 'CPU';

  @override
  String get settings_about_memory_usage_title => 'Pamięć';

  @override
  String get weather_forecast_title => 'Prognoza pogody';

  @override
  String get weather_forecast_feels_like => 'Odczuwalna:';

  @override
  String get weather_forecast_humidity => 'Wilgotność:';

  @override
  String get weather_detail_rain => 'Deszcz';

  @override
  String get weather_detail_snow => 'Śnieg';

  @override
  String get weather_detail_sunrise => 'Wschód słońca';

  @override
  String get weather_detail_sunset => 'Zachód słońca';

  @override
  String get weather_detail_forecast => 'Prognoza';

  @override
  String get weather_detail_not_configured => 'Pogoda nie jest skonfigurowana';

  @override
  String get weather_detail_today => 'Dziś';

  @override
  String get weather_detail_hourly_forecast => 'Prognoza godzinowa';

  @override
  String get weather_condition_thunderstorm_with_light_rain =>
      'Burza z lekkim deszczem';

  @override
  String get weather_condition_thunderstorm_with_rain => 'Burza z deszczem';

  @override
  String get weather_condition_thunderstorm_with_heavy_rain =>
      'Burza z ulewnym deszczem';

  @override
  String get weather_condition_light_thunderstorm => 'Lekka burza';

  @override
  String get weather_condition_thunderstorm => 'Burza';

  @override
  String get weather_condition_heavy_thunderstorm => 'Silna burza';

  @override
  String get weather_condition_ragged_thunderstorm => 'Nieregularna burza';

  @override
  String get weather_condition_thunderstorm_with_light_drizzle =>
      'Burza z lekką mżawką';

  @override
  String get weather_condition_thunderstorm_with_drizzle => 'Burza z mżawką';

  @override
  String get weather_condition_thunderstorm_with_heavy_drizzle =>
      'Burza z gęstą mżawką';

  @override
  String get weather_condition_light_intensity_drizzle => 'Lekka mżawka';

  @override
  String get weather_condition_drizzle => 'Mżawka';

  @override
  String get weather_condition_heavy_intensity_drizzle => 'Gęsta mżawka';

  @override
  String get weather_condition_light_intensity_drizzle_rain =>
      'Lekka mżawka przechodząca w deszcz';

  @override
  String get weather_condition_drizzle_rain => 'Mżawka z deszczem';

  @override
  String get weather_condition_heavy_intensity_drizzle_rain =>
      'Gęsta mżawka przechodząca w deszcz';

  @override
  String get weather_condition_shower_rain_and_drizzle =>
      'Przelotny deszcz z mżawką';

  @override
  String get weather_condition_heavy_shower_rain_and_drizzle =>
      'Silne opady przelotne z mżawką';

  @override
  String get weather_condition_shower_drizzle => 'Przelotna mżawka';

  @override
  String get weather_condition_light_rain => 'Lekki deszcz';

  @override
  String get weather_condition_moderate_rain => 'Umiarkowany deszcz';

  @override
  String get weather_condition_heavy_intensity_rain => 'Silny deszcz';

  @override
  String get weather_condition_very_heavy_rain => 'Bardzo silny deszcz';

  @override
  String get weather_condition_extreme_rain => 'Ekstremalny deszcz';

  @override
  String get weather_condition_freezing_rain => 'Marznący deszcz';

  @override
  String get weather_condition_light_intensity_shower_rain =>
      'Lekki deszcz przelotny';

  @override
  String get weather_condition_shower_rain => 'Deszcz przelotny';

  @override
  String get weather_condition_heavy_intensity_shower_rain =>
      'Silny deszcz przelotny';

  @override
  String get weather_condition_ragged_shower_rain =>
      'Nieregularny deszcz przelotny';

  @override
  String get weather_condition_light_snow => 'Lekki śnieg';

  @override
  String get weather_condition_snow => 'Śnieg';

  @override
  String get weather_condition_heavy_snow => 'Obfity śnieg';

  @override
  String get weather_condition_sleet => 'Deszcz ze śniegiem';

  @override
  String get weather_condition_light_shower_sleet =>
      'Lekki przelotny deszcz ze śniegiem';

  @override
  String get weather_condition_shower_sleet => 'Przelotny deszcz ze śniegiem';

  @override
  String get weather_condition_light_rain_and_snow =>
      'Lekki deszcz ze śniegiem';

  @override
  String get weather_condition_rain_and_snow => 'Deszcz ze śniegiem';

  @override
  String get weather_condition_light_shower_snow =>
      'Lekkie przelotne opady śniegu';

  @override
  String get weather_condition_shower_snow => 'Przelotne opady śniegu';

  @override
  String get weather_condition_heavy_shower_snow =>
      'Silne przelotne opady śniegu';

  @override
  String get weather_condition_mist => 'Mgła';

  @override
  String get weather_condition_smoke => 'Dym';

  @override
  String get weather_condition_haze => 'Zamglenie';

  @override
  String get weather_condition_fog => 'Gęsta mgła';

  @override
  String get weather_condition_sand => 'Piasek';

  @override
  String get weather_condition_dust => 'Kurz';

  @override
  String get weather_condition_volcanic_ash => 'Popiół wulkaniczny';

  @override
  String get weather_condition_squalls => 'Szkwały';

  @override
  String get weather_condition_tornado => 'Tornado';

  @override
  String get weather_condition_clear_sky => 'Bezchmurne niebo';

  @override
  String get weather_condition_few_clouds => 'Lekkie zachmurzenie';

  @override
  String get weather_condition_scattered_clouds => 'Rozproszone chmury';

  @override
  String get weather_condition_broken_clouds => 'Częściowe zachmurzenie';

  @override
  String get weather_condition_overcast_clouds => 'Pochmurno';

  @override
  String get weather_condition_unknown => 'Nieznane';

  @override
  String get discovery_searching_title => 'Szukanie bramki';

  @override
  String discovery_found_count(int count) {
    return 'Znaleziono dotąd: $count';
  }

  @override
  String get discovery_select_title => 'Wybierz bramkę';

  @override
  String get discovery_not_found_title => 'Nie znaleziono bramki';

  @override
  String get discovery_not_found_description =>
      'Sprawdź, czy bramka jest włączona i w tej samej sieci co ten panel.';

  @override
  String get discovery_error_title => 'Wyszukiwanie nie zostało ukończone';

  @override
  String get discovery_error_description =>
      'Sprawdź połączenie sieciowe panelu i spróbuj ponownie.';

  @override
  String get discovery_connecting_title => 'Łączenie';

  @override
  String get discovery_manual_entry_title => 'Wpisz adres bramki';

  @override
  String get discovery_manual_entry_hint => '192.168.1.100:3000';

  @override
  String get discovery_manual_entry_label => 'Adres bramki';

  @override
  String get discovery_manual_entry_help =>
      'Na przykład 192.168.1.100:3000 lub gateway.local.';

  @override
  String get discovery_validation_empty => 'Proszę wprowadzić adres bramki';

  @override
  String get discovery_validation_invalid =>
      'Nieprawidłowy adres. Wprowadź prawidłowy adres IP lub nazwę hosta.';

  @override
  String get discovery_button_back => 'Wstecz';

  @override
  String get discovery_button_connect => 'Połącz';

  @override
  String get discovery_button_rescan => 'Szukaj ponownie';

  @override
  String get discovery_button_try_again => 'Spróbuj ponownie';

  @override
  String get discovery_button_manual => 'Wpisz adres';

  @override
  String get discovery_button_cancel => 'Anuluj';

  @override
  String get room_selection_title => 'W którym pokoju jest ten panel?';

  @override
  String get room_selection_button_confirm => 'Potwierdź';

  @override
  String get room_selection_saving => 'Zapisywanie';

  @override
  String get room_selection_error =>
      'Pokój nie został zapisany. Spróbuj ponownie.';

  @override
  String get room_selection_empty_title => 'Brak pokojów';

  @override
  String get room_selection_empty_description =>
      'Utwórz pokój w aplikacji administracyjnej, a potem sprawdź ponownie.';

  @override
  String get action_success => 'Akcja zakończona pomyślnie';

  @override
  String get space_lighting_controls_title => 'Sterowanie oświetleniem';

  @override
  String get space_lighting_mode_off => 'Wył';

  @override
  String get space_lighting_mode_work => 'Praca';

  @override
  String get space_lighting_mode_relax => 'Relaks';

  @override
  String get space_lighting_mode_night => 'Noc';

  @override
  String get space_devices_title => 'Urządzenia';

  @override
  String get space_devices_placeholder =>
      'Urządzenia w tym pomieszczeniu pojawią się tutaj';

  @override
  String get space_climate_controls_title => 'Klimatyzacja';

  @override
  String get space_climate_current_label => 'Aktualna';

  @override
  String get space_climate_target_label => 'Docelowa';

  @override
  String get climate_role_auxiliary => 'Pomocnicze';

  @override
  String get climate_tap_for_details => 'Dotknij, aby zobaczyć szczegóły';

  @override
  String get climate_role_ventilation => 'Wentylacja';

  @override
  String get climate_role_humidity => 'Sterowanie wilgotnością';

  @override
  String get climate_role_other => 'Inne urządzenia';

  @override
  String get space_suggestion_applied => 'Sugestia zastosowana';

  @override
  String get space_suggestion_dismissed => 'Sugestia odrzucona';

  @override
  String get space_undo_success => 'Akcja cofnięta';

  @override
  String get space_undo_button => 'Cofnij';

  @override
  String get space_empty_state_title => 'Wyświetlacz jest gotowy';

  @override
  String space_empty_state_description(String spaceName) {
    return 'Aby dodać urządzenia i elementy sterujące, skonfiguruj \"$spaceName\" w administracji.';
  }

  @override
  String get space_sensors_only_title => 'Tylko czujniki';

  @override
  String get space_sensors_only_description =>
      'To pomieszczenie ma tylko czujniki — brak urządzeń do sterowania';

  @override
  String get house_overview_no_spaces_title =>
      'Brak skonfigurowanych pomieszczeń';

  @override
  String get house_overview_no_spaces_description =>
      'Utwórz pomieszczenia w administracji, aby pojawiły się tutaj';

  @override
  String get house_overview_no_space_page =>
      'Dla tego pomieszczenia nie skonfigurowano strony';

  @override
  String get house_overview_tap_to_view => 'Dotknij, aby wyświetlić';

  @override
  String get house_modes_home => 'Dom';

  @override
  String get house_modes_home_description => 'Normalny tryb domowy';

  @override
  String get house_modes_away => 'Poza domem';

  @override
  String get house_modes_away_description => 'Poza domem';

  @override
  String get house_modes_night => 'Noc';

  @override
  String get house_modes_night_description => 'Ustawienia nocne';

  @override
  String get house_modes_changed_success =>
      'Tryb domu został pomyślnie zmieniony';

  @override
  String get house_modes_changed_error => 'Nie udało się zmienić trybu domu';

  @override
  String get house_modes_confirm_title => 'Potwierdź zmianę trybu';

  @override
  String get house_modes_confirm_away_description =>
      'Czy na pewno chcesz ustawić dom w tryb Poza domem? To może wpłynąć na reguły automatyzacji i ustawienia bezpieczeństwa.';

  @override
  String get space_scenes_title => 'Szybkie sceny';

  @override
  String get space_scene_triggered => 'Scena aktywowana';

  @override
  String get space_scene_partial_success => 'Scena częściowo aktywowana';

  @override
  String get space_scene_unconfirmed =>
      'Aktywacja sceny niepotwierdzona. Może nadal trwać, sprawdź przed ponowną próbą.';

  @override
  String get window_covering_status_open => 'Otwarte';

  @override
  String get window_covering_status_closed => 'Zamknięte';

  @override
  String get window_covering_status_opening => 'Otwieranie';

  @override
  String get window_covering_status_closing => 'Zamykanie';

  @override
  String get window_covering_status_stopped => 'Zatrzymane';

  @override
  String get window_covering_type_curtain => 'Zasłona';

  @override
  String get window_covering_type_blind => 'Żaluzja';

  @override
  String get window_covering_type_roller => 'Roleta';

  @override
  String get window_covering_type_outdoor_blind => 'Żaluzja zewnętrzna';

  @override
  String get window_covering_type_venetian_blind => 'Żaluzja wenecka';

  @override
  String get window_covering_type_vertical_blind => 'Żaluzja pionowa';

  @override
  String get window_covering_type_shutter => 'Okiennica';

  @override
  String get window_covering_type_awning => 'Markiza';

  @override
  String get window_covering_command_open => 'Otwórz';

  @override
  String get window_covering_command_close => 'Zamknij';

  @override
  String get window_covering_command_stop => 'Zatrzymaj';

  @override
  String get window_covering_position_label => 'Pozycja';

  @override
  String get window_covering_position_description => 'Aktualna pozycja';

  @override
  String get window_covering_tilt_label => 'Nachylenie';

  @override
  String get window_covering_tilt_description => 'Regulacja kąta lameli';

  @override
  String get window_covering_obstruction_warning => 'Wykryto przeszkodę';

  @override
  String get window_covering_fault_warning => 'Wykryto usterkę';

  @override
  String get window_covering_preset_morning => 'Rano';

  @override
  String get window_covering_preset_day => 'Dzień';

  @override
  String get window_covering_preset_evening => 'Wieczór';

  @override
  String get window_covering_preset_night => 'Noc';

  @override
  String get window_covering_preset_privacy => 'Prywatność';

  @override
  String get window_covering_preset_away => 'Poza domem';

  @override
  String get window_covering_presets_label => 'Ustawienia wstępne';

  @override
  String get window_covering_channels_label => 'Żaluzje';

  @override
  String get window_covering_info_status => 'Status';

  @override
  String get window_covering_info_obstruction => 'Przeszkoda';

  @override
  String get window_covering_obstruction_detected => 'Wykryto';

  @override
  String get window_covering_obstruction_clear => 'Brak';

  @override
  String window_covering_position_open_percent(int position) {
    return '$position% Otwarte';
  }

  @override
  String get battery_title => 'Bateria';

  @override
  String get button_retry => 'Ponów';

  @override
  String get button_sync_all => 'Synchronizuj wszystko';

  @override
  String get system_view_room => 'Pokój';

  @override
  String get system_view_master => 'Dom';

  @override
  String get deck_nav_more => 'Więcej';

  @override
  String get deck_all_pages => 'Wszystkie strony';

  @override
  String get deck_settings => 'Ustawienia';

  @override
  String get deck_open_settings => 'Otwórz ustawienia';

  @override
  String get system_view_entry => 'Wejście';

  @override
  String get domain_lights => 'Światła';

  @override
  String get domain_lights_other => 'Inne światła';

  @override
  String get domain_lights_empty_title => 'Oświetlenie nie skonfigurowane';

  @override
  String get domain_lights_empty_description =>
      'Role oświetlenia nie zostały ustawione dla tego pokoju. Skonfiguruj role w administracji.';

  @override
  String domain_lights_count_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count świateł włączonych',
      many: '$count świateł włączonych',
      few: '$count światła włączone',
      one: '1 światło włączone',
    );
    return '$_temp0';
  }

  @override
  String get domain_lights_all_off => 'wszystkie wyłączone';

  @override
  String get domain_lights_all_on => 'wszystkie włączone';

  @override
  String get domain_lights_button_all_off => 'Wyłącz wszystkie';

  @override
  String get domain_lights_button_all_on => 'Włącz wszystkie';

  @override
  String get domain_lights_syncing => 'synchronizacja';

  @override
  String get domain_lights_unsynced => 'niezsynchronizowane';

  @override
  String get domain_lights_mixed => 'różne wartości';

  @override
  String get domain_climate => 'Klimat';

  @override
  String get domain_climate_empty_title => 'Klimat nie skonfigurowany';

  @override
  String get domain_climate_empty_description =>
      'W tym pokoju nie ustawiono żadnych termostatów ani klimatyzatorów. Dodaj urządzenia klimatyczne w administracji.';

  @override
  String get domain_media => 'Multimedia';

  @override
  String media_devices_summary(Object count) {
    return '$count urządzeń';
  }

  @override
  String media_devices_summary_on(Object count, Object on) {
    return '$count urządzeń • $on włączonych';
  }

  @override
  String get media_modes_title => 'Tryby';

  @override
  String get media_action_power_on => 'Włącz';

  @override
  String get media_action_power_off => 'Wyłącz';

  @override
  String get media_action_mute => 'Wycisz';

  @override
  String get media_action_unmute => 'Wyłącz wyciszenie';

  @override
  String get media_mode_background => 'Tło';

  @override
  String get media_mode_focused => 'Skupienie';

  @override
  String get media_mode_party => 'Impreza';

  @override
  String get media_roles_title => 'Role';

  @override
  String media_role_summary(Object on, Object total) {
    return '$on z $total włączonych';
  }

  @override
  String get media_roles_unassigned => 'Nieprzypisane urządzenia';

  @override
  String get media_role_primary => 'Główne';

  @override
  String get media_role_secondary => 'Dodatkowe';

  @override
  String get media_role_background => 'Tło';

  @override
  String get media_role_gaming => 'Gry';

  @override
  String get media_role_hidden => 'Ukryte';

  @override
  String get media_capability_power => 'Zasilanie';

  @override
  String get media_capability_volume => 'Głośność';

  @override
  String get media_capability_mute => 'Wyciszenie';

  @override
  String get media_capability_none => 'Brak możliwości';

  @override
  String get media_no_endpoints_title =>
      'Brak urządzeń multimedialnych w tym pokoju';

  @override
  String get media_no_endpoints_description =>
      'Dodaj do tego pokoju telewizor lub głośnik w aplikacji administracyjnej.';

  @override
  String get media_ws_offline_title =>
      'Multimedia wymagają aktywnego połączenia';

  @override
  String get media_ws_offline_description =>
      'Panel ponownie łączy się z bramką. Odtwarzanie na urządzeniach działa dalej.';

  @override
  String get domain_sensors => 'Czujniki';

  @override
  String get domain_energy => 'Energia';

  @override
  String get energy_consumption => 'Zużycie';

  @override
  String get energy_production => 'Produkcja';

  @override
  String get energy_net => 'Netto';

  @override
  String get energy_range_today => 'Dziś';

  @override
  String get energy_range_week => 'Tydzień';

  @override
  String get energy_range_month => 'Miesiąc';

  @override
  String get energy_top_consumers => 'Najwięksi konsumenci';

  @override
  String get energy_chart_title => 'Zużycie w czasie';

  @override
  String get energy_summary_title => 'Podsumowanie';

  @override
  String get energy_unit_kwh => 'kWh';

  @override
  String get energy_empty_title => 'Brak danych o energii';

  @override
  String get energy_empty_description =>
      'W tym pomieszczeniu nie znaleziono urządzeń monitorujących energię';

  @override
  String get energy_load_failed => 'Nie udało się załadować danych o energii';

  @override
  String get energy_consumed_today => 'Całkowite zużycie energii dziś';

  @override
  String get energy_consumed_week => 'Całkowite zużycie energii w tym tygodniu';

  @override
  String get energy_consumed_month =>
      'Całkowite zużycie energii w tym miesiącu';

  @override
  String get energy_comparison_vs_yesterday => 'w porównaniu z wczoraj';

  @override
  String get energy_comparison_vs_last_week =>
      'w porównaniu z zeszłym tygodniem';

  @override
  String get energy_comparison_vs_last_month =>
      'w porównaniu z zeszłym miesiącem';

  @override
  String energy_comparison_same(String period) {
    return 'Tyle samo co $period';
  }

  @override
  String get energy_period_yesterday => 'wczoraj';

  @override
  String get energy_period_last_week => 'zeszły tydzień';

  @override
  String get energy_period_last_month => 'zeszły miesiąc';

  @override
  String energy_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń',
      many: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return '$_temp0';
  }

  @override
  String get device_category_lighting => 'Oświetlenie';

  @override
  String get device_category_climate => 'Klimat';

  @override
  String get device_category_sensors => 'Czujniki';

  @override
  String get device_category_media => 'Multimedia';

  @override
  String get master_rooms => 'Pokoje';

  @override
  String get master_scenes => 'Sceny';

  @override
  String get entry_mode_activated => 'Tryb aktywowany';

  @override
  String get entry_house_modes => 'Tryby domu';

  @override
  String get entry_mode_home => 'Dom';

  @override
  String get entry_mode_away => 'Poza domem';

  @override
  String get entry_mode_night => 'Noc';

  @override
  String get entry_mode_movie => 'Film';

  @override
  String get entry_security => 'Bezpieczeństwo';

  @override
  String get entry_no_security_devices =>
      'Brak skonfigurowanych urządzeń bezpieczeństwa';

  @override
  String get entry_locks => 'Zamki';

  @override
  String get entry_cameras => 'Kamery';

  @override
  String get air_quality_level_excellent => 'Doskonała';

  @override
  String get air_quality_level_good => 'Dobra';

  @override
  String get air_quality_level_fair => 'Akceptowalna';

  @override
  String get air_quality_level_inferior => 'Gorsza';

  @override
  String get air_quality_level_poor => 'Zła';

  @override
  String get air_quality_level_unknown => 'Nieznana';

  @override
  String get aqi_label_good => 'Dobra';

  @override
  String get aqi_label_moderate => 'Umiarkowana';

  @override
  String get aqi_label_unhealthy_sensitive => 'Niezdrowa (wrażliwi)';

  @override
  String get aqi_label_unhealthy => 'Niezdrowa';

  @override
  String get aqi_label_very_unhealthy => 'Bardzo niezdrowa';

  @override
  String get aqi_label_hazardous => 'Niebezpieczna';

  @override
  String get particulate_label_pm1 => 'PM1';

  @override
  String get particulate_label_pm25 => 'PM2,5';

  @override
  String get particulate_label_pm10 => 'PM10';

  @override
  String get sensor_enum_voc_level_low => 'Niski';

  @override
  String get sensor_enum_voc_level_low_long => 'Niski poziom VOC';

  @override
  String get sensor_enum_voc_level_medium => 'Śr.';

  @override
  String get sensor_enum_voc_level_medium_long => 'Średni poziom VOC';

  @override
  String get sensor_enum_voc_level_high => 'Wys.';

  @override
  String get sensor_enum_voc_level_high_long => 'Wysoki poziom VOC';

  @override
  String get fan_mode_auto => 'Automatyczny';

  @override
  String get fan_mode_manual => 'Ręczny';

  @override
  String get fan_mode_eco => 'Eko';

  @override
  String get fan_mode_sleep => 'Sen';

  @override
  String get fan_mode_natural => 'Naturalny';

  @override
  String get fan_mode_turbo => 'Turbo';

  @override
  String get fan_speed_off => 'Wył';

  @override
  String get fan_speed_low => 'Niskie';

  @override
  String get fan_speed_medium => 'Średnie';

  @override
  String get fan_speed_high => 'Wysokie';

  @override
  String get fan_speed_turbo => 'Turbo';

  @override
  String get fan_speed_auto => 'Automatyczny';

  @override
  String get fan_timer_off => 'Wył';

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
  String get fan_direction_clockwise => 'Zgodnie z zegarem';

  @override
  String get fan_direction_counter_clockwise => 'Przeciwnie do zegara';

  @override
  String get filter_status_good => 'Dobry';

  @override
  String get filter_status_replace_soon => 'Wkrótce';

  @override
  String get filter_status_replace_now => 'Wymień';

  @override
  String get filter_status_unknown => 'Nieznany';

  @override
  String get dehumidifier_mode_auto => 'Automatyczny';

  @override
  String get dehumidifier_mode_manual => 'Ręczny';

  @override
  String get dehumidifier_mode_continuous => 'Ciągły';

  @override
  String get dehumidifier_mode_laundry => 'Suszenie prania';

  @override
  String get dehumidifier_mode_quiet => 'Cichy';

  @override
  String get dehumidifier_status_idle => 'Bezczynny';

  @override
  String get dehumidifier_status_dehumidifying => 'Osuszanie';

  @override
  String get dehumidifier_status_defrosting => 'Odmrażanie';

  @override
  String get dehumidifier_defrost => 'Odmrażanie';

  @override
  String get dehumidifier_defrost_active => 'Odmrażanie';

  @override
  String get humidifier_mode_auto => 'Automatyczny';

  @override
  String get humidifier_mode_manual => 'Ręczny';

  @override
  String get humidifier_mode_sleep => 'Sen';

  @override
  String get humidifier_mode_baby => 'Dziecięcy';

  @override
  String get humidifier_status_humidifying => 'Nawilżanie';

  @override
  String get humidifier_mist_level => 'Poziom mgły';

  @override
  String get humidifier_mist_level_off => 'Wył';

  @override
  String get humidifier_mist_level_low => 'Niski';

  @override
  String get humidifier_mist_level_medium => 'Średni';

  @override
  String get humidifier_mist_level_high => 'Wysoki';

  @override
  String get humidifier_water_tank => 'Zbiornik wody';

  @override
  String get humidifier_warm_mist => 'Ciepła para';

  @override
  String get device_current_humidity => 'Aktualna';

  @override
  String get device_current_temperature => 'Temperatura';

  @override
  String get device_fan_speed => 'Prędkość';

  @override
  String get device_fan_mode => 'Tryb wentylatora';

  @override
  String get device_fan_timer => 'Czasomierz wentylatora';

  @override
  String get device_fan_lock => 'Blokada wentylatora';

  @override
  String get device_timer => 'Czasomierz';

  @override
  String get device_timer_other => 'Inny czas';

  @override
  String get device_child_lock => 'Blokada rodzicielska';

  @override
  String get device_oscillation => 'Oscylacja';

  @override
  String get device_direction => 'Kierunek';

  @override
  String get device_natural_breeze => 'Naturalny powiew';

  @override
  String get air_quality_healthy => 'Zdrowe';

  @override
  String get air_quality_unhealthy => 'Niezdrowe';

  @override
  String get gas_detected => 'Wykryto';

  @override
  String get gas_clear => 'Brak';

  @override
  String get gas_level_low => 'Niski';

  @override
  String get gas_level_medium => 'Średni';

  @override
  String get gas_level_high => 'Wysoki';

  @override
  String get device_humidity => 'Wilgotność';

  @override
  String get device_air_quality_index => 'Indeks jakości powietrza';

  @override
  String get device_temperature => 'Temp';

  @override
  String get device_sensors => 'Czujniki';

  @override
  String get device_controls => 'Sterowanie';

  @override
  String duration_format_hours_minutes(int hours, int minutes) {
    return '$hours godz. $minutes min';
  }

  @override
  String duration_format_hours(int hours) {
    return '$hours godz';
  }

  @override
  String duration_format_minutes(int minutes) {
    return '$minutes m';
  }

  @override
  String get media_playing => 'Odtwarzanie';

  @override
  String get media_idle => 'Bezczynny';

  @override
  String get media_standby => 'Gotowość';

  @override
  String get media_volume => 'Głośność';

  @override
  String get media_source => 'Źródło';

  @override
  String get media_queue => 'Kolejka';

  @override
  String get media_up_next => 'Następne';

  @override
  String get media_other_devices => 'Inne urządzenia';

  @override
  String get device_status_standby => 'Gotowość';

  @override
  String get device_status_active => 'Aktywne';

  @override
  String get device_status_inactive => 'Nieaktywne';

  @override
  String get climate_devices_section => 'Urządzenia klimatyczne';

  @override
  String get climate_more_sensors => 'Więcej czujników';

  @override
  String get domain_shading => 'Rolety';

  @override
  String get domain_shading_empty_title => 'Rolety nie skonfigurowane';

  @override
  String get domain_shading_empty_description =>
      'Role rolet nie zostały ustawione dla tego pokoju. Skonfiguruj role w administracji.';

  @override
  String get shading_modes_title => 'Tryby';

  @override
  String get shading_devices_title => 'Urządzenia';

  @override
  String shading_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń',
      many: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return '$_temp0';
  }

  @override
  String get shading_action_open => 'Otwórz';

  @override
  String get shading_action_close => 'Zamk.';

  @override
  String get shading_action_stop => 'Zatrzymaj';

  @override
  String get shading_state_open => 'Otwarte';

  @override
  String get shading_state_closed => 'Zamknięte';

  @override
  String shading_state_partial(int position) {
    return '$position% otwarte';
  }

  @override
  String get shading_position => 'Pozycja';

  @override
  String get shading_tap_for_controls => 'Dotknij, aby sterować';

  @override
  String get shading_hide_controls => 'Ukryj sterowanie';

  @override
  String get covers_mode_open => 'Otwarte';

  @override
  String get covers_mode_closed => 'Zamknięte';

  @override
  String get covers_mode_privacy => 'Prywatność';

  @override
  String get covers_mode_daylight => 'Światło dzienne';

  @override
  String get domain_mode_custom => 'Własny';

  @override
  String get covers_role_primary => 'Główne';

  @override
  String get covers_role_blackout => 'Zaciemniające';

  @override
  String get covers_role_sheer => 'Firanki';

  @override
  String get covers_role_outdoor => 'Zewnętrzne';

  @override
  String get covers_role_hidden => 'Ukryte';

  @override
  String get cover_type_curtain => 'Zasłona';

  @override
  String get cover_type_blind => 'Żaluzja';

  @override
  String get cover_type_roller => 'Roleta';

  @override
  String get cover_type_outdoor_blind => 'Żaluzja zewnętrzna';

  @override
  String get cover_type_cover => 'Osłona';

  @override
  String get light_preset_candle => 'Świeca';

  @override
  String get light_preset_warm => 'Ciepła';

  @override
  String get light_preset_daylight => 'Światło dzienne';

  @override
  String get light_preset_cool => 'Zimna';

  @override
  String get light_preset_warm_white => 'Ciepła biała';

  @override
  String get light_preset_neutral => 'Neutralna';

  @override
  String get light_preset_cool_white => 'Zimna biała';

  @override
  String get light_color_red => 'Czerwony';

  @override
  String get light_color_orange => 'Pomarańczowy';

  @override
  String get light_color_yellow => 'Żółty';

  @override
  String get light_color_green => 'Zielony';

  @override
  String get light_color_cyan => 'Turkusowy';

  @override
  String get light_color_blue => 'Niebieski';

  @override
  String get light_color_purple => 'Fioletowy';

  @override
  String get light_color_pink => 'Różowy';

  @override
  String get light_color_violet => 'Fioletowy';

  @override
  String get light_color_white => 'Biały';

  @override
  String get light_cap_brightness => 'Jasność';

  @override
  String get light_cap_color_temp => 'Temp';

  @override
  String get light_cap_hue => 'Odcień';

  @override
  String get light_cap_saturation => 'Nasyc.';

  @override
  String get light_cap_white => 'Biały';

  @override
  String light_header_mode_count(String mode, int count) {
    return '$mode • $count wł.';
  }

  @override
  String light_header_count_of_total(int count, int total) {
    return '$count z $total wł.';
  }

  @override
  String get popup_label_mode => 'Tryb';

  @override
  String get connection_recovery_connected => 'Połączono';

  @override
  String get sensor_enum_illuminance_bright => 'Jasno';

  @override
  String get sensor_enum_illuminance_bright_long => 'Jasno';

  @override
  String get sensor_enum_illuminance_moderate => 'Umiarkowanie';

  @override
  String get sensor_enum_illuminance_moderate_long => 'Umiarkowane oświetlenie';

  @override
  String get sensor_enum_illuminance_dusky => 'Półmrok';

  @override
  String get sensor_enum_illuminance_dusky_long => 'Półmrok';

  @override
  String get sensor_enum_illuminance_dark => 'Ciemno';

  @override
  String get sensor_enum_illuminance_dark_long => 'Ciemno';

  @override
  String get sensor_enum_gas_status_normal => 'OK';

  @override
  String get sensor_enum_gas_status_normal_long => 'Normalny';

  @override
  String get sensor_enum_gas_status_warning => 'Ostrz.';

  @override
  String get sensor_enum_gas_status_warning_long => 'Ostrzeżenie';

  @override
  String get sensor_enum_gas_status_alarm => 'Alarm';

  @override
  String get sensor_enum_gas_status_alarm_long => 'Alarm gazowy';

  @override
  String get sensor_enum_leak_level_low => 'Niski';

  @override
  String get sensor_enum_leak_level_low_long => 'Mały wyciek';

  @override
  String get sensor_enum_leak_level_medium => 'Śr.';

  @override
  String get sensor_enum_leak_level_medium_long => 'Średni wyciek';

  @override
  String get sensor_enum_leak_level_high => 'Wys.';

  @override
  String get sensor_enum_leak_level_high_long => 'Poważny wyciek';

  @override
  String get sensor_enum_battery_level_critical => 'Kryt.';

  @override
  String get sensor_enum_battery_level_critical_long => 'Krytyczny';

  @override
  String get sensor_enum_battery_level_low => 'Niski';

  @override
  String get sensor_enum_battery_level_low_long => 'Niski';

  @override
  String get sensor_enum_battery_level_medium => 'Śr.';

  @override
  String get sensor_enum_battery_level_medium_long => 'Średni';

  @override
  String get sensor_enum_battery_level_high => 'Wys.';

  @override
  String get sensor_enum_battery_level_high_long => 'Wysoki';

  @override
  String get sensor_enum_battery_level_full => 'Pełny';

  @override
  String get sensor_enum_battery_level_full_long => 'Pełny';

  @override
  String get sensor_enum_battery_status_ok => 'OK';

  @override
  String get sensor_enum_battery_status_ok_long => 'Bateria OK';

  @override
  String get sensor_enum_battery_status_low => 'Niska';

  @override
  String get sensor_enum_battery_status_low_long => 'Niska bateria';

  @override
  String get sensor_enum_battery_status_charging => 'Ład.';

  @override
  String get sensor_enum_battery_status_charging_long => 'Ładowanie';

  @override
  String get sensor_enum_alarm_alarm_idle => 'Spokój';

  @override
  String get sensor_enum_alarm_alarm_idle_long => 'Alarm w spoczynku';

  @override
  String get sensor_enum_alarm_alarm_pending => 'Oczek.';

  @override
  String get sensor_enum_alarm_alarm_pending_long => 'Alarm oczekuje';

  @override
  String get sensor_enum_alarm_alarm_triggered => 'Wyzw.';

  @override
  String get sensor_enum_alarm_alarm_triggered_long => 'Alarm wyzwolony';

  @override
  String get sensor_enum_alarm_alarm_silenced => 'Wycisz.';

  @override
  String get sensor_enum_alarm_alarm_silenced_long => 'Alarm wyciszony';

  @override
  String get sensor_enum_alarm_disarmed => 'Wył.';

  @override
  String get sensor_enum_alarm_disarmed_long => 'Wyłączony';

  @override
  String get sensor_enum_alarm_armed_home => 'Dom';

  @override
  String get sensor_enum_alarm_armed_home_long => 'Uzbrojony dom';

  @override
  String get sensor_enum_alarm_armed_away => 'Poza';

  @override
  String get sensor_enum_alarm_armed_away_long => 'Uzbrojony poza domem';

  @override
  String get sensor_enum_alarm_armed_night => 'Noc';

  @override
  String get sensor_enum_alarm_armed_night_long => 'Uzbrojony noc';

  @override
  String get sensor_enum_filter_good => 'Dobry';

  @override
  String get sensor_enum_filter_good_long => 'Filtr dobry';

  @override
  String get sensor_enum_filter_replace_soon => 'Wkrótce';

  @override
  String get sensor_enum_filter_replace_soon_long => 'Wkrótce wymienić';

  @override
  String get sensor_enum_filter_replace_now => 'Teraz!';

  @override
  String get sensor_enum_filter_replace_now_long => 'Wymień teraz';

  @override
  String get sensor_enum_door_opened => 'Otw.';

  @override
  String get sensor_enum_door_opened_long => 'Drzwi otwarte';

  @override
  String get sensor_enum_door_closed => 'Zamk.';

  @override
  String get sensor_enum_door_closed_long => 'Drzwi zamknięte';

  @override
  String get sensor_enum_door_opening => 'Otw.';

  @override
  String get sensor_enum_door_opening_long => 'Drzwi się otwierają';

  @override
  String get sensor_enum_door_closing => 'Zamyk.';

  @override
  String get sensor_enum_door_closing_long => 'Drzwi się zamykają';

  @override
  String get sensor_enum_door_stopped => 'Stop';

  @override
  String get sensor_enum_door_stopped_long => 'Drzwi zatrzymane';

  @override
  String get sensor_enum_lock_locked => 'Zamk.';

  @override
  String get sensor_enum_lock_locked_long => 'Zamknięte';

  @override
  String get sensor_enum_lock_unlocked => 'Otw.';

  @override
  String get sensor_enum_lock_unlocked_long => 'Odblokowane';

  @override
  String get sensor_enum_camera_available => 'Wł.';

  @override
  String get sensor_enum_camera_available_long => 'Kamera dostępna';

  @override
  String get sensor_enum_camera_in_use => 'Uż.';

  @override
  String get sensor_enum_camera_in_use_long => 'Kamera w użyciu';

  @override
  String get sensor_enum_camera_unavailable => 'N/D';

  @override
  String get sensor_enum_camera_unavailable_long => 'Kamera niedostępna';

  @override
  String get sensor_enum_camera_offline => 'Wył.';

  @override
  String get sensor_enum_camera_offline_long => 'Kamera offline';

  @override
  String get sensor_enum_camera_initializing => 'Rozpoczęcie';

  @override
  String get sensor_enum_camera_initializing_long => 'Kamera się inicjalizuje';

  @override
  String get sensor_enum_camera_error => 'Błąd';

  @override
  String get sensor_enum_camera_error_long => 'Błąd kamery';

  @override
  String get sensor_enum_device_info_connected => 'Wł.';

  @override
  String get sensor_enum_device_info_connected_long => 'Połączono';

  @override
  String get sensor_enum_device_info_disconnected => 'Wył.';

  @override
  String get sensor_enum_device_info_disconnected_long => 'Rozłączono';

  @override
  String get sensor_enum_device_info_init => 'Rozpoczęcie';

  @override
  String get sensor_enum_device_info_init_long => 'Inicjalizacja';

  @override
  String get sensor_enum_device_info_ready => 'Got.';

  @override
  String get sensor_enum_device_info_ready_long => 'Gotowe';

  @override
  String get sensor_enum_device_info_running => 'Działa';

  @override
  String get sensor_enum_device_info_running_long => 'Działa';

  @override
  String get sensor_enum_device_info_sleeping => 'Uśp.';

  @override
  String get sensor_enum_device_info_sleeping_long => 'Uśpione';

  @override
  String get sensor_enum_device_info_stopped => 'Zatrzymano';

  @override
  String get sensor_enum_device_info_stopped_long => 'Zatrzymano';

  @override
  String get sensor_enum_device_info_lost => 'Utr.';

  @override
  String get sensor_enum_device_info_lost_long => 'Utracono połączenie';

  @override
  String get sensor_enum_device_info_alert => 'Alarm';

  @override
  String get sensor_enum_device_info_alert_long => 'Alarm';

  @override
  String get sensor_enum_device_info_unknown => 'N/D';

  @override
  String get sensor_enum_device_info_unknown_long => 'Nieznany';

  @override
  String get sensor_freshness_live => 'Na żywo';

  @override
  String get sensor_freshness_stale => 'Nieaktualne';

  @override
  String get sensor_freshness_offline => 'Rozłączony';

  @override
  String get media_input_hdmi1 => 'HDMI1';

  @override
  String get media_input_hdmi2 => 'HDMI2';

  @override
  String get media_input_hdmi3 => 'HDMI3';

  @override
  String get media_input_hdmi4 => 'HDMI4';

  @override
  String get media_input_hdmi5 => 'HDMI5';

  @override
  String get media_input_hdmi6 => 'HDMI6';

  @override
  String get media_input_arc => 'ARC';

  @override
  String get media_input_earc => 'eARC';

  @override
  String get media_input_tv => 'TV';

  @override
  String get media_input_cable => 'Kablówka';

  @override
  String get media_input_satellite => 'Satelita';

  @override
  String get media_input_antenna => 'Antena';

  @override
  String get media_input_av1 => 'AV 1';

  @override
  String get media_input_av2 => 'AV 2';

  @override
  String get media_input_component => 'Komponentowe';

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
  String get media_input_other => 'Inne';

  @override
  String get media_off_subtitle =>
      'Nic nie jest odtwarzane. Wybierz aktywność.';

  @override
  String get media_not_configured_title => 'Multimedia nie są skonfigurowane';

  @override
  String get media_not_configured_description =>
      'W aplikacji administracyjnej wybierz urządzenia dla każdej aktywności.';

  @override
  String media_starting_activity(String activityName) {
    return 'Uruchamianie: $activityName';
  }

  @override
  String media_activity_failed(String activityName) {
    return '$activityName: uruchomiono z problemem';
  }

  @override
  String get media_activity_retry => 'Ponów';

  @override
  String get media_warning_steps_had_issues => 'Niektóre kroki miały problemy';

  @override
  String get media_remote => 'Pilot';

  @override
  String get media_remote_control => 'Pilot zdalny';

  @override
  String media_volume_percent(int volume) {
    return '$volume%';
  }

  @override
  String get media_activity_watch => 'Oglądaj';

  @override
  String get media_activity_listen => 'Słuchaj';

  @override
  String get media_activity_gaming => 'Gry';

  @override
  String get media_activity_background => 'Tło';

  @override
  String get media_activity_off => 'Wył';

  @override
  String get media_status_stopping => 'Wyłączanie';

  @override
  String get media_remote_up => 'Góra';

  @override
  String get media_remote_down => 'Dół';

  @override
  String get media_remote_left => 'Lewo';

  @override
  String get media_remote_right => 'Prawo';

  @override
  String get media_remote_ok => 'OK';

  @override
  String get media_remote_back => 'Wstecz';

  @override
  String get media_remote_exit => 'Wyjście';

  @override
  String get media_remote_info => 'Informacje';

  @override
  String get media_remote_rewind => 'Przewiń';

  @override
  String get media_remote_fast_forward => 'Do przodu';

  @override
  String get media_remote_play => 'Odtwórz';

  @override
  String get media_remote_pause => 'Pauza';

  @override
  String get media_remote_next => 'Następny';

  @override
  String get media_remote_prev => 'Poprzedni';

  @override
  String get media_detail_connection_lost => 'Utracono połączenie';

  @override
  String get media_detail_connection_lost_description =>
      'Sterowanie multimediami wymaga aktywnego połączenia WebSocket.';

  @override
  String get media_detail_go_back => 'Wróć';

  @override
  String get media_detail_section_display => 'Wyświetlacz';

  @override
  String get media_detail_section_audio => 'Audio';

  @override
  String get media_detail_section_source => 'Źródło';

  @override
  String get media_detail_section_remote => 'Pilot';

  @override
  String get media_detail_input => 'Wejście';

  @override
  String get media_detail_select => 'Wybierz';

  @override
  String get media_detail_now_playing => 'Teraz odtwarzane';

  @override
  String get media_detail_no_track_info => 'Brak informacji o utworze';

  @override
  String get media_detail_home => 'Strona główna';

  @override
  String get media_detail_menu => 'Menu';

  @override
  String get media_playback => 'Odtwarzanie';

  @override
  String get filter_all => 'Wszystko';

  @override
  String get sensor_state_detected => 'Wykryto';

  @override
  String get sensor_state_not_detected => 'Nie wykryto';

  @override
  String get sensor_state_clear => 'W porządku';

  @override
  String get sensor_state_open => 'Otwarte';

  @override
  String get sensor_state_closed => 'Zamknięte';

  @override
  String get sensor_state_active => 'Aktywne';

  @override
  String get sensor_state_inactive => 'Nieaktywne';

  @override
  String get sensor_state_occupied => 'Zajęte';

  @override
  String get sensor_state_unoccupied => 'Wolne';

  @override
  String get sensor_state_smoke_detected => 'Wykryto dym';

  @override
  String get sensor_state_gas_detected => 'Wykryto gaz';

  @override
  String get sensor_state_leak_detected => 'Wykryto wyciek';

  @override
  String get sensor_state_co_detected => 'Wykryto CO';

  @override
  String get sensor_label_temperature => 'Temperatura';

  @override
  String get sensor_label_humidity => 'Wilgotność';

  @override
  String get sensor_label_pressure => 'Ciśnienie';

  @override
  String get sensor_label_illuminance => 'Oświetlenie';

  @override
  String get sensor_label_carbon_dioxide => 'Dwutlenek węgla';

  @override
  String get sensor_label_carbon_monoxide => 'Tlenek węgla';

  @override
  String get sensor_label_ozone => 'Ozon';

  @override
  String get sensor_label_nitrogen_dioxide => 'Dwutlenek azotu';

  @override
  String get sensor_label_sulphur_dioxide => 'Dwutlenek siarki';

  @override
  String get sensor_label_voc => 'LZO';

  @override
  String get sensor_label_particulate_matter => 'Pyły zawieszone';

  @override
  String get sensor_label_motion => 'Ruch';

  @override
  String get sensor_label_object_detection => 'Wykrywanie obiektów';

  @override
  String get sensor_label_sound_detection => 'Wykrywanie dźwięku';

  @override
  String get sensor_label_occupancy => 'Obecność';

  @override
  String get sensor_label_contact => 'Kontakt';

  @override
  String get sensor_label_leak => 'Wyciek';

  @override
  String get sensor_label_smoke => 'Dym';

  @override
  String get sensor_label_battery => 'Bateria';

  @override
  String get sensor_label_alarm => 'Alarm';

  @override
  String get sensor_label_door => 'Drzwi';

  @override
  String get sensor_label_lock => 'Zamek';

  @override
  String get sensor_label_camera => 'Kamera';

  @override
  String get sensor_label_filter => 'Filtr';

  @override
  String get sensor_label_device_info => 'Info o urządzeniu';

  @override
  String get sensor_label_gas => 'Gaz';

  @override
  String get sensor_label_electrical_energy => 'Energia';

  @override
  String get sensor_label_electrical_generation => 'Produkcja';

  @override
  String get sensor_label_electrical_power => 'Moc';

  @override
  String get sensor_alert_high_level => 'Wysoki poziom';

  @override
  String get sensor_alert_low_battery => 'Słaba bateria';

  @override
  String get sensor_alert_charging => 'Ładowanie';

  @override
  String get sensor_category_temperature => 'Temperatura';

  @override
  String get sensor_category_humidity => 'Wilgotność';

  @override
  String get sensor_category_air_quality => 'Jakość powietrza';

  @override
  String get sensor_category_motion => 'Ruch';

  @override
  String get sensor_category_safety => 'Bezpieczeństwo';

  @override
  String get sensor_category_light => 'Światło';

  @override
  String get sensor_category_energy => 'Energia';

  @override
  String get sensor_ui_event_log => 'Dziennik zdarzeń';

  @override
  String get sensor_ui_current => 'Aktualne';

  @override
  String get sensor_ui_min => 'Min';

  @override
  String get sensor_ui_max => 'Maks';

  @override
  String get sensor_ui_avg => 'Śr';

  @override
  String get sensor_ui_online => 'Połączony';

  @override
  String get sensor_ui_offline => 'Rozłączony';

  @override
  String get sensor_ui_period_1h => '1H';

  @override
  String get sensor_ui_period_24h => '24H';

  @override
  String get sensor_ui_period_7d => '7D';

  @override
  String get sensor_ui_period_30d => '30D';

  @override
  String get sensor_empty_no_data => 'Brak danych';

  @override
  String get sensor_status_loading => 'Ładowanie danych...';

  @override
  String get sensor_status_failed => 'Nie udało się załadować danych';

  @override
  String get sensor_status_retry => 'Ponów';

  @override
  String get sensors_domain_empty_title => 'Czujniki nie skonfigurowane';

  @override
  String get sensors_domain_empty_description =>
      'Role czujników nie zostały ustawione dla tego pokoju. Skonfiguruj przypisania czujników w administracji.';

  @override
  String get sensors_domain_all_sensors => 'Wszystkie czujniki';

  @override
  String get domain_security => 'Bezpieczeństwo';

  @override
  String get security_tab_entry_points => 'Punkty wejścia';

  @override
  String get security_tab_alerts => 'Alerty';

  @override
  String get security_tab_events => 'Zdarzenia';

  @override
  String get security_events_load_failed => 'Nie udało się załadować zdarzeń';

  @override
  String get security_alert_type_intrusion => 'Wykryto włamanie';

  @override
  String get security_alert_type_entry_open => 'Wejście otwarte';

  @override
  String get security_alert_type_smoke => 'Wykryto dym';

  @override
  String get security_alert_type_co => 'Wykryto CO';

  @override
  String get security_alert_type_water_leak => 'Wyciek wody';

  @override
  String get security_alert_type_gas => 'Wykryto gaz';

  @override
  String get security_alert_type_tamper => 'Wykryto manipulację';

  @override
  String get security_alert_type_fault => 'Awaria systemu';

  @override
  String get security_alert_type_device_offline => 'Urządzenie offline';

  @override
  String get security_alert_type_unknown => 'Nieznany';

  @override
  String get security_event_alert_raised => 'Alert wywołany';

  @override
  String get security_event_alert_resolved => 'Alert rozwiązany';

  @override
  String get security_event_alert_acknowledged => 'Alert potwierdzony';

  @override
  String get security_event_alarm_state_changed => 'Stan alarmu zmieniony';

  @override
  String get security_event_arming_mode_changed => 'Tryb uzbrojenia zmieniony';

  @override
  String security_event_title_alert_raised(String alertType) {
    return 'Alert wywołany: $alertType';
  }

  @override
  String security_event_title_alert_resolved(String alertType) {
    return 'Alert rozwiązany: $alertType';
  }

  @override
  String security_event_title_alert_acknowledged(String alertType) {
    return 'Alert potwierdzony: $alertType';
  }

  @override
  String security_event_title_alarm_state_changed(String from, String to) {
    return 'Stan alarmu zmieniony: $from → $to';
  }

  @override
  String security_event_title_arming_mode_changed(String from, String to) {
    return 'Tryb uzbrojenia zmieniony: $from → $to';
  }

  @override
  String security_state_transition(String from, String to) {
    return '$from → $to';
  }

  @override
  String get security_overlay_alarm_triggered => 'Alarm wyzwolony';

  @override
  String get security_overlay_default_title => 'Alert bezpieczeństwa';

  @override
  String get security_overlay_acknowledge => 'Potwierdź';

  @override
  String get security_overlay_open_security => 'Otwórz bezpieczeństwo';

  @override
  String get room_overview_no_room =>
      'Do tego wyświetlacza nie przypisano pokoju';

  @override
  String get room_overview_display_not_configured =>
      'Wyświetlacz nie jest skonfigurowany';

  @override
  String get room_overview_load_failed =>
      'Nie udało się załadować danych pokoju';

  @override
  String room_overview_lights_active(int lightsOn, int totalLights) {
    return '$lightsOn z $totalLights aktywnych';
  }

  @override
  String room_overview_light_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count świateł',
      many: '$count świateł',
      few: '$count światła',
      one: '1 światło',
    );
    return '$_temp0';
  }

  @override
  String room_overview_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń',
      many: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return '$_temp0';
  }

  @override
  String room_overview_reading_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count odczytów',
      many: '$count odczytów',
      few: '$count odczyty',
      one: '1 odczyt',
    );
    return '$_temp0';
  }

  @override
  String get room_overview_action_failed => 'Akcja nie powiodła się';

  @override
  String get suggested_action_turn_off_lights => 'Wyłącz światła';

  @override
  String get suggested_action_movie_mode => 'Tryb filmowy';

  @override
  String get suggested_action_night_mode => 'Tryb nocny';

  @override
  String get shading_fully_closed => 'Całkowicie zamknięte';

  @override
  String get shading_fully_open => 'Całkowicie otwarte';

  @override
  String get sensor_label_light => 'Światło';

  @override
  String get settings_save_failed => 'Nie udało się zapisać ustawień.';

  @override
  String get app_error_failed_to_start => 'Nie udało się uruchomić panelu';

  @override
  String get app_error_unexpected =>
      'Zwykle pomaga ponowne uruchomienie. Jeśli to się powtarza, sprawdź bramkę.';

  @override
  String get app_error_restart_button => 'Uruchom ponownie';

  @override
  String get app_error_permit_join_hint =>
      'Poproś administratora o włączenie \"Permit join\" w aplikacji administracyjnej, a potem uruchom panel ponownie.';

  @override
  String get app_error_connection_failed_stored =>
      'Nie udało się połączyć z zapisanym serwerem.';

  @override
  String app_error_connection_failed_backend(String name, String address) {
    return 'Nie udało się połączyć z $name pod adresem $address';
  }

  @override
  String get app_error_snapshot_unsupported =>
      'Zaktualizuj bramkę, aby wczytać ten ekran.';

  @override
  String get app_error_initialization_failed =>
      'Nie udało się zainicjalizować połączenia z serwerem.';

  @override
  String app_error_connection_failed_url(String url) {
    return 'Nie udało się połączyć z $url';
  }

  @override
  String get deck_empty_title => 'Brak skonfigurowanych stron';

  @override
  String get deck_empty_description => 'Skonfiguruj pulpit w administracji.';

  @override
  String get alert_banner_view_button => 'Wyświetl';

  @override
  String get sensor_chart_label_now => 'Teraz';

  @override
  String get room_name_fallback => 'Pokój';

  @override
  String get weather_tile_not_configured => 'Nie skonfigurowano';

  @override
  String entry_cameras_status_active(int count) {
    return '$count aktywnych';
  }

  @override
  String get buddy_dismiss => 'Zamknij';

  @override
  String get buddy_apply => 'Zastosuj';

  @override
  String get buddy_got_it => 'Rozumiem';

  @override
  String get buddy_empty_state_message =>
      'Buddy powie Ci, co jest włączone, i zmieni to za Ciebie.';

  @override
  String get buddy_init_failed_message => 'Nie udało się uruchomić Buddy.';

  @override
  String get buddy_provider_not_configured_description =>
      'Asystent nie jest jeszcze skonfigurowany. Wybierz dostawcę w aplikacji administracyjnej.';

  @override
  String get buddy_thinking => 'Myślę';

  @override
  String get buddy_hint_default => 'Zapytaj Buddy';

  @override
  String get buddy_error_load_conversations => 'Nie udało się załadować rozmów';

  @override
  String get buddy_error_create_conversation =>
      'Nie udało się utworzyć rozmowy';

  @override
  String get buddy_error_load_messages => 'Nie udało się załadować wiadomości';

  @override
  String get buddy_error_send_message => 'Nie udało się wysłać wiadomości';

  @override
  String get buddy_error_provider_not_configured =>
      'Dostawca AI nie jest skonfigurowany';

  @override
  String get buddy_error_request_timeout =>
      'Upłynął limit czasu żądania. Spróbuj ponownie.';

  @override
  String get buddy_error_connection_error => 'Błąd połączenia. Sprawdź sieć.';

  @override
  String get buddy_error_already_answered =>
      'Buddy już odpowiedział na tę wiadomość. Ponowne wysłanie wykona ją jeszcze raz.';

  @override
  String get buddy_error_actions_may_have_run =>
      'Niektóre akcje mogły się już wykonać. Sprawdź stan przed ponownym wysłaniem.';

  @override
  String get buddy_error_generic => 'Coś poszło nie tak. Spróbuj ponownie.';

  @override
  String get buddy_recording_too_short =>
      'Nagranie jest zbyt krótkie. Przytrzymaj dłużej.';

  @override
  String get buddy_recording_permission_error =>
      'Nie można rozpocząć nagrywania. Sprawdź uprawnienia mikrofonu.';

  @override
  String get buddy_voice_listening => 'Słucham';

  @override
  String buddy_voice_recording_progress(String time) {
    return 'Nagrywanie $time';
  }

  @override
  String get buddy_voice_processing => 'Przetwarzam';

  @override
  String get buddy_voice_transcribing => 'Transkrybuję dźwięk...';

  @override
  String get buddy_state_ready => 'Gotowy';

  @override
  String get buddy_state_thinking => 'Myśli';

  @override
  String get buddy_state_loading => 'Wczytywanie';

  @override
  String get buddy_state_not_set_up => 'Nieskonfigurowany';

  @override
  String get buddy_state_not_available => 'Niedostępny';

  @override
  String get buddy_state_connection_problem => 'Problem z połączeniem';

  @override
  String get buddy_new_conversation => 'Nowa rozmowa';

  @override
  String get buddy_loading_conversation => 'Wczytywanie rozmowy';

  @override
  String get buddy_not_sent => 'Buddy nie odpowiedział.';

  @override
  String get buddy_conversation_label => 'Rozmowa';

  @override
  String get buddy_hint_unavailable => 'Niedostępne';

  @override
  String get buddy_speak => 'Mów';

  @override
  String get buddy_send => 'Wyślij';

  @override
  String get buddy_starter_whats_on => 'Co jest teraz włączone?';

  @override
  String get buddy_starter_windows => 'Czy jakieś okno jest otwarte?';

  @override
  String get buddy_starter_temperature => 'Jak ciepło jest w środku?';

  @override
  String get buddy_empty_title => 'Zapytaj o swój dom';

  @override
  String get buddy_open => 'Otwórz Buddy';

  @override
  String get buddy_read_aloud => 'Przeczytaj na głos';

  @override
  String get buddy_stop_reading => 'Zatrzymaj czytanie';

  @override
  String get buddy_voice_send_now => 'Wyślij teraz';

  @override
  String get buddy_voice_working => 'Pracuję nad tym';

  @override
  String buddy_voice_stops_in(String time) {
    return 'Zatrzyma się samo za $time';
  }

  @override
  String get buddy_voice_one_moment => 'Chwileczkę';

  @override
  String get security_events_error_unexpected_response =>
      'Nieoczekiwana odpowiedź';

  @override
  String media_activation_step_fallback(int index) {
    return 'Krok $index';
  }

  @override
  String get intent_error_deck_not_initialized =>
      'Deck nie jest zainicjalizowany';

  @override
  String get intent_error_deck_item_not_found =>
      'Nie znaleziono elementu decku';

  @override
  String get intent_error_no_home_item => 'Element strony głównej niedostępny';

  @override
  String get intent_error_scenes_not_available => 'Usługa scen niedostępna';

  @override
  String get intent_error_scene_activation_failed =>
      'Nie udało się aktywować sceny';

  @override
  String get intent_error_scene_activation_error =>
      'Błąd podczas aktywacji sceny';

  @override
  String get intent_error_device_repo_not_available =>
      'Repozytorium właściwości urządzeń niedostępne';

  @override
  String get intent_error_set_property_failed =>
      'Nie udało się ustawić wartości właściwości';

  @override
  String get intent_error_set_property_error =>
      'Błąd podczas ustawiania wartości właściwości';

  @override
  String get intent_error_toggle_device_failed =>
      'Nie udało się przełączyć urządzenia';

  @override
  String get intent_error_toggle_device_error =>
      'Błąd podczas przełączania urządzenia';

  @override
  String get settings_display_screen_lock_never => 'Nigdy';

  @override
  String virtual_measurement_quality(String quality) {
    return 'Jakość: $quality';
  }

  @override
  String get virtual_measurement_members => 'Źródła';

  @override
  String get virtual_measurement_conversion => 'Źródło';

  @override
  String get virtual_measurement_state_good => 'Dobra';

  @override
  String get virtual_measurement_state_degraded => 'Obniżona jakość';

  @override
  String get virtual_measurement_state_input_degraded => 'Obniżona jakość';

  @override
  String get virtual_measurement_state_unavailable => 'Niedostępne';

  @override
  String get virtual_measurement_state_runtime_unavailable => 'Niedostępne';

  @override
  String get virtual_measurement_state_ready => 'Gotowe';

  @override
  String get virtual_measurement_state_configured => 'Gotowe';

  @override
  String get virtual_measurement_state_missing => 'Brak źródła';

  @override
  String get virtual_measurement_state_incompatible => 'Niezgodny pomiar';

  @override
  String get virtual_measurement_state_incompatible_source =>
      'Niezgodny pomiar';

  @override
  String get virtual_measurement_state_incompatible_output =>
      'Niezgodny pomiar';

  @override
  String get virtual_measurement_state_incompatible_ntc_semantics =>
      'Niezgodny pomiar';

  @override
  String get virtual_measurement_state_offline => 'Źródło offline';

  @override
  String get virtual_measurement_state_invalid => 'Nieprawidłowa wartość';

  @override
  String get virtual_measurement_state_invalid_input => 'Nieprawidłowa wartość';

  @override
  String get virtual_measurement_state_invalid_result =>
      'Nieprawidłowa wartość';

  @override
  String get virtual_measurement_state_nonfinite_output =>
      'Nieprawidłowa wartość';

  @override
  String get virtual_measurement_state_stale => 'Próbka wygasła';

  @override
  String get virtual_measurement_state_expired => 'Próbka wygasła';

  @override
  String get virtual_measurement_state_disabled => 'Wyłączone';

  @override
  String get virtual_measurement_state_output_disabled => 'Wyłączone';

  @override
  String get virtual_measurement_state_quorum_lost =>
      'Za mało prawidłowych wejść';

  @override
  String get virtual_measurement_state_invalid_policy =>
      'Nieprawidłowa konfiguracja';

  @override
  String get virtual_measurement_state_invalid_configuration =>
      'Nieprawidłowa konfiguracja';

  @override
  String get virtual_measurement_state_awaiting_fresh_sample =>
      'Oczekiwanie na świeżą próbkę';

  @override
  String get virtual_measurement_state_runtime_error => 'Błąd wykonania';

  @override
  String get virtual_measurement_state_graph_quarantined =>
      'Graf zależności odizolowany';

  @override
  String get virtual_measurement_state_input_out_of_range =>
      'Wartość poza zakresem';

  @override
  String get virtual_measurement_state_output_out_of_range =>
      'Wartość poza zakresem';

  @override
  String get virtual_measurement_state_invalid_domain =>
      'Poza dziedziną matematyczną';

  @override
  String get virtual_measurement_state_producer_disposed =>
      'Producent zatrzymany';

  @override
  String get virtual_measurement_state_unknown => 'Nieznana diagnostyka';

  @override
  String get climate_temperature_coverage_conflict =>
      'Czujniki temperatury pomieszczenia nakładają się. Wybierz jednego przedstawiciela w ustawieniach udziału w klimacie pomieszczenia.';

  @override
  String get climate_temperature_coverage_unavailable =>
      'Temperatura pomieszczenia jest niedostępna. Sprawdź konfigurację i dostępność czujników.';

  @override
  String get virtual_measurement_state_outlier =>
      'Wartość odstająca wykluczona';

  @override
  String get virtual_measurement_state_insufficient_comparison_cohort =>
      'Za mało źródeł do porównania';

  @override
  String get virtual_measurement_state_unknown_members =>
      'Nieznani członkowie uniemożliwiają wynik';

  @override
  String virtual_measurement_weight(String weight) {
    return 'Waga $weight';
  }

  @override
  String get virtual_measurement_true => 'Wykryto';

  @override
  String get virtual_measurement_false => 'Nie wykryto';

  @override
  String get groupActualFeedback => 'Zgłoszony stan fizyczny';

  @override
  String get groupReload => 'Wczytaj / połącz ponownie';

  @override
  String get groupUncertain =>
      'Wynik polecenia niepewny. Przed kolejną próbą wczytaj rzeczywisty stan.';

  @override
  String get groupUnknown => 'Nieznany';

  @override
  String get groupMixed => 'Mieszany';

  @override
  String get groupOn => 'Włączone';

  @override
  String get groupOff => 'Wyłączone';

  @override
  String get groupUnavailable => 'Niedostępne';

  @override
  String get groupOpen => 'Otwórz';

  @override
  String get groupClose => 'Zamknij';

  @override
  String get groupStop => 'Zatrzymaj';

  @override
  String get groupReadinessUnavailable => 'Gotowość polecenia niedostępna';

  @override
  String get groupCoverMeaning =>
      'OTWÓRZ/ZAMKNIJ potwierdza rozpoczęcie ruchu lub osiągnięty koniec, nie cały przejazd. STOP wymaga kwalifikowanego potwierdzenia zatrzymania.';

  @override
  String groupCommandOutcome(String status) {
    return 'Polecenie grupy: $status';
  }

  @override
  String get groupPending => 'Oczekiwanie';

  @override
  String get groupConfirmed => 'Potwierdzone';

  @override
  String get groupPartial => 'Częściowe';

  @override
  String get groupFailed => 'Niepowodzenie';

  @override
  String get groupSuperseded => 'Zastąpione';

  @override
  String get groupTimedOut => 'Upłynął czas';

  @override
  String get groupFieldOn => 'Zasilanie';

  @override
  String get groupFieldSpeed => 'Prędkość';

  @override
  String get groupFieldSwing => 'Oscylacja';

  @override
  String get groupFieldDirection => 'Kierunek';

  @override
  String get groupFieldMode => 'Tryb';

  @override
  String get groupFieldPosition => 'Pozycja';

  @override
  String get groupFieldTilt => 'Nachylenie';

  @override
  String get groupFieldType => 'Typ';

  @override
  String get groupFieldStatus => 'Stan';

  @override
  String get groupFieldInUse => 'W użyciu';

  @override
  String get groupFieldBrightness => 'Jasność';

  @override
  String get groupFieldSaturation => 'Nasycenie';

  @override
  String get groupOpenAll => 'Otwórz wszystkie';

  @override
  String get groupCloseAll => 'Zamknij wszystkie';

  @override
  String get groupStopAll => 'Zatrzymaj wszystkie';

  @override
  String get thermostatComfortComfort => 'Komfort';

  @override
  String get thermostatComfortEco => 'Eco';

  @override
  String get thermostatComfortAway => 'Nieobecność';

  @override
  String get space_activity_title => 'Tryby';

  @override
  String get space_activity_work => 'Praca';

  @override
  String get space_activity_relax => 'Relaks';

  @override
  String get space_activity_sleep => 'Sen';

  @override
  String get space_activity_entertainment => 'Rozrywka';

  @override
  String get space_activity_away => 'Poza domem';

  @override
  String get space_activity_manual => 'Ręcznie';

  @override
  String get space_activity_active => 'Wybrano · polecenia ukończone';

  @override
  String get space_activity_partial =>
      'Wybrano · część poleceń nie została ukończona';

  @override
  String get space_activity_failed => 'Wybrano · polecenia nie powiodły się';

  @override
  String get space_activity_interrupted => 'Wybrano · przerwano';

  @override
  String get space_activity_pending => 'Wysyłanie';

  @override
  String get space_activity_details => 'Szczegóły trybu';

  @override
  String get space_activity_security => 'Bezpieczeństwo';

  @override
  String get space_activity_commands_sent => 'Polecenia ukończone';

  @override
  String get space_activity_disabled => 'Wyłączone';

  @override
  String get space_activity_no_targets => 'Brak pasujących urządzeń';

  @override
  String get space_activity_unsupported => 'Nieobsługiwane';

  @override
  String get space_activity_unconfirmed =>
      'Żądanie niepotwierdzone. Sprawdź aktualny wybór przed ponowną próbą.';

  @override
  String get space_activity_conflict =>
      'Tryb zmieniono w innym miejscu. Sprawdź odświeżony wybór i spróbuj ponownie.';

  @override
  String get space_activity_unavailable =>
      'Nie udało się wczytać trybów. Odśwież, aby kontynuować.';

  @override
  String get space_activity_outcome_notice =>
      'To wyniki poleceń. Stan urządzeń może się różnić. Sterowanie ręczne usuwa wybór bez przywracania poprzednich ustawień.';

  @override
  String get dewPointTitle => 'Punkt rosy';

  @override
  String get dewPointBoundary =>
      'Potrzebne są oba odczyty. To nie jest temperatura pokoju ani podłogi.';

  @override
  String get space_schedule_title => 'Harmonogram';

  @override
  String get space_schedule_loading => 'Wczytywanie harmonogramu…';

  @override
  String get space_schedule_clock_uncertain =>
      'Czas został zmieniony; automatyczne wyzwalanie jest wstrzymane.';

  @override
  String get space_schedule_unavailable =>
      'Harmonogram jest niedostępny lub zatrzymany.';

  @override
  String get space_schedule_manual => 'Wybór ręczny do następnego wyzwolenia';

  @override
  String get space_schedule_current => 'Aktualny planowany tryb';

  @override
  String get space_schedule_next => 'Następna zmiana';

  @override
  String get space_schedule_empty => 'Brak kolejnych wpisów.';

  @override
  String get space_schedule_last_failed =>
      'Ostatnia zaplanowana próba nie powiodła się lub została przerwana. Sprawdź wyniki aktywności.';

  @override
  String get space_schedule_plan_only =>
      'Planowane godziny nie potwierdzają stanu urządzeń.';

  @override
  String get space_occupancy_title => 'Obecność w pomieszczeniu';

  @override
  String get space_occupancy_occupied => 'Zajęte';

  @override
  String get space_occupancy_vacant => 'Puste';

  @override
  String get space_occupancy_unknown => 'Obecność nieznana lub niedostępna';

  @override
  String get space_occupancy_manual =>
      'Tryb ręczny: automatyka obecności wstrzymana';

  @override
  String get space_occupancy_automatic => 'Automatyka obecności włączona';

  @override
  String get space_automations_title => 'Automatyzacje';

  @override
  String get space_automations_on => 'Włączona';

  @override
  String get space_automations_off => 'Wyłączona';

  @override
  String get space_automations_suspended =>
      'Wstrzymana: uruchamiała się zbyt często';

  @override
  String get space_automations_invalid =>
      'Wymaga sprawdzenia w panelu administracyjnym';

  @override
  String get space_automations_last_failed =>
      'Ostatnie uruchomienie nie powiodło się';

  @override
  String get space_automations_toggle_failed =>
      'Nie udało się przełączyć automatyzacji. Spróbuj ponownie.';

  @override
  String get space_automations_toggle_incomplete =>
      'Ta automatyzacja nie jest ukończona i nie można jej włączyć.';

  @override
  String get space_automations_toggle_not_found =>
      'Ta automatyzacja już nie istnieje.';

  @override
  String get state_loading => 'Ładowanie';

  @override
  String get state_not_configured_hint =>
      'Skonfiguruj to w aplikacji administracyjnej.';

  @override
  String get outcome_setting => 'Ustawianie';

  @override
  String get outcome_sent => 'Wysłano';

  @override
  String get outcome_completed => 'Ukończono';

  @override
  String get outcome_partial => 'Częściowo';

  @override
  String get outcome_failed => 'Niepowodzenie';

  @override
  String get outcome_refused => 'Odrzucono';

  @override
  String get outcome_superseded => 'Zastąpione nowszym żądaniem';

  @override
  String get outcome_not_confirmed => 'Niepotwierdzone';

  @override
  String get outcome_timed_out => 'Przekroczono czas';

  @override
  String get outcome_refresh_before_retry => 'odśwież przed ponowieniem';

  @override
  String get outcome_conflict => 'Zmieniono gdzie indziej';

  @override
  String get outcome_mixed => 'Mieszane';

  @override
  String get outcome_no_data => 'Brak danych';

  @override
  String get outcome_not_reporting => 'Nie raportuje';

  @override
  String outcome_last_update(String age) {
    return 'Ostatnia aktualizacja $age temu';
  }

  @override
  String get outcome_no_devices => 'Brak urządzeń';

  @override
  String get outcome_not_supported => 'Nieobsługiwane';

  @override
  String outcome_show_details(String label) {
    return '$label. Pokaż szczegóły';
  }

  @override
  String get outcome_details_note =>
      'Wyniki wysłanych poleceń, a nie to, co urządzenia robią teraz.';

  @override
  String sky_weather_open(String condition) {
    return 'Pogoda, $condition. Otwórz prognozę';
  }

  @override
  String room_card_open(String title, String value) {
    return '$title, $value. Otwórz $title';
  }

  @override
  String get room_card_lower_target => 'Obniż temperaturę docelową';

  @override
  String get room_card_raise_target => 'Podnieś temperaturę docelową';

  @override
  String room_card_climate_mode(String mode) {
    return 'Tryb klimatu $mode. Zmień';
  }

  @override
  String get room_card_open_shading => 'Otwórz zaciemnienie';

  @override
  String get room_card_close_shading => 'Zamknij zaciemnienie';

  @override
  String get room_card_media_play => 'Odtwórz';

  @override
  String get room_card_media_pause => 'Pauza';

  @override
  String get room_card_media_stop => 'Zatrzymaj';

  @override
  String get room_mode_title => 'Tryb pokoju';

  @override
  String get room_mode_unavailable => 'Tryby są niedostępne';

  @override
  String room_mode_part_unfinished(String domain) {
    return '$domain nie zakończono';
  }

  @override
  String room_mode_button(String mode) {
    return 'Tryb pokoju $mode. Zmień tryb pokoju';
  }

  @override
  String room_mode_details_title(String mode) {
    return 'Tryb pokoju: $mode';
  }

  @override
  String room_mode_retry(String mode) {
    return 'Ponów $mode';
  }

  @override
  String get room_schedule_paused =>
      'Harmonogram wstrzymany · zegar nieustawiony';

  @override
  String room_schedule_failed(String mode, String time) {
    return '$mode o $time nie powiódł się';
  }

  @override
  String room_schedule_at(String mode, String time) {
    return '$mode o $time';
  }

  @override
  String get room_occupancy_unknown => 'Obecność nieznana';

  @override
  String get room_occupancy_manual => 'Ręcznie · automatyka wstrzymana';

  @override
  String get room_occupancy_automation_on => 'automatyka włączona';

  @override
  String room_scene_run(String name) {
    return 'Uruchom scenę $name';
  }

  @override
  String room_energy_open(String value) {
    return 'Energia, $value. Otwórz energię';
  }

  @override
  String room_card_idling_target(String temperature) {
    return 'Bezczynny, cel $temperature';
  }

  @override
  String get room_overview_error_title => 'Pokój się nie wczytał';

  @override
  String get room_overview_error_message =>
      'Bramka odpowiedziała błędem. Zegar i pogoda nadal działają.';

  @override
  String get room_overview_try_again => 'Spróbuj ponownie';

  @override
  String get room_overview_empty_title => 'Nie ma tu czego sterować';

  @override
  String get room_overview_empty_message =>
      'Światła, klimat, zaciemnienie i media pojawią się tu, gdy będą w tym pokoju.';

  @override
  String get room_overview_not_set_up_title =>
      'Pokój nie jest jeszcze skonfigurowany';

  @override
  String get room_overview_not_set_up_message =>
      'Dodaj urządzenia do tego pokoju w aplikacji administracyjnej i nadaj im rolę, a pojawią się tutaj.';

  @override
  String sky_room_readings(String readings) {
    return 'W pokoju: $readings';
  }

  @override
  String get lights_scenes_label => 'Sceny oświetlenia';

  @override
  String get lights_roles_title => 'Role świateł';

  @override
  String lights_role_turn_on(String role) {
    return 'Włącz $role';
  }

  @override
  String lights_role_turn_off(String role) {
    return 'Wyłącz $role';
  }

  @override
  String lights_scene_run(String scene) {
    return 'Uruchom scenę $scene';
  }

  @override
  String get lights_property_title => 'Właściwość światła';

  @override
  String lights_property_choose(String property) {
    return '$property. Wybierz, co ustawić';
  }

  @override
  String get climate_aux_only_title =>
      'W tym pomieszczeniu nie ma ogrzewania ani chłodzenia';

  @override
  String get climate_aux_only_message =>
      'Urządzenia powietrza działają tu samodzielnie.';

  @override
  String climate_aux_on_count(int on, int total) {
    return 'Włączone $on z $total';
  }

  @override
  String climate_aux_power(String name) {
    return 'Zasilanie: $name';
  }

  @override
  String climate_target_lower(String step) {
    return 'Obniż cel o $step';
  }

  @override
  String climate_target_raise(String step) {
    return 'Podnieś cel o $step';
  }

  @override
  String get shading_roles_title => 'Role osłon';

  @override
  String shading_role_open(String role) {
    return 'Otwórz $role';
  }

  @override
  String shading_role_close(String role) {
    return 'Zamknij $role';
  }

  @override
  String get shading_group_label => 'Grupa osłon';

  @override
  String get shading_group_positions_differ => 'pozycje się różnią';

  @override
  String lights_role_lights(String role) {
    return 'Pokaż światła: $role';
  }

  @override
  String domain_offline_count(int count) {
    return '$count offline';
  }

  @override
  String get deck_mode_status_matches => 'Zgodny z pokojem';

  @override
  String get deck_mode_status_last_applied => 'Ostatnio zastosowany';

  @override
  String climate_open_device(String device) {
    return 'Otwórz $device';
  }

  @override
  String overlay_more_rows(int count) {
    return '+$count więcej';
  }

  @override
  String get overlay_try_again => 'Spróbuj ponownie';

  @override
  String get overlay_trying => 'Próbuję…';

  @override
  String get overlay_close => 'Zamknij';

  @override
  String get overlay_continue => 'Dalej';

  @override
  String get connection_banner_lost => 'Utracono połączenie. Łączenie ponownie';

  @override
  String get connection_reconnecting_title => 'Ponowne łączenie z bramą';

  @override
  String get connection_still_trying_title => 'Wciąż próbuję się połączyć';

  @override
  String get connection_paused_message =>
      'Sterowanie jest wstrzymane. Wartości na ekranie mogą być nieaktualne.';

  @override
  String get connection_offline_title => 'Brak połączenia z bramą';

  @override
  String connection_offline_message(String time) {
    return 'Brak połączenia od ponad minuty. Ostatnie połączenie o $time. Panel nadal próbuje w tle.';
  }

  @override
  String get connection_offline_message_unknown =>
      'Brak połączenia od ponad minuty. Panel nadal próbuje w tle.';

  @override
  String get connection_gateway_setup => 'Ustawienia bramy';

  @override
  String get connection_auth_title => 'Brama nie akceptuje już tego panelu';

  @override
  String get connection_auth_message =>
      'Jego dostęp został usunięty lub brama została zresetowana. Skonfiguruj panel ponownie, aby się połączyć.';

  @override
  String get connection_auth_setup => 'Skonfiguruj bramę';

  @override
  String get connection_network_title => 'Nie można połączyć się z bramą';

  @override
  String get connection_network_message =>
      'Połączenie z bramą nie powiodło się. Sprawdź sieć panelu i czy brama jest włączona.';

  @override
  String get connection_server_title => 'Brama jest niedostępna';

  @override
  String get connection_server_message =>
      'Usługa bramy nie może teraz obsłużyć panelu. Być może trwa ponowne uruchamianie lub konserwacja.';

  @override
  String get system_restart_running_title => 'Ponowne uruchamianie panelu';

  @override
  String get system_gateway_restart_running_title =>
      'Ponowne uruchamianie bramy';

  @override
  String get system_restart_running_message =>
      'Potrwa to około minuty. Reszta domu działa dalej.';

  @override
  String get system_all_in_one_restart_running_message =>
      'Potrwa to około minuty. Panel pełni też funkcję bramy, więc do jego powrotu nie da się sterować domem.';

  @override
  String get system_gateway_restart_running_message =>
      'Do powrotu bramy panel nie może sterować domem. Połączy się ponownie sam.';

  @override
  String get system_power_off_running_title => 'Wyłączanie';

  @override
  String get system_gateway_power_off_running_title => 'Wyłączanie bramy';

  @override
  String get system_power_off_running_message =>
      'Ekran zgaśnie za kilka sekund. Reszta domu działa dalej.';

  @override
  String get system_all_in_one_power_off_running_message =>
      'Ekran zgaśnie za kilka sekund. Panel pełni też funkcję bramy, więc nie da się sterować domem, dopóki nie zostanie ponownie włączony.';

  @override
  String get system_gateway_power_off_running_message =>
      'Panel nie może sterować domem, dopóki brama nie zostanie ponownie włączona.';

  @override
  String get system_reset_running_title => 'Resetowanie panelu';

  @override
  String get system_gateway_reset_running_title => 'Resetowanie bramy';

  @override
  String get system_reset_running_message =>
      'Ustawienia tego panelu są usuwane. Nie wyłączaj go. Potrwa to około dwóch minut.';

  @override
  String get system_all_in_one_reset_running_message =>
      'Ustawienia tego panelu i bramy, którą obsługuje, są usuwane. Nie wyłączaj go. Potrwa to około dwóch minut.';

  @override
  String get system_gateway_reset_running_message =>
      'Ustawienia bramy są usuwane. Nie wyłączaj jej.';

  @override
  String get system_reset_done_title => 'Panel zresetowany';

  @override
  String get system_gateway_reset_done_title => 'Brama zresetowana';

  @override
  String get system_reset_done_message =>
      'Ponownie zapyta o bramę i pomieszczenie.';

  @override
  String get system_all_in_one_reset_done_message =>
      'Panel i brama, którą obsługuje, mają znowu ustawienia fabryczne. Skonfiguruj je ponownie, aby sterować domem.';

  @override
  String get system_gateway_reset_done_message =>
      'Brama ma znowu ustawienia fabryczne. Gdy zostanie skonfigurowana, połącz z nią ponownie ten panel.';

  @override
  String get system_restart_failed_title =>
      'Ponowne uruchomienie panelu nie powiodło się';

  @override
  String get system_gateway_restart_failed_title =>
      'Ponowne uruchomienie bramy nie powiodło się';

  @override
  String get system_power_off_failed_title =>
      'Wyłączanie panelu nie powiodło się';

  @override
  String get system_gateway_power_off_failed_title =>
      'Wyłączanie bramy nie powiodło się';

  @override
  String get system_action_failed_message =>
      'Operacja zakończyła się błędem, zanim się skończyła.';

  @override
  String get system_reset_failed_title => 'Reset panelu nie został ukończony';

  @override
  String get system_gateway_reset_failed_title =>
      'Reset bramy nie został ukończony';

  @override
  String get system_reset_failed_message =>
      'Niektóre ustawienia mogły już zostać usunięte. Sprawdź je, zanim przejdziesz dalej.';

  @override
  String get system_gateway_reset_failed_message =>
      'Niektóre ustawienia bramy mogły już zostać usunięte. Sprawdź je, zanim przejdziesz dalej.';

  @override
  String get suggestion_dismiss => 'Odrzuć';

  @override
  String get suggestion_apply_failed => 'Nie udało się zastosować';

  @override
  String get suggestion_try_again => 'Spróbuj ponownie';

  @override
  String get security_ring_alarm => 'Alarm';

  @override
  String get security_ring_entry_delay => 'Opóźnienie wejścia';

  @override
  String get security_ring_silenced => 'Alarm wyciszony';

  @override
  String get security_ring_armed_home => 'Uzbrojony w domu';

  @override
  String get security_ring_armed_away => 'Uzbrojony poza domem';

  @override
  String get security_ring_armed_night => 'Uzbrojony na noc';

  @override
  String get security_ring_disarmed => 'Rozbrojony';

  @override
  String get security_ring_no_data => 'Brak danych';

  @override
  String security_ring_points_open(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count wejść jest otwartych',
      few: '$count wejścia są otwarte',
      one: '1 wejście jest otwarte',
    );
    return '$_temp0';
  }

  @override
  String security_ring_points_closed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Wszystkie $count wejść zamkniętych',
      few: 'Wszystkie $count wejścia zamknięte',
      one: 'Wejście jest zamknięte',
    );
    return '$_temp0';
  }

  @override
  String security_tab_alerts_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Alerty, $count nowych',
      few: 'Alerty, $count nowe',
      one: 'Alerty, 1 nowy',
    );
    return '$_temp0';
  }

  @override
  String get security_point_open => 'Otwarte';

  @override
  String get security_point_closed => 'Zamknięte';

  @override
  String get security_point_locked => 'Zablokowane';

  @override
  String get security_point_unlocked => 'Odblokowane';

  @override
  String get security_point_offline => 'Offline';

  @override
  String get security_point_no_data => 'Brak danych';

  @override
  String get security_points_empty_title => 'Brak drzwi i okien';

  @override
  String get security_points_empty_message =>
      'Wejścia pojawią się, gdy ta przestrzeń ma czujniki drzwi lub okien.';

  @override
  String get security_alerts_empty_title => 'Brak alertów';

  @override
  String get security_alerts_empty_message => 'Nic nie wymaga uwagi.';

  @override
  String get security_events_empty_title => 'Jeszcze nic się nie wydarzyło';

  @override
  String get security_events_empty_message =>
      'Tu pojawią się zmiany uzbrojenia, alarmy i alerty.';

  @override
  String get security_list_failed_title => 'Lista się nie wczytała';

  @override
  String get security_acknowledge => 'Potwierdź';

  @override
  String get security_acknowledge_all => 'Potwierdź wszystkie';

  @override
  String get security_acknowledged => 'Potwierdzony';

  @override
  String security_acknowledge_alert(String alert) {
    return 'Potwierdź: $alert';
  }

  @override
  String get security_events_refresh => 'Odśwież zdarzenia';

  @override
  String get security_back_to_alarm => 'Wróć do stanu alarmu';

  @override
  String entry_locks_count(int locked, int total) {
    return 'Zamknięte $locked z $total';
  }

  @override
  String get entry_house_modes_not_set =>
      'Tryby domu: skonfiguruj w panelu administracyjnym';

  @override
  String get thermostat_details => 'Szczegóły';

  @override
  String get thermostat_details_show => 'Pokaż szczegóły';

  @override
  String get thermostat_details_hide => 'Ukryj szczegóły';

  @override
  String get thermostat_details_now => 'Teraz';

  @override
  String get thermostat_details_last_command => 'Ostatnie polecenie';

  @override
  String get thermostat_details_installers => 'Dla instalatorów';

  @override
  String get thermostat_details_doing => 'Działanie';

  @override
  String get thermostat_details_target => 'Cel';

  @override
  String get thermostat_details_mode => 'Tryb';

  @override
  String get thermostat_details_room => 'Temperatura w pokoju';

  @override
  String get thermostat_details_reported_mode => 'Tryb na termostacie';

  @override
  String get thermostat_details_reported_heating =>
      'Cel grzania na termostacie';

  @override
  String get thermostat_details_reported_cooling =>
      'Cel chłodzenia na termostacie';

  @override
  String get thermostat_details_last_report => 'Ostatni raport';

  @override
  String get thermostat_details_request => 'Żądanie';

  @override
  String get thermostat_details_link => 'Powiązanie';

  @override
  String get thermostat_details_integration => 'Integracja';

  @override
  String get thermostat_details_regulation => 'Regulacja';

  @override
  String get thermostat_details_reported => 'Zgłoszone';

  @override
  String get thermostat_regulation_native => 'Przez sam termostat, w °C';

  @override
  String get thermostat_link_bound => 'Powiązany';

  @override
  String get thermostat_link_releasing => 'Zwalnianie';

  @override
  String get thermostat_link_released => 'Zwolniony';

  @override
  String get thermostat_request_answered => 'Odpowiedziano';

  @override
  String get thermostat_request_interrupted => 'Przerwano';

  @override
  String get thermostat_answer_accepted => 'Przyjęto';

  @override
  String get thermostat_answer_unknown => 'Brak odpowiedzi';

  @override
  String get thermostat_heating_target => 'Cel grzania';

  @override
  String get thermostat_cooling_target => 'Cel chłodzenia';

  @override
  String get thermostat_activity_idle => 'Bezczynny';

  @override
  String get thermostat_inside_range => 'W zakresie · nic do zrobienia';

  @override
  String thermostat_keeping_range(String low, String high) {
    return 'Utrzymuje $low–$high';
  }

  @override
  String get thermostat_sent_waiting => 'Wysłano · czekam na termostat';

  @override
  String get thermostat_result_unknown => 'Wynik nieznany';

  @override
  String get thermostat_note_stale =>
      'Brak danych z termostatu. Sterowanie jest wstrzymane.';

  @override
  String get thermostat_note_unknown =>
      'Termostat nie odpowiedział. Zmiana mogła nie zostać ustawiona.';

  @override
  String get thermostat_note_refused => 'Termostat odrzucił zmianę.';

  @override
  String get thermostat_note_changed => 'Zmieniono poza panelem';

  @override
  String get thermostat_note_crossed =>
      'Cel ogrzewania musi być poniżej celu chłodzenia. Zmień go, aby ustawić zakres.';

  @override
  String get thermostat_note_start_range =>
      'Ustaw cel ogrzewania i cel chłodzenia, aby ustawić zakres.';

  @override
  String get thermostat_reason_offline => 'Termostat jest offline';

  @override
  String get thermostat_reason_link =>
      'Połączenie z urządzeniem nie jest gotowe';

  @override
  String get thermostat_reason_stale => 'Ostatni raport jest zbyt stary';

  @override
  String get thermostat_reason_no_data => 'Termostat nie wysyła danych';

  @override
  String get thermostat_reason_busy => 'Poprzednie polecenie wciąż trwa';

  @override
  String get thermostat_note_unlinked =>
      'Ten termostat nie jest powiązany ze swoim urządzeniem. Sprawdź go w panelu administracyjnym.';

  @override
  String get thermostat_check_again => 'Sprawdź ponownie';

  @override
  String get thermostat_turn_on => 'Włącz';

  @override
  String thermostat_off_latch(String time) {
    return 'Wyłączono tutaj o $time. Pozostanie wyłączony, dopóki ktoś go nie włączy.';
  }

  @override
  String get thermostat_presets_label => 'Ustawienie komfortu';

  @override
  String get thermostat_override_label => 'Nadpisanie';

  @override
  String thermostat_override_holding(String temperature, String time) {
    return 'Utrzymuje $temperature do $time';
  }

  @override
  String thermostat_override_change(String label) {
    return '$label. Zmień czas';
  }

  @override
  String thermostat_keep_for(String temperature) {
    return 'Utrzymuj $temperature przez';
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
      other: '$count godzin',
      few: '$count godziny',
      one: '1 godzina',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_until(String duration, String time) {
    return '$duration · do $time';
  }

  @override
  String get thermostat_back => 'Wstecz';

  @override
  String get thermostat_keep => 'Utrzymaj';

  @override
  String thermostat_rail_mode(String mode) {
    return 'Tryb: $mode';
  }

  @override
  String thermostat_child_lock_state(String state) {
    return 'Blokada rodzicielska: $state';
  }

  @override
  String get thermostat_off_latch_held =>
      'Wyłączony. Pozostanie wyłączony, dopóki ktoś go nie włączy.';

  @override
  String get thermostat_presets_paused => 'Ustawienia wstępne są wstrzymane';

  @override
  String thermostat_members_on(String activity, int on, int total) {
    return '$activity · włączone $on z $total';
  }

  @override
  String thermostat_override_short(String temperature, String time) {
    return '$temperature do $time';
  }

  @override
  String thermostat_override_uncertain(String temperature) {
    return 'Utrzymuje $temperature · koniec niepotwierdzony';
  }

  @override
  String thermostat_rail_presets(String preset) {
    return 'Ustawienie komfortu: $preset';
  }

  @override
  String get thermostat_note_floor =>
      'Podłoga jest zbyt ciepła. Ogrzewanie jest wstrzymane.';

  @override
  String get thermostat_note_locked =>
      'Sterowanie jest zablokowane. Odblokuj je, aby wprowadzić zmiany.';

  @override
  String thermostat_paused_because(String reason) {
    return 'Wstrzymano · $reason';
  }

  @override
  String get thermostat_details_why => 'Dlaczego';

  @override
  String get thermostat_details_controller => 'Regulator';

  @override
  String get thermostat_details_floor => 'Temperatura podłogi';

  @override
  String thermostat_details_member_floor(String name) {
    return '$name · podłoga';
  }

  @override
  String thermostat_details_member_dew(String name) {
    return '$name · punkt rosy';
  }

  @override
  String get thermostat_details_sensor_room => 'Czujnik pokojowy';

  @override
  String get thermostat_details_sensor_floor => 'Czujnik podłogowy';

  @override
  String get thermostat_details_sensor_contact => 'Kontaktron okienny';

  @override
  String get thermostat_controller_ready => 'Gotowy';

  @override
  String get thermostat_controller_paused => 'Wstrzymany';

  @override
  String get thermostat_controller_draft => 'Nieskonfigurowany';

  @override
  String get thermostat_controller_not_ready => 'Niegotowy';

  @override
  String get thermostat_member_on => 'Włączony';

  @override
  String get thermostat_member_off => 'Wyłączony';

  @override
  String get thermostat_member_missing => 'Brak';

  @override
  String get thermostat_member_unchecked => 'niesprawdzony';

  @override
  String get thermostat_guard_floor => 'ochrona podłogi';

  @override
  String get thermostat_guard_dew => 'ochrona punktu rosy';

  @override
  String thermostat_sensor_fresh(int seconds) {
    return 'Aktualny, $seconds s temu';
  }

  @override
  String get thermostat_sensor_fresh_now => 'Aktualny';

  @override
  String get thermostat_sensor_stale => 'Zbyt stary';

  @override
  String get thermostat_sensor_missing => 'Brak';

  @override
  String get thermostat_sensor_unusable => 'Nieużyteczny';

  @override
  String get thermostat_why_off => 'Wyłączony';

  @override
  String get thermostat_why_window => 'Okno jest otwarte';

  @override
  String get thermostat_why_dew => 'Ochrona punktu rosy';

  @override
  String get thermostat_why_floor => 'Podłoga zbyt ciepła';

  @override
  String get thermostat_why_sensor => 'Czujnik nie wysyła danych';

  @override
  String get thermostat_why_starting => 'Oczekiwanie na uruchomienie systemu';

  @override
  String get thermostat_why_setup =>
      'Wymaga konfiguracji w panelu administracyjnym';

  @override
  String climate_comfort_badge(String preset) {
    return 'Ustawienie komfortu: $preset. Zmień';
  }

  @override
  String get thermostat_details_relay => 'Przekaźnik';

  @override
  String get thermostat_override_end => 'Zakończ nadpisanie';

  @override
  String get thermostat_guard_sensor => 'brak danych z czujnika';

  @override
  String get thermostat_guard_setup => 'wymaga konfiguracji';

  @override
  String get energy_whole_home => 'Energia całego domu';

  @override
  String get energy_used_today => 'Zużyto dziś';

  @override
  String get energy_used_week => 'Zużyto w tym tygodniu';

  @override
  String get energy_used_month => 'Zużyto w tym miesiącu';

  @override
  String energy_state_used(String value) {
    return 'Zużyto $value';
  }

  @override
  String energy_net_exported(String value) {
    return '$value oddano do sieci';
  }

  @override
  String energy_net_imported(String value) {
    return '$value pobrano z sieci';
  }

  @override
  String get energy_loading_today => 'Wczytywanie dzisiejszych danych';

  @override
  String get energy_loading_week => 'Wczytywanie tego tygodnia';

  @override
  String get energy_loading_month => 'Wczytywanie tego miesiąca';

  @override
  String get energy_no_data_today => 'Brak danych za dziś';

  @override
  String get energy_no_data_week => 'Brak danych za ten tydzień';

  @override
  String get energy_no_data_month => 'Brak danych za ten miesiąc';

  @override
  String get energy_state_failed => 'Nie udało się wczytać';

  @override
  String get energy_load_failed_title => 'Nie wczytano danych energii';

  @override
  String get energy_produced => 'Wyprodukowano';

  @override
  String get energy_legend_used => 'Zużyto';

  @override
  String get energy_comparison_same_short => 'Tyle samo';

  @override
  String get energy_no_data_title => 'Brak danych o energii';

  @override
  String get energy_no_data_message => 'W tym okresie nic nie zarejestrowano.';

  @override
  String energy_range_change(String range) {
    return 'Zakres: $range. Zmień';
  }

  @override
  String get energy_load_failed_message =>
      'Sprawdź połączenie i spróbuj ponownie.';

  @override
  String energy_net_surplus(String value) {
    return '$value nadwyżki';
  }

  @override
  String energy_net_deficit(String value) {
    return '$value niedoboru';
  }

  @override
  String get energy_legend_imported => 'Pobrano z sieci';

  @override
  String get energy_legend_exported => 'Oddano do sieci';

  @override
  String sensors_state_all_reporting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count czujnika',
      many: '$count czujników',
      few: '$count czujniki',
      one: '1 czujnik',
    );
    return '$_temp0 · wszystkie raportują';
  }

  @override
  String sensors_state_not_reporting(int count, int silent) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count czujnika',
      many: '$count czujników',
      few: '$count czujniki',
      one: '1 czujnik',
    );
    return '$_temp0 · nie raportuje: $silent';
  }

  @override
  String sensors_state_alerts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count alertu',
      many: '$count alertów',
      few: '$count alerty',
      one: '1 alert',
    );
    return '$_temp0';
  }

  @override
  String get sensors_filter_title => 'Pokaż';

  @override
  String sensors_filter_change(String category) {
    return 'Filtr kategorii: $category';
  }

  @override
  String get sensors_filter_air_quality => 'Jakość powietrza';

  @override
  String get sensors_filter_presence => 'Obecność';

  @override
  String get sensors_load_failed_title => 'Czujniki się nie wczytały';

  @override
  String get media_check_again => 'Sprawdź ponownie';

  @override
  String get media_load_failed_title => 'Multimedia się nie wczytały';

  @override
  String get media_state_reconnecting => 'Ponowne łączenie';

  @override
  String get media_state_unavailable => 'Niedostępne';

  @override
  String media_names_and(String names, String last) {
    return '$names i $last';
  }

  @override
  String media_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzenia nie odpowiedziało',
      many: '$count urządzeń nie odpowiedziało',
      few: '$count urządzenia nie odpowiedziały',
      one: '1 urządzenie nie odpowiedziało',
    );
    return '$_temp0';
  }

  @override
  String media_offline_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzenia offline',
      many: '$count urządzeń offline',
      few: '$count urządzenia offline',
      one: '1 urządzenie offline',
    );
    return '$_temp0';
  }

  @override
  String get media_turn_off_failed => 'Multimedia się nie wyłączyły';

  @override
  String get media_turn_everything_off => 'Wyłącz wszystko';

  @override
  String get media_room_devices => 'Multimedia w tym pokoju';

  @override
  String media_room_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzenia',
      many: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return '$_temp0';
  }

  @override
  String get media_activity_title => 'Aktywność';

  @override
  String media_activity_change(String activity) {
    return 'Aktywność: $activity. Zmień';
  }

  @override
  String get media_playing_on => 'Odtwarzanie na';

  @override
  String media_source_named(String source) {
    return 'Źródło $source';
  }

  @override
  String get media_step_done => 'Gotowe';

  @override
  String get media_step_working => 'W toku';

  @override
  String get media_step_waiting => 'Oczekuje';

  @override
  String get media_step_no_answer => 'Brak odpowiedzi';

  @override
  String get media_step_skipped => 'Pominięto';

  @override
  String media_step_power_on(String device) {
    return 'Włącz $device';
  }

  @override
  String media_step_input(String input) {
    return 'Ustaw wejście na $input';
  }

  @override
  String media_step_volume(String volume) {
    return 'Ustaw głośność na $volume %';
  }

  @override
  String get media_details => 'Szczegóły';

  @override
  String get media_role_display => 'Obraz';

  @override
  String get media_role_audio => 'Dźwięk';

  @override
  String get media_role_source => 'Źródło';

  @override
  String get media_progress => 'Pozycja odtwarzania';

  @override
  String media_progress_value(String position, String duration) {
    return '$position z $duration';
  }

  @override
  String get media_stop => 'Zatrzymaj';

  @override
  String media_remote_for(String device) {
    return 'Pilot do $device';
  }

  @override
  String media_activity_not_started(String activityName) {
    return '$activityName: nie uruchomiono';
  }

  @override
  String media_activity_unconfirmed(String activityName) {
    return '$activityName: uruchomienie niepotwierdzone';
  }

  @override
  String get media_turn_off_unconfirmed => 'Wyłączenie niepotwierdzone';

  @override
  String get media_gateway_error => 'Bramka nie dokończyła działania';

  @override
  String get sensor_detail_reporting => 'Raportuje';

  @override
  String sensor_detail_last_update(String time) {
    return 'Ostatni odczyt $time';
  }

  @override
  String sensor_detail_up_hour(String change) {
    return 'W ostatniej godzinie o $change więcej';
  }

  @override
  String sensor_detail_down_hour(String change) {
    return 'W ostatniej godzinie o $change mniej';
  }

  @override
  String get sensor_detail_steady_hour => 'Bez zmian w ostatniej godzinie';

  @override
  String sensor_detail_since(String time) {
    return 'Od $time';
  }

  @override
  String get sensor_range_hour => 'Ostatnia godzina';

  @override
  String get sensor_range_day => 'Ostatnie 24 godziny';

  @override
  String get sensor_range_week => 'Ostatnie 7 dni';

  @override
  String get sensor_range_month => 'Ostatnie 30 dni';

  @override
  String get sensor_events_all => 'Wszystkie zdarzenia';

  @override
  String get sensor_event_first => 'Pierwszy znany odczyt';

  @override
  String get sensor_history_unchanged => 'Brak zmian w tym okresie';

  @override
  String get sensor_history_empty => 'Brak historii dla tego okresu';

  @override
  String get sensor_history_failed => 'Historia się nie wczytała';

  @override
  String get device_state_running => 'Pracuje';

  @override
  String get device_state_idle => 'Bezczynne';

  @override
  String get device_state_power_now => 'Moc teraz';

  @override
  String device_state_channels_count(int on, int total) {
    return '$on z $total';
  }

  @override
  String get device_state_channels_on => 'Włączone kanały';

  @override
  String device_state_channels_line(int on, int total) {
    return 'Włączone $on z $total';
  }

  @override
  String device_state_now(String value) {
    return 'Teraz $value';
  }

  @override
  String get device_state_fault => 'Usterka';

  @override
  String get device_state_none => 'Brak';

  @override
  String get device_state_tamper => 'Sabotaż';

  @override
  String get device_state_tampered => 'Naruszono';

  @override
  String get device_state_siren => 'Syrena';

  @override
  String get device_state_microphone => 'Mikrofon';

  @override
  String get device_state_last_event => 'Ostatnie zdarzenie';

  @override
  String get device_state_last_ring => 'Ostatni dzwonek';

  @override
  String get device_state_properties => 'Właściwości';

  @override
  String get device_state_manufacturer => 'Producent';

  @override
  String get device_state_model => 'Model';

  @override
  String get device_state_serial => 'Numer seryjny';

  @override
  String get device_state_firmware => 'Firmware';

  @override
  String get device_state_hardware => 'Sprzęt';

  @override
  String get device_state_signal => 'Sygnał';

  @override
  String get device_state_connection => 'Połączenie';

  @override
  String get device_state_connection_wired => 'Przewodowe';

  @override
  String get device_state_mode_auto => 'Automatyczny';

  @override
  String get device_state_mode_spot => 'Punktowy';

  @override
  String get device_state_mode_manual => 'Ręczny';

  @override
  String get device_state_mode_scheduled => 'Według harmonogramu';

  @override
  String get input_event_pressed => 'Naciśnięto';

  @override
  String get input_event_long => 'Długie naciśnięcie';

  @override
  String get input_event_double => 'Podwójne naciśnięcie';

  @override
  String get input_event_triple => 'Potrójne naciśnięcie';

  @override
  String get input_event_down => 'Przytrzymano';

  @override
  String get input_event_up => 'Zwolniono';

  @override
  String get input_list => 'Wejścia';

  @override
  String input_read_only(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count wejścia',
      many: '$count wejść',
      few: '$count wejścia',
      one: '1 wejście',
    );
    return 'Tylko odczyt · $_temp0';
  }

  @override
  String get valve_open_action => 'Otwórz zawór';

  @override
  String get valve_close_action => 'Zamknij zawór';

  @override
  String valve_open_confirm_title(String name) {
    return 'Otworzyć $name?';
  }

  @override
  String get valve_open_confirm_message =>
      'Woda popłynie zaraz po otwarciu zaworu.';

  @override
  String get sprinkler_run => 'Uruchom';

  @override
  String sprinkler_run_minutes(int minutes) {
    return 'Uruchom na $minutes min';
  }

  @override
  String sprinkler_run_confirm_title(String name) {
    return 'Uruchomić $name?';
  }

  @override
  String get sprinkler_run_confirm_message =>
      'Będzie działać, dopóki go nie zatrzymasz.';

  @override
  String sprinkler_remaining(int minutes) {
    return 'pozostało $minutes min';
  }

  @override
  String get vacuum_start => 'Start';

  @override
  String get vacuum_cleaning => 'Sprząta';

  @override
  String get vacuum_vacuuming => 'Odkurza';

  @override
  String get vacuum_mopping => 'Mopuje';

  @override
  String get vacuum_docking => 'Wraca do stacji';

  @override
  String input_number(int number) {
    return 'Wejście $number';
  }

  @override
  String device_state_channel_number(int number) {
    return 'Kanał $number';
  }

  @override
  String get camera_state_available => 'Dostępna';

  @override
  String get camera_state_in_use => 'W użyciu';

  @override
  String get camera_state_unavailable => 'Niedostępna';

  @override
  String get camera_state_starting => 'Uruchamia się';

  @override
  String get camera_no_image => 'Brak obrazu';

  @override
  String get camera_under_a_minute_ago => 'mniej niż minutę temu';

  @override
  String get camera_detection_person => 'Osoba';

  @override
  String get camera_detection_vehicle => 'Pojazd';

  @override
  String get camera_detection_animal => 'Zwierzę';

  @override
  String get camera_detection_package => 'Paczka';

  @override
  String get camera_detection_license_plate => 'Tablica rejestracyjna';

  @override
  String get camera_detection_face => 'Twarz';

  @override
  String get camera_detection_object => 'Obiekt';

  @override
  String get camera_full_screen => 'Pełny ekran';

  @override
  String doorbell_ringing(String time) {
    return 'Dzwoni · $time';
  }

  @override
  String get doorbell_details => 'Szczegóły';

  @override
  String get doorbell_dismiss => 'Zamknij';

  @override
  String get sensor_label_flow => 'Przepływ';

  @override
  String get sensor_label_air_quality => 'Jakość powietrza';

  @override
  String input_age_minutes(int count) {
    return '$count min';
  }

  @override
  String input_age_hours(int count) {
    return '$count godz.';
  }

  @override
  String input_age_days(int count) {
    return '$count d';
  }

  @override
  String get group_refresh => 'Odśwież';

  @override
  String get group_members => 'Członkowie';

  @override
  String get group_options => 'Opcje';

  @override
  String group_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return 'Grupa · $_temp0';
  }

  @override
  String group_line_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return 'Grupa · $_temp0 · wł.';
  }

  @override
  String group_line_off(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń',
      few: '$count urządzenia',
      one: '1 urządzenie',
    );
    return 'Grupa · $_temp0 · wył.';
  }

  @override
  String group_line_some_on(int count, int total) {
    return 'Grupa · włączone $count z $total';
  }

  @override
  String group_line_reporting(int count, int total) {
    return 'Grupa · zgłasza się $count z $total';
  }

  @override
  String group_value_for_all(String value) {
    return '$value dla wszystkich';
  }

  @override
  String get group_average => 'Średnia włączonych świateł';

  @override
  String get group_turn_on => 'Włącz';

  @override
  String get group_turn_off => 'Wyłącz';

  @override
  String group_lights_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count świateł nie odpowiedziało',
      few: '$count światła nie odpowiedziały',
      one: '1 światło nie odpowiedziało',
    );
    return '$_temp0';
  }

  @override
  String group_devices_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count urządzeń nie odpowiedziało',
      few: '$count urządzenia nie odpowiedziały',
      one: '1 urządzenie nie odpowiedziało',
    );
    return '$_temp0';
  }

  @override
  String group_not_completed(int count, int total) {
    return 'nie ukończono $count z $total';
  }

  @override
  String get group_moving => 'W ruchu';

  @override
  String get group_member_removed => 'Usunięte urządzenie';

  @override
  String get group_member_unknown => 'Nieznane urządzenie';

  @override
  String get group_reason_missing => 'Urządzenie już nie istnieje';

  @override
  String get group_reason_power_unknown => 'Nie podaje, czy jest włączone';

  @override
  String get group_reason_no_report => 'Brak nowych danych';

  @override
  String get group_reason_incompatible => 'Nie pasuje do grupy';

  @override
  String get group_reason_not_calibrated => 'Nieskalibrowane';

  @override
  String get group_reason_repair => 'Wymaga naprawy w panelu administracyjnym';

  @override
  String get group_commands_some_off => 'Niektóre polecenia są niedostępne';

  @override
  String get group_commands_off => 'Polecenia są niedostępne';

  @override
  String get group_changed_note =>
      'Grupa została zmieniona. Odśwież, aby zobaczyć jej obecny stan.';

  @override
  String get group_load_failed => 'Nie udało się wczytać grupy';

  @override
  String get group_yes => 'Tak';

  @override
  String get group_no => 'Nie';

  @override
  String get virtual_measurement_quality_label => 'Jakość';

  @override
  String get virtual_measurement_result => 'Wynik';

  @override
  String get virtual_measurement_rounded => 'Zaokrąglone do';

  @override
  String device_mode_named(String mode) {
    return 'Tryb $mode';
  }

  @override
  String get device_target_humidity => 'Docelowa wilgotność';

  @override
  String get device_water_tank_empty => 'Pusty';

  @override
  String get device_water_tank_full => 'Pełny';

  @override
  String get device_water_tank_empty_warning => 'Pusty zbiornik wody';

  @override
  String get device_water_tank_full_warning => 'Pełny zbiornik wody';

  @override
  String get device_filter_warning => 'Wymień filtr';

  @override
  String get thermostat_fan_speed => 'Prędkość wentylatora';

  @override
  String thermostat_fan_state(String speed) {
    return 'wentylator: $speed';
  }

  @override
  String thermostat_rail_fan(String speed) {
    return 'Prędkość wentylatora: $speed';
  }

  @override
  String get heating_unit_output => 'Moc';

  @override
  String get lock_unlock_action => 'Odblokuj';

  @override
  String lock_unlock_confirm_title(String name) {
    return 'Odblokować $name?';
  }

  @override
  String lock_unlock_named(String name) {
    return 'Odblokuj $name';
  }

  @override
  String master_rooms_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pokoju',
      many: '$count pokoi',
      few: '$count pokoje',
      one: '1 pokój',
    );
    return '$_temp0';
  }

  @override
  String master_devices_online_of(int online, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: '$total urządzeń',
      one: '1 urządzenia',
    );
    return 'Online: $online z $_temp0';
  }

  @override
  String get master_devices_online => 'Urządzenia online';

  @override
  String master_room_online(int online, int total) {
    return '$online/$total online';
  }

  @override
  String get master_error_title => 'Dom się nie wczytał';

  @override
  String get master_error_message =>
      'Bramka odpowiedziała błędem. Spróbuj ponownie lub przesuń do Bezpieczeństwa.';

  @override
  String get master_no_rooms_title => 'Brak pokoi';

  @override
  String get master_no_rooms_message =>
      'Dodaj pokoje w aplikacji administratora, a pojawią się tutaj.';

  @override
  String get dashboard_empty_title => 'Na tej stronie nie ma jeszcze kafelków';

  @override
  String get dashboard_empty_message =>
      'Dodaj je do tej strony w panelu administracyjnym.';

  @override
  String get dashboard_cards_empty_title =>
      'Na tej stronie nie ma jeszcze kart';

  @override
  String get dashboard_cards_empty_message =>
      'Dodaj je do tej strony w panelu administracyjnym.';

  @override
  String get dashboard_missing_title => 'Ta strona już nie istnieje';

  @override
  String get dashboard_missing_message =>
      'Usunięto ją w panelu administracyjnym. Przesuń na inną stronę.';

  @override
  String get tile_device_missing => 'Nie znaleziono urządzenia';

  @override
  String get tile_scene_missing => 'Nie znaleziono sceny';

  @override
  String get tile_unsupported => 'Nieznany kafelek';

  @override
  String get tile_check_admin => 'Sprawdź w panelu administracyjnym';

  @override
  String get tile_scene_run => 'Uruchom';

  @override
  String get tile_scene_running => 'Uruchamianie…';

  @override
  String get tile_scene_active => 'Aktywna';

  @override
  String get tile_scene_off => 'Wyłączona';

  @override
  String get tile_open_details => 'otworzyć szczegóły';

  @override
  String tile_weather_open(String condition, String temperature) {
    return 'Pogoda, $condition, $temperature. Otwórz prognozę';
  }

  @override
  String get tile_weather_no_data => 'Brak danych pogodowych';

  @override
  String tile_weather_range(String high, String low) {
    return 'Maks. $high · min. $low';
  }

  @override
  String get tile_forecast_open => 'Prognoza. Otwórz prognozę';

  @override
  String get settings_close => 'Zamknij ustawienia';

  @override
  String get settings_display_settings_theme_light => 'Jasny';

  @override
  String get settings_display_settings_theme_dark => 'Ciemny';

  @override
  String settings_duration_seconds(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sekundy',
      many: '$count sekund',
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
      other: '$count minuty',
      many: '$count minut',
      few: '$count minuty',
      one: '1 minuta',
    );
    return '$_temp0';
  }

  @override
  String get settings_voice_activation_no_microphone =>
      'Ten panel nie ma mikrofonu';

  @override
  String get settings_voice_activation_microphone_off =>
      'Mikrofon jest wyłączony. Włącz go w ustawieniach Dźwięk';

  @override
  String get settings_voice_activation_status_unavailable => 'Niedostępne';

  @override
  String get settings_voice_activation_status_paused => 'Wstrzymane';

  @override
  String get settings_weather_settings_no_locations_title =>
      'Brak lokalizacji pogody';

  @override
  String get settings_weather_settings_no_locations_message =>
      'Dodaj lokalizację w aplikacji administracyjnej, aby ją tu wybrać.';

  @override
  String get settings_weather_settings_error_title =>
      'Nie wczytano lokalizacji pogody';

  @override
  String get settings_weather_settings_error_message =>
      'Nie udało się wczytać listy. Spróbuj ponownie.';

  @override
  String get settings_about_version => 'Wersja';

  @override
  String settings_about_memory_value(String used, String total) {
    return '$used z $total MB';
  }

  @override
  String get settings_about_error_title => 'Nie wczytano danych panelu';

  @override
  String get settings_about_error_message =>
      'Nie udało się ich wczytać. Sam panel działa dalej.';

  @override
  String get settings_maintenance_restart_button => 'Uruchom ponownie';

  @override
  String get settings_maintenance_factory_reset_button => 'Resetuj';

  @override
  String get settings_maintenance_factory_reset_confirm => 'Zresetuj panel';

  @override
  String get weather_detail_title => 'Pogoda';

  @override
  String get weather_detail_not_configured_message =>
      'Dodaj lokalizację pogody w aplikacji administracyjnej.';

  @override
  String get weather_detail_error_title => 'Pogoda się nie wczytała';

  @override
  String get weather_detail_error_message =>
      'Nie udało się jej wczytać. Spróbuj ponownie.';

  @override
  String get weather_detail_no_data_message =>
      'Pojawi się tutaj, gdy bramka ją wyśle.';

  @override
  String get weather_detail_feels_like => 'Odczuwalna';

  @override
  String get weather_detail_wind => 'Wiatr';

  @override
  String get weather_detail_humidity => 'Wilgotność';

  @override
  String weather_detail_sunrise_at(String time) {
    return 'Wschód $time';
  }

  @override
  String weather_detail_sunset_at(String time) {
    return 'Zachód $time';
  }

  @override
  String get startup_loading_title => 'Uruchamianie';

  @override
  String get discovery_select_found => 'Znaleziono je w Twojej sieci.';

  @override
  String get discovery_list_label => 'Bramki';

  @override
  String get room_selection_hint =>
      'Strefy i panele dla całego domu przypisuje się w aplikacji administracyjnej.';

  @override
  String get room_selection_list_label => 'Pokoje';

  @override
  String get room_selection_check_again => 'Sprawdź ponownie';

  @override
  String get room_selection_check_failed =>
      'Nie udało się wczytać pokojów. Spróbuj ponownie.';

  @override
  String get signage_default_title => 'Tablica informacyjna';

  @override
  String get signage_announcements => 'Ogłoszenia';

  @override
  String get signage_announcements_empty => 'Brak aktualnych ogłoszeń';

  @override
  String get signage_announcements_empty_hint =>
      'Nowe ogłoszenia pojawią się tutaj.';

  @override
  String get signage_announcements_not_set_up =>
      'Ogłoszenia nie są skonfigurowane';
}
