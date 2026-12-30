/**
 * OpenAPI Constants - Backward Compatible Re-exports
 *
 * This file provides backward-compatible re-exports of enums and types
 * from openapi.ts using their old names. This allows existing code to
 * continue working without requiring widespread changes.
 *
 * @module openapi.constants
 */
// Core OpenAPI Types
// ==================
import type { components, operations, paths } from './openapi';

// Paths type alias for Client<paths> usage
export type OpenApiPaths = paths;

// Component Schema Type Aliases
// =============================

// Auth Module Schemas
export type AuthModuleLoginSchema = components['schemas']['AuthModuleLogin'];
export type AuthModuleTokenPairSchema = components['schemas']['AuthModuleDataTokenPair'];

// Users Module Schemas
export type UsersModuleCreateUserSchema = components['schemas']['UsersModuleCreateUser'];
export type UsersModuleUpdateUserSchema = components['schemas']['UsersModuleUpdateUser'];
export type UsersModuleUserSchema = components['schemas']['UsersModuleDataUser'];

// Devices Module Schemas
export type DevicesModuleCreateDeviceSchema = components['schemas']['DevicesModuleCreateDevice'];
export type DevicesModuleUpdateDeviceSchema = components['schemas']['DevicesModuleUpdateDevice'];
export type DevicesModuleDeviceSchema = components['schemas']['DevicesModuleDataDevice'];
export type DevicesModuleCreateChannelSchema = components['schemas']['DevicesModuleCreateChannel'];
export type DevicesModuleUpdateChannelSchema = components['schemas']['DevicesModuleUpdateChannel'];
export type DevicesModuleChannelSchema = components['schemas']['DevicesModuleDataChannel'];
export type DevicesModuleCreateChannelPropertySchema = components['schemas']['DevicesModuleCreateChannelProperty'];
export type DevicesModuleUpdateChannelPropertySchema = components['schemas']['DevicesModuleUpdateChannelProperty'];
export type DevicesModuleChannelPropertySchema = components['schemas']['DevicesModuleDataChannelProperty'];
export type DevicesModuleCreateChannelControlSchema = components['schemas']['DevicesModuleCreateChannelControl'];
export type DevicesModuleChannelControlSchema = components['schemas']['DevicesModuleDataChannelControl'];
export type DevicesModuleCreateDeviceControlSchema = components['schemas']['DevicesModuleCreateDeviceControl'];
export type DevicesModuleDeviceControlSchema = components['schemas']['DevicesModuleDataDeviceControl'];

// Dashboard Module Schemas
export type DashboardModuleCreatePageSchema = components['schemas']['DashboardModuleCreatePage'];
export type DashboardModuleUpdatePageSchema = components['schemas']['DashboardModuleUpdatePage'];
export type DashboardModulePageSchema = components['schemas']['DashboardModuleDataPage'];
export type DashboardModuleCreateTileSchema = components['schemas']['DashboardModuleCreateTile'];
export type DashboardModuleUpdateTileSchema = components['schemas']['DashboardModuleUpdateSingleTile'];
export type DashboardModuleTileSchema = components['schemas']['DashboardModuleDataTile'];
export type DashboardModuleCreateDataSourceSchema = components['schemas']['DashboardModuleCreateDataSource'];
export type DashboardModuleUpdateDataSourceSchema = components['schemas']['DashboardModuleUpdateSingleDataSource'];
export type DashboardModuleDataSourceSchema = components['schemas']['DashboardModuleDataDataSource'];

// Config Module Schemas
// Weather, System, and Language section schemas removed - these configs are now accessed via modules (weather-module, system-module)
export type ConfigModuleAppSchema = components['schemas']['ConfigModuleDataApp'];
export type ConfigModulePluginSchema = components['schemas']['ConfigModuleDataPlugin'];
export type ConfigModuleUpdatePluginSchema = components['schemas']['ConfigModuleUpdatePlugin'];
export type ConfigModuleModuleSchema = components['schemas']['ConfigModuleDataModule'];

export type ConfigModuleBuddySchema = components['schemas']['ConfigModuleDataBuddy'];

export type ConfigModuleDisplaysSchema = components['schemas']['ConfigModuleDataDisplays'];

export type ConfigModuleMcpSchema = components['schemas']['ConfigModuleDataMcp'];

export type ConfigModuleMdnsSchema = components['schemas']['ConfigModuleDataMdns'];

export type ConfigModuleScenesSchema = components['schemas']['ConfigModuleDataScenes'];

export type ConfigModuleStorageSchema = components['schemas']['ConfigModuleDataStorage'];

export type ConfigModuleSystemSchema = components['schemas']['ConfigModuleDataSystem'];

export type ConfigModuleWeatherSchema = components['schemas']['ConfigModuleDataWeather'];
export type ConfigModuleUpdateModuleSchema = components['schemas']['ConfigModuleUpdateModule'];

// MCP Module Schemas
export type McpModuleClientSchema = components['schemas']['McpModuleDataClient'];
export type McpModuleClientCredentialSchema = components['schemas']['McpModuleDataClientCredential'];
export type McpModuleCreateClientSchema = components['schemas']['McpModuleCreateClient'];
export type McpModuleUpdateClientSchema = components['schemas']['McpModuleUpdateClient'];
export type McpModuleRotateClientTokenSchema = components['schemas']['McpModuleRotateClientToken'];
export type McpModuleOAuthClientSchema = components['schemas']['McpModuleDataOAuthClient'];
export type McpModuleOAuthGrantSchema = components['schemas']['McpModuleDataOAuthGrant'];
export type McpModuleOAuthAccessTokenSchema = components['schemas']['McpModuleDataOAuthAccessToken'];
export type McpModuleOAuthRefreshFamilySchema = components['schemas']['McpModuleDataOAuthRefreshFamily'];
export { McpModuleCreateClientCapabilities as McpModuleCapability } from './openapi';
export { McpModuleCreateOAuthClientMaximum_scopes as McpModuleOAuthScope } from './openapi';

// Displays Module Schemas
export type DisplaysModuleDisplaySchema = components['schemas']['DisplaysModuleDataDisplay'];
export type DisplaysModuleUpdateDisplaySchema = components['schemas']['DisplaysModuleUpdateDisplay'];
export type DisplaysModuleRegisterDisplaySchema = components['schemas']['DisplaysModuleRegisterDisplay'];
export type DisplaysModuleRegistrationSchema = components['schemas']['DisplaysModuleDataRegistration'];
export type DisplaysModuleLongLiveTokenSchema = components['schemas']['AuthModuleDataLongLiveToken'];
export { ConfigModuleDataDisplaysDeployment_mode as DisplaysModuleDeploymentMode } from './openapi';

// System Module Schemas
export type SystemModuleCreateLogEntrySchema = components['schemas']['SystemModuleCreateLogEntry'];
export type SystemModuleLogEntrySchema = components['schemas']['SystemModuleDataLogEntry'];
export type SystemModuleSystemInfoSchema = components['schemas']['SystemModuleDataSystemInfo'];
export type SystemModuleThrottleStatusSchema = components['schemas']['SystemModuleDataThrottleStatus'];

// Notifications Module Schemas
export type NotificationsModuleNotificationSchema = components['schemas']['NotificationsModuleDataNotification'];
export type NotificationsModuleNotificationActionSchema = components['schemas']['NotificationsModuleDataNotificationAction'];
export type NotificationsModuleBulkUpdateNotificationsSchema = components['schemas']['NotificationsModuleBulkUpdateNotifications'];
export type NotificationsModuleBulkRemoveNotificationsSchema = components['schemas']['NotificationsModuleBulkRemoveNotifications'];
export type NotificationsModuleConfigSchema = components['schemas']['NotificationsModuleDataConfig'];

// Weather Module Schemas
export type WeatherModuleCurrentDaySchema = components['schemas']['WeatherModuleDataCurrentDay'];
export type WeatherModuleForecastDaySchema = components['schemas']['WeatherModuleDataForecastDay'];

// Stats Module Schemas
export type StatsModuleStatsSchema = components['schemas']['StatsModuleDataStats'];

// Tiles Weather Plugin Schemas
export type TilesWeatherPluginCreateDayWeatherTileSchema = components['schemas']['TilesWeatherPluginCreateDayWeatherTile'];
export type TilesWeatherPluginCreateForecastWeatherTileSchema = components['schemas']['TilesWeatherPluginCreateForecastWeatherTile'];
export type TilesWeatherPluginUpdateDayWeatherTileSchema = components['schemas']['TilesWeatherPluginUpdateDayWeatherTile'];
export type TilesWeatherPluginUpdateForecastWeatherTileSchema = components['schemas']['TilesWeatherPluginUpdateForecastWeatherTile'];
export type TilesWeatherPluginDayWeatherTileSchema = components['schemas']['TilesWeatherPluginDataDayWeatherTile'];
export type TilesWeatherPluginForecastWeatherTileSchema = components['schemas']['TilesWeatherPluginDataForecastWeatherTile'];

// Tiles Time Plugin Schemas
export type TilesTimePluginCreateTimeTileSchema = components['schemas']['TilesTimePluginCreateTimeTile'];
export type TilesTimePluginUpdateTimeTileSchema = components['schemas']['TilesTimePluginUpdateTimeTile'];
export type TilesTimePluginTimeTileSchema = components['schemas']['TilesTimePluginDataTimeTile'];

// Tiles Device Preview Plugin Schemas
export type TilesDevicePreviewPluginCreateDevicePreviewTileSchema = components['schemas']['TilesDevicePreviewPluginCreateDevicePreviewTile'];
export type TilesDevicePreviewPluginUpdateDevicePreviewTileSchema = components['schemas']['TilesDevicePreviewPluginUpdateDevicePreviewTile'];
export type TilesDevicePreviewPluginDevicePreviewTileSchema = components['schemas']['TilesDevicePreviewPluginDataDevicePreviewTile'];

// Tiles Scene Plugin Schemas
export type TilesScenePluginCreateSceneTileSchema = components['schemas']['TilesScenePluginCreateSceneTile'];
export type TilesScenePluginUpdateSceneTileSchema = components['schemas']['TilesScenePluginUpdateSceneTile'];
export type TilesScenePluginSceneTileSchema = components['schemas']['TilesScenePluginDataSceneTile'];

// Pages Device Detail Plugin Schemas
export type PagesDeviceDetailPluginCreateDeviceDetailPageSchema = components['schemas']['PagesDeviceDetailPluginCreateDeviceDetailPage'];
export type PagesDeviceDetailPluginUpdateDeviceDetailPageSchema = components['schemas']['PagesDeviceDetailPluginUpdateDeviceDetailPage'];
export type PagesDeviceDetailPluginDeviceDetailPageSchema = components['schemas']['PagesDeviceDetailPluginDataDeviceDetailPage'];

// Pages Tiles Plugin Schemas
export type PagesTilesPluginCreateTilesPageSchema = components['schemas']['PagesTilesPluginCreateTilesPage'];
export type PagesTilesPluginUpdateTilesPageSchema = components['schemas']['PagesTilesPluginUpdateTilesPage'];
export type PagesTilesPluginTilesPageSchema = components['schemas']['PagesTilesPluginDataTilesPage'];

// Logger Rotating File Plugin Schemas
export type LoggerRotatingFilePluginUpdateConfigSchema = components['schemas']['LoggerRotatingFilePluginUpdateConfig'];
export type LoggerRotatingFilePluginConfigSchema = components['schemas']['LoggerRotatingFilePluginDataConfig'];

// Devices Home Assistant Plugin Schemas
export type DevicesHomeAssistantPluginCreateDeviceSchema = components['schemas']['DevicesHomeAssistantPluginCreateDevice'];
export type DevicesHomeAssistantPluginUpdateDeviceSchema = components['schemas']['DevicesHomeAssistantPluginUpdateDevice'];
export type DevicesHomeAssistantPluginDeviceSchema = components['schemas']['DevicesHomeAssistantPluginDataDevice'];
export type DevicesHomeAssistantPluginCreateChannelSchema = components['schemas']['DevicesHomeAssistantPluginCreateChannel'];
export type DevicesHomeAssistantPluginUpdateChannelSchema = components['schemas']['DevicesHomeAssistantPluginUpdateChannel'];
export type DevicesHomeAssistantPluginChannelSchema = components['schemas']['DevicesHomeAssistantPluginDataChannel'];
export type DevicesHomeAssistantPluginCreateChannelPropertySchema = components['schemas']['DevicesHomeAssistantPluginCreateChannelProperty'];
export type DevicesHomeAssistantPluginUpdateChannelPropertySchema = components['schemas']['DevicesHomeAssistantPluginUpdateChannelProperty'];
export type DevicesHomeAssistantPluginChannelPropertySchema = components['schemas']['DevicesHomeAssistantPluginDataChannelProperty'];
export type DevicesHomeAssistantPluginDiscoveredDeviceSchema = components['schemas']['DevicesHomeAssistantPluginDataDiscoveredDevice'];
export type DevicesHomeAssistantPluginAdoptDeviceRequestSchema = components['schemas']['DevicesHomeAssistantPluginAdoptDeviceRequest'];
export type DevicesHomeAssistantPluginAdoptHelperRequestSchema = components['schemas']['DevicesHomeAssistantPluginAdoptHelperRequest'];
export type DevicesHomeAssistantPluginStateSchema = components['schemas']['DevicesHomeAssistantPluginDataState'];
export type DevicesHomeAssistantPluginUpdateConfigSchema = components['schemas']['DevicesHomeAssistantPluginUpdateConfig'];
export type DevicesHomeAssistantPluginConfigSchema = components['schemas']['DevicesHomeAssistantPluginDataConfig'];
export type DevicesHomeAssistantPluginWizardCandidateSchema = components['schemas']['DevicesHomeAssistantPluginDataWizardCandidate'];
export type DevicesHomeAssistantPluginWizardSessionSchema = components['schemas']['DevicesHomeAssistantPluginDataWizardSession'];
export type DevicesHomeAssistantPluginWizardAdoptionSchema = components['schemas']['DevicesHomeAssistantPluginDataWizardAdoption'];
export {
	DevicesHomeAssistantPluginDataWizardAdoptionResultStatus,
	DevicesHomeAssistantPluginDataWizardCandidateKind,
	DevicesHomeAssistantPluginDataWizardCandidateStatus,
} from './openapi';

// Devices Homey Plugin Schemas
export type DevicesHomeyPluginUpdateConfigSchema = components['schemas']['DevicesHomeyPluginUpdateConfig'];
export type DevicesHomeyPluginConfigSchema = components['schemas']['DevicesHomeyPluginDataConfig'];
export type DevicesHomeyPluginInventoryDeviceSchema = components['schemas']['DevicesHomeyPluginDataInventoryDevice'];
export type DevicesHomeyPluginMappingPreviewSchema = components['schemas']['DevicesHomeyPluginDataMappingPreview'];
export type DevicesHomeyPluginAdoptionResultSchema = components['schemas']['DevicesHomeyPluginDataAdoptionResult'];
export type DevicesHomeyPluginStatusSchema = components['schemas']['DevicesHomeyPluginDataStatus'];
export type DevicesHomeyPluginTestConnectionRequestSchema = components['schemas']['DevicesHomeyPluginReqTestConnection'];
export type DevicesHomeyPluginTestConnectionSchema = components['schemas']['DevicesHomeyPluginDataTestConnection'];
export type DevicesHomeyPluginCreateDeviceSchema = components['schemas']['DevicesHomeyPluginCreateDevice'];
export type DevicesHomeyPluginUpdateDeviceSchema = components['schemas']['DevicesHomeyPluginUpdateDevice'];
export type DevicesHomeyPluginDeviceSchema = components['schemas']['DevicesHomeyPluginDataDevice'];
export type DevicesHomeyPluginCreateChannelSchema = components['schemas']['DevicesHomeyPluginCreateDeviceChannel'];
export type DevicesHomeyPluginChannelSchema = components['schemas']['DevicesHomeyPluginDataChannel'];
export type DevicesHomeyPluginCreateChannelPropertySchema = components['schemas']['DevicesHomeyPluginCreateDeviceChannelProperty'];
export type DevicesHomeyPluginChannelPropertySchema = components['schemas']['DevicesHomeyPluginDataChannelProperty'];
export {
	DevicesHomeyPluginDataAdoptionResultFailure_code as DevicesHomeyPluginAdoptionFailureCode,
	DevicesHomeyPluginDataAdoptionResultStatus as DevicesHomeyPluginAdoptionStatus,
	DevicesHomeyPluginDataInventoryDeviceSupport_reasons as DevicesHomeyPluginSupportReason,
	DevicesHomeyPluginDataInventoryDeviceSupport_state as DevicesHomeyPluginSupportState,
	DevicesHomeyPluginDataStatusConnection_state as DevicesHomeyPluginConnectionState,
	DevicesHomeyPluginDataStatusLast_error_category as DevicesHomeyPluginErrorCategory,
	DevicesHomeyPluginTestCandidateConnectionMode,
	DevicesHomeyPluginTestSavedConnectionMode,
	PathsPluginsDevicesHomeyDevicesGetParametersQueryAdoption as DevicesHomeyPluginInventoryAdoptionFilter,
	PathsPluginsDevicesHomeyDevicesGetParametersQueryAvailability as DevicesHomeyPluginInventoryAvailabilityFilter,
	PathsPluginsDevicesHomeyDevicesGetParametersQuerySupport as DevicesHomeyPluginInventorySupportFilter,
} from './openapi';

// Devices UniFi Protect Plugin Schemas
export type DevicesUnifiProtectPluginUpdateConfigSchema = components['schemas']['DevicesUnifiProtectPluginUpdateConfig'];
export type DevicesUnifiProtectPluginConfigSchema = components['schemas']['DevicesUnifiProtectPluginDataConfig'];
export type DevicesUnifiProtectPluginStatusSchema = components['schemas']['DevicesUnifiProtectPluginDataStatus'];
export type DevicesUnifiProtectPluginTestConnectionRequestSchema = components['schemas']['DevicesUnifiProtectPluginReqTestConnection'];
export type DevicesUnifiProtectPluginTestConnectionSchema = components['schemas']['DevicesUnifiProtectPluginDataTestConnection'];
export type DevicesUnifiProtectPluginCertificateSchema = components['schemas']['DevicesUnifiProtectPluginDataCertificate'];
export type DevicesUnifiProtectPluginDiscoverySchema = components['schemas']['DevicesUnifiProtectPluginDataDiscovery'];
export type DevicesUnifiProtectPluginDiscoveredConsoleSchema = components['schemas']['DevicesUnifiProtectPluginDataDiscoveredConsole'];
export type DevicesUnifiProtectPluginProbeRequestSchema = components['schemas']['DevicesUnifiProtectPluginReqProbe'];
export type DevicesUnifiProtectPluginProbeSchema = components['schemas']['DevicesUnifiProtectPluginDataProbe'];
export type DevicesUnifiProtectPluginCreateDeviceSchema = components['schemas']['DevicesUnifiProtectPluginCreateDevice'];
export type DevicesUnifiProtectPluginUpdateDeviceSchema = components['schemas']['DevicesUnifiProtectPluginUpdateDevice'];
export type DevicesUnifiProtectPluginDeviceSchema = components['schemas']['DevicesUnifiProtectPluginDataDevice'];
export type DevicesUnifiProtectPluginCreateChannelSchema = components['schemas']['DevicesUnifiProtectPluginCreateDeviceChannel'];
export type DevicesUnifiProtectPluginChannelSchema = components['schemas']['DevicesUnifiProtectPluginDataChannel'];
export type DevicesUnifiProtectPluginCreateChannelPropertySchema = components['schemas']['DevicesUnifiProtectPluginCreateDeviceChannelProperty'];
export type DevicesUnifiProtectPluginChannelPropertySchema = components['schemas']['DevicesUnifiProtectPluginDataChannelProperty'];
export type DevicesUnifiProtectPluginInventoryDeviceSchema = components['schemas']['DevicesUnifiProtectPluginDataInventoryDevice'];
export type DevicesUnifiProtectPluginMappingPreviewSchema = components['schemas']['DevicesUnifiProtectPluginDataMappingPreview'];
export type DevicesUnifiProtectPluginAdoptionResultSchema = components['schemas']['DevicesUnifiProtectPluginDataAdoptionResult'];
export type DevicesUnifiProtectPluginAdoptDeviceSchema = components['schemas']['DevicesUnifiProtectPluginAdoptDevice'];
export {
	DevicesUnifiProtectPluginAdoptStreamQuality as DevicesUnifiProtectPluginStreamQuality,
	DevicesUnifiProtectPluginDataConfigTlsMode as DevicesUnifiProtectPluginTlsMode,
	DevicesUnifiProtectPluginDataDiscoveryFailureReason as DevicesUnifiProtectPluginDiscoveryFailureReason,
	DevicesUnifiProtectPluginDataDiscoveryInterfaceErrorCode as DevicesUnifiProtectPluginDiscoveryInterfaceErrorCode,
	DevicesUnifiProtectPluginDataDiscoveryInterfaceStatus as DevicesUnifiProtectPluginDiscoveryInterfaceStatus,
	DevicesUnifiProtectPluginDataDiscoveryWarnings as DevicesUnifiProtectPluginDiscoveryWarning,
	DevicesUnifiProtectPluginDataDiscoveryStatus as DevicesUnifiProtectPluginDiscoveryStatus,
	DevicesUnifiProtectPluginDataProbeFailure as DevicesUnifiProtectPluginProbeFailure,
	DevicesUnifiProtectPluginDataProbeProtect as DevicesUnifiProtectPluginProbeProtect,
	DevicesUnifiProtectPluginDataProbeStatus as DevicesUnifiProtectPluginProbeStatus,
	DevicesUnifiProtectPluginDataStatusRealtime_state as DevicesUnifiProtectPluginRealtimeState,
	DevicesUnifiProtectPluginDataStatusConnection_state as DevicesUnifiProtectPluginConnectionState,
	DevicesUnifiProtectPluginDataStatusLast_error_category as DevicesUnifiProtectPluginErrorCategory,
	DevicesUnifiProtectPluginMappingPreviewModel_key as DevicesUnifiProtectPluginModelKey,
	DevicesUnifiProtectPluginDataMappingPreviewWarningCode as DevicesUnifiProtectPluginPreviewWarningCode,
	DevicesUnifiProtectPluginDataMappingPreviewStreamEnabled_qualities as DevicesUnifiProtectPluginRtspsQuality,
	DevicesUnifiProtectPluginDataAdoptionResultFailure_code as DevicesUnifiProtectPluginAdoptionFailureCode,
	DevicesUnifiProtectPluginDataAdoptionResultWarnings as DevicesUnifiProtectPluginAdoptionWarning,
	DevicesUnifiProtectPluginDataAdoptionStreamStatus as DevicesUnifiProtectPluginStreamOutcome,
	// The generator deduplicated these two enums into the Homey ones, so they are aliased here for the Protect code.
	DevicesHomeyPluginTestCandidateConnectionMode as DevicesUnifiProtectPluginTestCandidateConnectionMode,
	DevicesHomeyPluginTestSavedConnectionMode as DevicesUnifiProtectPluginTestSavedConnectionMode,
	// The adoption status and the warning severity were deduplicated into other plugins' enums the same way.
	DevicesHomeyPluginDataAdoptionResultStatus as DevicesUnifiProtectPluginAdoptionStatus,
	SpacesModuleDataBindingValidationIssueSeverity as DevicesUnifiProtectPluginPreviewWarningSeverity,
} from './openapi';

// Data Sources Device Channel Plugin Schemas
export type DataSourcesDeviceChannelPluginCreateDeviceChannelDataSourceSchema =
	components['schemas']['DataSourcesDeviceChannelPluginCreateDeviceChannelDataSource'];
export type DataSourcesDeviceChannelPluginUpdateDeviceChannelDataSourceSchema =
	components['schemas']['DataSourcesDeviceChannelPluginUpdateDeviceChannelDataSource'];
export type DataSourcesDeviceChannelPluginDeviceChannelDataSourceSchema =
	components['schemas']['DataSourcesDeviceChannelPluginDataDeviceChannelDataSource'];

// Devices Shelly V1 Plugin Schemas
export type DevicesShellyV1PluginDeviceSchema = components['schemas']['DevicesShellyV1PluginDataDevice'];
export type DevicesShellyV1PluginChannelSchema = components['schemas']['DevicesShellyV1PluginDataChannel'];
export type DevicesShellyV1PluginChannelPropertySchema = components['schemas']['DevicesShellyV1PluginDataChannelProperty'];
export type DevicesShellyV1PluginConfigSchema = components['schemas']['DevicesShellyV1PluginDataConfig'];

// Devices Shelly NG Plugin Schemas
export type DevicesShellyNgPluginUpdateConfigSchema = components['schemas']['DevicesShellyNgPluginUpdateConfig'];
export type DevicesShellyNgPluginConfigSchema = components['schemas']['DevicesShellyNgPluginDataShellyNgConfig'];
export type DevicesShellyNgPluginCreateDeviceSchema = components['schemas']['DevicesShellyNgPluginCreateDevice'];
export type DevicesShellyNgPluginUpdateDeviceSchema = components['schemas']['DevicesShellyNgPluginUpdateDevice'];
export type DevicesShellyNgPluginDeviceSchema = components['schemas']['DevicesShellyNgPluginDataDevice'];
export type DevicesShellyNgPluginDiscoveryDeviceSchema = components['schemas']['DevicesShellyNgPluginDataDiscoveryDevice'];
export type DevicesShellyNgPluginDiscoverySessionSchema = components['schemas']['DevicesShellyNgPluginDataDiscoverySession'];
export type DevicesShellyNgPluginCreateChannelSchema = components['schemas']['DevicesShellyNgPluginCreateChannel'];
export type DevicesShellyNgPluginUpdateChannelSchema = components['schemas']['DevicesShellyNgPluginUpdateChannel'];
export type DevicesShellyNgPluginChannelSchema = components['schemas']['DevicesShellyNgPluginDataChannel'];
export type DevicesShellyNgPluginCreateChannelPropertySchema = components['schemas']['DevicesShellyNgPluginCreateChannelProperty'];
export type DevicesShellyNgPluginUpdateChannelPropertySchema = components['schemas']['DevicesShellyNgPluginUpdateChannelProperty'];
export type DevicesShellyNgPluginChannelPropertySchema = components['schemas']['DevicesShellyNgPluginDataChannelProperty'];

// Devices reTerminal Plugin Schemas
export type DevicesReTerminalPluginUpdateConfigSchema = components['schemas']['DevicesReTerminalPluginUpdateConfig'];
export type DevicesReTerminalPluginConfigSchema = components['schemas']['DevicesReTerminalPluginDataConfig'];
export type DevicesReTerminalPluginCreateDeviceSchema = components['schemas']['DevicesReTerminalPluginCreateDevice'];
export type DevicesReTerminalPluginUpdateDeviceSchema = components['schemas']['DevicesReTerminalPluginUpdateDevice'];
export type DevicesReTerminalPluginDeviceSchema = components['schemas']['DevicesReTerminalPluginDataDevice'];
export type DevicesReTerminalPluginCreateChannelSchema = components['schemas']['DevicesReTerminalPluginCreateChannel'];
export type DevicesReTerminalPluginUpdateChannelSchema = components['schemas']['DevicesReTerminalPluginUpdateChannel'];
export type DevicesReTerminalPluginChannelSchema = components['schemas']['DevicesReTerminalPluginDataChannel'];
export type DevicesReTerminalPluginCreateChannelPropertySchema = components['schemas']['DevicesReTerminalPluginCreateChannelProperty'];
export type DevicesReTerminalPluginUpdateChannelPropertySchema = components['schemas']['DevicesReTerminalPluginUpdateChannelProperty'];
export type DevicesReTerminalPluginChannelPropertySchema = components['schemas']['DevicesReTerminalPluginDataChannelProperty'];
export { DevicesReTerminalPluginCreateDeviceVariant as DevicesReTerminalPluginVariant } from './openapi';

// Devices WLED Plugin Schemas
export type DevicesWledPluginUpdateConfigSchema = components['schemas']['DevicesWledPluginUpdateConfig'];
export type DevicesWledPluginConfigSchema = components['schemas']['DevicesWledPluginDataConfig'];
export type DevicesWledPluginCreateDeviceSchema = components['schemas']['DevicesWledPluginCreateDevice'];
export type DevicesWledPluginUpdateDeviceSchema = components['schemas']['DevicesWledPluginUpdateDevice'];
export type DevicesWledPluginDeviceSchema = components['schemas']['DevicesWledPluginDataDevice'];
export type DevicesWledPluginCreateChannelSchema = components['schemas']['DevicesWledPluginCreateChannel'];
export type DevicesWledPluginUpdateChannelSchema = components['schemas']['DevicesWledPluginUpdateChannel'];
export type DevicesWledPluginChannelSchema = components['schemas']['DevicesWledPluginDataChannel'];
export type DevicesWledPluginCreateChannelPropertySchema = components['schemas']['DevicesWledPluginCreateChannelProperty'];
export type DevicesWledPluginUpdateChannelPropertySchema = components['schemas']['DevicesWledPluginUpdateChannelProperty'];
export type DevicesWledPluginChannelPropertySchema = components['schemas']['DevicesWledPluginDataChannelProperty'];

// Devices Zigbee2MQTT Plugin Schemas
export type DevicesZigbee2mqttPluginUpdateConfigSchema = components['schemas']['DevicesZigbee2mqttPluginUpdateConfig'];
export type DevicesZigbee2mqttPluginConfigSchema = components['schemas']['DevicesZigbee2mqttPluginDataConfig'];
export type DevicesZigbee2mqttPluginBridgeStatusSchema = components['schemas']['DevicesZigbee2mqttPluginDataBridgeStatus'];
export type DevicesZigbee2mqttPluginCreateDeviceSchema = components['schemas']['DevicesZigbee2mqttPluginCreateDevice'];
export type DevicesZigbee2mqttPluginUpdateDeviceSchema = components['schemas']['DevicesZigbee2mqttPluginUpdateDevice'];
export type DevicesZigbee2mqttPluginDeviceSchema = components['schemas']['DevicesZigbee2mqttPluginDataDevice'];
export type DevicesZigbee2mqttPluginCreateChannelSchema = components['schemas']['DevicesZigbee2mqttPluginCreateChannel'];
export type DevicesZigbee2mqttPluginUpdateChannelSchema = components['schemas']['DevicesZigbee2mqttPluginUpdateChannel'];
export type DevicesZigbee2mqttPluginChannelSchema = components['schemas']['DevicesZigbee2mqttPluginDataChannel'];
export type DevicesZigbee2mqttPluginCreateChannelPropertySchema = components['schemas']['DevicesZigbee2mqttPluginCreateChannelProperty'];
export type DevicesZigbee2mqttPluginUpdateChannelPropertySchema = components['schemas']['DevicesZigbee2mqttPluginUpdateChannelProperty'];
export type DevicesZigbee2mqttPluginChannelPropertySchema = components['schemas']['DevicesZigbee2mqttPluginDataChannelProperty'];

// Devices Third Party Plugin Schemas
export type DevicesThirdPartyPluginCreateDeviceSchema = components['schemas']['DevicesThirdPartyPluginCreateDevice'];
export type DevicesThirdPartyPluginUpdateDeviceSchema = components['schemas']['DevicesThirdPartyPluginUpdateDevice'];
export type DevicesThirdPartyPluginDeviceSchema = components['schemas']['DevicesThirdPartyPluginDataDevice'];
export type DevicesThirdPartyPluginCreateChannelSchema = components['schemas']['DevicesThirdPartyPluginCreateChannel'];
export type DevicesThirdPartyPluginUpdateChannelSchema = components['schemas']['DevicesThirdPartyPluginUpdateChannel'];
export type DevicesThirdPartyPluginChannelSchema = components['schemas']['DevicesThirdPartyPluginDataChannel'];
export type DevicesThirdPartyPluginCreateChannelPropertySchema = components['schemas']['DevicesThirdPartyPluginCreateChannelProperty'];
export type DevicesThirdPartyPluginUpdateChannelPropertySchema = components['schemas']['DevicesThirdPartyPluginUpdateChannelProperty'];
export type DevicesThirdPartyPluginChannelPropertySchema = components['schemas']['DevicesThirdPartyPluginDataChannelProperty'];

// Devices Modbus Plugin Schemas
export type DevicesModbusPluginUpdateConfigSchema = components['schemas']['DevicesModbusPluginUpdateConfig'];
export type DevicesModbusPluginConfigSchema = components['schemas']['DevicesModbusPluginDataConfig'];
export type DevicesModbusPluginCreateEndpointSchema = components['schemas']['DevicesModbusPluginCreateEndpoint'];
export type DevicesModbusPluginUpdateEndpointSchema = components['schemas']['DevicesModbusPluginUpdateEndpoint'];
export type DevicesModbusPluginEndpointSchema = components['schemas']['DevicesModbusPluginDataEndpoint'];
export type DevicesModbusPluginEndpointHealthSchema = components['schemas']['DevicesModbusPluginDataEndpointHealth'];
export type DevicesModbusPluginCreateDeviceSchema = components['schemas']['DevicesModbusPluginCreateDevice'];
export type DevicesModbusPluginUpdateDeviceSchema = components['schemas']['DevicesModbusPluginUpdateDevice'];
export type DevicesModbusPluginDeviceSchema = components['schemas']['DevicesModbusPluginDataDevice'];
export type DevicesModbusPluginCreateChannelSchema = components['schemas']['DevicesModbusPluginCreateChannel'];
export type DevicesModbusPluginUpdateChannelSchema = components['schemas']['DevicesModbusPluginUpdateChannel'];
export type DevicesModbusPluginChannelSchema = components['schemas']['DevicesModbusPluginDataChannel'];
export type DevicesModbusPluginCreateChannelPropertySchema = components['schemas']['DevicesModbusPluginCreateChannelProperty'];
export type DevicesModbusPluginUpdateChannelPropertySchema = components['schemas']['DevicesModbusPluginUpdateChannelProperty'];
export type DevicesModbusPluginChannelPropertySchema = components['schemas']['DevicesModbusPluginDataChannelProperty'];
export type DevicesModbusPluginCreateBindingSchema = components['schemas']['DevicesModbusPluginCreateBinding'];
export type DevicesModbusPluginCreateValueMapEntrySchema = components['schemas']['DevicesModbusPluginCreateValueMapEntry'];
export type DevicesModbusPluginCreateDeviceStructureSchema = components['schemas']['DevicesModbusPluginCreateDeviceStructure'];
export type DevicesModbusPluginCreateDeviceStructureChannelSchema = components['schemas']['DevicesModbusPluginCreateDeviceStructureChannel'];
export type DevicesModbusPluginCreateDeviceStructurePropertySchema = components['schemas']['DevicesModbusPluginCreateDeviceStructureProperty'];
export type DevicesModbusPluginUpdateDeviceStructureSchema = components['schemas']['DevicesModbusPluginUpdateDeviceStructure'];
export type DevicesModbusPluginBindingSchema = components['schemas']['DevicesModbusPluginDataBinding'];
export type DevicesModbusPluginTemplateSummarySchema = components['schemas']['DevicesModbusPluginDataTemplateSummary'];
export type DevicesModbusPluginTemplateFileSchema = components['schemas']['DevicesModbusPluginDataTemplateFile'];
export type DevicesModbusPluginTemplateCatalogSchema = components['schemas']['DevicesModbusPluginDataTemplateCatalog'];
export type DevicesModbusPluginPreviewTemplateSchema = components['schemas']['DevicesModbusPluginPreviewTemplate'];
export type DevicesModbusPluginTemplatePreviewSchema = components['schemas']['DevicesModbusPluginDataTemplatePreview'];
export type DevicesModbusPluginTemplatePreviewChannelSchema = components['schemas']['DevicesModbusPluginDataTemplatePreviewChannel'];
export type DevicesModbusPluginTemplatePreviewPropertySchema = components['schemas']['DevicesModbusPluginDataTemplatePreviewProperty'];
export type DevicesModbusPluginTemplatePreviewBindingSchema = components['schemas']['DevicesModbusPluginDataTemplatePreviewBinding'];
export type DevicesModbusPluginProbeReadRequestSchema = components['schemas']['DevicesModbusPluginProbeRead'];
export type DevicesModbusPluginProbeReadSchema = components['schemas']['DevicesModbusPluginDataProbeRead'];
export type DevicesModbusPluginProbePointRequestSchema = components['schemas']['DevicesModbusPluginProbePoint'];
export type DevicesModbusPluginProbePointsRequestSchema = components['schemas']['DevicesModbusPluginProbePoints'];
export type DevicesModbusPluginProbePointSchema = components['schemas']['DevicesModbusPluginDataProbePoint'];
export type DevicesModbusPluginProbePointsSchema = components['schemas']['DevicesModbusPluginDataProbePoints'];
export type DevicesModbusPluginProbeWriteRequestSchema = components['schemas']['DevicesModbusPluginProbeWrite'];
export type DevicesModbusPluginProbeWriteSchema = components['schemas']['DevicesModbusPluginDataProbeWrite'];
export type DevicesModbusPluginProbeErrorSchema = components['schemas']['DevicesModbusPluginDataProbeError'];
export type ApiCreateModbusDeviceStructure = operations['create-devices-modbus-plugin-device']['requestBody']['content']['application/json'];
export type ApiUpdateModbusDeviceStructure =
	operations['update-devices-modbus-plugin-device-structure']['requestBody']['content']['application/json'];
export {
	DevicesModbusPluginCreateBindingByte_order as DevicesModbusPluginByteOrder,
	DevicesModbusPluginCreateBindingData_type as DevicesModbusPluginDataType,
	DevicesModbusPluginCreateBindingRegister_type as DevicesModbusPluginRegisterType,
	DevicesModbusPluginCreateBindingWrite_function as DevicesModbusPluginWriteFunction,
	DevicesModbusPluginCreateEndpointFraming as DevicesModbusPluginFraming,
	DevicesModbusPluginDataBindingRole as DevicesModbusPluginBindingRole,
	DevicesModbusPluginDataEndpointHealthState as DevicesModbusPluginEndpointHealthState,
	DevicesModbusPluginDataProbeErrorKind as DevicesModbusPluginProbeErrorKind,
} from './openapi';

// Devices Virtual Plugin Schemas
export type DevicesVirtualPluginCreateDeviceSchema = components['schemas']['DevicesVirtualPluginCreateDevice'];
export type DevicesVirtualPluginUpdateDeviceSchema = components['schemas']['DevicesVirtualPluginUpdateDevice'];
export type DevicesVirtualPluginDeviceSchema = components['schemas']['DevicesVirtualPluginDataDevice'];
export type DevicesVirtualPluginCreateChannelSchema = components['schemas']['DevicesVirtualPluginCreateChannel'];
export type DevicesVirtualPluginUpdateChannelSchema = components['schemas']['DevicesVirtualPluginUpdateChannel'];
export type DevicesVirtualPluginChannelSchema = components['schemas']['DevicesVirtualPluginDataChannel'];
export type DevicesVirtualPluginCreateChannelPropertySchema = components['schemas']['DevicesVirtualPluginCreateChannelProperty'];
export type DevicesVirtualPluginUpdateChannelPropertySchema = components['schemas']['DevicesVirtualPluginUpdateChannelProperty'];
export type DevicesVirtualPluginChannelPropertySchema = components['schemas']['DevicesVirtualPluginDataChannelProperty'];
export type DevicesVirtualPluginCompatibilityCandidateSchema = components['schemas']['DevicesVirtualPluginCompatibilityCandidate'];
export type DevicesVirtualPluginCompatibilityReportSchema = components['schemas']['DevicesVirtualPluginDataCompatibilityReport'];
export { DevicesVirtualPluginCreateChannelPropertyValue_origin as DevicesVirtualPluginValueOrigin } from './openapi';
export { DevicesVirtualPluginCreateDeviceMode as DevicesVirtualPluginDeviceMode } from './openapi';

// Simulator Plugin Schemas
export type SimulatorPluginDeviceSchema = components['schemas']['SimulatorPluginDataDevice'];
export type SimulatorPluginChannelSchema = components['schemas']['SimulatorPluginDataChannel'];
export type SimulatorPluginChannelPropertySchema = components['schemas']['SimulatorPluginDataChannelProperty'];
export { SimulatorPluginGenerateDeviceBehavior_mode as SimulatorPluginBehaviorMode } from './openapi';

// Pages Cards Plugin Schemas
export type PagesCardsPluginCreateCardsPageSchema = components['schemas']['PagesCardsPluginCreateCardsPage'];
export type PagesCardsPluginUpdateCardsPageSchema = components['schemas']['PagesCardsPluginUpdateCardsPage'];
export type PagesCardsPluginCardsPageSchema = components['schemas']['PagesCardsPluginDataCardsPage'];
export type PagesCardsPluginCreateCardSchema = components['schemas']['PagesCardsPluginCreateCard'];
export type PagesCardsPluginUpdateCardSchema = components['schemas']['PagesCardsPluginUpdateCard'];
export type PagesCardsPluginCardSchema = components['schemas']['PagesCardsPluginDataCard'];

// Operation Type Aliases
// ======================

// Auth Module Operations
export type AuthModuleGetProfileOperation = operations['get-auth-module-profile'];
export type AuthModuleRegisterOperation = operations['create-auth-module-register'];

// Users Module Operations
export type UsersModuleGetUserOperation = operations['get-users-module-user'];
export type UsersModuleGetUsersOperation = operations['get-users-module-users'];
export type UsersModuleCreateUserOperation = operations['create-users-module-user'];
export type UsersModuleUpdateUserOperation = operations['update-users-module-user'];
export type UsersModuleDeleteUserOperation = operations['delete-users-module-user'];

// Devices Module Operations
export type DevicesModuleGetDeviceOperation = operations['get-devices-module-device'];
export type DevicesModuleGetDevicesOperation = operations['get-devices-module-devices'];
export type DevicesModuleCreateDeviceOperation = operations['create-devices-module-device'];
export type DevicesModuleUpdateDeviceOperation = operations['update-devices-module-device'];
export type DevicesModuleDeleteDeviceOperation = operations['delete-devices-module-device'];

export type DevicesModuleCreateDevicesBulkRemoveOperation = operations['create-devices-module-devices-bulk-remove'];

export type DevicesModuleCreateDevicesBulkUpdateOperation = operations['create-devices-module-devices-bulk-update'];

export type DevicesShellyNgPluginCreateAdoptOperation = operations['create-devices-shelly-ng-plugin-adopt'];

export type DevicesShellyV1PluginCreateAdoptOperation = operations['create-devices-shelly-v1-plugin-adopt'];
export type DevicesModuleGetChannelOperation = operations['get-devices-module-channel'];
export type DevicesModuleGetDeviceChannelOperation = operations['get-devices-module-device-channel'];
export type DevicesModuleGetChannelsOperation = operations['get-devices-module-channels'];
export type DevicesModuleGetDeviceChannelsOperation = operations['get-devices-module-device-channels'];
export type DevicesModuleCreateDeviceChannelOperation = operations['create-devices-module-device-channel'];
export type DevicesModuleUpdateChannelOperation = operations['update-devices-module-channel'];
export type DevicesModuleUpdateDeviceChannelOperation = operations['update-devices-module-device-channel'];
export type DevicesModuleDeleteChannelOperation = operations['delete-devices-module-channel'];
export type DevicesModuleDeleteDeviceChannelOperation = operations['delete-devices-module-device-channel'];
export type DevicesModuleGetChannelPropertyOperation = operations['get-devices-module-channel-property'];
export type DevicesModuleGetChannelPropertiesOperation = operations['get-devices-module-channel-properties'];
export type DevicesModuleCreateChannelPropertyOperation = operations['create-devices-module-channel-property'];
export type DevicesModuleUpdateChannelPropertyOperation = operations['update-devices-module-channel-property'];
export type DevicesModuleDeleteChannelPropertyOperation = operations['delete-devices-module-channel-property'];
export type DevicesModuleGetChannelControlOperation = operations['get-devices-module-channel-control'];
export type DevicesModuleGetChannelControlsOperation = operations['get-devices-module-channel-controls'];
export type DevicesModuleCreateChannelControlOperation = operations['create-devices-module-channel-control'];
export type DevicesModuleDeleteChannelControlOperation = operations['delete-devices-module-channel-control'];
export type DevicesModuleGetDeviceControlOperation = operations['get-devices-module-device-control'];
export type DevicesModuleGetDeviceControlsOperation = operations['get-devices-module-device-controls'];
export type DevicesModuleCreateDeviceControlOperation = operations['create-devices-module-device-control'];
export type DevicesModuleDeleteDeviceControlOperation = operations['delete-devices-module-device-control'];
export type DevicesModuleGetDevicesValidationOperation = operations['get-devices-module-devices-validation'];
export type DevicesModuleGetDeviceValidationOperation = operations['get-devices-module-device-validation'];

// Devices Module Validation Schemas
export type DevicesModuleDevicesValidationSchema = components['schemas']['DevicesModuleDataDevicesValidation'];
export type DevicesModuleDeviceValidationResultSchema = components['schemas']['DevicesModuleDataDeviceValidationResult'];
export type DevicesModuleValidationSummarySchema = components['schemas']['DevicesModuleDataValidationSummary'];
export type DevicesModuleValidationIssueSchema = components['schemas']['DevicesModuleDataValidationIssue'];

// Devices Module Validation Enums
export { DevicesModuleDataValidationIssueType, DevicesModuleDataValidationIssueSeverity } from './openapi';

// Dashboard Module Operations
export type DashboardModuleGetPageOperation = operations['get-dashboard-module-page'];
export type DashboardModuleGetPagesOperation = operations['get-dashboard-module-pages'];
export type DashboardModuleCreatePageOperation = operations['create-dashboard-module-page'];
export type DashboardModuleUpdatePageOperation = operations['update-dashboard-module-page'];
export type DashboardModuleDeletePageOperation = operations['delete-dashboard-module-page'];
export type DashboardModuleCreatePagesReorderOperation = operations['create-dashboard-module-pages-reorder'];
export type DashboardModuleGetTileOperation = operations['get-dashboard-module-tile'];
export type DashboardModuleGetTilesOperation = operations['get-dashboard-module-tiles'];
export type DashboardModuleCreateTileOperation = operations['create-dashboard-module-tile'];
export type DashboardModuleUpdateTileOperation = operations['update-dashboard-module-tile'];
export type DashboardModuleDeleteTileOperation = operations['delete-dashboard-module-tile'];
export type DashboardModuleGetDataSourceOperation = operations['get-dashboard-module-data-source'];
export type DashboardModuleGetDataSourcesOperation = operations['get-dashboard-module-data-sources'];
export type DashboardModuleCreateDataSourceOperation = operations['create-dashboard-module-data-source'];
export type DashboardModuleUpdateDataSourceOperation = operations['update-dashboard-module-data-source'];
export type DashboardModuleDeleteDataSourceOperation = operations['delete-dashboard-module-data-source'];

// Config Module Operations
// Language, Weather, and System section operations removed - these configs are now accessed via modules
export type ConfigModuleGetConfigPluginOperation = operations['get-config-module-config-plugin'];
export type ConfigModuleUpdateConfigPluginOperation = operations['update-config-module-config-plugin'];
export type ConfigModuleGetConfigModuleOperation = operations['get-config-module-config-module'];
export type ConfigModuleUpdateConfigModuleOperation = operations['update-config-module-config-module'];
export type ConfigModuleGetConfigOperation = operations['get-config-module-config'];

// MCP Module Operations
export type McpModuleGetClientsOperation = operations['get-mcp-module-clients'];
export type McpModuleGetClientOperation = operations['get-mcp-module-client'];
export type McpModuleCreateClientOperation = operations['create-mcp-module-client'];
export type McpModuleUpdateClientOperation = operations['update-mcp-module-client'];
export type McpModuleRotateClientTokenOperation = operations['rotate-mcp-module-client-token'];
export type McpModuleRevokeClientOperation = operations['revoke-mcp-module-client'];
export type McpModuleDeleteClientOperation = operations['delete-mcp-module-client'];

// System Module Operations
export type SystemModuleGetLogsOperation = operations['get-system-module-logs'];
export type SystemModuleCreateLogsOperation = operations['create-system-module-logs'];
export type SystemModuleGetSystemInfoOperation = operations['get-system-module-system-info'];
export type SystemModuleGetSystemThrottleOperation = operations['get-system-module-system-throttle'];

// Notifications Module Operations
export type NotificationsModuleGetNotificationsOperation = operations['get-notifications-module-notifications'];
export type NotificationsModuleGetNotificationOperation = operations['get-notifications-module-notification'];
export type NotificationsModuleUpdateNotificationOperation = operations['update-notifications-module-notification'];
export type NotificationsModuleDeleteNotificationOperation = operations['delete-notifications-module-notification'];
export type NotificationsModuleBulkUpdateNotificationsOperation = operations['bulk-update-notifications-module-notifications'];
export type NotificationsModuleBulkRemoveNotificationsOperation = operations['bulk-remove-notifications-module-notifications'];

// Extensions Module Operations
export type ExtensionsModuleGetExtensionOperation = operations['get-extensions-module-extension'];
export type ExtensionsModuleGetExtensionsOperation = operations['get-extensions-module-extensions'];
export type ExtensionsModuleUpdateExtensionOperation = operations['update-extensions-module-extension'];

// Extensions Module Services Operations
export type ExtensionsModuleGetServicesOperation = operations['get-extensions-module-services'];
export type ExtensionsModuleGetServiceOperation = operations['get-extensions-module-service'];
export type ExtensionsModuleStartServiceOperation = operations['start-extensions-module-service'];
export type ExtensionsModuleStopServiceOperation = operations['stop-extensions-module-service'];
export type ExtensionsModuleRestartServiceOperation = operations['restart-extensions-module-service'];

// Extensions Module Data Schemas
export type ExtensionsModuleExtensionSchema = components['schemas']['ExtensionsModuleDataExtension'];
export type ExtensionsModuleUpdateExtensionSchema = components['schemas']['ExtensionsModuleUpdateExtensionData'];
export type ExtensionsModuleServiceStatusSchema = components['schemas']['ExtensionsModuleDataServiceStatus'];
export type ExtensionsModuleDiscoveredExtensionBackendSchema = components['schemas']['ExtensionsModuleDataDiscoveredExtensionBackend'];
export type ExtensionsModuleDiscoveredExtensionAdminSchema = components['schemas']['ExtensionsModuleDataDiscoveredExtensionAdmin'];

// Weather Module Operations
export type WeatherModuleGetPrimaryWeatherOperation = operations['get-weather-module-primary-weather'];
export type WeatherModuleGetAllWeatherOperation = operations['get-weather-module-all-weather'];
export type WeatherModuleGetLocationWeatherOperation = operations['get-weather-module-location-weather'];
export type WeatherModuleGetLocationsOperation = operations['get-weather-module-locations'];
export type WeatherModuleGetLocationOperation = operations['get-weather-module-location'];

// Stats Module Operations
export type StatsModuleGetStatsOperation = operations['get-stats-module-stats'];

// Plugin Operations
// =================

// Devices Shelly NG Plugin Operations
export type DevicesShellyNgPluginGetSupportedOperation = operations['get-devices-shelly-ng-plugin-supported'];
export type DevicesShellyNgPluginCreateDeviceInfoOperation = operations['create-devices-shelly-ng-plugin-device-info'];
export type DevicesShellyNgPluginCreateDiscoveryOperation = operations['create-devices-shelly-ng-plugin-discovery'];
export type DevicesShellyNgPluginGetDiscoveryOperation = operations['get-devices-shelly-ng-plugin-discovery'];
export type DevicesShellyNgPluginCreateDiscoveryManualOperation = operations['create-devices-shelly-ng-plugin-discovery-manual'];

// Devices Shelly V1 Plugin Operations
export type DevicesShellyV1PluginGetSupportedOperation = operations['get-devices-shelly-v1-plugin-supported'];
export type DevicesShellyV1PluginCreateDeviceInfoOperation = operations['create-devices-shelly-v1-plugin-device-info'];
export type DevicesShellyV1PluginCreateDiscoveryOperation = operations['create-devices-shelly-v1-plugin-discovery'];
export type DevicesShellyV1PluginGetDiscoveryOperation = operations['get-devices-shelly-v1-plugin-discovery'];
export type DevicesShellyV1PluginCreateDiscoveryManualOperation = operations['create-devices-shelly-v1-plugin-discovery-manual'];

// Pages Cards Plugin Operations
export type PagesCardsPluginGetPageCardOperation = operations['get-pages-cards-plugin-page-card'];
export type PagesCardsPluginGetPageCardsOperation = operations['get-pages-cards-plugin-page-cards'];
export type PagesCardsPluginCreatePageCardOperation = operations['create-pages-cards-plugin-page-card'];
export type PagesCardsPluginUpdatePageCardOperation = operations['update-pages-cards-plugin-page-card'];
export type PagesCardsPluginDeletePageCardOperation = operations['delete-pages-cards-plugin-page-card'];

// Devices Zigbee2MQTT Plugin Operations
export type DevicesZigbee2mqttPluginGetDiscoveredDevicesOperation = operations['get-devices-zigbee2mqtt-plugin-devices'];
export type DevicesZigbee2mqttPluginGetDiscoveredDeviceOperation = operations['get-devices-zigbee2mqtt-plugin-device'];
export type DevicesZigbee2mqttPluginPreviewMappingOperation = operations['preview-devices-zigbee2mqtt-plugin-device-mapping'];
export type DevicesZigbee2mqttPluginAdoptDeviceOperation = operations['adopt-devices-zigbee2mqtt-plugin-device'];
export type DevicesZigbee2mqttPluginCreateWizardOperation = operations['create-devices-zigbee2mqtt-plugin-wizard'];
export type DevicesZigbee2mqttPluginGetWizardOperation = operations['get-devices-zigbee2mqtt-plugin-wizard'];
export type DevicesZigbee2mqttPluginDeleteWizardOperation = operations['delete-devices-zigbee2mqtt-plugin-wizard'];
export type DevicesZigbee2mqttPluginEnableWizardPermitJoinOperation = operations['enable-devices-zigbee2mqtt-plugin-wizard-permit-join'];
export type DevicesZigbee2mqttPluginDisableWizardPermitJoinOperation = operations['disable-devices-zigbee2mqtt-plugin-wizard-permit-join'];
export type DevicesZigbee2mqttPluginAdoptWizardOperation = operations['adopt-devices-zigbee2mqtt-plugin-wizard'];
export type DevicesZigbee2mqttPluginGetBridgeOperation = operations['get-devices-zigbee2mqtt-plugin-bridge'];

// Devices Home Assistant Plugin Operations
export type DevicesHomeAssistantPluginGetDeviceOperation = operations['get-devices-home-assistant-plugin-device'];
export type DevicesHomeAssistantPluginGetDevicesOperation = operations['get-devices-home-assistant-plugin-devices'];
export type DevicesHomeAssistantPluginGetStateOperation = operations['get-devices-home-assistant-plugin-state'];
export type DevicesHomeAssistantPluginGetStatesOperation = operations['get-devices-home-assistant-plugin-states'];
export type DevicesHomeAssistantPluginGetDiscoveryOperation = operations['get-devices-home-assistant-plugin-discovery'];
export type DevicesHomeAssistantPluginRefreshDiscoveryOperation = operations['post-devices-home-assistant-plugin-discovery-refresh'];
export type DevicesHomeAssistantPluginPreviewDeviceMappingOperation = operations['preview-devices-home-assistant-plugin-device-mapping'];
export type DevicesHomeAssistantPluginAdoptDeviceOperation = operations['adopt-devices-home-assistant-plugin-device'];
export type DevicesHomeAssistantPluginGetHelpersOperation = operations['get-devices-home-assistant-plugin-helpers'];
export type DevicesHomeAssistantPluginGetHelperOperation = operations['get-devices-home-assistant-plugin-helper'];
export type DevicesHomeAssistantPluginPreviewHelperMappingOperation = operations['preview-devices-home-assistant-plugin-helper-mapping'];
export type DevicesHomeAssistantPluginAdoptHelperOperation = operations['adopt-devices-home-assistant-plugin-helper'];
export type DevicesHomeAssistantPluginCreateWizardOperation = operations['create-devices-home-assistant-plugin-wizard'];
export type DevicesHomeAssistantPluginGetWizardOperation = operations['get-devices-home-assistant-plugin-wizard'];
export type DevicesHomeAssistantPluginDeleteWizardOperation = operations['delete-devices-home-assistant-plugin-wizard'];
export type DevicesHomeAssistantPluginAdoptWizardOperation = operations['adopt-devices-home-assistant-plugin-wizard'];

// Devices Homey Plugin Operations
export type DevicesHomeyPluginGetStatusOperation = operations['get-devices-homey-plugin-status'];
export type DevicesHomeyPluginTestConnectionOperation = operations['test-devices-homey-plugin-connection'];
export type DevicesHomeyPluginGetDevicesOperation = operations['get-devices-homey-plugin-devices'];
export type DevicesHomeyPluginGetDeviceOperation = operations['get-devices-homey-plugin-device'];
export type DevicesHomeyPluginPreviewMappingOperation = operations['preview-devices-homey-plugin-device-mapping'];
export type DevicesHomeyPluginAdoptDeviceOperation = operations['create-devices-homey-plugin-adoption'];
export type DevicesHomeyPluginAdoptBatchOperation = operations['create-devices-homey-plugin-batch-adoption'];

// Devices UniFi Protect Plugin Operations
export type DevicesUnifiProtectPluginGetStatusOperation = operations['get-devices-unifi-protect-plugin-status'];
export type DevicesUnifiProtectPluginTestConnectionOperation = operations['test-devices-unifi-protect-plugin-connection'];
export type DevicesUnifiProtectPluginGetDiscoveryOperation = operations['get-devices-unifi-protect-plugin-discovery'];
export type DevicesUnifiProtectPluginScanDiscoveryOperation = operations['scan-devices-unifi-protect-plugin-discovery'];
export type DevicesUnifiProtectPluginProbeDiscoveryOperation = operations['probe-devices-unifi-protect-plugin-discovery'];
export type DevicesUnifiProtectPluginGetDevicesOperation = operations['get-devices-unifi-protect-plugin-devices'];
export type DevicesUnifiProtectPluginPreviewMappingOperation = operations['create-devices-unifi-protect-plugin-mapping-preview'];
export type DevicesUnifiProtectPluginAdoptBatchOperation = operations['create-devices-unifi-protect-plugin-batch-adoption'];

// Devices WLED Plugin Operations
export type DevicesWledPluginGetDiscoveryOperation = operations['get-devices-wled-plugin-discovery'];
export type DevicesWledPluginRescanDiscoveryOperation = operations['rescan-devices-wled-plugin-discovery'];
export type DevicesWledPluginProbeDiscoveryOperation = operations['probe-devices-wled-plugin-discovery'];
export type DevicesWledPluginAdoptDiscoveryOperation = operations['adopt-devices-wled-plugin-discovery'];
export { DevicesWledPluginAdoptDeviceCategory } from './openapi';

// Devices Modbus Plugin Operations
export type DevicesModbusPluginGetEndpointsOperation = operations['get-devices-modbus-plugin-endpoints'];
export type DevicesModbusPluginCreateEndpointOperation = operations['create-devices-modbus-plugin-endpoint'];
export type DevicesModbusPluginGetEndpointOperation = operations['get-devices-modbus-plugin-endpoint'];
export type DevicesModbusPluginDeleteEndpointOperation = operations['delete-devices-modbus-plugin-endpoint'];
export type DevicesModbusPluginUpdateEndpointOperation = operations['update-devices-modbus-plugin-endpoint'];
export type DevicesModbusPluginGetEndpointHealthOperation = operations['get-devices-modbus-plugin-endpoint-health'];
export type DevicesModbusPluginCreateDeviceOperation = operations['create-devices-modbus-plugin-device'];
export type DevicesModbusPluginUpdateDeviceStructureOperation = operations['update-devices-modbus-plugin-device-structure'];
export type DevicesModbusPluginGetDeviceBindingsOperation = operations['get-devices-modbus-plugin-device-bindings'];
export type DevicesModbusPluginGetTemplatesOperation = operations['get-devices-modbus-plugin-templates'];
export type DevicesModbusPluginGetTemplateOperation = operations['get-devices-modbus-plugin-template'];
export type DevicesModbusPluginPreviewTemplateOperation = operations['create-devices-modbus-plugin-template-preview'];
export type DevicesModbusPluginReloadTemplatesOperation = operations['create-devices-modbus-plugin-templates-reload'];
export type DevicesModbusPluginProbeReadOperation = operations['create-devices-modbus-plugin-probe-read'];
export type DevicesModbusPluginProbePointsOperation = operations['create-devices-modbus-plugin-probe-points'];
export type DevicesModbusPluginProbeWriteOperation = operations['create-devices-modbus-plugin-probe-write'];

// Devices Virtual Plugin Operations
export type DevicesVirtualPluginCheckCompatibilityOperation = operations['check-devices-virtual-plugin-devices-compatibility'];
export type DevicesVirtualPluginGetDeviceSourceDevicesOperation = operations['get-devices-virtual-plugin-device-source-devices'];

// Auth & User Enums
// =================
export { AuthModuleRegisterRole as UsersModuleUserRole } from './openapi';

export { UsersModuleCreateUserLanguage as UsersModuleUserLanguage } from './openapi';

// Device Category Enums
// =====================
export { DevicesModuleCreateDeviceCategory as DevicesModuleDeviceCategory } from './openapi';

export { DevicesModuleCreateDeviceHidden_by as DevicesModuleDeviceHiddenBy } from './openapi';

export { PathsModulesDevicesDevicesGetParametersQueryHidden as DevicesModuleDevicesHiddenFilter } from './openapi';

export { DevicesModuleCreateDeviceChannelCategory as DevicesModuleChannelCategory } from './openapi';

export { DevicesModuleCreateDeviceChannelPropertyCategory as DevicesModuleChannelPropertyCategory } from './openapi';

export { DevicesModuleCreateDeviceChannelPropertyData_type as DevicesModuleChannelPropertyDataType } from './openapi';

export { DevicesModuleCreateDeviceChannelPropertyPermissions as DevicesModuleChannelPropertyPermissions } from './openapi';

export { PropertyValueStateTrend as SpacesModuleDataSensorReadingTrend } from './openapi';

// Device Status Enums
// ===================
export { PathsPluginsSimulatorSimulatorDeviceIdSimulateConnectionPostRequestBodyContentApplicationJsonDataState as DevicesModuleDeviceConnectionStatus } from './openapi';

// Config Module Enums
// ===================
// Language, Weather, and System section enums removed - these configs are now accessed via modules

// ConfigModuleSection removed - section-based endpoints are deprecated

// System Module Enums
// ===================
export { SystemModuleCreateLogEntrySource as SystemModuleLogEntrySource } from './openapi';

export { SystemModuleCreateLogEntryType as SystemModuleLogEntryType } from './openapi';

export { SystemModuleDataSystemInfoNetwork_mode as SystemModuleNetworkMode } from './openapi';

export { ConfigModuleDataSystemLanguage as SystemModuleLanguage } from './openapi';

export { ConfigModuleDataSystemTime_format as SystemModuleTimeFormat } from './openapi';

export { ConfigModuleDataSystemHouse_mode as SystemModuleHouseMode } from './openapi';

export { ConfigModuleDataSystemUpdate_channel as SystemModuleUpdateChannel } from './openapi';

// The unit and number-format enums are deduped by the generator onto the displays
// update DTO, which declares the same members. Temperature already has an alias -
// TemperatureUnit, used by the weather plugins - so only five are aliased here.
export { DisplaysModuleUpdateDisplayNumber_format as SystemModuleNumberFormat } from './openapi';

export { DisplaysModuleUpdateDisplayWind_speed_unit as SystemModuleWindSpeedUnit } from './openapi';

export { DisplaysModuleUpdateDisplayPressure_unit as SystemModulePressureUnit } from './openapi';

export { DisplaysModuleUpdateDisplayPrecipitation_unit as SystemModulePrecipitationUnit } from './openapi';

export { DisplaysModuleUpdateDisplayDistance_unit as SystemModuleDistanceUnit } from './openapi';

// Scenes Module Types
// ====================
export type ScenesModuleSceneSchema = components['schemas']['ScenesModuleDataScene'];
export type ScenesModuleCreateSceneSchema = components['schemas']['ScenesModuleCreateScene'];
export type ScenesModuleUpdateSceneSchema = components['schemas']['ScenesModuleUpdateScene'];
export type ScenesModuleSceneActionSchema = components['schemas']['ScenesModuleDataSceneAction'];
export type ScenesModuleCreateSceneActionSchema = components['schemas']['ScenesModuleCreateSceneAction'];
export type ScenesModuleUpdateSceneActionSchema = components['schemas']['ScenesModuleUpdateSceneAction'];

export type ScenesModuleSceneExecutionResultSchema = components['schemas']['ScenesModuleDataSceneExecutionResult'];

// Scenes Module Enums
export { DisplaysModuleDataSnapshotSceneCategory as SceneCategory } from './openapi';
export { ScenesModuleDataSceneExecutionResultStatus as SceneExecutionResultStatus } from './openapi';

// Automations Module Types
// =========================
export type AutomationsModuleAutomationSchema = components['schemas']['AutomationsModuleDataAutomation'];
export type AutomationsModuleAutomationSummarySchema = components['schemas']['AutomationsModuleDataAutomationSummary'];
export type AutomationsModuleCreateAutomationSchema = components['schemas']['AutomationsModuleCreateAutomation'];
export type AutomationsModuleUpdateAutomationSchema = components['schemas']['AutomationsModuleUpdateAutomation'];
export type AutomationsModuleGraphSchema = components['schemas']['AutomationsModuleDataGraph'];
export type AutomationsModuleGraphIssueSchema = components['schemas']['AutomationsModuleDataGraphIssue'];
export type AutomationsModuleGraphValidationSchema = components['schemas']['AutomationsModuleDataGraphValidation'];
export type AutomationsModuleNodeTypeSchema = components['schemas']['AutomationsModuleDataNodeType'];
export type AutomationsModuleTemplateSchema = components['schemas']['AutomationsModuleDataTemplate'];
export type AutomationsModuleTemplateParameterSchema = components['schemas']['AutomationsModuleDataTemplateParameter'];
export type AutomationsModuleTemplateDraftSchema = components['schemas']['AutomationsModuleDataTemplateDraft'];
export type AutomationsModuleExportSchema = components['schemas']['AutomationsModuleDataExport'];
export type AutomationsModuleImportPreparationSchema = components['schemas']['AutomationsModuleDataImportPreparation'];
export type AutomationsModuleImportDraftSchema = components['schemas']['AutomationsModuleDataImportDraft'];
export type AutomationsModuleImportMissingReferenceSchema = components['schemas']['AutomationsModuleDataImportMissingReference'];
export type AutomationsModuleImportReferenceMappingSchema = components['schemas']['AutomationsModuleImportReferenceMapping'];

// Automations Module Operations
export type AutomationsModuleGetAutomationsOperation = operations['get-automations-module-automations'];
export type AutomationsModuleGetAutomationOperation = operations['get-automations-module-automation'];
export type AutomationsModuleCreateAutomationOperation = operations['create-automations-module-automation'];
export type AutomationsModuleUpdateAutomationOperation = operations['update-automations-module-automation'];
export type AutomationsModuleDeleteAutomationOperation = operations['delete-automations-module-automation'];
export type AutomationsModuleValidateGraphOperation = operations['validate-automations-module-automation-graph'];
export type AutomationsModuleGetNodeTypesOperation = operations['get-automations-module-node-types'];
export type AutomationsModuleGetTemplatesOperation = operations['get-automations-module-templates'];
export type AutomationsModuleGenerateTemplateDraftOperation = operations['generate-automations-module-template-draft'];
export type AutomationsModuleExportAutomationOperation = operations['export-automations-module-automation'];
export type AutomationsModulePrepareImportOperation = operations['prepare-automations-module-automation-import'];

// Automations Module Enums
export { AutomationsModuleDataAutomationSummaryMode as AutomationMode } from './openapi';
export { AutomationsModuleDataAutomationSummaryStatus as AutomationStatus } from './openapi';
export { AutomationsModuleDataAutomationSummaryLast_run_status as AutomationRunStatus } from './openapi';
export { AutomationsModuleDataNodeTypeKind as AutomationNodeKind } from './openapi';
export { AutomationsModuleDataTemplateParameterType as AutomationTemplateParameterType } from './openapi';
export { AutomationsModuleDataTemplateSource as AutomationTemplateSource } from './openapi';

// Buddy Module Enums
export { BuddyModuleDataSuggestionType as BuddySuggestionType } from './openapi';
export { BuddyModuleSuggestionFeedbackFeedback as BuddySuggestionFeedback } from './openapi';

// Weather Module Types
// ====================
export type WeatherModuleForecastHourSchema = components['schemas']['WeatherModuleDataForecastHour'];
export type WeatherModuleLocationSchema = components['schemas']['WeatherModuleDataLocation'];
export type WeatherModuleCreateLocationSchema = components['schemas']['WeatherModuleCreateLocation'];
export type WeatherModuleUpdateLocationSchema = components['schemas']['WeatherModuleUpdateLocation'];

// Extensions Module Enums
// =======================
export { ExtensionsModuleDataServiceStatusState as ExtensionsModuleServiceState } from './openapi';
export { PathsModulesExtensionsServicesExtensionKindExtensionTypeServiceIdGetParametersPathExtensionKind as ExtensionsModuleServiceOwnerKind } from './openapi';
export {
	ExtensionsModuleDataServiceStatusActivation_policy as ExtensionsModuleServiceActivationPolicy,
	ExtensionsModuleDataServiceStatusDesired_state as ExtensionsModuleServiceDesiredState,
} from './openapi';
export { PathsModulesExtensionsServicesExtensionKindExtensionTypeServiceIdGetParametersPathExtensionKind as ExtensionKind } from './openapi';
export { ExtensionsModuleDataDiscoveredExtensionBaseSurface as ExtensionSurface } from './openapi';
export { ExtensionsModuleDataDiscoveredExtensionBaseSource as ExtensionSource } from './openapi';
export { PathsModulesExtensionsDiscoveredGetParametersQuerySurface as ExtensionsDiscoverySurface } from './openapi';

// Buddy Plugin Config Schemas
// ===========================
export type BuddyClaudePluginConfigSchema = components['schemas']['BuddyClaudePluginDataConfig'];
export type BuddyClaudeSetupTokenPluginConfigSchema = components['schemas']['BuddyClaudeSetupTokenPluginDataConfig'];
export type BuddyOllamaPluginConfigSchema = components['schemas']['BuddyOllamaPluginDataConfig'];
export type BuddyOpenaiPluginConfigSchema = components['schemas']['BuddyOpenaiPluginDataConfig'];
export type BuddyOpenaiCodexPluginConfigSchema = components['schemas']['BuddyOpenaiCodexPluginDataConfig'];
export type BuddyElevenlabsPluginConfigSchema = components['schemas']['BuddyElevenlabsPluginDataConfig'];
export type BuddyVoiceaiPluginConfigSchema = components['schemas']['BuddyVoiceaiPluginDataConfig'];
export type BuddySttWhisperLocalPluginConfigSchema = components['schemas']['BuddySttWhisperLocalPluginDataConfig'];
export type BuddySystemTtsPluginConfigSchema = components['schemas']['BuddySystemTtsPluginDataConfig'];

// Weather Plugin Config Schemas
// =============================
export type WeatherOpenweathermapPluginConfigSchema = components['schemas']['WeatherOpenweathermapPluginDataConfig'];
export type WeatherOpenweathermapOnecallPluginConfigSchema = components['schemas']['WeatherOpenweathermapOnecallPluginDataConfig'];
export { DisplaysModuleUpdateDisplayTemperature_unit as TemperatureUnit } from './openapi';

// Data Sources Weather Plugin Schemas
// ====================================
export type DataSourcesWeatherPluginCurrentWeatherDataSourceSchema = components['schemas']['DataSourcesWeatherPluginDataCurrentWeatherDataSource'];
export type DataSourcesWeatherPluginForecastDayDataSourceSchema = components['schemas']['DataSourcesWeatherPluginDataForecastDayDataSource'];
export { DataSourcesWeatherPluginDataCurrentWeatherDataSourceField as WeatherDataField } from './openapi';

// Spaces Module Role Enums
// ========================
export { SpacesModuleDataRoleAggregatedStateRole as SpacesModuleLightingRole } from './openapi';

export { SpacesModuleSetClimateRoleRole as SpacesModuleClimateRole } from './openapi';

export { SpacesModuleCoversIntentRole as SpacesModuleCoversRole } from './openapi';

// Spaces Module Enums
// ===================
// The category / status_widgets enums moved onto the home-control plugin's
// subtype DTOs (CreateHomeControlSpaceDto) since those fields are no longer
// present on the generic base CreateSpaceDto. The SpacesModule* aliases are
// kept here so consumers don't have to thread the longer plugin-scoped type
// name through every call site.
export { SpacesHomeControlPluginCreateHomeControlSpaceCategory as SpacesModuleCreateSpaceCategory } from './openapi';
export { DisplaysModuleDataSnapshotSpaceType as SpacesModuleCreateSpaceType } from './openapi';
export { SpacesModuleLightingIntentType } from './openapi';
export { SpacesModuleLightingIntentDelta } from './openapi';
export { SpacesModuleClimateIntentType } from './openapi';
export { SpacesModuleClimateIntentMode } from './openapi';
export { SpacesModuleDataLightingStateDetected_mode as SpacesModuleLightingDetectedMode } from './openapi';
export { SpacesModuleSuggestionFeedbackSuggestion_type as SpacesModuleSuggestionType } from './openapi';
export { SpacesHomeControlPluginCreateHomeControlSpaceStatus_widgetsSettingsRange as SpacesModuleEnergyWidgetRange } from './openapi';

// Spaces Module Type Schemas
// ==========================
export type SpacesModuleLightingStateSchema = components['schemas']['SpacesModuleDataLightingState'];
export type SpacesModuleRoleAggregatedStateSchema = components['schemas']['SpacesModuleDataRoleAggregatedState'];
export type SpacesModuleCoversStateSchema = components['schemas']['SpacesModuleDataCoversState'];
export type SpacesModuleClimateStateSchema = components['schemas']['SpacesModuleDataClimateState'];
export type SpacesModuleLightingIntentSchema = components['schemas']['SpacesModuleLightingIntent'];
export type SpacesModuleClimateIntentSchema = components['schemas']['SpacesModuleClimateIntent'];
export type SpacesModuleSensorStateSchema = components['schemas']['SpacesModuleDataSensorState'];
export type SpacesModuleSensorReadingSchema = components['schemas']['SpacesModuleDataSensorReading'];
export type SpacesModuleSensorRoleReadingsSchema = components['schemas']['SpacesModuleDataSensorRoleReadings'];
export type SpacesModuleEnvironmentSummarySchema = components['schemas']['SpacesModuleDataEnvironmentSummary'];
export type SpacesModuleSafetyAlertSchema = components['schemas']['SpacesModuleDataSafetyAlert'];
export type SpacesModuleSuggestionFeedbackSchema = components['schemas']['SpacesModuleSuggestionFeedback'];
export { SpacesModuleDataMediaCapabilitySummarySuggested_endpoint_types as SpacesModuleMediaEndpointType } from './openapi';
export { PathsModulesSpacesSpacesIdMediaActivitiesActivityKeyPreviewPostParametersPathActivityKey as SpacesModuleMediaActivityKey } from './openapi';

// Weather Plugin Enums
// ====================
export { WeatherOpenweathermapPluginDataLocationLocation_type as WeatherLocationType } from './openapi';

// Zigbee2MQTT Plugin Enums
// ========================
export { DevicesZigbee2mqttPluginUpdateConfigConnection_type as Zigbee2mqttConnectionType } from './openapi';

// System Module Enums (additional)
// ================================
export { SystemModuleDataSystemInfoPlatform as SystemModulePlatform } from './openapi';

// Config Module Schemas (additional)
// ============================
export type ConfigModuleRemoteAccessSchema = components['schemas']['ConfigModuleDataRemoteAccess'];
export type ConfigModuleUpdateRemoteAccessSchema = components['schemas']['ConfigModuleUpdateRemoteAccess'];

// Remote Access Module Schemas
// =============================
export type RemoteAccessModuleStatusSchema = components['schemas']['RemoteAccessModuleDataStatus'];
export type RemoteAccessModuleProviderCapabilitiesSchema = components['schemas']['RemoteAccessModuleDataProviderCapabilities'];
export type RemoteAccessModuleProviderSchema = components['schemas']['RemoteAccessModuleDataProvider'];
export type RemoteAccessModuleEndpointSchema = components['schemas']['RemoteAccessModuleDataEndpoint'];
export type RemoteAccessModuleUrlsSchema = components['schemas']['RemoteAccessModuleDataUrls'];
export type RemoteAccessModuleAdvisorySchema = components['schemas']['RemoteAccessModuleDataAdvisory'];

// Remote Access Module Operations
// =================================
export type RemoteAccessModuleGetStatusOperation = operations['get-remote-access-module-status'];
export type RemoteAccessModuleGetProvidersOperation = operations['get-remote-access-module-providers'];
export type RemoteAccessModuleGetProviderOperation = operations['get-remote-access-module-provider'];
export type RemoteAccessModuleGetUrlsOperation = operations['get-remote-access-module-urls'];

// Remote Access Module Enums
// ============================
export { RemoteAccessModuleDataProviderKind as RemoteAccessModuleProviderKind } from './openapi';
export { RemoteAccessModuleDataProviderState as RemoteAccessModuleProviderState } from './openapi';
export { RemoteAccessModuleDataEndpointScope as RemoteAccessModuleEndpointScope } from './openapi';
export { PathsModulesSecurityEventsGetParametersQuerySeverity as RemoteAccessModuleAdvisorySeverity } from './openapi';
// Notifications Module Enums
// ===========================
export { PathsModulesNotificationsNotificationsGetParametersQuerySeverity as NotificationsModuleNotificationSeverity } from './openapi';

export { PathsModulesNotificationsNotificationsGetParametersQueryKind as NotificationsModuleNotificationKind } from './openapi';

// The store's `fetch()` takes `status` as a plain string literal union so callers do not need to
// import an enum for it; this alias exists only to cast that literal onto the generated query
// parameter's stricter enum type where the request actually goes out.
export { PathsModulesNotificationsNotificationsGetParametersQueryStatus as NotificationsModuleNotificationStatus } from './openapi';

export { NotificationsModuleDataNotificationActionType as NotificationsModuleNotificationActionType } from './openapi';

// The action's `operation` field, needed to bind `NotificationsModuleNotificationActionSchema`'s
// Zod schema to its exact generated shape (`ZodType<NotificationsModuleNotificationActionSchema>`);
// `extension_kind` reuses the existing `ExtensionKind` alias above instead of a second one.
export { NotificationsModuleDataNotificationActionOperation as NotificationsModuleNotificationActionOperation } from './openapi';

// Remote Access Tailscale Plugin Schemas
// =========================================
export type RemoteAccessTailscalePluginConfigSchema = components['schemas']['RemoteAccessTailscalePluginDataConfig'];
export type RemoteAccessTailscalePluginUpdateConfigSchema = components['schemas']['RemoteAccessTailscalePluginUpdateConfig'];
export type RemoteAccessTailscalePluginStatusSchema = components['schemas']['RemoteAccessTailscalePluginDataStatus'];
export type RemoteAccessTailscalePluginControlSchema = components['schemas']['RemoteAccessTailscalePluginDataControl'];
export type RemoteAccessTailscalePluginInstallSchema = components['schemas']['RemoteAccessTailscalePluginDataInstall'];
export type RemoteAccessTailscalePluginLoginSchema = components['schemas']['RemoteAccessTailscalePluginDataLogin'];
export type RemoteAccessTailscalePluginRequirementSchema = components['schemas']['RemoteAccessTailscalePluginDataRequirement'];
export type RemoteAccessTailscalePluginRequirementRemedySchema = components['schemas']['RemoteAccessTailscalePluginDataRequirementRemedy'];
export type RemoteAccessTailscalePluginLoginRequestSchema = components['schemas']['RemoteAccessTailscalePluginReqLogin'];
export type RemoteAccessTailscalePluginSetupJobSchema = components['schemas']['RemoteAccessTailscalePluginDataSetupJob'];
export type RemoteAccessTailscalePluginPrivilegedSetupSchema = components['schemas']['RemoteAccessTailscalePluginDataPrivilegedSetup'];

// Remote Access Tailscale Plugin Operations
// ============================================
export type RemoteAccessTailscalePluginGetStatusOperation = operations['get-remote-access-tailscale-plugin-status'];
export type RemoteAccessTailscalePluginCreateConnectOperation = operations['create-remote-access-tailscale-plugin-connect'];
export type RemoteAccessTailscalePluginCreateDisconnectOperation = operations['create-remote-access-tailscale-plugin-disconnect'];
export type RemoteAccessTailscalePluginCreateInstallOperation = operations['create-remote-access-tailscale-plugin-install'];
export type RemoteAccessTailscalePluginCreateLoginOperation = operations['create-remote-access-tailscale-plugin-login'];
export type RemoteAccessTailscalePluginCreateLogoutOperation = operations['create-remote-access-tailscale-plugin-logout'];
export type RemoteAccessTailscalePluginCreateResetPreferencesOperation = operations['create-remote-access-tailscale-plugin-reset-preferences'];

// Remote Access Tailscale Plugin Enums
// =======================================
export { RemoteAccessTailscalePluginDataControlOperationOneOf0 as RemoteAccessTailscalePluginOperation } from './openapi';
export { RemoteAccessTailscalePluginDataControlAuthentication as RemoteAccessTailscalePluginAuthentication } from './openapi';
export { RemoteAccessTailscalePluginDataControlAvailable_actions as RemoteAccessTailscalePluginControlAction } from './openapi';
export { RemoteAccessTailscalePluginDataRequirementCode as RemoteAccessTailscalePluginRequirementCode } from './openapi';
export { RemoteAccessTailscalePluginDataSetupJobState as RemoteAccessTailscalePluginSetupJobState } from './openapi';

// Remote Access Cloudflare Tunnel Plugin Schemas
// =================================================
export type RemoteAccessCloudflareTunnelPluginConfigSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginDataConfig'];
export type RemoteAccessCloudflareTunnelPluginUpdateConfigSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginUpdateConfig'];
export type RemoteAccessCloudflareTunnelPluginStatusSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginDataStatus'];
export type RemoteAccessCloudflareTunnelPluginInstallSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginDataInstall'];
export type RemoteAccessCloudflareTunnelPluginRequirementSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginDataRequirement'];
export type RemoteAccessCloudflareTunnelPluginRequirementRemedySchema =
	components['schemas']['RemoteAccessCloudflareTunnelPluginDataRequirementRemedy'];
export type RemoteAccessCloudflareTunnelPluginSetupJobSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginDataSetupJob'];
export type RemoteAccessCloudflareTunnelPluginPrivilegedSetupSchema = components['schemas']['RemoteAccessCloudflareTunnelPluginDataPrivilegedSetup'];

// Remote Access Cloudflare Tunnel Plugin Operations
// ====================================================
export type RemoteAccessCloudflareTunnelPluginGetStatusOperation = operations['get-remote-access-cloudflare-tunnel-plugin-status'];
export type RemoteAccessCloudflareTunnelPluginCreateInstallOperation = operations['create-remote-access-cloudflare-tunnel-plugin-install'];
export type RemoteAccessCloudflareTunnelPluginCreateResetOperation = operations['create-remote-access-cloudflare-tunnel-plugin-reset'];

// Remote Access Cloudflare Tunnel Plugin Enums
// ================================================
export { RemoteAccessCloudflareTunnelPluginDataRequirementCode as RemoteAccessCloudflareTunnelPluginRequirementCode } from './openapi';
export { RemoteAccessCloudflareTunnelPluginDataConfigProtocol as RemoteAccessCloudflareTunnelPluginProtocol } from './openapi';
// `--dedupe-enums` merged the setup-job `state` enum into the Tailscale plugin's own generated
// enum, since the two are structurally identical (`running` | `complete` | `failed` | `timeout`)
// — reuse `RemoteAccessTailscalePluginSetupJobState` above rather than a second, redundant alias.

// Notifications Webhook Plugin Schemas
// ======================================
export type NotificationsWebhookPluginConfigSchema = components['schemas']['NotificationsWebhookPluginDataConfig'];
export type NotificationsWebhookPluginUpdateConfigSchema = components['schemas']['NotificationsWebhookPluginUpdateConfig'];

// Notifications Discord Plugin Schemas
// ======================================
export type NotificationsDiscordPluginConfigSchema = components['schemas']['NotificationsDiscordPluginDataConfig'];
export type NotificationsDiscordPluginUpdateConfigSchema = components['schemas']['NotificationsDiscordPluginUpdateConfig'];

// Notification channel plugin aliases
// ===================================
// Notifications Slack Plugin Schemas
// ======================================
export type NotificationsSlackPluginConfigSchema = components['schemas']['NotificationsSlackPluginDataConfig'];
export type NotificationsSlackPluginUpdateConfigSchema = components['schemas']['NotificationsSlackPluginUpdateConfig'];

// Notifications Telegram Plugin Schemas
// ======================================
export type NotificationsTelegramPluginConfigSchema = components['schemas']['NotificationsTelegramPluginDataConfig'];
export type NotificationsTelegramPluginUpdateConfigSchema = components['schemas']['NotificationsTelegramPluginUpdateConfig'];

// Notifications Module Enums
// =============================
export { PathsModulesNotificationsNotificationsGetParametersQuerySeverity as NotificationSeverity } from './openapi';

// Devices HomeKit Plugin Schemas
// ===============================
export type DevicesHomeKitPluginConfigSchema = components['schemas']['DevicesHomeKitPluginDataConfig'];
export type DevicesHomeKitPluginUpdateConfigSchema = components['schemas']['DevicesHomeKitPluginUpdateConfig'];
export type DevicesHomeKitPluginBridgeStatusSchema = components['schemas']['DevicesHomeKitPluginDataBridgeStatus'];
export type DevicesHomeKitPluginDeviceCandidateSchema = components['schemas']['DevicesHomeKitPluginDataDeviceCandidate'];
export type DevicesHomeKitPluginMapDevicesSchema = components['schemas']['DevicesHomeKitPluginMapDevices'];
export type DevicesHomeKitPluginReqMapDevicesSchema = components['schemas']['DevicesHomeKitPluginReqMapDevices'];

// Devices HomeKit Plugin Operations
// =================================
export type DevicesHomeKitPluginGetBridgeStatusOperation = operations['get-devices-homekit-plugin-bridge-status'];
export type DevicesHomeKitPluginResetPairingOperation = operations['reset-devices-homekit-plugin-pairing'];
export type DevicesHomeKitPluginGetCandidatesOperation = operations['get-devices-homekit-plugin-candidates'];
export type DevicesHomeKitPluginMapCandidatesOperation = operations['map-devices-homekit-plugin-candidates'];

// Cameras Module Schemas
export type CamerasModuleCameraSchema = components['schemas']['CamerasModuleDataCamera'];
export type CamerasModuleStreamProfileSchema = components['schemas']['CamerasModuleDataStreamProfile'];
export type CamerasModuleSessionSchema = components['schemas']['CamerasModuleDataSession'];
export type CamerasModuleCreateSessionSchema = components['schemas']['CamerasModuleCreateSession'];
export type CamerasModuleReqCreateSessionSchema = components['schemas']['CamerasModuleReqCreateSession'];
export type CamerasModuleStatusSchema = components['schemas']['CamerasModuleDataStatus'];
export type CamerasModuleRelayStatusSchema = components['schemas']['CamerasModuleDataRelayStatus'];
export type CamerasModuleSessionsStatusSchema = components['schemas']['CamerasModuleDataSessionsStatus'];
export type CamerasModuleConfigSchema = components['schemas']['CamerasModuleDataConfig'];
export type CamerasModuleUpdateConfigSchema = components['schemas']['CamerasModuleUpdateConfig'];
export type CamerasModuleGo2rtcConfigSchema = components['schemas']['CamerasModuleDataGo2rtcConfig'];

// Cameras Module Operations
export type CamerasModuleGetCamerasOperation = operations['get-cameras-module-cameras'];
export type CamerasModuleGetCameraOperation = operations['get-cameras-module-camera'];
export type CamerasModuleGetCameraSnapshotOperation = operations['get-cameras-module-camera-snapshot'];
export type CamerasModuleCreateCameraSessionOperation = operations['create-cameras-module-camera-session'];
export type CamerasModuleGetStatusOperation = operations['get-cameras-module-status'];

// Cameras Module Enums
// ====================
export {
	CamerasModuleCreateSessionTransport,
	CamerasModuleDataGo2rtcConfigMode,
	CamerasModuleDataRelayStatusState,
	CamerasModuleDataRelayStatusReason,
} from './openapi';
