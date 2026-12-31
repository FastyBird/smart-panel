/// A display as the backend sends it, without the fields that came later.
Map<String, dynamic> displayJson([Map<String, dynamic> changes = const {}]) => {
  'id': 'display',
  'mac_address': '00:00:00:00:00:01',
  'version': '1.0.0',
  'screen_width': 1280,
  'screen_height': 800,
  'pixel_ratio': 2,
  'unit_size': 120,
  'rows': 12,
  'cols': 24,
  'dark_mode': false,
  'brightness': 100,
  'screen_lock_duration': 30,
  'screen_saver': true,
  'screen_power_off': false,
  'audio_output_supported': false,
  'audio_input_supported': false,
  'speaker': false,
  'speaker_volume': 50,
  'microphone': false,
  'microphone_volume': 50,
  'home_mode': 'auto_space',
  'created_at': '2026-12-01T00:00:00.000Z',
  ...changes,
};

Map<String, dynamic> displaySettingsResponse(Map<String, dynamic> display) {
  const time = '2026-12-30T12:00:00Z';
  return {
    'status': 'success',
    'method': 'GET',
    'path': '/modules/displays/displays/me',
    'timestamp': time,
    'request_id': 'refresh',
    'data': {...display, 'doorbell_overlay': true},
    'metadata': {'request_duration_ms': 1, 'server_time': time, 'cpu_usage': 1},
  };
}
