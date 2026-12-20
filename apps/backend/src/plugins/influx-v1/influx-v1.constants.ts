export const INFLUX_V1_PLUGIN_NAME = 'influx-v1-plugin';

// Use explicit IPv4 address to avoid IPv6 resolution issues on dual-stack systems
export const INFLUXDB_DEFAULT_HOST = '127.0.0.1';

/** Host to use as long as the plugin configuration has the default one, e.g. the InfluxDB service of a Compose file */
export const INFLUXDB_HOST_ENV = 'FB_INFLUXDB_HOST';

export const INFLUXDB_DEFAULT_DATABASE = 'fastybird';
