// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Spanish Castilian (`es`).
class AppLocalizationsEs extends AppLocalizations {
  AppLocalizationsEs([String locale = 'es']) : super(locale);

  @override
  String get value_not_available => 'N/D';

  @override
  String get value_not_set => 'No configurado';

  @override
  String get value_loading => 'Cargando';

  @override
  String get information => 'Información';

  @override
  String get warning => 'Advertencia';

  @override
  String get error => 'Error';

  @override
  String get action_failed => 'No se pudo procesar la acción';

  @override
  String get action_retry => 'Reintentar';

  @override
  String domain_data_load_failed(String domain) {
    return 'Error al cargar $domain';
  }

  @override
  String get domain_data_load_failed_description =>
      'No se pudieron obtener los datos. Compruebe su conexión e inténtelo de nuevo.';

  @override
  String get domain_not_configured_subtitle => 'No configurado';

  @override
  String get services_not_available => 'Servicios no disponibles';

  @override
  String get button_ok => 'Aceptar';

  @override
  String get button_cancel => 'Cancelar';

  @override
  String get button_close => 'Cerrar';

  @override
  String get button_confirm => 'Confirmar';

  @override
  String get button_done => 'Hecho';

  @override
  String get unit_system_default => 'Predeterminado del sistema';

  @override
  String get unit_celsius => 'Celsius (°C)';

  @override
  String get unit_fahrenheit => 'Fahrenheit (°F)';

  @override
  String get unit_wind_speed_ms => 'Metros por segundo (m/s)';

  @override
  String get unit_wind_speed_kmh => 'Kilómetros por hora (km/h)';

  @override
  String get unit_wind_speed_mph => 'Millas por hora (mph)';

  @override
  String get unit_wind_speed_knots => 'Nudos (kn)';

  @override
  String get unit_pressure_hpa => 'Hectopascal (hPa)';

  @override
  String get unit_pressure_mbar => 'Milibar (mbar)';

  @override
  String get unit_pressure_inhg => 'Pulgadas de mercurio (inHg)';

  @override
  String get unit_pressure_mmhg => 'Milímetros de mercurio (mmHg)';

  @override
  String get unit_precipitation_mm => 'Milímetros (mm)';

  @override
  String get unit_precipitation_inches => 'Pulgadas (in)';

  @override
  String get unit_distance_km => 'Kilómetros (km)';

  @override
  String get unit_distance_miles => 'Millas (mi)';

  @override
  String get unit_distance_meters => 'Metros (m)';

  @override
  String get unit_distance_feet => 'Pies (ft)';

  @override
  String get time_format_12h => '12 horas';

  @override
  String get time_format_24h => '24 horas';

  @override
  String get day_monday => 'Lunes';

  @override
  String get day_tuesday => 'Martes';

  @override
  String get day_wednesday => 'Miércoles';

  @override
  String get day_thursday => 'Jueves';

  @override
  String get day_friday => 'Viernes';

  @override
  String get day_saturday => 'Sábado';

  @override
  String get day_sunday => 'Domingo';

  @override
  String get day_monday_short => 'Lun';

  @override
  String get day_tuesday_short => 'Mar';

  @override
  String get day_wednesday_short => 'Mié';

  @override
  String get day_thursday_short => 'Jue';

  @override
  String get day_friday_short => 'Vie';

  @override
  String get day_saturday_short => 'Sáb';

  @override
  String get day_sunday_short => 'Dom';

  @override
  String get message_error_device_not_found_title =>
      '¡Dispositivo no encontrado!';

  @override
  String get message_error_device_not_found_description =>
      'No se pudo encontrar el dispositivo solicitado en la aplicación.';

  @override
  String get device_status_offline => 'Sin conexión';

  @override
  String get device_offline_message => 'El dispositivo está sin conexión';

  @override
  String get device_offline_title => 'Dispositivo sin conexión';

  @override
  String get device_offline_description =>
      'No se puede comunicar con este dispositivo. Compruebe que esté encendido y conectado a la red.';

  @override
  String get device_offline_retry => 'Reintentar conexión';

  @override
  String device_offline_last_seen(String time) {
    return 'Visto por última vez $time';
  }

  @override
  String device_offline_line(String time) {
    return 'Sin conexión · visto por última vez $time';
  }

  @override
  String get device_offline_paused =>
      'Los controles están en pausa hasta que vuelva el dispositivo';

  @override
  String get device_offline_paused_short => 'Controles en pausa';

  @override
  String get device_channels => 'Canales';

  @override
  String get device_detail_no_controls => 'Este dispositivo no tiene controles';

  @override
  String get lighting_group_command => 'Orden de grupo';

  @override
  String get media_status_paused => 'En pausa';

  @override
  String get media_status_stopped => 'Detenido';

  @override
  String get media_muted => 'Silenciado';

  @override
  String get media_brightness => 'Brillo';

  @override
  String get control_decrease => 'Disminuir';

  @override
  String get control_increase => 'Aumentar';

  @override
  String mode_chip_label(String title, String mode) {
    return '$title: $mode';
  }

  @override
  String get mode_title_lights => 'Modo de luces';

  @override
  String get mode_title_climate => 'Modo de clima';

  @override
  String get mode_title_shading => 'Modo de sombreado';

  @override
  String get mode_title_energy => 'Rango de energía';

  @override
  String dial_now(String value) {
    return 'Ahora $value';
  }

  @override
  String get dial_heat_setpoint => 'Consigna de calefacción';

  @override
  String get dial_cool_setpoint => 'Consigna de refrigeración';

  @override
  String get dial_target_temperature => 'Temperatura objetivo';

  @override
  String get dial_target_value => 'Valor objetivo';

  @override
  String get control_state_pending => 'Enviando';

  @override
  String get control_state_unconfirmed => 'Sin confirmar';

  @override
  String devices_offline_skipped(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Se omitieron $count dispositivos sin conexión',
      one: 'Se omitió 1 dispositivo sin conexión',
    );
    return '$_temp0';
  }

  @override
  String get all_devices_offline => 'Todos los dispositivos están sin conexión';

  @override
  String get time_ago_just_now => 'ahora mismo';

  @override
  String time_ago_minutes(int count) {
    return 'hace $count min';
  }

  @override
  String time_ago_hours(int count) {
    return 'hace $count h';
  }

  @override
  String time_ago_days(int count) {
    return 'hace $count d';
  }

  @override
  String time_ago_medium_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'hace $count minutos',
      one: 'hace 1 minuto',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'hace $count horas',
      one: 'hace 1 hora',
    );
    return '$_temp0';
  }

  @override
  String time_ago_medium_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'hace $count días',
      one: 'hace 1 día',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'hace $count minutos',
      one: 'hace 1 minuto',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_hours_minutes(int hours, int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours horas',
      one: '1 hora',
    );
    String _temp1 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: '$minutes minutos',
      one: '1 minuto',
    );
    return 'hace $_temp0 $_temp1';
  }

  @override
  String time_ago_full_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'hace $count horas',
      one: 'hace 1 hora',
    );
    return '$_temp0';
  }

  @override
  String time_ago_full_days_hours(int days, int hours) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days días',
      one: '1 día',
    );
    String _temp1 = intl.Intl.pluralLogic(
      hours,
      locale: localeName,
      other: '$hours horas',
      one: '1 hora',
    );
    return 'hace $_temp0 $_temp1';
  }

  @override
  String time_ago_full_days(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'hace $count días',
      one: 'hace 1 día',
    );
    return '$_temp0';
  }

  @override
  String get device_config_issue => 'Problema de configuración';

  @override
  String get device_details => 'Detalles del dispositivo';

  @override
  String get electrical_energy_consumption_title => 'Consumo de energía';

  @override
  String get electrical_energy_consumption_description =>
      'Energía total consumida a lo largo del tiempo';

  @override
  String get electrical_energy_average_power_title => 'Potencia media';

  @override
  String get electrical_energy_average_power_description =>
      'Potencia media consumida durante el último intervalo de informe';

  @override
  String get electrical_generation_production_title => 'Producción de energía';

  @override
  String get electrical_generation_production_description =>
      'Energía total producida por la fuente de generación';

  @override
  String get electrical_generation_power_title => 'Potencia de generación';

  @override
  String get electrical_generation_power_description =>
      'Potencia actual de salida de la fuente de generación';

  @override
  String get electrical_power_current_title => 'Corriente';

  @override
  String get electrical_power_current_description =>
      'Cuánta electricidad está fluyendo';

  @override
  String get electrical_power_voltage_title => 'Tensión';

  @override
  String get electrical_power_voltage_description =>
      'La intensidad de la electricidad';

  @override
  String get electrical_power_power_title => 'Potencia';

  @override
  String get electrical_power_power_description =>
      'Cuánta energía se está consumiendo';

  @override
  String get electrical_power_frequency_title => 'Frecuencia';

  @override
  String get electrical_power_frequency_description =>
      'Estabilidad de la electricidad';

  @override
  String get electrical_power_over_current_title => 'Sobrecorriente';

  @override
  String get electrical_power_over_current_description =>
      'Advertencia: Demasiada corriente fluyendo';

  @override
  String get electrical_power_over_voltage_title => 'Sobretensión';

  @override
  String get electrical_power_over_voltage_description =>
      'Advertencia: La electricidad es demasiado fuerte';

  @override
  String get electrical_power_over_power_title => 'Sobrepotencia';

  @override
  String get electrical_power_over_power_description =>
      'Advertencia: El consumo de energía es demasiado alto';

  @override
  String get light_state_on => 'Enc.';

  @override
  String get light_state_on_description => 'La luz está encendida';

  @override
  String get light_state_off => 'Apagado';

  @override
  String get light_state_failed => 'Error';

  @override
  String get light_state_off_description => 'La luz está apagada';

  @override
  String get light_state_brightness_description => 'Brillo actual';

  @override
  String get light_state_mixed_description =>
      'Los dispositivos tienen valores diferentes';

  @override
  String get light_state_syncing_description => 'Sincronizando dispositivos...';

  @override
  String get light_state_not_synced_description =>
      'Los dispositivos no están sincronizados';

  @override
  String get light_role_main => 'Principal';

  @override
  String get light_role_task => 'Trabajo';

  @override
  String get light_role_ambient => 'Ambiente';

  @override
  String get light_role_accent => 'Acento';

  @override
  String get light_role_night => 'Nocturna';

  @override
  String get light_role_other => 'Otras';

  @override
  String get light_role_hidden => 'Ocultas';

  @override
  String get light_role_on_description => 'Las luces están encendidas';

  @override
  String get light_role_off_description => 'Las luces están apagadas';

  @override
  String get light_role_not_synced_description =>
      'Error de sincronización de luces';

  @override
  String get light_role_syncing_description => 'Sincronizando luces';

  @override
  String get light_role_mixed_description =>
      'Las luces tienen valores diferentes';

  @override
  String get light_state_out_of_sync => 'Desincronizado';

  @override
  String get light_mode_off => 'Apagado';

  @override
  String get light_mode_on => 'Encendido';

  @override
  String get light_mode_brightness => 'Brillo';

  @override
  String get light_mode_color => 'Color';

  @override
  String get light_mode_temperature => 'Temperatura';

  @override
  String get light_mode_saturation => 'Saturación';

  @override
  String get light_mode_white => 'Blanco';

  @override
  String get light_mode_swatches => 'Paleta';

  @override
  String get lights_more_scenes => 'Más escenas';

  @override
  String get thermostat_state_title => 'Estado del termostato';

  @override
  String get thermostat_state_configured_temperature_description =>
      'Temperatura configurada';

  @override
  String get thermostat_state_current_temperature_description =>
      'Temperatura actual';

  @override
  String get thermostat_state_current_humidity_description => 'Humedad actual';

  @override
  String get thermostat_child_lock_title => 'Bloqueo infantil';

  @override
  String get thermostat_openings_state_title => 'La ventana está abierta';

  @override
  String get thermostat_openings_state_description =>
      'El termostato está desactivado';

  @override
  String get contact_sensor_window => 'Ventana';

  @override
  String get contact_sensor_open => 'Abierto';

  @override
  String get contact_sensor_closed => 'Cerrado';

  @override
  String get leak_sensor_detected => 'Detectada';

  @override
  String get leak_sensor_dry => 'Seco';

  @override
  String get thermostat_lock_locked => 'Bloqueado';

  @override
  String get thermostat_lock_unlocked => 'Desbloqueado';

  @override
  String get thermostat_mode_label => 'Modo';

  @override
  String get thermostat_mode_off => 'Apagado';

  @override
  String get thermostat_mode_heat => 'Calefacción';

  @override
  String get thermostat_mode_cool => 'Refrigeración';

  @override
  String get thermostat_mode_auto => 'Automático';

  @override
  String get thermostat_mode_manual => 'Manual';

  @override
  String get thermostat_min => 'mín';

  @override
  String get thermostat_max => 'máx';

  @override
  String get thermostat_target_label => 'Objetivo';

  @override
  String get thermostat_state_off => 'Apagado';

  @override
  String get thermostat_state_heating => 'Calentando';

  @override
  String thermostat_state_heating_to(String temperature) {
    return 'Calentando a $temperature';
  }

  @override
  String get thermostat_state_cooling => 'Enfriando';

  @override
  String thermostat_state_cooling_to(String temperature) {
    return 'Enfriando a $temperature';
  }

  @override
  String get thermostat_state_idling => 'En reposo';

  @override
  String thermostat_state_idle_at(String temperature) {
    return 'En reposo a $temperature';
  }

  @override
  String get thermostat_with_invalid_configuration =>
      'Este termostato está configurado incorrectamente.';

  @override
  String get on_state_on => 'Encendido';

  @override
  String get on_state_off => 'Apagado';

  @override
  String get power_hint_tap_to_turn_on => 'Toque para encender';

  @override
  String get power_hint_tap_to_turn_off => 'Toque para apagar';

  @override
  String get settings_general_settings_title => 'Ajustes';

  @override
  String get settings_general_settings_button_display_settings => 'Pantalla';

  @override
  String get settings_general_settings_button_language_settings => 'Idioma';

  @override
  String get settings_general_settings_button_audio_settings => 'Audio';

  @override
  String get settings_general_settings_button_weather_settings => 'Tiempo';

  @override
  String get settings_general_settings_button_about => 'Acerca de';

  @override
  String get settings_general_settings_button_maintenance => 'Mantenimiento';

  @override
  String get settings_general_settings_button_voice_activation =>
      'Activación por voz';

  @override
  String get settings_voice_activation_settings_title => 'Activación por voz';

  @override
  String get settings_voice_activation_enable_label => 'Frase de voz';

  @override
  String get settings_voice_activation_enable_description =>
      'Envía lo que digas tras la frase';

  @override
  String get settings_voice_activation_manual => 'Usa el micrófono de Buddy';

  @override
  String get settings_voice_activation_model_failed =>
      'Falló el modelo. Usa el micrófono de Buddy';

  @override
  String get settings_voice_activation_input_failed =>
      'Revisa el acceso al micrófono';

  @override
  String get settings_voice_activation_status_label => 'Estado';

  @override
  String get settings_voice_activation_status_stopped => 'Detenido';

  @override
  String get settings_voice_activation_status_listening => 'Escuchando';

  @override
  String get settings_voice_activation_status_recording => 'Grabando';

  @override
  String get settings_voice_activation_status_processing => 'Procesando';

  @override
  String get settings_weather_settings_title => 'Tiempo';

  @override
  String get settings_maintenance_title => 'Mantenimiento';

  @override
  String get settings_maintenance_restart_title => 'Reiniciar panel';

  @override
  String get settings_maintenance_restart_description =>
      'También se reinicia su pasarela';

  @override
  String get settings_maintenance_restart_confirm_title =>
      '¿Reiniciar este panel?';

  @override
  String get settings_maintenance_restart_confirm_description =>
      'También se reinicia su pasarela, así que la casa no se podrá controlar durante un minuto aproximadamente.';

  @override
  String get settings_maintenance_power_off_title => 'Apagar';

  @override
  String get settings_maintenance_power_off_description =>
      'La pasarela también se detiene. Necesita un ciclo de alimentación para volver a arrancar';

  @override
  String get settings_maintenance_power_off_confirm_title =>
      '¿Apagar este panel?';

  @override
  String get settings_maintenance_power_off_confirm_description =>
      'Su pasarela también se detiene, así que la casa no se podrá controlar hasta que vuelva a encenderse. Necesita un ciclo de alimentación para volver a arrancar.';

  @override
  String get settings_maintenance_factory_reset_title =>
      'Restablecer de fábrica';

  @override
  String get settings_maintenance_factory_reset_description =>
      'Borra el panel y su pasarela';

  @override
  String get settings_maintenance_factory_reset_confirm_title =>
      '¿Restablecer este panel?';

  @override
  String get settings_maintenance_factory_reset_confirm_description =>
      'Borra todos los datos de este panel y de su pasarela. No se puede deshacer.';

  @override
  String get android_home_title => 'Inicio de Android';

  @override
  String get android_home_choose => 'Elegir';

  @override
  String get android_home_offer =>
      '¿Ofrecer Smart Panel como aplicación de inicio? Elígela en Android. Para volver, elige aquí la aplicación original.';

  @override
  String get android_home_locked => 'Inicio de Android al desbloquear';

  @override
  String get android_home_unavailable => 'Ajustes de inicio no disponibles';

  @override
  String get startup_retry_message =>
      'El panel seguirá intentándolo. Revisa la red y la pasarela.';

  @override
  String get startup_gateway_changed =>
      'Falta la dirección guardada de la pasarela o ha cambiado. Vuelve a enlazar el panel.';

  @override
  String get startup_forget_failed =>
      'No se pudo borrar el enlace. Vuelve a intentar la configuración.';

  @override
  String get startup_registration_closed =>
      'Activa «Permitir unión» en la aplicación de administración y vuelve a intentarlo.';

  @override
  String get startup_registration_conflict =>
      'Este panel ya está registrado. Pide al administrador que revise el registro.';

  @override
  String get startup_forget_gateway =>
      '¿Olvidar la pasarela y volver a enlazar el panel? También se restablecerán el idioma, el tema, el color de acento y los ajustes de apagado de la pantalla.';

  @override
  String get settings_maintenance_system_heading => 'Sistema';

  @override
  String get settings_maintenance_danger_heading => 'Peligro';

  @override
  String get settings_maintenance_restart_display_description =>
      'Solo se reinicia esta pantalla';

  @override
  String get settings_maintenance_restart_display_confirm_title =>
      '¿Reiniciar este panel?';

  @override
  String get settings_maintenance_restart_display_confirm_description =>
      'Solo se reinicia esta pantalla. Tarda alrededor de un minuto.';

  @override
  String get settings_maintenance_power_off_display_description =>
      'Necesita un ciclo de alimentación para volver a arrancar';

  @override
  String get settings_maintenance_power_off_display_confirm_title =>
      '¿Apagar este panel?';

  @override
  String get settings_maintenance_power_off_display_confirm_description =>
      'Necesita un ciclo de alimentación para volver a arrancar. El resto de la casa sigue funcionando.';

  @override
  String get settings_maintenance_factory_reset_display_description =>
      'Deja la pasarela y olvida la habitación';

  @override
  String get settings_maintenance_factory_reset_display_confirm_title =>
      '¿Restablecer este panel?';

  @override
  String get settings_maintenance_factory_reset_display_confirm_description =>
      'Deja la pasarela, olvida su habitación y borra todos los datos de este panel. Los dispositivos no cambian. No se puede deshacer.';

  @override
  String get settings_language_settings_title => 'Idioma';

  @override
  String get settings_language_settings_language_title => 'Idioma';

  @override
  String get settings_language_settings_timezone_title => 'Zona horaria';

  @override
  String get settings_language_settings_time_format_title => 'Formato de hora';

  @override
  String get settings_language_settings_number_format_title =>
      'Formato de números';

  @override
  String get number_format_comma_dot => '1,234.56';

  @override
  String get number_format_dot_comma => '1.234,56';

  @override
  String get number_format_space_comma => '1 234,56';

  @override
  String get number_format_none => '1234.56';

  @override
  String get settings_display_settings_title => 'Pantalla';

  @override
  String get settings_display_settings_theme_mode_title => 'Tema';

  @override
  String get settings_display_settings_accent_title => 'Color de acento';

  @override
  String get settings_display_settings_accent_preview => 'Vista previa';

  @override
  String get settings_display_settings_accent_preview_button => 'Confirmar';

  @override
  String get settings_display_settings_accent_preview_chip => 'Seleccionado';

  @override
  String get accent_blue => 'Azul';

  @override
  String get accent_teal => 'Verde azulado';

  @override
  String get accent_sage => 'Salvia';

  @override
  String get accent_terracotta => 'Terracota';

  @override
  String get accent_rose => 'Rosa';

  @override
  String get accent_violet => 'Violeta';

  @override
  String get accent_sand => 'Arena';

  @override
  String get accent_graphite => 'Grafito';

  @override
  String get settings_display_settings_brightness_title => 'Brillo';

  @override
  String get settings_display_settings_screen_lock_title =>
      'Retardo de bloqueo';

  @override
  String get settings_display_settings_screen_saver_title => 'Salvapantallas';

  @override
  String get settings_display_settings_screen_saver_description =>
      'Reloj de tarjetas tras el retardo de bloqueo';

  @override
  String get settings_display_settings_doorbell_overlay_title =>
      'Mostrar llamadas al timbre';

  @override
  String get settings_display_settings_doorbell_overlay_description =>
      'Activar la pantalla y mostrar la cámara del timbre cuando alguien llama.';

  @override
  String get settings_display_settings_screen_power_off_title =>
      'Apagar la pantalla';

  @override
  String get settings_display_settings_screen_power_off_description =>
      'Apaga la pantalla cuando la pantalla está bloqueada.';

  @override
  String get settings_display_settings_unit_overrides_section => 'Unidades';

  @override
  String get settings_display_settings_temperature_unit_title => 'Temperatura';

  @override
  String get settings_display_settings_wind_speed_unit_title => 'Viento';

  @override
  String get settings_display_settings_pressure_unit_title => 'Presión';

  @override
  String get settings_display_settings_precipitation_unit_title =>
      'Precipitación';

  @override
  String get settings_display_settings_distance_unit_title => 'Distancia';

  @override
  String get settings_audio_settings_title => 'Audio';

  @override
  String get settings_audio_settings_speaker_title => 'Altavoz';

  @override
  String get settings_audio_settings_speaker_volume_title => 'Volumen';

  @override
  String get settings_audio_settings_microphone_title => 'Micrófono';

  @override
  String get settings_audio_settings_microphone_volume_title =>
      'Nivel de entrada';

  @override
  String get settings_audio_settings_no_support =>
      'Esta pantalla no admite entrada ni salida de audio.';

  @override
  String get settings_about_title => 'Acerca de';

  @override
  String get settings_about_developed_by_heading => 'Desarrollador';

  @override
  String get settings_about_license_heading => 'Licencia';

  @override
  String get settings_about_show_license_button => 'Ver';

  @override
  String get settings_about_ip_address_title => 'Dirección IP';

  @override
  String get settings_about_mac_address_title => 'Dirección MAC';

  @override
  String get settings_about_cpu_usage_title => 'CPU';

  @override
  String get settings_about_memory_usage_title => 'Memoria';

  @override
  String get weather_forecast_title => 'Previsión meteorológica';

  @override
  String get weather_forecast_feels_like => 'Sensación térmica:';

  @override
  String get weather_forecast_humidity => 'Humedad:';

  @override
  String get weather_detail_rain => 'Lluvia';

  @override
  String get weather_detail_snow => 'Nieve';

  @override
  String get weather_detail_sunrise => 'Amanecer';

  @override
  String get weather_detail_sunset => 'Atardecer';

  @override
  String get weather_detail_forecast => 'Previsión';

  @override
  String get weather_detail_not_configured => 'El tiempo no está configurado';

  @override
  String get weather_detail_today => 'Hoy';

  @override
  String get weather_detail_hourly_forecast => 'Previsión por horas';

  @override
  String get weather_condition_thunderstorm_with_light_rain =>
      'Tormenta con lluvia ligera';

  @override
  String get weather_condition_thunderstorm_with_rain => 'Tormenta con lluvia';

  @override
  String get weather_condition_thunderstorm_with_heavy_rain =>
      'Tormenta con lluvia intensa';

  @override
  String get weather_condition_light_thunderstorm => 'Tormenta leve';

  @override
  String get weather_condition_thunderstorm => 'Tormenta';

  @override
  String get weather_condition_heavy_thunderstorm => 'Tormenta fuerte';

  @override
  String get weather_condition_ragged_thunderstorm => 'Tormenta irregular';

  @override
  String get weather_condition_thunderstorm_with_light_drizzle =>
      'Tormenta con llovizna ligera';

  @override
  String get weather_condition_thunderstorm_with_drizzle =>
      'Tormenta con llovizna';

  @override
  String get weather_condition_thunderstorm_with_heavy_drizzle =>
      'Tormenta con llovizna intensa';

  @override
  String get weather_condition_light_intensity_drizzle => 'Llovizna ligera';

  @override
  String get weather_condition_drizzle => 'Llovizna';

  @override
  String get weather_condition_heavy_intensity_drizzle => 'Llovizna intensa';

  @override
  String get weather_condition_light_intensity_drizzle_rain =>
      'Llovizna ligera con lluvia';

  @override
  String get weather_condition_drizzle_rain => 'Llovizna con lluvia';

  @override
  String get weather_condition_heavy_intensity_drizzle_rain =>
      'Llovizna intensa con lluvia';

  @override
  String get weather_condition_shower_rain_and_drizzle =>
      'Chubascos con llovizna';

  @override
  String get weather_condition_heavy_shower_rain_and_drizzle =>
      'Chubascos fuertes con llovizna';

  @override
  String get weather_condition_shower_drizzle => 'Chubascos de llovizna';

  @override
  String get weather_condition_light_rain => 'Lluvia ligera';

  @override
  String get weather_condition_moderate_rain => 'Lluvia moderada';

  @override
  String get weather_condition_heavy_intensity_rain => 'Lluvia intensa';

  @override
  String get weather_condition_very_heavy_rain => 'Lluvia muy intensa';

  @override
  String get weather_condition_extreme_rain => 'Lluvia extrema';

  @override
  String get weather_condition_freezing_rain => 'Lluvia helada';

  @override
  String get weather_condition_light_intensity_shower_rain =>
      'Chubascos ligeros';

  @override
  String get weather_condition_shower_rain => 'Chubascos';

  @override
  String get weather_condition_heavy_intensity_shower_rain =>
      'Chubascos intensos';

  @override
  String get weather_condition_ragged_shower_rain => 'Chubascos irregulares';

  @override
  String get weather_condition_light_snow => 'Nevada ligera';

  @override
  String get weather_condition_snow => 'Nieve';

  @override
  String get weather_condition_heavy_snow => 'Nevada intensa';

  @override
  String get weather_condition_sleet => 'Aguanieve';

  @override
  String get weather_condition_light_shower_sleet =>
      'Chubascos ligeros de aguanieve';

  @override
  String get weather_condition_shower_sleet => 'Chubascos de aguanieve';

  @override
  String get weather_condition_light_rain_and_snow => 'Lluvia ligera con nieve';

  @override
  String get weather_condition_rain_and_snow => 'Lluvia con nieve';

  @override
  String get weather_condition_light_shower_snow =>
      'Chubascos ligeros de nieve';

  @override
  String get weather_condition_shower_snow => 'Chubascos de nieve';

  @override
  String get weather_condition_heavy_shower_snow =>
      'Chubascos intensos de nieve';

  @override
  String get weather_condition_mist => 'Neblina';

  @override
  String get weather_condition_smoke => 'Humo';

  @override
  String get weather_condition_haze => 'Calima';

  @override
  String get weather_condition_fog => 'Niebla';

  @override
  String get weather_condition_sand => 'Arena';

  @override
  String get weather_condition_dust => 'Polvo';

  @override
  String get weather_condition_volcanic_ash => 'Ceniza volcánica';

  @override
  String get weather_condition_squalls => 'Rachas de viento';

  @override
  String get weather_condition_tornado => 'Tornado';

  @override
  String get weather_condition_clear_sky => 'Cielo despejado';

  @override
  String get weather_condition_few_clouds => 'Pocas nubes';

  @override
  String get weather_condition_scattered_clouds => 'Nubes dispersas';

  @override
  String get weather_condition_broken_clouds => 'Parcialmente nublado';

  @override
  String get weather_condition_overcast_clouds => 'Nublado';

  @override
  String get weather_condition_unknown => 'Desconocido';

  @override
  String get discovery_searching_title => 'Buscando tu pasarela';

  @override
  String discovery_found_count(int count) {
    return 'Encontradas hasta ahora: $count';
  }

  @override
  String get discovery_select_title => 'Elige tu pasarela';

  @override
  String get discovery_not_found_title =>
      'No se ha encontrado ninguna pasarela';

  @override
  String get discovery_not_found_description =>
      'Comprueba que la pasarela está encendida y en la misma red que este panel.';

  @override
  String get discovery_error_title => 'La búsqueda no ha terminado';

  @override
  String get discovery_error_description =>
      'Comprueba la conexión de red del panel e inténtalo de nuevo.';

  @override
  String get discovery_connecting_title => 'Conectando';

  @override
  String get discovery_manual_entry_title =>
      'Introduce la dirección de la pasarela';

  @override
  String get discovery_manual_entry_hint => '192.168.1.100:3000';

  @override
  String get discovery_manual_entry_label => 'Dirección de la pasarela';

  @override
  String get discovery_manual_entry_help =>
      'Por ejemplo, 192.168.1.100:3000 o gateway.local.';

  @override
  String get discovery_validation_empty =>
      'Introduzca una dirección de pasarela';

  @override
  String get discovery_validation_invalid =>
      'Dirección no válida. Introduzca una dirección IP o nombre de host válidos.';

  @override
  String get discovery_button_back => 'Atrás';

  @override
  String get discovery_button_connect => 'Conectar';

  @override
  String get discovery_button_rescan => 'Buscar de nuevo';

  @override
  String get discovery_button_try_again => 'Reintentar';

  @override
  String get discovery_button_manual => 'Introducir dirección';

  @override
  String get discovery_button_cancel => 'Cancelar';

  @override
  String get room_selection_title => '¿En qué habitación está este panel?';

  @override
  String get room_selection_button_confirm => 'Confirmar';

  @override
  String get room_selection_saving => 'Guardando';

  @override
  String get room_selection_error =>
      'No se ha guardado la habitación. Inténtalo de nuevo.';

  @override
  String get room_selection_empty_title => 'Aún no hay habitaciones';

  @override
  String get room_selection_empty_description =>
      'Crea una habitación en la app de administración y vuelve a comprobarlo.';

  @override
  String get action_success => 'Acción completada correctamente';

  @override
  String get space_lighting_controls_title => 'Control de iluminación';

  @override
  String get space_lighting_mode_off => 'Apag.';

  @override
  String get space_lighting_mode_work => 'Trabajo';

  @override
  String get space_lighting_mode_relax => 'Relajado';

  @override
  String get space_lighting_mode_night => 'Noche';

  @override
  String get space_devices_title => 'Dispositivos';

  @override
  String get space_devices_placeholder =>
      'Los dispositivos de esta estancia se mostrarán aquí';

  @override
  String get space_climate_controls_title => 'Climatización';

  @override
  String get space_climate_current_label => 'Actual';

  @override
  String get space_climate_target_label => 'Objetivo';

  @override
  String get climate_role_auxiliary => 'Auxiliar';

  @override
  String get climate_tap_for_details => 'Toque para más detalles';

  @override
  String get climate_role_ventilation => 'Ventilación';

  @override
  String get climate_role_humidity => 'Control de humedad';

  @override
  String get climate_role_other => 'Otros dispositivos';

  @override
  String get space_suggestion_applied => 'Sugerencia aplicada';

  @override
  String get space_suggestion_dismissed => 'Sugerencia descartada';

  @override
  String get space_undo_success => 'Acción deshecha';

  @override
  String get space_undo_button => 'Deshacer';

  @override
  String get space_empty_state_title => 'Pantalla lista';

  @override
  String space_empty_state_description(String spaceName) {
    return 'Para añadir dispositivos y controles, configure \"$spaceName\" a través de la administración.';
  }

  @override
  String get space_sensors_only_title => 'Solo sensores';

  @override
  String get space_sensors_only_description =>
      'Esta estancia solo tiene sensores — sin dispositivos controlables';

  @override
  String get house_overview_no_spaces_title => 'No hay estancias configuradas';

  @override
  String get house_overview_no_spaces_description =>
      'Cree estancias a través de la administración para verlas aquí';

  @override
  String get house_overview_no_space_page =>
      'No hay página configurada para esta estancia';

  @override
  String get house_overview_tap_to_view => 'Toque para ver';

  @override
  String get house_modes_home => 'En casa';

  @override
  String get house_modes_home_description => 'Funcionamiento normal en casa';

  @override
  String get house_modes_away => 'Fuera';

  @override
  String get house_modes_away_description => 'Fuera de casa';

  @override
  String get house_modes_night => 'Noche';

  @override
  String get house_modes_night_description => 'Ajustes nocturnos';

  @override
  String get house_modes_changed_success =>
      'Modo de la casa cambiado correctamente';

  @override
  String get house_modes_changed_error => 'Error al cambiar el modo de la casa';

  @override
  String get house_modes_confirm_title => 'Confirmar cambio de modo';

  @override
  String get house_modes_confirm_away_description =>
      '¿Está seguro de que desea poner la casa en modo Fuera? Esto puede afectar a las reglas de automatización y los ajustes de seguridad.';

  @override
  String get space_scenes_title => 'Escenas rápidas';

  @override
  String get space_scene_triggered => 'Escena activada';

  @override
  String get space_scene_partial_success => 'Escena parcialmente activada';

  @override
  String get space_scene_unconfirmed =>
      'Escena sin confirmar. Puede seguir en curso; compruébela antes de reintentarlo.';

  @override
  String get window_covering_status_open => 'Abierto';

  @override
  String get window_covering_status_closed => 'Cerrado';

  @override
  String get window_covering_status_opening => 'Abriendo';

  @override
  String get window_covering_status_closing => 'Cerrando';

  @override
  String get window_covering_status_stopped => 'Detenido';

  @override
  String get window_covering_type_curtain => 'Cortina';

  @override
  String get window_covering_type_blind => 'Persiana';

  @override
  String get window_covering_type_roller => 'Estor';

  @override
  String get window_covering_type_outdoor_blind => 'Persiana exterior';

  @override
  String get window_covering_type_venetian_blind => 'Persiana veneciana';

  @override
  String get window_covering_type_vertical_blind => 'Persiana vertical';

  @override
  String get window_covering_type_shutter => 'Contraventana';

  @override
  String get window_covering_type_awning => 'Toldo';

  @override
  String get window_covering_command_open => 'Abrir';

  @override
  String get window_covering_command_close => 'Cerrar';

  @override
  String get window_covering_command_stop => 'Detener';

  @override
  String get window_covering_position_label => 'Posición';

  @override
  String get window_covering_position_description => 'Posición actual';

  @override
  String get window_covering_tilt_label => 'Inclinación';

  @override
  String get window_covering_tilt_description => 'Ajustar ángulo de lamas';

  @override
  String get window_covering_obstruction_warning => 'Obstrucción detectada';

  @override
  String get window_covering_fault_warning => 'Avería detectada';

  @override
  String get window_covering_preset_morning => 'Mañana';

  @override
  String get window_covering_preset_day => 'Día';

  @override
  String get window_covering_preset_evening => 'Tarde';

  @override
  String get window_covering_preset_night => 'Noche';

  @override
  String get window_covering_preset_privacy => 'Privacidad';

  @override
  String get window_covering_preset_away => 'Fuera';

  @override
  String get window_covering_presets_label => 'Preajustes';

  @override
  String get window_covering_channels_label => 'Persianas';

  @override
  String get window_covering_info_status => 'Estado';

  @override
  String get window_covering_info_obstruction => 'Obstrucción';

  @override
  String get window_covering_obstruction_detected => 'Detectada';

  @override
  String get window_covering_obstruction_clear => 'Libre';

  @override
  String window_covering_position_open_percent(int position) {
    return '$position% Abierto';
  }

  @override
  String get battery_title => 'Batería';

  @override
  String get button_retry => 'Reintentar';

  @override
  String get button_sync_all => 'Sincronizar todo';

  @override
  String get system_view_room => 'Habitación';

  @override
  String get system_view_master => 'Inicio';

  @override
  String get deck_nav_more => 'Más';

  @override
  String get deck_all_pages => 'Todas las páginas';

  @override
  String get deck_settings => 'Ajustes';

  @override
  String get deck_open_settings => 'Abrir ajustes';

  @override
  String get system_view_entry => 'Entrada';

  @override
  String get domain_lights => 'Luces';

  @override
  String get domain_lights_other => 'Otras luces';

  @override
  String get domain_lights_empty_title => 'Iluminación no configurada';

  @override
  String get domain_lights_empty_description =>
      'Los roles de iluminación no se han configurado para esta habitación. Configure los roles en la administración para controlar sus luces.';

  @override
  String domain_lights_count_on(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count luces encendidas',
      one: '1 luz encendida',
    );
    return '$_temp0';
  }

  @override
  String get domain_lights_all_off => 'todo apagado';

  @override
  String get domain_lights_all_on => 'todo encendido';

  @override
  String get domain_lights_button_all_off => 'Apagar todo';

  @override
  String get domain_lights_button_all_on => 'Encender todo';

  @override
  String get domain_lights_syncing => 'sincronizando';

  @override
  String get domain_lights_unsynced => 'desincronizado';

  @override
  String get domain_lights_mixed => 'mixto';

  @override
  String get domain_climate => 'Climatización';

  @override
  String get domain_climate_empty_title => 'Climatización no configurada';

  @override
  String get domain_climate_empty_description =>
      'No hay termostatos ni actuadores de climatización configurados para esta habitación. Añada dispositivos de climatización en la administración.';

  @override
  String get domain_media => 'Multimedia';

  @override
  String media_devices_summary(Object count) {
    return '$count dispositivos';
  }

  @override
  String media_devices_summary_on(Object count, Object on) {
    return '$count dispositivos • $on encendidos';
  }

  @override
  String get media_modes_title => 'Modos';

  @override
  String get media_action_power_on => 'Encender';

  @override
  String get media_action_power_off => 'Apagar';

  @override
  String get media_action_mute => 'Silenciar';

  @override
  String get media_action_unmute => 'Activar sonido';

  @override
  String get media_mode_background => 'Fondo';

  @override
  String get media_mode_focused => 'Concentración';

  @override
  String get media_mode_party => 'Fiesta';

  @override
  String get media_roles_title => 'Roles';

  @override
  String media_role_summary(Object on, Object total) {
    return '$on de $total encendidos';
  }

  @override
  String get media_roles_unassigned => 'Dispositivos sin asignar';

  @override
  String get media_role_primary => 'Principal';

  @override
  String get media_role_secondary => 'Secundario';

  @override
  String get media_role_background => 'Fondo';

  @override
  String get media_role_gaming => 'Juegos';

  @override
  String get media_role_hidden => 'Oculto';

  @override
  String get media_capability_power => 'Energía';

  @override
  String get media_capability_volume => 'Volumen';

  @override
  String get media_capability_mute => 'Silencio';

  @override
  String get media_capability_none => 'Sin capacidades';

  @override
  String get media_no_endpoints_title =>
      'No hay dispositivos multimedia en esta habitación';

  @override
  String get media_no_endpoints_description =>
      'Añada un televisor o un altavoz a esta habitación en la app de administración.';

  @override
  String get media_ws_offline_title =>
      'Multimedia necesita una conexión activa';

  @override
  String get media_ws_offline_description =>
      'El panel se está reconectando a la pasarela. La reproducción en sus dispositivos no se ve afectada.';

  @override
  String get domain_sensors => 'Sensores';

  @override
  String get domain_energy => 'Energía';

  @override
  String get energy_consumption => 'Consumo';

  @override
  String get energy_production => 'Producción';

  @override
  String get energy_net => 'Neto';

  @override
  String get energy_range_today => 'Hoy';

  @override
  String get energy_range_week => 'Semana';

  @override
  String get energy_range_month => 'Mes';

  @override
  String get energy_top_consumers => 'Mayores consumidores';

  @override
  String get energy_chart_title => 'Consumo a lo largo del tiempo';

  @override
  String get energy_summary_title => 'Resumen';

  @override
  String get energy_unit_kwh => 'kWh';

  @override
  String get energy_empty_title => 'Sin datos de energía';

  @override
  String get energy_empty_description =>
      'No se encontraron dispositivos de monitorización de energía en esta estancia';

  @override
  String get energy_load_failed => 'Error al cargar los datos de energía';

  @override
  String get energy_consumed_today => 'Energía total consumida hoy';

  @override
  String get energy_consumed_week => 'Energía total consumida esta semana';

  @override
  String get energy_consumed_month => 'Energía total consumida este mes';

  @override
  String get energy_comparison_vs_yesterday => 'respecto a ayer';

  @override
  String get energy_comparison_vs_last_week => 'respecto a la semana pasada';

  @override
  String get energy_comparison_vs_last_month => 'respecto al mes pasado';

  @override
  String energy_comparison_same(String period) {
    return 'Igual que $period';
  }

  @override
  String get energy_period_yesterday => 'ayer';

  @override
  String get energy_period_last_week => 'la semana pasada';

  @override
  String get energy_period_last_month => 'el mes pasado';

  @override
  String energy_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos',
      one: '1 dispositivo',
    );
    return '$_temp0';
  }

  @override
  String get device_category_lighting => 'Iluminación';

  @override
  String get device_category_climate => 'Climatización';

  @override
  String get device_category_sensors => 'Sensores';

  @override
  String get device_category_media => 'Multimedia';

  @override
  String get master_rooms => 'Habitaciones';

  @override
  String get master_scenes => 'Escenas';

  @override
  String get entry_mode_activated => 'Modo activado';

  @override
  String get entry_house_modes => 'Modos de la casa';

  @override
  String get entry_mode_home => 'En casa';

  @override
  String get entry_mode_away => 'Fuera';

  @override
  String get entry_mode_night => 'Noche';

  @override
  String get entry_mode_movie => 'Película';

  @override
  String get entry_security => 'Seguridad';

  @override
  String get entry_no_security_devices =>
      'No hay dispositivos de seguridad configurados';

  @override
  String get entry_locks => 'Cerraduras';

  @override
  String get entry_cameras => 'Cámaras';

  @override
  String get air_quality_level_excellent => 'Excelente';

  @override
  String get air_quality_level_good => 'Buena';

  @override
  String get air_quality_level_fair => 'Aceptable';

  @override
  String get air_quality_level_inferior => 'Peor';

  @override
  String get air_quality_level_poor => 'Mala';

  @override
  String get air_quality_level_unknown => 'Desconocida';

  @override
  String get aqi_label_good => 'Buena';

  @override
  String get aqi_label_moderate => 'Moderada';

  @override
  String get aqi_label_unhealthy_sensitive => 'Insalubre (sensibles)';

  @override
  String get aqi_label_unhealthy => 'Insalubre';

  @override
  String get aqi_label_very_unhealthy => 'Muy insalubre';

  @override
  String get aqi_label_hazardous => 'Peligrosa';

  @override
  String get particulate_label_pm1 => 'PM1';

  @override
  String get particulate_label_pm25 => 'PM2.5';

  @override
  String get particulate_label_pm10 => 'PM10';

  @override
  String get sensor_enum_voc_level_low => 'Bajo';

  @override
  String get sensor_enum_voc_level_low_long => 'VOC bajo';

  @override
  String get sensor_enum_voc_level_medium => 'Medio';

  @override
  String get sensor_enum_voc_level_medium_long => 'VOC medio';

  @override
  String get sensor_enum_voc_level_high => 'Alto';

  @override
  String get sensor_enum_voc_level_high_long => 'VOC alto';

  @override
  String get fan_mode_auto => 'Automático';

  @override
  String get fan_mode_manual => 'Manual';

  @override
  String get fan_mode_eco => 'ecológico';

  @override
  String get fan_mode_sleep => 'Dormir';

  @override
  String get fan_mode_natural => 'Natural';

  @override
  String get fan_mode_turbo => 'Turbo';

  @override
  String get fan_speed_off => 'Apagado';

  @override
  String get fan_speed_low => 'Bajo';

  @override
  String get fan_speed_medium => 'Medio';

  @override
  String get fan_speed_high => 'Alto';

  @override
  String get fan_speed_turbo => 'Turbo';

  @override
  String get fan_speed_auto => 'Automático';

  @override
  String get fan_timer_off => 'Apagado';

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
  String get fan_direction_clockwise => 'Horario';

  @override
  String get fan_direction_counter_clockwise => 'Antihorario';

  @override
  String get filter_status_good => 'Bueno';

  @override
  String get filter_status_replace_soon => 'Pronto';

  @override
  String get filter_status_replace_now => 'Cambiar';

  @override
  String get filter_status_unknown => 'Desconocido';

  @override
  String get dehumidifier_mode_auto => 'Automático';

  @override
  String get dehumidifier_mode_manual => 'Manual';

  @override
  String get dehumidifier_mode_continuous => 'Continuo';

  @override
  String get dehumidifier_mode_laundry => 'Secado de ropa';

  @override
  String get dehumidifier_mode_quiet => 'Silencioso';

  @override
  String get dehumidifier_status_idle => 'Inactivo';

  @override
  String get dehumidifier_status_dehumidifying => 'Deshumidificando';

  @override
  String get dehumidifier_status_defrosting => 'Descongelando';

  @override
  String get dehumidifier_defrost => 'Descongelación';

  @override
  String get dehumidifier_defrost_active => 'Descongelando';

  @override
  String get humidifier_mode_auto => 'Automático';

  @override
  String get humidifier_mode_manual => 'Manual';

  @override
  String get humidifier_mode_sleep => 'Dormir';

  @override
  String get humidifier_mode_baby => 'Bebé';

  @override
  String get humidifier_status_humidifying => 'Humidificando';

  @override
  String get humidifier_mist_level => 'Nivel de vapor';

  @override
  String get humidifier_mist_level_off => 'Apagado';

  @override
  String get humidifier_mist_level_low => 'Bajo';

  @override
  String get humidifier_mist_level_medium => 'Medio';

  @override
  String get humidifier_mist_level_high => 'Alto';

  @override
  String get humidifier_water_tank => 'Depósito de agua';

  @override
  String get humidifier_warm_mist => 'Vapor caliente';

  @override
  String get device_current_humidity => 'Actual';

  @override
  String get device_current_temperature => 'Temperatura';

  @override
  String get device_fan_speed => 'Velocidad';

  @override
  String get device_fan_mode => 'Modo ventilador';

  @override
  String get device_fan_timer => 'Temporizador ventilador';

  @override
  String get device_fan_lock => 'Bloqueo ventilador';

  @override
  String get device_timer => 'Temporizador';

  @override
  String get device_timer_other => 'Otro tiempo';

  @override
  String get device_child_lock => 'Bloqueo infantil';

  @override
  String get device_oscillation => 'Oscilación';

  @override
  String get device_direction => 'Dirección';

  @override
  String get device_natural_breeze => 'Brisa natural';

  @override
  String get air_quality_healthy => 'Saludable';

  @override
  String get air_quality_unhealthy => 'Insalubre';

  @override
  String get gas_detected => 'Detectado';

  @override
  String get gas_clear => 'Despejado';

  @override
  String get gas_level_low => 'Bajo';

  @override
  String get gas_level_medium => 'Medio';

  @override
  String get gas_level_high => 'Alto';

  @override
  String get device_humidity => 'Humedad';

  @override
  String get device_air_quality_index => 'Índice de calidad del aire';

  @override
  String get device_temperature => 'Temperatura';

  @override
  String get device_sensors => 'Sensores';

  @override
  String get device_controls => 'Controles';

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
  String get media_playing => 'Reproduciendo';

  @override
  String get media_idle => 'Inactivo';

  @override
  String get media_standby => 'En espera';

  @override
  String get media_volume => 'Volumen';

  @override
  String get media_source => 'Fuente';

  @override
  String get media_queue => 'Cola';

  @override
  String get media_up_next => 'A continuación';

  @override
  String get media_other_devices => 'Otros dispositivos';

  @override
  String get device_status_standby => 'En espera';

  @override
  String get device_status_active => 'Activo';

  @override
  String get device_status_inactive => 'Inactivo';

  @override
  String get climate_devices_section => 'Dispositivos de climatización';

  @override
  String get climate_more_sensors => 'Más sensores';

  @override
  String get domain_shading => 'Sombreado';

  @override
  String get domain_shading_empty_title => 'Sombreado no configurado';

  @override
  String get domain_shading_empty_description =>
      'Los roles de persianas no se han configurado para esta habitación. Configure los roles en la administración para controlar sus persianas.';

  @override
  String get shading_modes_title => 'Modos';

  @override
  String get shading_devices_title => 'Dispositivos';

  @override
  String shading_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos',
      one: '1 dispositivo',
    );
    return '$_temp0';
  }

  @override
  String get shading_action_open => 'Abrir';

  @override
  String get shading_action_close => 'Cerrar';

  @override
  String get shading_action_stop => 'Detener';

  @override
  String get shading_state_open => 'Abierto';

  @override
  String get shading_state_closed => 'Cerrado';

  @override
  String shading_state_partial(int position) {
    return '$position% abierto';
  }

  @override
  String get shading_position => 'Posición';

  @override
  String get shading_tap_for_controls => 'Toque para controles';

  @override
  String get shading_hide_controls => 'Ocultar controles';

  @override
  String get covers_mode_open => 'Abierto';

  @override
  String get covers_mode_closed => 'Cerrado';

  @override
  String get covers_mode_privacy => 'Privacidad';

  @override
  String get covers_mode_daylight => 'Luz natural';

  @override
  String get domain_mode_custom => 'Propio';

  @override
  String get covers_role_primary => 'Principal';

  @override
  String get covers_role_blackout => 'Oscurecimiento';

  @override
  String get covers_role_sheer => 'Visillo';

  @override
  String get covers_role_outdoor => 'Exterior';

  @override
  String get covers_role_hidden => 'Oculto';

  @override
  String get cover_type_curtain => 'Cortina';

  @override
  String get cover_type_blind => 'Persiana';

  @override
  String get cover_type_roller => 'Estor';

  @override
  String get cover_type_outdoor_blind => 'Persiana exterior';

  @override
  String get cover_type_cover => 'Cubierta';

  @override
  String get light_preset_candle => 'Vela';

  @override
  String get light_preset_warm => 'Cálida';

  @override
  String get light_preset_daylight => 'Luz natural';

  @override
  String get light_preset_cool => 'Fría';

  @override
  String get light_preset_warm_white => 'Blanco cálido';

  @override
  String get light_preset_neutral => 'Neutro';

  @override
  String get light_preset_cool_white => 'Blanco frío';

  @override
  String get light_color_red => 'Rojo';

  @override
  String get light_color_orange => 'Naranja';

  @override
  String get light_color_yellow => 'Amarillo';

  @override
  String get light_color_green => 'Verde';

  @override
  String get light_color_cyan => 'Cian';

  @override
  String get light_color_blue => 'Azul';

  @override
  String get light_color_purple => 'Púrpura';

  @override
  String get light_color_pink => 'Rosa';

  @override
  String get light_color_violet => 'Violeta';

  @override
  String get light_color_white => 'Blanco';

  @override
  String get light_cap_brightness => 'Brillo';

  @override
  String get light_cap_color_temp => 'Temperatura';

  @override
  String get light_cap_hue => 'Tono';

  @override
  String get light_cap_saturation => 'Saturación';

  @override
  String get light_cap_white => 'Blanco';

  @override
  String light_header_mode_count(String mode, int count) {
    return '$mode • $count enc.';
  }

  @override
  String light_header_count_of_total(int count, int total) {
    return '$count de $total enc.';
  }

  @override
  String get popup_label_mode => 'Modo';

  @override
  String get connection_recovery_connected => 'Conectado';

  @override
  String get sensor_enum_illuminance_bright => 'Brillante';

  @override
  String get sensor_enum_illuminance_bright_long => 'Brillante';

  @override
  String get sensor_enum_illuminance_moderate => 'Moderado';

  @override
  String get sensor_enum_illuminance_moderate_long => 'Iluminación moderada';

  @override
  String get sensor_enum_illuminance_dusky => 'Penumbra';

  @override
  String get sensor_enum_illuminance_dusky_long => 'Penumbra';

  @override
  String get sensor_enum_illuminance_dark => 'Oscuro';

  @override
  String get sensor_enum_illuminance_dark_long => 'Oscuro';

  @override
  String get sensor_enum_gas_status_normal => 'OK';

  @override
  String get sensor_enum_gas_status_normal_long => 'Normal';

  @override
  String get sensor_enum_gas_status_warning => 'Adv.';

  @override
  String get sensor_enum_gas_status_warning_long => 'Advertencia';

  @override
  String get sensor_enum_gas_status_alarm => 'Alarma';

  @override
  String get sensor_enum_gas_status_alarm_long => 'Alarma de gas';

  @override
  String get sensor_enum_leak_level_low => 'Bajo';

  @override
  String get sensor_enum_leak_level_low_long => 'Fuga leve';

  @override
  String get sensor_enum_leak_level_medium => 'Medio';

  @override
  String get sensor_enum_leak_level_medium_long => 'Fuga media';

  @override
  String get sensor_enum_leak_level_high => 'Alto';

  @override
  String get sensor_enum_leak_level_high_long => 'Fuga grave';

  @override
  String get sensor_enum_battery_level_critical => 'Crít';

  @override
  String get sensor_enum_battery_level_critical_long => 'Crítica';

  @override
  String get sensor_enum_battery_level_low => 'Baja';

  @override
  String get sensor_enum_battery_level_low_long => 'Baja';

  @override
  String get sensor_enum_battery_level_medium => 'Media';

  @override
  String get sensor_enum_battery_level_medium_long => 'Media';

  @override
  String get sensor_enum_battery_level_high => 'Alta';

  @override
  String get sensor_enum_battery_level_high_long => 'Alta';

  @override
  String get sensor_enum_battery_level_full => 'Llena';

  @override
  String get sensor_enum_battery_level_full_long => 'Llena';

  @override
  String get sensor_enum_battery_status_ok => 'OK';

  @override
  String get sensor_enum_battery_status_ok_long => 'Batería OK';

  @override
  String get sensor_enum_battery_status_low => 'Baja';

  @override
  String get sensor_enum_battery_status_low_long => 'Batería baja';

  @override
  String get sensor_enum_battery_status_charging => 'Carg.';

  @override
  String get sensor_enum_battery_status_charging_long => 'Cargando';

  @override
  String get sensor_enum_alarm_alarm_idle => 'Reposo';

  @override
  String get sensor_enum_alarm_alarm_idle_long => 'Alarma en reposo';

  @override
  String get sensor_enum_alarm_alarm_pending => 'Pend.';

  @override
  String get sensor_enum_alarm_alarm_pending_long => 'Alarma pendiente';

  @override
  String get sensor_enum_alarm_alarm_triggered => 'Disp.';

  @override
  String get sensor_enum_alarm_alarm_triggered_long => 'Alarma disparada';

  @override
  String get sensor_enum_alarm_alarm_silenced => 'Silen.';

  @override
  String get sensor_enum_alarm_alarm_silenced_long => 'Alarma silenciada';

  @override
  String get sensor_enum_alarm_disarmed => 'Des.';

  @override
  String get sensor_enum_alarm_disarmed_long => 'Desarmada';

  @override
  String get sensor_enum_alarm_armed_home => 'Casa';

  @override
  String get sensor_enum_alarm_armed_home_long => 'Armada en casa';

  @override
  String get sensor_enum_alarm_armed_away => 'Fuera';

  @override
  String get sensor_enum_alarm_armed_away_long => 'Armada fuera';

  @override
  String get sensor_enum_alarm_armed_night => 'Noche';

  @override
  String get sensor_enum_alarm_armed_night_long => 'Armada noche';

  @override
  String get sensor_enum_filter_good => 'Bueno';

  @override
  String get sensor_enum_filter_good_long => 'Filtro bueno';

  @override
  String get sensor_enum_filter_replace_soon => 'Pronto';

  @override
  String get sensor_enum_filter_replace_soon_long => 'Cambiar pronto';

  @override
  String get sensor_enum_filter_replace_now => '¡Ya!';

  @override
  String get sensor_enum_filter_replace_now_long => 'Cambiar ahora';

  @override
  String get sensor_enum_door_opened => 'Abie.';

  @override
  String get sensor_enum_door_opened_long => 'Puerta abierta';

  @override
  String get sensor_enum_door_closed => 'Cerr.';

  @override
  String get sensor_enum_door_closed_long => 'Puerta cerrada';

  @override
  String get sensor_enum_door_opening => 'Abr.';

  @override
  String get sensor_enum_door_opening_long => 'Puerta abriéndose';

  @override
  String get sensor_enum_door_closing => 'Cerr.';

  @override
  String get sensor_enum_door_closing_long => 'Puerta cerrándose';

  @override
  String get sensor_enum_door_stopped => 'Det.';

  @override
  String get sensor_enum_door_stopped_long => 'Puerta detenida';

  @override
  String get sensor_enum_lock_locked => 'Cerr.';

  @override
  String get sensor_enum_lock_locked_long => 'Cerrada';

  @override
  String get sensor_enum_lock_unlocked => 'Abie.';

  @override
  String get sensor_enum_lock_unlocked_long => 'Abierta';

  @override
  String get sensor_enum_camera_available => 'Enc.';

  @override
  String get sensor_enum_camera_available_long => 'Cámara disponible';

  @override
  String get sensor_enum_camera_in_use => 'En uso';

  @override
  String get sensor_enum_camera_in_use_long => 'Cámara en uso';

  @override
  String get sensor_enum_camera_unavailable => 'N/D';

  @override
  String get sensor_enum_camera_unavailable_long => 'Cámara no disponible';

  @override
  String get sensor_enum_camera_offline => 'Apag.';

  @override
  String get sensor_enum_camera_offline_long => 'Cámara sin conexión';

  @override
  String get sensor_enum_camera_initializing => 'Inic.';

  @override
  String get sensor_enum_camera_initializing_long => 'Cámara inicializando';

  @override
  String get sensor_enum_camera_error => 'Error';

  @override
  String get sensor_enum_camera_error_long => 'Error de cámara';

  @override
  String get sensor_enum_device_info_connected => 'Enc.';

  @override
  String get sensor_enum_device_info_connected_long => 'Conectado';

  @override
  String get sensor_enum_device_info_disconnected => 'Apag.';

  @override
  String get sensor_enum_device_info_disconnected_long => 'Desconectado';

  @override
  String get sensor_enum_device_info_init => 'Inic.';

  @override
  String get sensor_enum_device_info_init_long => 'Inicializando';

  @override
  String get sensor_enum_device_info_ready => 'Listo';

  @override
  String get sensor_enum_device_info_ready_long => 'Listo';

  @override
  String get sensor_enum_device_info_running => 'Ejec.';

  @override
  String get sensor_enum_device_info_running_long => 'En ejecución';

  @override
  String get sensor_enum_device_info_sleeping => 'Dorm.';

  @override
  String get sensor_enum_device_info_sleeping_long => 'Durmiendo';

  @override
  String get sensor_enum_device_info_stopped => 'Det.';

  @override
  String get sensor_enum_device_info_stopped_long => 'Detenido';

  @override
  String get sensor_enum_device_info_lost => 'Perd.';

  @override
  String get sensor_enum_device_info_lost_long => 'Conexión perdida';

  @override
  String get sensor_enum_device_info_alert => 'Alerta';

  @override
  String get sensor_enum_device_info_alert_long => 'Alerta';

  @override
  String get sensor_enum_device_info_unknown => 'N/D';

  @override
  String get sensor_enum_device_info_unknown_long => 'Desconocido';

  @override
  String get sensor_freshness_live => 'En vivo';

  @override
  String get sensor_freshness_stale => 'Obsoleto';

  @override
  String get sensor_freshness_offline => 'Sin conexión';

  @override
  String get media_input_hdmi1 => 'HDMI 1';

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
  String get media_input_cable => 'Cable';

  @override
  String get media_input_satellite => 'Satélite';

  @override
  String get media_input_antenna => 'Antena';

  @override
  String get media_input_av1 => 'AV 1';

  @override
  String get media_input_av2 => 'AV 2';

  @override
  String get media_input_component => 'Componente';

  @override
  String get media_input_vga => 'VGA';

  @override
  String get media_input_dvi => 'DVI';

  @override
  String get media_input_usb => 'USB';

  @override
  String get media_input_bluetooth => 'bluetooth';

  @override
  String get media_input_wifi => 'Wifi';

  @override
  String get media_input_airplay => 'AirPlay';

  @override
  String get media_input_cast => 'Chromecast';

  @override
  String get media_input_dlna => 'DLNA';

  @override
  String get media_input_miracast => 'miracast';

  @override
  String get media_input_app_netflix => 'netflix';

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
  String get media_input_other => 'Otro';

  @override
  String get media_off_subtitle => 'No se reproduce nada. Elija una actividad.';

  @override
  String get media_not_configured_title => 'Multimedia no está configurado';

  @override
  String get media_not_configured_description =>
      'Elija en la app de administración qué dispositivos usa cada actividad.';

  @override
  String media_starting_activity(String activityName) {
    return 'Iniciando $activityName';
  }

  @override
  String media_activity_failed(String activityName) {
    return '$activityName se inició con un problema';
  }

  @override
  String get media_activity_retry => 'Reintentar';

  @override
  String get media_warning_steps_had_issues =>
      'Algunos pasos tuvieron problemas';

  @override
  String get media_remote => 'Control';

  @override
  String get media_remote_control => 'Control remoto';

  @override
  String media_volume_percent(int volume) {
    return '$volume%';
  }

  @override
  String get media_activity_watch => 'Ver';

  @override
  String get media_activity_listen => 'Escuchar';

  @override
  String get media_activity_gaming => 'Juegos';

  @override
  String get media_activity_background => 'Fondo';

  @override
  String get media_activity_off => 'Apag.';

  @override
  String get media_status_stopping => 'Apagando';

  @override
  String get media_remote_up => 'Arriba';

  @override
  String get media_remote_down => 'Abajo';

  @override
  String get media_remote_left => 'Izquierda';

  @override
  String get media_remote_right => 'Derecha';

  @override
  String get media_remote_ok => 'OK';

  @override
  String get media_remote_back => 'Atrás';

  @override
  String get media_remote_exit => 'Salir';

  @override
  String get media_remote_info => 'Información';

  @override
  String get media_remote_rewind => 'Rebobinar';

  @override
  String get media_remote_fast_forward => 'Avanzar';

  @override
  String get media_remote_play => 'Reproducir';

  @override
  String get media_remote_pause => 'Pausa';

  @override
  String get media_remote_next => 'Siguiente';

  @override
  String get media_remote_prev => 'Anterior';

  @override
  String get media_detail_connection_lost => 'Conexión perdida';

  @override
  String get media_detail_connection_lost_description =>
      'Los controles multimedia requieren una conexión WebSocket activa.';

  @override
  String get media_detail_go_back => 'Volver';

  @override
  String get media_detail_section_display => 'Pantalla';

  @override
  String get media_detail_section_audio => 'Audio';

  @override
  String get media_detail_section_source => 'Fuente';

  @override
  String get media_detail_section_remote => 'Control remoto';

  @override
  String get media_detail_input => 'Entrada';

  @override
  String get media_detail_select => 'Seleccionar';

  @override
  String get media_detail_now_playing => 'Reproduciendo ahora';

  @override
  String get media_detail_no_track_info => 'Información de pista no disponible';

  @override
  String get media_detail_home => 'Inicio';

  @override
  String get media_detail_menu => 'Menú';

  @override
  String get media_playback => 'Reproducción';

  @override
  String get filter_all => 'Todo';

  @override
  String get sensor_state_detected => 'Detectado';

  @override
  String get sensor_state_not_detected => 'No detectado';

  @override
  String get sensor_state_clear => 'Despejado';

  @override
  String get sensor_state_open => 'Abierto';

  @override
  String get sensor_state_closed => 'Cerrado';

  @override
  String get sensor_state_active => 'Activo';

  @override
  String get sensor_state_inactive => 'Inactivo';

  @override
  String get sensor_state_occupied => 'Ocupado';

  @override
  String get sensor_state_unoccupied => 'Desocupado';

  @override
  String get sensor_state_smoke_detected => 'Humo detectado';

  @override
  String get sensor_state_gas_detected => 'Gas detectado';

  @override
  String get sensor_state_leak_detected => 'Fuga detectada';

  @override
  String get sensor_state_co_detected => 'CO detectado';

  @override
  String get sensor_label_temperature => 'Temperatura';

  @override
  String get sensor_label_humidity => 'Humedad';

  @override
  String get sensor_label_pressure => 'Presión';

  @override
  String get sensor_label_illuminance => 'Iluminación';

  @override
  String get sensor_label_carbon_dioxide => 'Dióxido de carbono';

  @override
  String get sensor_label_carbon_monoxide => 'Monóxido de carbono';

  @override
  String get sensor_label_ozone => 'Ozono';

  @override
  String get sensor_label_nitrogen_dioxide => 'Dióxido de nitrógeno';

  @override
  String get sensor_label_sulphur_dioxide => 'Dióxido de azufre';

  @override
  String get sensor_label_voc => 'COV';

  @override
  String get sensor_label_particulate_matter => 'Partículas en suspensión';

  @override
  String get sensor_label_motion => 'Movimiento';

  @override
  String get sensor_label_object_detection => 'Detección de objetos';

  @override
  String get sensor_label_sound_detection => 'Detección de sonido';

  @override
  String get sensor_label_occupancy => 'Ocupación';

  @override
  String get sensor_label_contact => 'Contacto';

  @override
  String get sensor_label_leak => 'Fuga';

  @override
  String get sensor_label_smoke => 'Humo';

  @override
  String get sensor_label_battery => 'Batería';

  @override
  String get sensor_label_alarm => 'Alarma';

  @override
  String get sensor_label_door => 'Puerta';

  @override
  String get sensor_label_lock => 'Cerradura';

  @override
  String get sensor_label_camera => 'Cámara';

  @override
  String get sensor_label_filter => 'Filtro';

  @override
  String get sensor_label_device_info => 'Info del dispositivo';

  @override
  String get sensor_label_gas => 'Gas';

  @override
  String get sensor_label_electrical_energy => 'Energía';

  @override
  String get sensor_label_electrical_generation => 'Generación';

  @override
  String get sensor_label_electrical_power => 'Potencia';

  @override
  String get sensor_alert_high_level => 'Nivel alto';

  @override
  String get sensor_alert_low_battery => 'Batería baja';

  @override
  String get sensor_alert_charging => 'Cargando';

  @override
  String get sensor_category_temperature => 'Temperatura';

  @override
  String get sensor_category_humidity => 'Humedad';

  @override
  String get sensor_category_air_quality => 'Calidad del aire';

  @override
  String get sensor_category_motion => 'Movimiento';

  @override
  String get sensor_category_safety => 'Seguridad';

  @override
  String get sensor_category_light => 'Luz';

  @override
  String get sensor_category_energy => 'Energía';

  @override
  String get sensor_ui_event_log => 'Registro de eventos';

  @override
  String get sensor_ui_current => 'Actual';

  @override
  String get sensor_ui_min => 'Mín';

  @override
  String get sensor_ui_max => 'Máx';

  @override
  String get sensor_ui_avg => 'Med';

  @override
  String get sensor_ui_online => 'En línea';

  @override
  String get sensor_ui_offline => 'Sin conexión';

  @override
  String get sensor_ui_period_1h => '1H';

  @override
  String get sensor_ui_period_24h => '24H';

  @override
  String get sensor_ui_period_7d => '7D';

  @override
  String get sensor_ui_period_30d => '30D';

  @override
  String get sensor_empty_no_data => 'Sin datos disponibles';

  @override
  String get sensor_status_loading => 'Cargando datos...';

  @override
  String get sensor_status_failed => 'Error al cargar datos';

  @override
  String get sensor_status_retry => 'Reintentar';

  @override
  String get sensors_domain_empty_title => 'Sensores no configurados';

  @override
  String get sensors_domain_empty_description =>
      'Los roles de sensores no se han configurado para esta habitación. Configure las asignaciones de sensores en la administración.';

  @override
  String get sensors_domain_all_sensors => 'Todos los sensores';

  @override
  String get domain_security => 'Seguridad';

  @override
  String get security_tab_entry_points => 'Puntos de acceso';

  @override
  String get security_tab_alerts => 'Alertas';

  @override
  String get security_tab_events => 'Eventos';

  @override
  String get security_events_load_failed => 'Error al cargar eventos';

  @override
  String get security_alert_type_intrusion => 'Intrusión detectada';

  @override
  String get security_alert_type_entry_open => 'Acceso abierto';

  @override
  String get security_alert_type_smoke => 'Humo detectado';

  @override
  String get security_alert_type_co => 'CO detectado';

  @override
  String get security_alert_type_water_leak => 'Fuga de agua';

  @override
  String get security_alert_type_gas => 'Gas detectado';

  @override
  String get security_alert_type_tamper => 'Manipulación detectada';

  @override
  String get security_alert_type_fault => 'Fallo del sistema';

  @override
  String get security_alert_type_device_offline => 'Dispositivo sin conexión';

  @override
  String get security_alert_type_unknown => 'Desconocido';

  @override
  String get security_event_alert_raised => 'Alerta emitida';

  @override
  String get security_event_alert_resolved => 'Alerta resuelta';

  @override
  String get security_event_alert_acknowledged => 'Alerta confirmada';

  @override
  String get security_event_alarm_state_changed => 'Estado de alarma cambiado';

  @override
  String get security_event_arming_mode_changed => 'Modo de armado cambiado';

  @override
  String security_event_title_alert_raised(String alertType) {
    return 'Alerta emitida: $alertType';
  }

  @override
  String security_event_title_alert_resolved(String alertType) {
    return 'Alerta resuelta: $alertType';
  }

  @override
  String security_event_title_alert_acknowledged(String alertType) {
    return 'Alerta confirmada: $alertType';
  }

  @override
  String security_event_title_alarm_state_changed(String from, String to) {
    return 'Estado de alarma cambiado: $from → $to';
  }

  @override
  String security_event_title_arming_mode_changed(String from, String to) {
    return 'Modo de armado cambiado: $from → $to';
  }

  @override
  String security_state_transition(String from, String to) {
    return '$from → $to';
  }

  @override
  String get security_overlay_alarm_triggered => 'Alarma disparada';

  @override
  String get security_overlay_default_title => 'Alerta de seguridad';

  @override
  String get security_overlay_acknowledge => 'Confirmar';

  @override
  String get security_overlay_open_security => 'Abrir seguridad';

  @override
  String get room_overview_no_room =>
      'No hay habitación asignada a esta pantalla';

  @override
  String get room_overview_display_not_configured => 'Pantalla no configurada';

  @override
  String get room_overview_load_failed =>
      'Error al cargar datos de la habitación';

  @override
  String room_overview_lights_active(int lightsOn, int totalLights) {
    return '$lightsOn de $totalLights activas';
  }

  @override
  String room_overview_light_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count luces',
      one: '1 luz',
    );
    return '$_temp0';
  }

  @override
  String room_overview_device_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos',
      one: '1 dispositivo',
    );
    return '$_temp0';
  }

  @override
  String room_overview_reading_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count lecturas',
      one: '1 lectura',
    );
    return '$_temp0';
  }

  @override
  String get room_overview_action_failed => 'Acción fallida';

  @override
  String get suggested_action_turn_off_lights => 'Apagar luces';

  @override
  String get suggested_action_movie_mode => 'Modo película';

  @override
  String get suggested_action_night_mode => 'Modo nocturno';

  @override
  String get shading_fully_closed => 'Totalmente cerrado';

  @override
  String get shading_fully_open => 'Totalmente abierto';

  @override
  String get sensor_label_light => 'Luz';

  @override
  String get settings_save_failed => 'Error al guardar los ajustes.';

  @override
  String get app_error_failed_to_start => 'El panel no ha podido iniciarse';

  @override
  String get app_error_unexpected =>
      'Reiniciar suele solucionarlo. Si sigue pasando, revisa la pasarela.';

  @override
  String get app_error_restart_button => 'Reiniciar';

  @override
  String get app_error_permit_join_hint =>
      'Pide al administrador que active \"Permit join\" en la app de administración y luego reinicia el panel.';

  @override
  String get app_error_connection_failed_stored =>
      'No se pudo conectar al servidor almacenado.';

  @override
  String app_error_connection_failed_backend(String name, String address) {
    return 'No se pudo conectar a $name en $address';
  }

  @override
  String get app_error_snapshot_unsupported =>
      'Actualiza la pasarela para cargar esta pantalla.';

  @override
  String get app_error_initialization_failed =>
      'Error al inicializar la conexión con el servidor.';

  @override
  String app_error_connection_failed_url(String url) {
    return 'No se pudo conectar a $url';
  }

  @override
  String get deck_empty_title => 'No hay páginas configuradas';

  @override
  String get deck_empty_description =>
      'Configure su panel de control en la administración.';

  @override
  String get alert_banner_view_button => 'Ver';

  @override
  String get sensor_chart_label_now => 'Ahora';

  @override
  String get room_name_fallback => 'Habitación';

  @override
  String get weather_tile_not_configured => 'No configurado';

  @override
  String entry_cameras_status_active(int count) {
    return '$count activas';
  }

  @override
  String get buddy_dismiss => 'Cerrar';

  @override
  String get buddy_apply => 'Aplicar';

  @override
  String get buddy_got_it => 'Entendido';

  @override
  String get buddy_empty_state_message =>
      'Buddy le dice qué está encendido y lo cambia por usted.';

  @override
  String get buddy_init_failed_message => 'Buddy no pudo iniciarse.';

  @override
  String get buddy_provider_not_configured_description =>
      'El asistente aún no está configurado. Elija un proveedor en la app de administración.';

  @override
  String get buddy_thinking => 'Pensando';

  @override
  String get buddy_hint_default => 'Pregunte a Buddy';

  @override
  String get buddy_error_load_conversations => 'Error al cargar conversaciones';

  @override
  String get buddy_error_create_conversation => 'Error al crear conversación';

  @override
  String get buddy_error_load_messages => 'Error al cargar mensajes';

  @override
  String get buddy_error_send_message => 'Error al enviar mensaje';

  @override
  String get buddy_error_provider_not_configured =>
      'Proveedor de IA no configurado';

  @override
  String get buddy_error_request_timeout =>
      'Tiempo de espera agotado. Inténtelo de nuevo.';

  @override
  String get buddy_error_connection_error =>
      'Error de conexión. Compruebe su red.';

  @override
  String get buddy_error_already_answered =>
      'Buddy ya respondió a este mensaje. Si lo envía de nuevo, se ejecutará otra vez.';

  @override
  String get buddy_error_actions_may_have_run =>
      'Puede que ya se hayan ejecutado acciones. Comprueba el estado antes de reenviar.';

  @override
  String get buddy_error_generic => 'Algo salió mal. Inténtelo de nuevo.';

  @override
  String get buddy_recording_too_short =>
      'Grabación demasiado corta. Mantenga pulsado más tiempo.';

  @override
  String get buddy_recording_permission_error =>
      'No se pudo iniciar la grabación. Compruebe los permisos del micrófono.';

  @override
  String get buddy_voice_listening => 'Escuchando';

  @override
  String buddy_voice_recording_progress(String time) {
    return 'Grabando $time';
  }

  @override
  String get buddy_voice_processing => 'Procesando';

  @override
  String get buddy_voice_transcribing => 'Transcribiendo audio...';

  @override
  String get buddy_state_ready => 'Listo';

  @override
  String get buddy_state_thinking => 'Pensando';

  @override
  String get buddy_state_loading => 'Cargando';

  @override
  String get buddy_state_not_set_up => 'Sin configurar';

  @override
  String get buddy_state_not_available => 'No disponible';

  @override
  String get buddy_state_connection_problem => 'Problema de conexión';

  @override
  String get buddy_new_conversation => 'Nueva conversación';

  @override
  String get buddy_loading_conversation => 'Cargando la conversación';

  @override
  String get buddy_not_sent => 'Buddy no respondió.';

  @override
  String get buddy_conversation_label => 'Conversación';

  @override
  String get buddy_hint_unavailable => 'No disponible';

  @override
  String get buddy_speak => 'Hablar';

  @override
  String get buddy_send => 'Enviar';

  @override
  String get buddy_starter_whats_on => '¿Qué está encendido ahora?';

  @override
  String get buddy_starter_windows => '¿Hay alguna ventana abierta?';

  @override
  String get buddy_starter_temperature => '¿Qué temperatura hace dentro?';

  @override
  String get buddy_empty_title => 'Pregunte sobre su hogar';

  @override
  String get buddy_open => 'Abrir Buddy';

  @override
  String get buddy_read_aloud => 'Leer en voz alta';

  @override
  String get buddy_stop_reading => 'Dejar de leer';

  @override
  String get buddy_voice_send_now => 'Enviar ahora';

  @override
  String get buddy_voice_working => 'Trabajando en ello';

  @override
  String buddy_voice_stops_in(String time) {
    return 'Se detiene solo en $time';
  }

  @override
  String get buddy_voice_one_moment => 'Un momento';

  @override
  String get security_events_error_unexpected_response =>
      'Respuesta inesperada';

  @override
  String media_activation_step_fallback(int index) {
    return 'Paso $index';
  }

  @override
  String get intent_error_deck_not_initialized => 'Deck no inicializado';

  @override
  String get intent_error_deck_item_not_found =>
      'Elemento del deck no encontrado';

  @override
  String get intent_error_no_home_item => 'Elemento de inicio no disponible';

  @override
  String get intent_error_scenes_not_available =>
      'Servicio de escenas no disponible';

  @override
  String get intent_error_scene_activation_failed =>
      'Error al activar la escena';

  @override
  String get intent_error_scene_activation_error =>
      'Error durante la activación de la escena';

  @override
  String get intent_error_device_repo_not_available =>
      'Repositorio de propiedades del dispositivo no disponible';

  @override
  String get intent_error_set_property_failed =>
      'Error al establecer el valor de la propiedad';

  @override
  String get intent_error_set_property_error =>
      'Error al configurar el valor de la propiedad';

  @override
  String get intent_error_toggle_device_failed =>
      'Error al conmutar el dispositivo';

  @override
  String get intent_error_toggle_device_error =>
      'Error durante la conmutación del dispositivo';

  @override
  String get settings_display_screen_lock_never => 'Nunca';

  @override
  String virtual_measurement_quality(String quality) {
    return 'Calidad: $quality';
  }

  @override
  String get virtual_measurement_members => 'Fuentes';

  @override
  String get virtual_measurement_conversion => 'Fuente';

  @override
  String get virtual_measurement_state_good => 'Buena';

  @override
  String get virtual_measurement_state_degraded => 'Calidad reducida';

  @override
  String get virtual_measurement_state_input_degraded => 'Calidad reducida';

  @override
  String get virtual_measurement_state_unavailable => 'No disponible';

  @override
  String get virtual_measurement_state_runtime_unavailable => 'No disponible';

  @override
  String get virtual_measurement_state_ready => 'Listo';

  @override
  String get virtual_measurement_state_configured => 'Listo';

  @override
  String get virtual_measurement_state_missing => 'Falta la fuente';

  @override
  String get virtual_measurement_state_incompatible => 'Medición incompatible';

  @override
  String get virtual_measurement_state_incompatible_source =>
      'Medición incompatible';

  @override
  String get virtual_measurement_state_incompatible_output =>
      'Medición incompatible';

  @override
  String get virtual_measurement_state_incompatible_ntc_semantics =>
      'Medición incompatible';

  @override
  String get virtual_measurement_state_offline => 'Fuente desconectada';

  @override
  String get virtual_measurement_state_invalid => 'Valor inválido';

  @override
  String get virtual_measurement_state_invalid_input => 'Valor inválido';

  @override
  String get virtual_measurement_state_invalid_result => 'Valor inválido';

  @override
  String get virtual_measurement_state_nonfinite_output => 'Valor inválido';

  @override
  String get virtual_measurement_state_stale => 'Muestra caducada';

  @override
  String get virtual_measurement_state_expired => 'Muestra caducada';

  @override
  String get virtual_measurement_state_disabled => 'Desactivado';

  @override
  String get virtual_measurement_state_output_disabled => 'Desactivado';

  @override
  String get virtual_measurement_state_quorum_lost =>
      'No hay suficientes entradas válidas';

  @override
  String get virtual_measurement_state_invalid_policy =>
      'Configuración inválida';

  @override
  String get virtual_measurement_state_invalid_configuration =>
      'Configuración inválida';

  @override
  String get virtual_measurement_state_awaiting_fresh_sample =>
      'Esperando una muestra reciente';

  @override
  String get virtual_measurement_state_runtime_error => 'Error de ejecución';

  @override
  String get virtual_measurement_state_graph_quarantined =>
      'Grafo de dependencias aislado';

  @override
  String get virtual_measurement_state_input_out_of_range =>
      'Valor fuera del rango';

  @override
  String get virtual_measurement_state_output_out_of_range =>
      'Valor fuera del rango';

  @override
  String get virtual_measurement_state_invalid_domain =>
      'Fuera del dominio matemático';

  @override
  String get virtual_measurement_state_producer_disposed =>
      'Productor detenido';

  @override
  String get virtual_measurement_state_unknown => 'Diagnóstico desconocido';

  @override
  String get climate_temperature_coverage_conflict =>
      'Los sensores de temperatura de la habitación se solapan. Selecciona un representante en los ajustes de participación en el clima de la habitación.';

  @override
  String get climate_temperature_coverage_unavailable =>
      'La temperatura de la habitación no está disponible. Comprueba la configuración y la disponibilidad de los sensores.';

  @override
  String get virtual_measurement_state_outlier => 'Valor atípico excluido';

  @override
  String get virtual_measurement_state_insufficient_comparison_cohort =>
      'Fuentes insuficientes para comparar';

  @override
  String get virtual_measurement_state_unknown_members =>
      'Los miembros desconocidos impiden un resultado';

  @override
  String virtual_measurement_weight(String weight) {
    return 'Peso $weight';
  }

  @override
  String get virtual_measurement_true => 'Detectado';

  @override
  String get virtual_measurement_false => 'No detectado';

  @override
  String get groupActualFeedback => 'Información física recibida';

  @override
  String get groupReload => 'Recargar / reconectar';

  @override
  String get groupUncertain =>
      'Resultado del comando incierto. Recargue la información real antes de otro intento.';

  @override
  String get groupUnknown => 'Desconocido';

  @override
  String get groupMixed => 'Mixto';

  @override
  String get groupOn => 'Encendido';

  @override
  String get groupOff => 'Apagado';

  @override
  String get groupUnavailable => 'No disponible';

  @override
  String get groupOpen => 'Abrir';

  @override
  String get groupClose => 'Cerrar';

  @override
  String get groupStop => 'Detener';

  @override
  String get groupReadinessUnavailable =>
      'Disponibilidad del comando desconocida';

  @override
  String get groupCoverMeaning =>
      'ABRIR/CERRAR confirma el inicio del movimiento o un extremo alcanzado, no todo el recorrido. STOP requiere información de parada cualificada.';

  @override
  String groupCommandOutcome(String status) {
    return 'Comando de grupo: $status';
  }

  @override
  String get groupPending => 'Pendiente';

  @override
  String get groupConfirmed => 'Confirmado';

  @override
  String get groupPartial => 'Parcial';

  @override
  String get groupFailed => 'Fallido';

  @override
  String get groupSuperseded => 'Sustituido';

  @override
  String get groupTimedOut => 'Tiempo agotado';

  @override
  String get groupFieldOn => 'Alimentación';

  @override
  String get groupFieldSpeed => 'Velocidad';

  @override
  String get groupFieldSwing => 'Oscilación';

  @override
  String get groupFieldDirection => 'Dirección';

  @override
  String get groupFieldMode => 'Modo';

  @override
  String get groupFieldPosition => 'Posición';

  @override
  String get groupFieldTilt => 'Inclinación';

  @override
  String get groupFieldType => 'Tipo';

  @override
  String get groupFieldStatus => 'Estado';

  @override
  String get groupFieldInUse => 'En uso';

  @override
  String get groupFieldBrightness => 'Brillo';

  @override
  String get groupFieldSaturation => 'Saturación';

  @override
  String get groupOpenAll => 'Abrir todas';

  @override
  String get groupCloseAll => 'Cerrar todas';

  @override
  String get groupStopAll => 'Detener todas';

  @override
  String get thermostatComfortComfort => 'Confort';

  @override
  String get thermostatComfortEco => 'Eco';

  @override
  String get thermostatComfortAway => 'Ausente';

  @override
  String get space_activity_title => 'Modos';

  @override
  String get space_activity_work => 'Trabajo';

  @override
  String get space_activity_relax => 'Descanso';

  @override
  String get space_activity_sleep => 'Sueño';

  @override
  String get space_activity_entertainment => 'Entretenimiento';

  @override
  String get space_activity_away => 'Ausente';

  @override
  String get space_activity_manual => 'Manual';

  @override
  String get space_activity_active => 'Seleccionado · órdenes completadas';

  @override
  String get space_activity_partial =>
      'Seleccionado · algunas órdenes no se completaron';

  @override
  String get space_activity_failed => 'Seleccionado · órdenes fallidas';

  @override
  String get space_activity_interrupted => 'Seleccionado · interrumpido';

  @override
  String get space_activity_pending => 'Enviando';

  @override
  String get space_activity_details => 'Detalles del modo';

  @override
  String get space_activity_security => 'Seguridad';

  @override
  String get space_activity_commands_sent => 'Órdenes completadas';

  @override
  String get space_activity_disabled => 'Desactivado';

  @override
  String get space_activity_no_targets => 'Sin dispositivos compatibles';

  @override
  String get space_activity_unsupported => 'No compatible';

  @override
  String get space_activity_unconfirmed =>
      'Solicitud sin confirmar. Compruebe la selección actual antes de reintentarlo.';

  @override
  String get space_activity_conflict =>
      'El modo cambió en otro lugar. Revise la selección actualizada y vuelva a intentarlo.';

  @override
  String get space_activity_unavailable =>
      'No se pudieron cargar los modos. Actualice para continuar.';

  @override
  String get space_activity_outcome_notice =>
      'Son resultados de órdenes. El estado del dispositivo puede variar. Manual borra la selección sin restaurar los ajustes anteriores.';

  @override
  String get dewPointTitle => 'Punto de rocío';

  @override
  String get dewPointBoundary =>
      'Se necesitan ambas lecturas. No es la temperatura de la habitación ni del suelo.';

  @override
  String get space_schedule_title => 'Horario';

  @override
  String get space_schedule_loading => 'Cargando horario…';

  @override
  String get space_schedule_clock_uncertain =>
      'La hora cambió; los activadores automáticos están en pausa.';

  @override
  String get space_schedule_unavailable => 'Horario no disponible o detenido.';

  @override
  String get space_schedule_manual =>
      'Selección manual hasta el próximo activador';

  @override
  String get space_schedule_current => 'Modo actual planificado';

  @override
  String get space_schedule_next => 'Próximo cambio';

  @override
  String get space_schedule_empty => 'No hay próximas entradas.';

  @override
  String get space_schedule_last_failed =>
      'El último intento programado falló o se interrumpió. Consulte los resultados de la actividad.';

  @override
  String get space_schedule_plan_only =>
      'Los horarios no confirman el estado de los dispositivos.';

  @override
  String get space_occupancy_title => 'Ocupación de la habitación';

  @override
  String get space_occupancy_occupied => 'Ocupada';

  @override
  String get space_occupancy_vacant => 'Vacía';

  @override
  String get space_occupancy_unknown => 'Ocupación desconocida o no disponible';

  @override
  String get space_occupancy_manual =>
      'Modo manual: automatización de ocupación en pausa';

  @override
  String get space_occupancy_automatic =>
      'Automatización de ocupación activada';

  @override
  String get space_automations_title => 'Automatizaciones';

  @override
  String get space_automations_on => 'Activada';

  @override
  String get space_automations_off => 'Desactivada';

  @override
  String get space_automations_suspended =>
      'En pausa: se activó demasiadas veces';

  @override
  String get space_automations_invalid =>
      'Requiere revisión en la administración';

  @override
  String get space_automations_last_failed => 'La última ejecución falló';

  @override
  String get space_automations_toggle_failed =>
      'No se pudo cambiar la automatización. Inténtalo de nuevo.';

  @override
  String get space_automations_toggle_incomplete =>
      'Esta automatización no está completa y no se puede activar.';

  @override
  String get space_automations_toggle_not_found =>
      'Esta automatización ya no existe.';

  @override
  String get state_loading => 'Cargando';

  @override
  String get state_not_configured_hint =>
      'Configúralo en la app de administración.';

  @override
  String get outcome_setting => 'Ajustando';

  @override
  String get outcome_sent => 'Enviado';

  @override
  String get outcome_completed => 'Completado';

  @override
  String get outcome_partial => 'Parcial';

  @override
  String get outcome_failed => 'Error';

  @override
  String get outcome_refused => 'Rechazado';

  @override
  String get outcome_superseded => 'Sustituido por una solicitud más reciente';

  @override
  String get outcome_not_confirmed => 'Sin confirmar';

  @override
  String get outcome_timed_out => 'Tiempo agotado';

  @override
  String get outcome_refresh_before_retry => 'actualiza antes de reintentar';

  @override
  String get outcome_conflict => 'Cambiado en otro lugar';

  @override
  String get outcome_mixed => 'Mixto';

  @override
  String get outcome_no_data => 'Sin datos';

  @override
  String get outcome_not_reporting => 'No informa';

  @override
  String outcome_last_update(String age) {
    return 'Última actualización hace $age';
  }

  @override
  String get outcome_no_devices => 'Sin dispositivos';

  @override
  String get outcome_not_supported => 'No compatible';

  @override
  String outcome_show_details(String label) {
    return '$label. Ver detalles';
  }

  @override
  String get outcome_details_note =>
      'Resultados de los comandos enviados, no lo que hacen los dispositivos ahora.';

  @override
  String sky_weather_open(String condition) {
    return 'Tiempo, $condition. Abrir previsión';
  }

  @override
  String room_card_open(String title, String value) {
    return '$title, $value. Abrir $title';
  }

  @override
  String get room_card_lower_target => 'Bajar la temperatura objetivo';

  @override
  String get room_card_raise_target => 'Subir la temperatura objetivo';

  @override
  String room_card_climate_mode(String mode) {
    return 'Modo de clima $mode. Cambiar';
  }

  @override
  String get room_card_open_shading => 'Abrir persianas';

  @override
  String get room_card_close_shading => 'Cerrar persianas';

  @override
  String get room_card_media_play => 'Reproducir';

  @override
  String get room_card_media_pause => 'Pausa';

  @override
  String get room_card_media_stop => 'Detener';

  @override
  String get room_mode_title => 'Modo de la habitación';

  @override
  String get room_mode_unavailable => 'Los modos no están disponibles';

  @override
  String room_mode_part_unfinished(String domain) {
    return '$domain no terminó';
  }

  @override
  String room_mode_button(String mode) {
    return 'Modo de la habitación $mode. Cambiar el modo';
  }

  @override
  String room_mode_details_title(String mode) {
    return 'Modo de la habitación: $mode';
  }

  @override
  String room_mode_retry(String mode) {
    return 'Reintentar $mode';
  }

  @override
  String get room_schedule_paused => 'Programa en pausa · reloj sin ajustar';

  @override
  String room_schedule_failed(String mode, String time) {
    return '$mode a las $time falló';
  }

  @override
  String room_schedule_at(String mode, String time) {
    return '$mode a las $time';
  }

  @override
  String get room_occupancy_unknown => 'Ocupación desconocida';

  @override
  String get room_occupancy_manual => 'Manual · automatización en pausa';

  @override
  String get room_occupancy_automation_on => 'automatización activa';

  @override
  String room_scene_run(String name) {
    return 'Ejecutar la escena $name';
  }

  @override
  String room_energy_open(String value) {
    return 'Energía, $value. Abrir energía';
  }

  @override
  String room_card_idling_target(String temperature) {
    return 'En reposo, objetivo $temperature';
  }

  @override
  String get room_overview_error_title => 'La habitación no se cargó';

  @override
  String get room_overview_error_message =>
      'La pasarela respondió con un error. El reloj y el tiempo siguen funcionando.';

  @override
  String get room_overview_try_again => 'Intentar de nuevo';

  @override
  String get room_overview_empty_title => 'Aquí no hay nada que controlar';

  @override
  String get room_overview_empty_message =>
      'Las luces, el clima, las persianas y los medios aparecen aquí cuando estén en esta habitación.';

  @override
  String get room_overview_not_set_up_title =>
      'La habitación aún no está configurada';

  @override
  String get room_overview_not_set_up_message =>
      'Añade dispositivos a esta habitación en la app de administración y asígnales un rol; aparecerán aquí.';

  @override
  String sky_room_readings(String readings) {
    return 'En la habitación: $readings';
  }

  @override
  String get lights_scenes_label => 'Escenas de iluminación';

  @override
  String get lights_roles_title => 'Funciones de luz';

  @override
  String lights_role_turn_on(String role) {
    return 'Encender $role';
  }

  @override
  String lights_role_turn_off(String role) {
    return 'Apagar $role';
  }

  @override
  String lights_scene_run(String scene) {
    return 'Ejecutar escena $scene';
  }

  @override
  String get lights_property_title => 'Propiedad de la luz';

  @override
  String lights_property_choose(String property) {
    return '$property. Elegir qué ajustar';
  }

  @override
  String get climate_aux_only_title =>
      'En esta habitación no hay calefacción ni refrigeración';

  @override
  String get climate_aux_only_message =>
      'Los dispositivos de aire funcionan por su cuenta.';

  @override
  String climate_aux_on_count(int on, int total) {
    return '$on de $total encendidos';
  }

  @override
  String climate_aux_power(String name) {
    return 'Encendido de $name';
  }

  @override
  String climate_target_lower(String step) {
    return 'Bajar el objetivo $step';
  }

  @override
  String climate_target_raise(String step) {
    return 'Subir el objetivo $step';
  }

  @override
  String get shading_roles_title => 'Funciones de las cortinas';

  @override
  String shading_role_open(String role) {
    return 'Abrir $role';
  }

  @override
  String shading_role_close(String role) {
    return 'Cerrar $role';
  }

  @override
  String get shading_group_label => 'Grupo de cortinas';

  @override
  String get shading_group_positions_differ => 'posiciones distintas';

  @override
  String lights_role_lights(String role) {
    return 'Ver luces de $role';
  }

  @override
  String domain_offline_count(int count) {
    return '$count sin conexión';
  }

  @override
  String get deck_mode_status_matches => 'Coincide con la habitación';

  @override
  String get deck_mode_status_last_applied => 'Último aplicado';

  @override
  String climate_open_device(String device) {
    return 'Abrir $device';
  }

  @override
  String overlay_more_rows(int count) {
    return '+$count más';
  }

  @override
  String get overlay_try_again => 'Reintentar';

  @override
  String get overlay_trying => 'Intentando…';

  @override
  String get overlay_close => 'Cerrar';

  @override
  String get overlay_continue => 'Continuar';

  @override
  String get connection_banner_lost => 'Conexión perdida. Reconectando';

  @override
  String get connection_reconnecting_title => 'Reconectando con la pasarela';

  @override
  String get connection_still_trying_title => 'Seguimos intentando reconectar';

  @override
  String get connection_paused_message =>
      'Los controles están en pausa. Los valores en pantalla pueden estar desactualizados.';

  @override
  String get connection_offline_title => 'No se puede conectar con la pasarela';

  @override
  String connection_offline_message(String time) {
    return 'Sin conexión desde hace más de un minuto. Última conexión a las $time. El panel sigue intentándolo en segundo plano.';
  }

  @override
  String get connection_offline_message_unknown =>
      'Sin conexión desde hace más de un minuto. El panel sigue intentándolo en segundo plano.';

  @override
  String get connection_gateway_setup => 'Configurar pasarela';

  @override
  String get connection_auth_title => 'La pasarela ya no acepta este panel';

  @override
  String get connection_auth_message =>
      'Se retiró su acceso o se restableció la pasarela. Vuelve a configurar el panel para reconectarlo.';

  @override
  String get connection_auth_setup => 'Configurar pasarela';

  @override
  String get connection_network_title => 'La conexión con la pasarela falló';

  @override
  String get connection_network_message =>
      'No se pudo conectar con la pasarela. Comprueba la red del panel y que la pasarela esté encendida.';

  @override
  String get connection_server_title => 'La pasarela no está disponible';

  @override
  String get connection_server_message =>
      'El servicio de la pasarela no puede atender al panel ahora. Puede que se esté reiniciando o en mantenimiento.';

  @override
  String get system_restart_running_title => 'Reiniciando el panel';

  @override
  String get system_gateway_restart_running_title => 'Reiniciando la pasarela';

  @override
  String get system_restart_running_message =>
      'Tarda alrededor de un minuto. El resto de la casa sigue funcionando.';

  @override
  String get system_all_in_one_restart_running_message =>
      'Tarda alrededor de un minuto. El panel también hace de pasarela, así que no se podrá controlar la casa hasta que vuelva.';

  @override
  String get system_gateway_restart_running_message =>
      'El panel no puede controlar la casa hasta que vuelva la pasarela. Se volverá a conectar solo.';

  @override
  String get system_power_off_running_title => 'Apagando';

  @override
  String get system_gateway_power_off_running_title => 'Apagando la pasarela';

  @override
  String get system_power_off_running_message =>
      'La pantalla se apagará en unos segundos. El resto de la casa sigue funcionando.';

  @override
  String get system_all_in_one_power_off_running_message =>
      'La pantalla se apagará en unos segundos. El panel también hace de pasarela, así que no se podrá controlar la casa hasta que se vuelva a encender.';

  @override
  String get system_gateway_power_off_running_message =>
      'El panel no puede controlar la casa hasta que se vuelva a encender la pasarela.';

  @override
  String get system_reset_running_title => 'Restableciendo el panel';

  @override
  String get system_gateway_reset_running_title => 'Restableciendo la pasarela';

  @override
  String get system_reset_running_message =>
      'Se están borrando los ajustes de este panel. Mantenlo encendido. Tarda unos dos minutos.';

  @override
  String get system_all_in_one_reset_running_message =>
      'Se están borrando los ajustes de este panel y de la pasarela que ejecuta. Mantenlo encendido. Tarda unos dos minutos.';

  @override
  String get system_gateway_reset_running_message =>
      'Se están borrando los ajustes de la pasarela. Mantenla encendida.';

  @override
  String get system_reset_done_title => 'Panel restablecido';

  @override
  String get system_gateway_reset_done_title => 'Pasarela restablecida';

  @override
  String get system_reset_done_message =>
      'Volverá a pedir su pasarela y su habitación.';

  @override
  String get system_all_in_one_reset_done_message =>
      'El panel y la pasarela que ejecuta vuelven a tener los ajustes de fábrica. Configúralos de nuevo para controlar la casa.';

  @override
  String get system_gateway_reset_done_message =>
      'La pasarela vuelve a tener los ajustes de fábrica. Conecta de nuevo este panel cuando esté configurada.';

  @override
  String get system_restart_failed_title => 'El reinicio del panel falló';

  @override
  String get system_gateway_restart_failed_title =>
      'El reinicio de la pasarela falló';

  @override
  String get system_power_off_failed_title => 'El apagado del panel falló';

  @override
  String get system_gateway_power_off_failed_title =>
      'El apagado de la pasarela falló';

  @override
  String get system_action_failed_message =>
      'Se detuvo con un error antes de terminar.';

  @override
  String get system_reset_failed_title =>
      'El restablecimiento del panel no terminó';

  @override
  String get system_gateway_reset_failed_title =>
      'El restablecimiento de la pasarela no terminó';

  @override
  String get system_reset_failed_message =>
      'Puede que algunos ajustes ya se hayan borrado. Revísalos antes de continuar.';

  @override
  String get system_gateway_reset_failed_message =>
      'Puede que algunos ajustes de la pasarela ya se hayan borrado. Revísalos antes de continuar.';

  @override
  String get suggestion_dismiss => 'Descartar';

  @override
  String get suggestion_apply_failed => 'No se pudo aplicar';

  @override
  String get suggestion_try_again => 'Reintentar';

  @override
  String get security_ring_alarm => 'Alarma';

  @override
  String get security_ring_entry_delay => 'Retardo de entrada';

  @override
  String get security_ring_silenced => 'Alarma silenciada';

  @override
  String get security_ring_armed_home => 'Armada en casa';

  @override
  String get security_ring_armed_away => 'Armada fuera';

  @override
  String get security_ring_armed_night => 'Armada noche';

  @override
  String get security_ring_disarmed => 'Desarmada';

  @override
  String get security_ring_no_data => 'Sin datos';

  @override
  String security_ring_points_open(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count accesos están abiertos',
      one: '1 acceso está abierto',
    );
    return '$_temp0';
  }

  @override
  String security_ring_points_closed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Los $count accesos cerrados',
      one: 'El acceso está cerrado',
    );
    return '$_temp0';
  }

  @override
  String security_tab_alerts_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Alertas, $count nuevas',
      one: 'Alertas, 1 nueva',
    );
    return '$_temp0';
  }

  @override
  String get security_point_open => 'Abierto';

  @override
  String get security_point_closed => 'Cerrado';

  @override
  String get security_point_locked => 'Bloqueado';

  @override
  String get security_point_unlocked => 'Desbloqueado';

  @override
  String get security_point_offline => 'Sin conexión';

  @override
  String get security_point_no_data => 'Sin datos';

  @override
  String get security_points_empty_title => 'No hay puertas ni ventanas';

  @override
  String get security_points_empty_message =>
      'Los accesos aparecen cuando este espacio tiene sensores de puertas o ventanas.';

  @override
  String get security_alerts_empty_title => 'Sin alertas';

  @override
  String get security_alerts_empty_message => 'Nada necesita tu atención.';

  @override
  String get security_events_empty_title => 'Todavía no ha pasado nada';

  @override
  String get security_events_empty_message =>
      'Aquí aparecen los cambios de armado, las alarmas y las alertas.';

  @override
  String get security_list_failed_title => 'Esta lista no se cargó';

  @override
  String get security_acknowledge => 'Confirmar';

  @override
  String get security_acknowledge_all => 'Confirmar todas';

  @override
  String get security_acknowledged => 'Confirmada';

  @override
  String security_acknowledge_alert(String alert) {
    return 'Confirmar $alert';
  }

  @override
  String get security_events_refresh => 'Actualizar eventos';

  @override
  String get security_back_to_alarm => 'Volver al estado de la alarma';

  @override
  String entry_locks_count(int locked, int total) {
    return '$locked de $total bloqueadas';
  }

  @override
  String get entry_house_modes_not_set =>
      'Modos de casa: configúralos en la administración';

  @override
  String get thermostat_details => 'Detalles';

  @override
  String get thermostat_details_show => 'Mostrar detalles';

  @override
  String get thermostat_details_hide => 'Ocultar detalles';

  @override
  String get thermostat_details_now => 'Ahora';

  @override
  String get thermostat_details_last_command => 'Último comando';

  @override
  String get thermostat_details_installers => 'Para instaladores';

  @override
  String get thermostat_details_doing => 'Estado';

  @override
  String get thermostat_details_target => 'Objetivo';

  @override
  String get thermostat_details_mode => 'Modo';

  @override
  String get thermostat_details_room => 'Temperatura de la sala';

  @override
  String get thermostat_details_reported_mode => 'Modo en el termostato';

  @override
  String get thermostat_details_reported_heating =>
      'Objetivo de calefacción en el termostato';

  @override
  String get thermostat_details_reported_cooling =>
      'Objetivo de refrigeración en el termostato';

  @override
  String get thermostat_details_last_report => 'Último informe';

  @override
  String get thermostat_details_request => 'Solicitud';

  @override
  String get thermostat_details_link => 'Vínculo';

  @override
  String get thermostat_details_integration => 'Integración';

  @override
  String get thermostat_details_regulation => 'Regulación';

  @override
  String get thermostat_details_reported => 'Notificado';

  @override
  String get thermostat_regulation_native => 'Por el propio termostato, en °C';

  @override
  String get thermostat_link_bound => 'Vinculado';

  @override
  String get thermostat_link_releasing => 'Liberándose';

  @override
  String get thermostat_link_released => 'Liberado';

  @override
  String get thermostat_request_answered => 'Respondida';

  @override
  String get thermostat_request_interrupted => 'Interrumpida';

  @override
  String get thermostat_answer_accepted => 'Aceptado';

  @override
  String get thermostat_answer_unknown => 'Sin respuesta';

  @override
  String get thermostat_heating_target => 'Objetivo de calefacción';

  @override
  String get thermostat_cooling_target => 'Objetivo de refrigeración';

  @override
  String get thermostat_activity_idle => 'Inactivo';

  @override
  String get thermostat_inside_range => 'Dentro del rango · nada que hacer';

  @override
  String thermostat_keeping_range(String low, String high) {
    return 'Manteniendo $low–$high';
  }

  @override
  String get thermostat_sent_waiting => 'Enviado · esperando al termostato';

  @override
  String get thermostat_result_unknown => 'Resultado desconocido';

  @override
  String get thermostat_note_stale =>
      'No hay datos del termostato. Los controles están en pausa.';

  @override
  String get thermostat_note_unknown =>
      'El termostato no respondió. Puede que el cambio no se haya aplicado.';

  @override
  String get thermostat_note_refused => 'El termostato rechazó el cambio.';

  @override
  String get thermostat_note_changed => 'Cambiado fuera del panel';

  @override
  String get thermostat_note_crossed =>
      'El objetivo de calefacción debe estar por debajo del de refrigeración. Cámbielo para fijar un rango.';

  @override
  String get thermostat_note_start_range =>
      'Fije el objetivo de calefacción y el de refrigeración para establecer un rango.';

  @override
  String get thermostat_reason_offline => 'El termostato está desconectado';

  @override
  String get thermostat_reason_link => 'El enlace con la unidad no está listo';

  @override
  String get thermostat_reason_stale =>
      'Su último informe es demasiado antiguo';

  @override
  String get thermostat_reason_no_data => 'El termostato no envía datos';

  @override
  String get thermostat_reason_busy => 'Un comando anterior sigue en curso';

  @override
  String get thermostat_note_unlinked =>
      'Este termostato no está vinculado a su unidad. Revísalo en la administración.';

  @override
  String get thermostat_check_again => 'Comprobar de nuevo';

  @override
  String get thermostat_turn_on => 'Encender';

  @override
  String thermostat_off_latch(String time) {
    return 'Apagado aquí a las $time. Sigue apagado hasta que alguien lo encienda.';
  }

  @override
  String get thermostat_presets_label => 'Preajuste de confort';

  @override
  String get thermostat_override_label => 'Anulación';

  @override
  String thermostat_override_holding(String temperature, String time) {
    return 'Manteniendo $temperature hasta las $time';
  }

  @override
  String thermostat_override_change(String label) {
    return '$label. Cambiar duración';
  }

  @override
  String thermostat_keep_for(String temperature) {
    return 'Mantener $temperature durante';
  }

  @override
  String thermostat_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minutos',
      one: '1 minuto',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_hours(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count horas',
      one: '1 hora',
    );
    return '$_temp0';
  }

  @override
  String thermostat_duration_until(String duration, String time) {
    return '$duration · hasta las $time';
  }

  @override
  String get thermostat_back => 'Atrás';

  @override
  String get thermostat_keep => 'Mantener';

  @override
  String thermostat_rail_mode(String mode) {
    return 'Modo: $mode';
  }

  @override
  String thermostat_child_lock_state(String state) {
    return 'Bloqueo infantil: $state';
  }

  @override
  String get thermostat_off_latch_held =>
      'Apagado. Seguirá apagado hasta que alguien lo encienda.';

  @override
  String get thermostat_presets_paused => 'Los ajustes están en pausa';

  @override
  String thermostat_members_on(String activity, int on, int total) {
    return '$activity · $on de $total encendidos';
  }

  @override
  String thermostat_override_short(String temperature, String time) {
    return '$temperature hasta las $time';
  }

  @override
  String thermostat_override_uncertain(String temperature) {
    return 'Manteniendo $temperature · fin sin confirmar';
  }

  @override
  String thermostat_rail_presets(String preset) {
    return 'Ajuste de confort: $preset';
  }

  @override
  String get thermostat_note_floor =>
      'El suelo está demasiado caliente. La calefacción se mantiene apagada.';

  @override
  String get thermostat_note_locked =>
      'Los controles están bloqueados. Desbloquéalos para hacer cambios.';

  @override
  String thermostat_paused_because(String reason) {
    return 'En pausa · $reason';
  }

  @override
  String get thermostat_details_why => 'Por qué';

  @override
  String get thermostat_details_controller => 'Controlador';

  @override
  String get thermostat_details_floor => 'Temperatura del suelo';

  @override
  String thermostat_details_member_floor(String name) {
    return '$name · suelo';
  }

  @override
  String thermostat_details_member_dew(String name) {
    return '$name · punto de rocío';
  }

  @override
  String get thermostat_details_sensor_room => 'Sensor de la habitación';

  @override
  String get thermostat_details_sensor_floor => 'Sensor del suelo';

  @override
  String get thermostat_details_sensor_contact => 'Contacto de ventana';

  @override
  String get thermostat_controller_ready => 'Listo';

  @override
  String get thermostat_controller_paused => 'En pausa';

  @override
  String get thermostat_controller_draft => 'Sin configurar';

  @override
  String get thermostat_controller_not_ready => 'No está listo';

  @override
  String get thermostat_member_on => 'Encendido';

  @override
  String get thermostat_member_off => 'Apagado';

  @override
  String get thermostat_member_missing => 'Falta';

  @override
  String get thermostat_member_unchecked => 'sin comprobar';

  @override
  String get thermostat_guard_floor => 'protección del suelo';

  @override
  String get thermostat_guard_dew => 'protección de punto de rocío';

  @override
  String thermostat_sensor_fresh(int seconds) {
    return 'Reciente, hace $seconds s';
  }

  @override
  String get thermostat_sensor_fresh_now => 'Reciente';

  @override
  String get thermostat_sensor_stale => 'Demasiado antiguo';

  @override
  String get thermostat_sensor_missing => 'Falta';

  @override
  String get thermostat_sensor_unusable => 'No utilizable';

  @override
  String get thermostat_why_off => 'Apagado';

  @override
  String get thermostat_why_window => 'Hay una ventana abierta';

  @override
  String get thermostat_why_dew => 'Protección de punto de rocío';

  @override
  String get thermostat_why_floor => 'Suelo demasiado caliente';

  @override
  String get thermostat_why_sensor => 'Un sensor no envía datos';

  @override
  String get thermostat_why_starting => 'Esperando a que arranque el sistema';

  @override
  String get thermostat_why_setup =>
      'Necesita configurarse en el administrador';

  @override
  String climate_comfort_badge(String preset) {
    return 'Ajuste de confort: $preset. Cambiar';
  }

  @override
  String get thermostat_details_relay => 'Relé';

  @override
  String get thermostat_override_end => 'Terminar anulación';

  @override
  String get thermostat_guard_sensor => 'sensor sin datos';

  @override
  String get thermostat_guard_setup => 'necesita configurarse';

  @override
  String get energy_whole_home => 'Energía de toda la casa';

  @override
  String get energy_used_today => 'Consumido hoy';

  @override
  String get energy_used_week => 'Consumido esta semana';

  @override
  String get energy_used_month => 'Consumido este mes';

  @override
  String energy_state_used(String value) {
    return 'Consumo: $value';
  }

  @override
  String energy_net_exported(String value) {
    return 'Exportación: $value';
  }

  @override
  String energy_net_imported(String value) {
    return 'Importación: $value';
  }

  @override
  String get energy_loading_today => 'Cargando hoy';

  @override
  String get energy_loading_week => 'Cargando esta semana';

  @override
  String get energy_loading_month => 'Cargando este mes';

  @override
  String get energy_no_data_today => 'No hay datos de hoy';

  @override
  String get energy_no_data_week => 'No hay datos de esta semana';

  @override
  String get energy_no_data_month => 'No hay datos de este mes';

  @override
  String get energy_state_failed => 'No se pudo cargar';

  @override
  String get energy_load_failed_title => 'La energía no se cargó';

  @override
  String get energy_produced => 'Producido';

  @override
  String get energy_legend_used => 'Consumido';

  @override
  String get energy_comparison_same_short => 'Igual';

  @override
  String get energy_no_data_title => 'Aún no hay datos de energía';

  @override
  String get energy_no_data_message =>
      'No se ha registrado nada en este periodo.';

  @override
  String energy_range_change(String range) {
    return 'Periodo: $range. Cambiar';
  }

  @override
  String get energy_load_failed_message =>
      'Compruebe la conexión e inténtelo de nuevo.';

  @override
  String energy_net_surplus(String value) {
    return '$value de excedente';
  }

  @override
  String energy_net_deficit(String value) {
    return '$value de déficit';
  }

  @override
  String get energy_legend_imported => 'Importado';

  @override
  String get energy_legend_exported => 'Exportado';

  @override
  String sensors_state_all_reporting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sensores',
      one: '1 sensor',
    );
    return '$_temp0 · todos informan';
  }

  @override
  String sensors_state_not_reporting(int count, int silent) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sensores',
      one: '1 sensor',
    );
    return '$_temp0 · $silent sin informar';
  }

  @override
  String sensors_state_alerts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count alertas',
      one: '1 alerta',
    );
    return '$_temp0';
  }

  @override
  String get sensors_filter_title => 'Mostrar';

  @override
  String sensors_filter_change(String category) {
    return 'Filtrar por categoría: $category';
  }

  @override
  String get sensors_filter_air_quality => 'Calidad del aire';

  @override
  String get sensors_filter_presence => 'Presencia';

  @override
  String get sensors_load_failed_title => 'No se cargaron los sensores';

  @override
  String get media_check_again => 'Comprobar de nuevo';

  @override
  String get media_load_failed_title => 'No se cargó multimedia';

  @override
  String get media_state_reconnecting => 'Reconectando';

  @override
  String get media_state_unavailable => 'No disponible';

  @override
  String media_names_and(String names, String last) {
    return '$names y $last';
  }

  @override
  String media_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos no respondieron',
      one: '1 dispositivo no respondió',
    );
    return '$_temp0';
  }

  @override
  String media_offline_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos sin conexión',
      one: '1 dispositivo sin conexión',
    );
    return '$_temp0';
  }

  @override
  String get media_turn_off_failed => 'No se apagó multimedia';

  @override
  String get media_turn_everything_off => 'Apagar todo';

  @override
  String get media_room_devices => 'Multimedia en esta habitación';

  @override
  String media_room_devices_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos',
      one: '1 dispositivo',
    );
    return '$_temp0';
  }

  @override
  String get media_activity_title => 'Actividad';

  @override
  String media_activity_change(String activity) {
    return 'Actividad: $activity. Cambiar';
  }

  @override
  String get media_playing_on => 'Reproduciendo en';

  @override
  String media_source_named(String source) {
    return 'Fuente $source';
  }

  @override
  String get media_step_done => 'Hecho';

  @override
  String get media_step_working => 'En curso';

  @override
  String get media_step_waiting => 'En espera';

  @override
  String get media_step_no_answer => 'Sin respuesta';

  @override
  String get media_step_skipped => 'Omitido';

  @override
  String media_step_power_on(String device) {
    return 'Encender $device';
  }

  @override
  String media_step_input(String input) {
    return 'Cambiar la entrada a $input';
  }

  @override
  String media_step_volume(String volume) {
    return 'Ajustar el volumen a $volume %';
  }

  @override
  String get media_details => 'Detalles';

  @override
  String get media_role_display => 'Pantalla';

  @override
  String get media_role_audio => 'Sonido';

  @override
  String get media_role_source => 'Fuente';

  @override
  String get media_progress => 'Posición de reproducción';

  @override
  String media_progress_value(String position, String duration) {
    return '$position de $duration';
  }

  @override
  String get media_stop => 'Detener';

  @override
  String media_remote_for(String device) {
    return 'Mando de $device';
  }

  @override
  String media_activity_not_started(String activityName) {
    return '$activityName no se inició';
  }

  @override
  String media_activity_unconfirmed(String activityName) {
    return '$activityName: inicio sin confirmar';
  }

  @override
  String get media_turn_off_unconfirmed => 'Apagado sin confirmar';

  @override
  String get media_gateway_error => 'La pasarela no pudo terminar';

  @override
  String get sensor_detail_reporting => 'Informando';

  @override
  String sensor_detail_last_update(String time) {
    return 'Último dato $time';
  }

  @override
  String sensor_detail_up_hour(String change) {
    return '$change más en la última hora';
  }

  @override
  String sensor_detail_down_hour(String change) {
    return '$change menos en la última hora';
  }

  @override
  String get sensor_detail_steady_hour => 'Estable en la última hora';

  @override
  String sensor_detail_since(String time) {
    return 'Desde $time';
  }

  @override
  String get sensor_range_hour => 'Última hora';

  @override
  String get sensor_range_day => 'Últimas 24 horas';

  @override
  String get sensor_range_week => 'Últimos 7 días';

  @override
  String get sensor_range_month => 'Últimos 30 días';

  @override
  String get sensor_events_all => 'Todos los eventos';

  @override
  String get sensor_event_first => 'Primera lectura conocida';

  @override
  String get sensor_history_unchanged => 'Sin cambios en este periodo';

  @override
  String get sensor_history_empty => 'Sin historial en este periodo';

  @override
  String get sensor_history_failed => 'No se cargó el historial';

  @override
  String get device_state_running => 'En marcha';

  @override
  String get device_state_idle => 'Inactivo';

  @override
  String get device_state_power_now => 'Potencia actual';

  @override
  String device_state_channels_count(int on, int total) {
    return '$on de $total';
  }

  @override
  String get device_state_channels_on => 'Canales encendidos';

  @override
  String device_state_channels_line(int on, int total) {
    return '$on de $total encendidos';
  }

  @override
  String device_state_now(String value) {
    return 'Ahora $value';
  }

  @override
  String get device_state_fault => 'Avería';

  @override
  String get device_state_none => 'Ninguna';

  @override
  String get device_state_tamper => 'Manipulación';

  @override
  String get device_state_tampered => 'Manipulado';

  @override
  String get device_state_siren => 'Sirena';

  @override
  String get device_state_microphone => 'Micrófono';

  @override
  String get device_state_last_event => 'Último evento';

  @override
  String get device_state_last_ring => 'Última llamada';

  @override
  String get device_state_properties => 'Propiedades';

  @override
  String get device_state_manufacturer => 'Fabricante';

  @override
  String get device_state_model => 'Modelo';

  @override
  String get device_state_serial => 'Número de serie';

  @override
  String get device_state_firmware => 'Firmware';

  @override
  String get device_state_hardware => 'Hardware';

  @override
  String get device_state_signal => 'Señal';

  @override
  String get device_state_connection => 'Conexión';

  @override
  String get device_state_connection_wired => 'Por cable';

  @override
  String get device_state_mode_auto => 'Automático';

  @override
  String get device_state_mode_spot => 'Localizado';

  @override
  String get device_state_mode_manual => 'Manual';

  @override
  String get device_state_mode_scheduled => 'Programado';

  @override
  String get input_event_pressed => 'Pulsado';

  @override
  String get input_event_long => 'Pulsación larga';

  @override
  String get input_event_double => 'Doble pulsación';

  @override
  String get input_event_triple => 'Triple pulsación';

  @override
  String get input_event_down => 'Mantenido';

  @override
  String get input_event_up => 'Soltado';

  @override
  String get input_list => 'Entradas';

  @override
  String input_read_only(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count entradas',
      one: '1 entrada',
    );
    return 'Solo lectura · $_temp0';
  }

  @override
  String get valve_open_action => 'Abrir válvula';

  @override
  String get valve_close_action => 'Cerrar válvula';

  @override
  String valve_open_confirm_title(String name) {
    return '¿Abrir $name?';
  }

  @override
  String get valve_open_confirm_message =>
      'El agua fluirá en cuanto se abra la válvula.';

  @override
  String get sprinkler_run => 'Iniciar';

  @override
  String sprinkler_run_minutes(int minutes) {
    return 'Regar $minutes min';
  }

  @override
  String sprinkler_run_confirm_title(String name) {
    return '¿Iniciar $name?';
  }

  @override
  String get sprinkler_run_confirm_message => 'Funcionará hasta que lo pares.';

  @override
  String sprinkler_remaining(int minutes) {
    return 'quedan $minutes min';
  }

  @override
  String get vacuum_start => 'Iniciar';

  @override
  String get vacuum_cleaning => 'Limpiando';

  @override
  String get vacuum_vacuuming => 'Aspirando';

  @override
  String get vacuum_mopping => 'Fregando';

  @override
  String get vacuum_docking => 'Volviendo a la base';

  @override
  String input_number(int number) {
    return 'Entrada $number';
  }

  @override
  String device_state_channel_number(int number) {
    return 'Canal $number';
  }

  @override
  String get camera_state_available => 'Disponible';

  @override
  String get camera_state_in_use => 'En uso';

  @override
  String get camera_state_unavailable => 'No disponible';

  @override
  String get camera_state_starting => 'Iniciando';

  @override
  String get camera_no_image => 'Sin imagen';

  @override
  String get camera_under_a_minute_ago => 'hace menos de 1 min';

  @override
  String get camera_detection_person => 'Persona';

  @override
  String get camera_detection_vehicle => 'Vehículo';

  @override
  String get camera_detection_animal => 'Animal';

  @override
  String get camera_detection_package => 'Paquete';

  @override
  String get camera_detection_license_plate => 'Matrícula';

  @override
  String get camera_detection_face => 'Rostro';

  @override
  String get camera_detection_object => 'Objeto';

  @override
  String get camera_full_screen => 'Pantalla completa';

  @override
  String doorbell_ringing(String time) {
    return 'Llaman al timbre · $time';
  }

  @override
  String get doorbell_details => 'Detalles';

  @override
  String get doorbell_dismiss => 'Cerrar';

  @override
  String get sensor_label_flow => 'Caudal';

  @override
  String get sensor_label_air_quality => 'Calidad del aire';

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
  String get group_refresh => 'Actualizar';

  @override
  String get group_members => 'Miembros';

  @override
  String get group_options => 'Opciones';

  @override
  String group_count(int count) {
    return 'Grupo de $count';
  }

  @override
  String group_line_on(int count) {
    return 'Grupo de $count · encendido';
  }

  @override
  String group_line_off(int count) {
    return 'Grupo de $count · apagado';
  }

  @override
  String group_line_some_on(int count, int total) {
    return 'Grupo · $count de $total encendidos';
  }

  @override
  String group_line_reporting(int count, int total) {
    return 'Grupo · $count de $total informan';
  }

  @override
  String group_value_for_all(String value) {
    return '$value para todos';
  }

  @override
  String get group_average => 'Promedio de las luces encendidas';

  @override
  String get group_turn_on => 'Encender';

  @override
  String get group_turn_off => 'Apagar';

  @override
  String group_lights_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count luces no respondieron',
      one: '1 luz no respondió',
    );
    return '$_temp0';
  }

  @override
  String group_devices_no_answer(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count dispositivos no respondieron',
      one: '1 dispositivo no respondió',
    );
    return '$_temp0';
  }

  @override
  String group_not_completed(int count, int total) {
    return '$count de $total sin completar';
  }

  @override
  String get group_moving => 'En movimiento';

  @override
  String get group_member_removed => 'Dispositivo eliminado';

  @override
  String get group_member_unknown => 'Dispositivo desconocido';

  @override
  String get group_reason_missing => 'El dispositivo ya no existe';

  @override
  String get group_reason_power_unknown => 'No indica si está encendido';

  @override
  String get group_reason_no_report => 'Sin informes recientes';

  @override
  String get group_reason_incompatible => 'No encaja en el grupo';

  @override
  String get group_reason_not_calibrated => 'Sin calibrar';

  @override
  String get group_reason_repair => 'Hay que repararlo en el administrador';

  @override
  String get group_commands_some_off => 'Algunos comandos no están disponibles';

  @override
  String get group_commands_off => 'Los comandos no están disponibles';

  @override
  String get group_changed_note =>
      'El grupo ha cambiado. Actualiza para ver cómo está ahora.';

  @override
  String get group_load_failed => 'No se pudo cargar el grupo';

  @override
  String get group_yes => 'Sí';

  @override
  String get group_no => 'No';

  @override
  String get virtual_measurement_quality_label => 'Calidad';

  @override
  String get virtual_measurement_result => 'Resultado';

  @override
  String get virtual_measurement_rounded => 'Redondeado a';

  @override
  String device_mode_named(String mode) {
    return 'Modo $mode';
  }

  @override
  String get device_target_humidity => 'Humedad objetivo';

  @override
  String get device_water_tank_empty => 'Vacío';

  @override
  String get device_water_tank_full => 'Lleno';

  @override
  String get device_water_tank_empty_warning => 'Depósito de agua vacío';

  @override
  String get device_water_tank_full_warning => 'Depósito de agua lleno';

  @override
  String get device_filter_warning => 'Cambie el filtro';

  @override
  String get thermostat_fan_speed => 'Velocidad del ventilador';

  @override
  String thermostat_fan_state(String speed) {
    return 'ventilador: $speed';
  }

  @override
  String thermostat_rail_fan(String speed) {
    return 'Velocidad del ventilador: $speed';
  }

  @override
  String get heating_unit_output => 'Potencia';

  @override
  String get lock_unlock_action => 'Desbloquear';

  @override
  String lock_unlock_confirm_title(String name) {
    return '¿Desbloquear $name?';
  }

  @override
  String lock_unlock_named(String name) {
    return 'Desbloquear $name';
  }

  @override
  String master_rooms_count(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count habitaciones',
      one: '1 habitación',
    );
    return '$_temp0';
  }

  @override
  String master_devices_online_of(int online, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: '$total dispositivos',
      one: '1 dispositivo',
    );
    return '$online de $_temp0 en línea';
  }

  @override
  String get master_devices_online => 'Dispositivos en línea';

  @override
  String master_room_online(int online, int total) {
    return '$online/$total en línea';
  }

  @override
  String get master_error_title => 'La casa no se cargó';

  @override
  String get master_error_message =>
      'La pasarela respondió con un error. Inténtalo de nuevo o desliza hasta Seguridad.';

  @override
  String get master_no_rooms_title => 'Aún no hay habitaciones';

  @override
  String get master_no_rooms_message =>
      'Añade habitaciones en la app de administración y aparecerán aquí.';

  @override
  String get dashboard_empty_title => 'Aún no hay mosaicos en esta página';

  @override
  String get dashboard_empty_message =>
      'Añádelos a esta página en la aplicación de administración.';

  @override
  String get dashboard_cards_empty_title =>
      'Aún no hay tarjetas en esta página';

  @override
  String get dashboard_cards_empty_message =>
      'Añádelas a esta página en la aplicación de administración.';

  @override
  String get dashboard_missing_title => 'Esta página ya no existe';

  @override
  String get dashboard_missing_message =>
      'Se eliminó en la aplicación de administración. Desliza a otra página.';

  @override
  String get tile_device_missing => 'Dispositivo no encontrado';

  @override
  String get tile_scene_missing => 'Escena no encontrada';

  @override
  String get tile_unsupported => 'Mosaico desconocido';

  @override
  String get tile_check_admin => 'Revísalo en la administración';

  @override
  String get tile_scene_run => 'Ejecutar';

  @override
  String get tile_scene_running => 'Ejecutando…';

  @override
  String get tile_scene_active => 'Activa';

  @override
  String get tile_scene_off => 'Desactivada';

  @override
  String get tile_open_details => 'abrir los detalles';

  @override
  String tile_weather_open(String condition, String temperature) {
    return 'Tiempo, $condition, $temperature. Abrir el pronóstico';
  }

  @override
  String get tile_weather_no_data => 'Sin datos del tiempo';

  @override
  String tile_weather_range(String high, String low) {
    return 'Máx. $high · mín. $low';
  }

  @override
  String get tile_forecast_open => 'Pronóstico. Abrir el pronóstico';

  @override
  String get settings_close => 'Cerrar ajustes';

  @override
  String get settings_display_settings_theme_light => 'Claro';

  @override
  String get settings_display_settings_theme_dark => 'Oscuro';

  @override
  String settings_duration_seconds(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count segundos',
      one: '1 segundo',
    );
    return '$_temp0';
  }

  @override
  String settings_duration_minutes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count minutos',
      one: '1 minuto',
    );
    return '$_temp0';
  }

  @override
  String get settings_voice_activation_no_microphone =>
      'Este panel no tiene micrófono';

  @override
  String get settings_voice_activation_microphone_off =>
      'El micrófono está apagado. Actívalo en Audio';

  @override
  String get settings_voice_activation_status_unavailable => 'No disponible';

  @override
  String get settings_voice_activation_status_paused => 'En pausa';

  @override
  String get settings_weather_settings_no_locations_title =>
      'Sin ubicaciones del tiempo';

  @override
  String get settings_weather_settings_no_locations_message =>
      'Añade una ubicación en la app de administración para elegirla aquí.';

  @override
  String get settings_weather_settings_error_title =>
      'No se cargaron las ubicaciones del tiempo';

  @override
  String get settings_weather_settings_error_message =>
      'No se pudo cargar la lista. Inténtalo de nuevo.';

  @override
  String get settings_about_version => 'Versión';

  @override
  String settings_about_memory_value(String used, String total) {
    return '$used de $total MB';
  }

  @override
  String get settings_about_error_title => 'No se cargaron los datos del panel';

  @override
  String get settings_about_error_message =>
      'No se pudieron cargar. El panel sigue funcionando.';

  @override
  String get settings_maintenance_restart_button => 'Reiniciar';

  @override
  String get settings_maintenance_factory_reset_button => 'Restablecer';

  @override
  String get settings_maintenance_factory_reset_confirm => 'Restablecer panel';

  @override
  String get weather_detail_title => 'Tiempo';

  @override
  String get weather_detail_not_configured_message =>
      'Añade una ubicación del tiempo en la app de administración.';

  @override
  String get weather_detail_error_title => 'El tiempo no se ha cargado';

  @override
  String get weather_detail_error_message =>
      'No se ha podido cargar. Inténtalo de nuevo.';

  @override
  String get weather_detail_no_data_message =>
      'Aparecerá aquí cuando la pasarela lo envíe.';

  @override
  String get weather_detail_feels_like => 'Sensación';

  @override
  String get weather_detail_wind => 'Viento';

  @override
  String get weather_detail_humidity => 'Humedad';

  @override
  String weather_detail_sunrise_at(String time) {
    return 'Amanecer $time';
  }

  @override
  String weather_detail_sunset_at(String time) {
    return 'Atardecer $time';
  }

  @override
  String get startup_loading_title => 'Iniciando';

  @override
  String get discovery_select_found => 'Se han encontrado en tu red.';

  @override
  String get discovery_list_label => 'Pasarelas';

  @override
  String get room_selection_hint =>
      'Las zonas y los paneles de toda la casa se asignan en la app de administración.';

  @override
  String get room_selection_list_label => 'Habitaciones';

  @override
  String get room_selection_check_again => 'Comprobar de nuevo';

  @override
  String get room_selection_check_failed =>
      'No se han cargado las habitaciones. Inténtalo de nuevo.';

  @override
  String get signage_default_title => 'Panel informativo';

  @override
  String get signage_announcements => 'Avisos';

  @override
  String get signage_announcements_empty => 'No hay avisos activos';

  @override
  String get signage_announcements_empty_hint =>
      'Los nuevos avisos aparecerán aquí.';

  @override
  String get signage_announcements_not_set_up =>
      'Los avisos no están configurados';
}
