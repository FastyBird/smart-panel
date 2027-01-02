import path from 'path';

import type { DiscoveredBackendExtension } from '@fastybird/smart-panel-extension-sdk';
import { CacheModule } from '@nestjs/cache-manager';
import { DynamicModule, Module, type Type } from '@nestjs/common';
import { ConfigModule as NestConfigModule, ConfigService as NestConfigService } from '@nestjs/config';
import { APP_GUARD, RouterModule } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MODULES_PREFIX, PLUGINS_PREFIX } from './app.constants';
import { SQLITE_BUSY_TIMEOUT_MS, createSqliteDataSource } from './common/database/sqlite-data-source';
import { getEnvValue } from './common/utils/config.utils';
import { ApiModule } from './modules/api/api.module';
import { AUTH_MODULE_PREFIX } from './modules/auth/auth.constants';
import { AuthModule } from './modules/auth/auth.module';
import { AuthGuard } from './modules/auth/guards/auth.guard';
import { DisplayAwareThrottlerGuard } from './modules/auth/guards/display-aware-throttler.guard';
import { AUTOMATIONS_MODULE_PREFIX } from './modules/automations/automations.constants';
import { AutomationsModule } from './modules/automations/automations.module';
import { BUDDY_MODULE_PREFIX } from './modules/buddy/buddy.constants';
import { BuddyModule } from './modules/buddy/buddy.module';
import { CAMERAS_MODULE_PREFIX } from './modules/cameras/cameras.constants';
import { CamerasModule } from './modules/cameras/cameras.module';
import { CONFIG_MODULE_PREFIX } from './modules/config/config.constants';
import { ConfigModule } from './modules/config/config.module';
import { DASHBOARD_MODULE_PREFIX } from './modules/dashboard/dashboard.constants';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DEVICES_MODULE_PREFIX } from './modules/devices/devices.constants';
import { DevicesModule } from './modules/devices/devices.module';
import { DisplaySnapshotModule } from './modules/display-snapshot/display-snapshot.module';
import { DISPLAYS_MODULE_PREFIX } from './modules/displays/displays.constants';
import { DisplaysModule } from './modules/displays/displays.module';
import { ENERGY_MODULE_PREFIX } from './modules/energy/energy.constants';
import { EnergyModule } from './modules/energy/energy.module';
import { ExtensionRegistryModule } from './modules/extension-registry/extension-registry.module';
import { EXTENSIONS_MODULE_PREFIX } from './modules/extensions/extensions.constants';
import { ExtensionsModule } from './modules/extensions/extensions.module';
import { DiscoveredBackendModule } from './modules/extensions/services/discovered-backend.module';
import { FactoryResetModule } from './modules/factory-reset/factory-reset.module';
import { IntentsModule } from './modules/intents/intents.module';
import { McpThrottleGuard } from './modules/mcp/guards/mcp-throttle.guard';
import { MCP_MODULE_PREFIX } from './modules/mcp/mcp.constants';
import { McpModule } from './modules/mcp/mcp.module';
import { MdnsModule } from './modules/mdns/mdns.module';
import { ModuleRegistryModule } from './modules/module-registry/module-registry.module';
import { NOTIFICATIONS_MODULE_PREFIX } from './modules/notifications/notifications.constants';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PlatformModule } from './modules/platform/platform.module';
import { REMOTE_ACCESS_MODULE_PREFIX } from './modules/remote-access/remote-access.constants';
import { RemoteAccessModule } from './modules/remote-access/remote-access.module';
import { SCENES_MODULE_PREFIX } from './modules/scenes/scenes.constants';
import { ScenesModule } from './modules/scenes/scenes.module';
import { SECURITY_MODULE_PREFIX } from './modules/security/security.constants';
import { SecurityModule } from './modules/security/security.module';
import { SeedModule } from './modules/seed/seeding.module';
import { SPACES_MODULE_PREFIX } from './modules/spaces/spaces.constants';
import { SpacesModule } from './modules/spaces/spaces.module';
import { STATS_MODULE_PREFIX } from './modules/stats/stats.constants';
import { StatsModule } from './modules/stats/stats.module';
import { SwaggerModule } from './modules/swagger/swagger.module';
import { BackupContributionModule } from './modules/system/backup-contribution.module';
import { PrivilegedWorkerModule } from './modules/system/privileged-worker.module';
import { SYSTEM_MODULE_PREFIX } from './modules/system/system.constants';
import { SystemModule } from './modules/system/system.module';
import { USERS_MODULE_PREFIX } from './modules/users/users.constants';
import { UsersModule } from './modules/users/users.module';
import { WEATHER_MODULE_PREFIX } from './modules/weather/weather.constants';
import { WeatherModule } from './modules/weather/weather.module';
import { WebsocketModule } from './modules/websocket/websocket.module';
import { BUDDY_CLAUDE_SETUP_TOKEN_PLUGIN_PREFIX } from './plugins/buddy-claude-setup-token/buddy-claude-setup-token.constants';
import { BuddyClaudeSetupTokenPlugin } from './plugins/buddy-claude-setup-token/buddy-claude-setup-token.plugin';
import { BUDDY_CLAUDE_PLUGIN_PREFIX } from './plugins/buddy-claude/buddy-claude.constants';
import { BuddyClaudePlugin } from './plugins/buddy-claude/buddy-claude.plugin';
import { BUDDY_DISCORD_PLUGIN_PREFIX } from './plugins/buddy-discord/buddy-discord.constants';
import { BuddyDiscordPlugin } from './plugins/buddy-discord/buddy-discord.plugin';
import { BUDDY_ELEVENLABS_PLUGIN_PREFIX } from './plugins/buddy-elevenlabs/buddy-elevenlabs.constants';
import { BuddyElevenlabsPlugin } from './plugins/buddy-elevenlabs/buddy-elevenlabs.plugin';
import { BUDDY_OLLAMA_PLUGIN_PREFIX } from './plugins/buddy-ollama/buddy-ollama.constants';
import { BuddyOllamaPlugin } from './plugins/buddy-ollama/buddy-ollama.plugin';
import { BUDDY_OPENAI_CODEX_PLUGIN_PREFIX } from './plugins/buddy-openai-codex/buddy-openai-codex.constants';
import { BuddyOpenaiCodexPlugin } from './plugins/buddy-openai-codex/buddy-openai-codex.plugin';
import { BUDDY_OPENAI_PLUGIN_PREFIX } from './plugins/buddy-openai/buddy-openai.constants';
import { BuddyOpenaiPlugin } from './plugins/buddy-openai/buddy-openai.plugin';
import { BUDDY_STT_WHISPER_LOCAL_PLUGIN_PREFIX } from './plugins/buddy-stt-whisper-local/buddy-stt-whisper-local.constants';
import { BuddySttWhisperLocalPlugin } from './plugins/buddy-stt-whisper-local/buddy-stt-whisper-local.plugin';
import { BUDDY_SYSTEM_TTS_PLUGIN_PREFIX } from './plugins/buddy-system-tts/buddy-system-tts.constants';
import { BuddySystemTtsPlugin } from './plugins/buddy-system-tts/buddy-system-tts.plugin';
import { BUDDY_TELEGRAM_PLUGIN_PREFIX } from './plugins/buddy-telegram/buddy-telegram.constants';
import { BuddyTelegramPlugin } from './plugins/buddy-telegram/buddy-telegram.plugin';
import { BUDDY_VOICEAI_PLUGIN_PREFIX } from './plugins/buddy-voiceai/buddy-voiceai.constants';
import { BuddyVoiceaiPlugin } from './plugins/buddy-voiceai/buddy-voiceai.plugin';
import { BUDDY_WHATSAPP_PLUGIN_PREFIX } from './plugins/buddy-whatsapp/buddy-whatsapp.constants';
import { BuddyWhatsappPlugin } from './plugins/buddy-whatsapp/buddy-whatsapp.plugin';
import { DataSourcesDeviceChannelPlugin } from './plugins/data-sources-device-channel/data-sources-device-channel.plugin';
import { DataSourcesWeatherPlugin } from './plugins/data-sources-weather/data-sources-weather.plugin';
import { DEVICES_DISPLAY_PLUGIN_PREFIX } from './plugins/devices-display/devices-display.constants';
import { DevicesDisplayPlugin } from './plugins/devices-display/devices-display.plugin';
import { DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX } from './plugins/devices-home-assistant/devices-home-assistant.constants';
import { DevicesHomeAssistantPlugin } from './plugins/devices-home-assistant/devices-home-assistant.plugin';
import { DEVICES_HOMEKIT_PLUGIN_PREFIX } from './plugins/devices-homekit/devices-homekit.constants';
import { DevicesHomeKitPlugin } from './plugins/devices-homekit/devices-homekit.plugin';
import { DEVICES_HOMEY_PLUGIN_PREFIX } from './plugins/devices-homey/devices-homey.constants';
import { DevicesHomeyPlugin } from './plugins/devices-homey/devices-homey.plugin';
import { DEVICES_MODBUS_PLUGIN_PREFIX } from './plugins/devices-modbus/devices-modbus.constants';
import { DevicesModbusPlugin } from './plugins/devices-modbus/devices-modbus.plugin';
import { DEVICES_RETERMINAL_PLUGIN_PREFIX } from './plugins/devices-reterminal/devices-reterminal.constants';
import { DevicesReTerminalPlugin } from './plugins/devices-reterminal/devices-reterminal.plugin';
import { DEVICES_SHELLY_NG_PLUGIN_PREFIX } from './plugins/devices-shelly-ng/devices-shelly-ng.constants';
import { DevicesShellyNgPlugin } from './plugins/devices-shelly-ng/devices-shelly-ng.plugin';
import { DEVICES_SHELLY_V1_PLUGIN_PREFIX } from './plugins/devices-shelly-v1/devices-shelly-v1.constants';
import { DevicesShellyV1Plugin } from './plugins/devices-shelly-v1/devices-shelly-v1.plugin';
import { DEVICES_THIRD_PARTY_PLUGIN_PREFIX } from './plugins/devices-third-party/devices-third-party.constants';
import { DevicesThirdPartyPlugin } from './plugins/devices-third-party/devices-third-party.plugin';
import { DEVICES_UNIFI_PROTECT_PLUGIN_PREFIX } from './plugins/devices-unifi-protect/devices-unifi-protect.constants';
import { DevicesUnifiProtectPlugin } from './plugins/devices-unifi-protect/devices-unifi-protect.plugin';
import { DEVICES_VIRTUAL_PLUGIN_PREFIX } from './plugins/devices-virtual/devices-virtual.constants';
import { DevicesVirtualPlugin } from './plugins/devices-virtual/devices-virtual.plugin';
import { DEVICES_WLED_PLUGIN_PREFIX } from './plugins/devices-wled/devices-wled.constants';
import { DevicesWledPlugin } from './plugins/devices-wled/devices-wled.plugin';
import { DEVICES_ZIGBEE2MQTT_PLUGIN_PREFIX } from './plugins/devices-zigbee2mqtt/devices-zigbee2mqtt.constants';
import { DevicesZigbee2mqttPlugin } from './plugins/devices-zigbee2mqtt/devices-zigbee2mqtt.plugin';
import { InfluxV1Plugin } from './plugins/influx-v1/influx-v1.plugin';
import { InfluxV2Plugin } from './plugins/influx-v2/influx-v2.plugin';
import { LoggerRotatingFilePlugin } from './plugins/logger-rotating-file/logger-rotating-file.plugin';
import { MemoryStoragePlugin } from './plugins/memory-storage/memory-storage.plugin';
import { NotificationsDiscordPlugin } from './plugins/notifications-discord/notifications-discord.plugin';
import { NotificationsSlackPlugin } from './plugins/notifications-slack/notifications-slack.plugin';
import { NotificationsTelegramPlugin } from './plugins/notifications-telegram/notifications-telegram.plugin';
import { NotificationsWebhookPlugin } from './plugins/notifications-webhook/notifications-webhook.plugin';
import { PAGES_CARDS_PLUGIN_PREFIX } from './plugins/pages-cards/pages-cards.constants';
import { PagesCardsPlugin } from './plugins/pages-cards/pages-cards.plugin';
import { PagesDeviceDetailPlugin } from './plugins/pages-device-detail/pages-device-detail.plugin';
import { PagesTilesPlugin } from './plugins/pages-tiles/pages-tiles.plugin';
import { REMOTE_ACCESS_CLOUDFLARE_TUNNEL_PLUGIN_PREFIX } from './plugins/remote-access-cloudflare-tunnel/remote-access-cloudflare-tunnel.constants';
import { RemoteAccessCloudflareTunnelPlugin } from './plugins/remote-access-cloudflare-tunnel/remote-access-cloudflare-tunnel.plugin';
import { REMOTE_ACCESS_TAILSCALE_PLUGIN_PREFIX } from './plugins/remote-access-tailscale/remote-access-tailscale.constants';
import { RemoteAccessTailscalePlugin } from './plugins/remote-access-tailscale/remote-access-tailscale.plugin';
import { ScenesLocalPlugin } from './plugins/scenes-local/scenes-local.plugin';
import { SIMULATOR_PLUGIN_PREFIX } from './plugins/simulator/simulator.constants';
import { SimulatorPlugin } from './plugins/simulator/simulator.plugin';
import { SPACES_HOME_CONTROL_PLUGIN_PREFIX } from './plugins/spaces-home-control/spaces-home-control.constants';
import { SpacesHomeControlPlugin } from './plugins/spaces-home-control/spaces-home-control.plugin';
import { SPACES_SIGNAGE_INFO_PANEL_PLUGIN_PREFIX } from './plugins/spaces-signage-info-panel/spaces-signage-info-panel.constants';
import { SpacesSignageInfoPanelPlugin } from './plugins/spaces-signage-info-panel/spaces-signage-info-panel.plugin';
import { SPACES_SYNTHETIC_ENTRY_PLUGIN_PREFIX } from './plugins/spaces-synthetic-entry/spaces-synthetic-entry.constants';
import { SpacesSyntheticEntryPlugin } from './plugins/spaces-synthetic-entry/spaces-synthetic-entry.plugin';
import { SPACES_SYNTHETIC_MASTER_PLUGIN_PREFIX } from './plugins/spaces-synthetic-master/spaces-synthetic-master.constants';
import { SpacesSyntheticMasterPlugin } from './plugins/spaces-synthetic-master/spaces-synthetic-master.plugin';
import { TilesDevicePreviewPlugin } from './plugins/tiles-device-preview/tiles-device-preview.plugin';
import { TilesScenePlugin } from './plugins/tiles-scene/tiles-scene.plugin';
import { TilesTimePlugin } from './plugins/tiles-time/tiles-time.plugin';
import { TilesWeatherPlugin } from './plugins/tiles-weather/tiles-weather.plugin';
import { WEATHER_OPEN_METEO_PLUGIN_PREFIX } from './plugins/weather-open-meteo/weather-open-meteo.constants';
import { WeatherOpenMeteoPlugin } from './plugins/weather-open-meteo/weather-open-meteo.plugin';
import { WEATHER_OPENWEATHERMAP_ONECALL_PLUGIN_PREFIX } from './plugins/weather-openweathermap-onecall/weather-openweathermap-onecall.constants';
import { WeatherOpenweathermapOnecallPlugin } from './plugins/weather-openweathermap-onecall/weather-openweathermap-onecall.plugin';
import { WEATHER_OPENWEATHERMAP_PLUGIN_PREFIX } from './plugins/weather-openweathermap/weather-openweathermap.constants';
import { WeatherOpenweathermapPlugin } from './plugins/weather-openweathermap/weather-openweathermap.plugin';

export interface AppRegisterOptions {
	discoveredBackend?: readonly DiscoveredBackendExtension[];
	moduleExtensions?: Array<{ routePrefix: string; extensionClass: Type<unknown> }>;
	pluginExtensions?: Array<{ routePrefix: string; extensionClass: Type<unknown> }>;
}

@Module({})
export class AppModule {
	static register({ moduleExtensions, pluginExtensions, discoveredBackend = [] }: AppRegisterOptions): DynamicModule {
		const seen = new Set<string>();

		const clean = (s: string) => s.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');

		const moduleRoutes = moduleExtensions
			.map((p) => ({ path: clean(p.routePrefix), module: p.extensionClass }))
			.filter((r) => !seen.has(`M:${r.path}`) && seen.add(`M:${r.path}`));

		const pluginRoutes = pluginExtensions
			.map((p) => ({ path: clean(p.routePrefix), module: p.extensionClass }))
			.filter((r) => !seen.has(`P:${r.path}`) && seen.add(`P:${r.path}`));

		return {
			module: AppModule,
			// Global guards are registered HERE (not in their owning
			// modules) so the execution order is controlled at a single point.
			// Within one module's `providers` array, NestJS executes
			// `APP_GUARD` providers in declared order — splitting them across
			// `AuthModule` and `AppModule` would make ordering depend on
			// module-load order, which is fragile.
			//
			// The default throttler runs FIRST so anonymous floods to protected endpoints
			// stay rate-limited (otherwise `AuthGuard` would 401 them and the
			// throttler would never count the request). The throttler does
			// its own lightweight JWT signature check (no DB lookup) to detect
			// display tokens; `AuthGuard` runs after for the full DB-backed
			// validation (revocation, expiry, owner exists). The MCP-specific
			// throttler runs between them and owns the dedicated endpoint budget.
			providers: [
				{ provide: APP_GUARD, useClass: DisplayAwareThrottlerGuard },
				{ provide: APP_GUARD, useClass: McpThrottleGuard },
				{ provide: APP_GUARD, useClass: AuthGuard },
			],
			imports: [
				DiscoveredBackendModule.register(discoveredBackend),
				ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]),
				NestConfigModule.forRoot({
					envFilePath: [
						// Monorepo root (../../../ from src/ or dist/)
						path.resolve(__dirname, '../../../.env.local'),
						path.resolve(__dirname, '../../../.env'),
						// Local backend .env (optional override)
						path.resolve(__dirname, '../.env.local'),
						path.resolve(__dirname, '../.env'),
					],
				}),
				CacheModule.register({
					isGlobal: true,
					ttl: 30 * 1000,
					max: 1000,
				}),
				// Configuration updates fan out to core modules and registered plugins (currently
				// more than EventEmitter2's default ten listeners). Keep a finite leak warning threshold.
				EventEmitterModule.forRoot({ maxListeners: 32 }),
				TypeOrmModule.forRootAsync({
					imports: [NestConfigModule], // Ensure ConfigModule is available
					inject: [NestConfigService],
					dataSourceFactory: createSqliteDataSource,
					useFactory: (configService: NestConfigService) => {
						const isTest = process.env.NODE_ENV === 'test';

						return {
							type: 'sqlite',
							database: isTest
								? ':memory:'
								: path.resolve(
										getEnvValue<string>(configService, 'FB_DB_PATH', path.resolve(__dirname, '../../../var/db')),
										'database.sqlite',
									),
							busyTimeout: SQLITE_BUSY_TIMEOUT_MS,
							entities: [__dirname + '/**/*.entity{.ts,.js}'],
							subscribers: [__dirname + '/**/*.subscriber{.ts,.js}'],
							migrations: [__dirname + '/migrations/*{.ts,.js}'],
							migrationsTransactionMode: 'each',
							synchronize: getEnvValue<boolean>(configService, 'FB_DB_SYNC', false),
							migrationsRun: getEnvValue<boolean>(configService, 'FB_DB_MIGRATIONS_RUN', false),
							logging: getEnvValue<boolean>(configService, 'FB_DB_LOGGING', false),
						};
					},
				}),
				ScheduleModule.forRoot(),
				RouterModule.register([
					{
						path: MODULES_PREFIX,
						children: [
							{
								path: AUTH_MODULE_PREFIX,
								module: AuthModule,
							},
							{
								path: DEVICES_MODULE_PREFIX,
								module: DevicesModule,
							},
							{
								path: DASHBOARD_MODULE_PREFIX,
								module: DashboardModule,
							},
							{
								path: CONFIG_MODULE_PREFIX,
								module: ConfigModule,
							},
							{
								path: DISPLAYS_MODULE_PREFIX,
								module: DisplaysModule,
							},
							{
								path: DISPLAYS_MODULE_PREFIX,
								module: DisplaySnapshotModule,
							},
							{
								path: EXTENSIONS_MODULE_PREFIX,
								module: ExtensionsModule,
							},
							{
								path: SPACES_MODULE_PREFIX,
								module: SpacesModule,
							},
							{
								path: SYSTEM_MODULE_PREFIX,
								module: SystemModule,
							},
							{
								path: USERS_MODULE_PREFIX,
								module: UsersModule,
							},
							{
								path: WEATHER_MODULE_PREFIX,
								module: WeatherModule,
							},
							{
								path: STATS_MODULE_PREFIX,
								module: StatsModule,
							},
							{
								path: ENERGY_MODULE_PREFIX,
								module: EnergyModule,
							},
							{
								path: SCENES_MODULE_PREFIX,
								module: ScenesModule,
							},
							{
								path: SECURITY_MODULE_PREFIX,
								module: SecurityModule,
							},
							{
								path: BUDDY_MODULE_PREFIX,
								module: BuddyModule,
							},
							{
								path: MCP_MODULE_PREFIX,
								module: McpModule,
							},
							{
								path: NOTIFICATIONS_MODULE_PREFIX,
								module: NotificationsModule,
							},
							{
								path: CAMERAS_MODULE_PREFIX,
								module: CamerasModule,
							},
							{
								path: AUTOMATIONS_MODULE_PREFIX,
								module: AutomationsModule,
							},
							{
								path: AUTH_MODULE_PREFIX,
								module: ApiModule,
							},
							{
								path: REMOTE_ACCESS_MODULE_PREFIX,
								module: RemoteAccessModule,
							},
							...moduleRoutes,
						],
					},
					{
						path: PLUGINS_PREFIX,
						children: [
							{
								path: PAGES_CARDS_PLUGIN_PREFIX,
								module: PagesCardsPlugin,
							},
							{
								path: SPACES_HOME_CONTROL_PLUGIN_PREFIX,
								module: SpacesHomeControlPlugin,
							},
							{
								path: SPACES_SYNTHETIC_MASTER_PLUGIN_PREFIX,
								module: SpacesSyntheticMasterPlugin,
							},
							{
								path: SPACES_SYNTHETIC_ENTRY_PLUGIN_PREFIX,
								module: SpacesSyntheticEntryPlugin,
							},
							{
								path: SPACES_SIGNAGE_INFO_PANEL_PLUGIN_PREFIX,
								module: SpacesSignageInfoPanelPlugin,
							},
							{
								path: DEVICES_DISPLAY_PLUGIN_PREFIX,
								module: DevicesDisplayPlugin,
							},
							{
								path: DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX,
								module: DevicesHomeAssistantPlugin,
							},
							{
								path: DEVICES_HOMEKIT_PLUGIN_PREFIX,
								module: DevicesHomeKitPlugin,
							},
							{
								path: DEVICES_HOMEY_PLUGIN_PREFIX,
								module: DevicesHomeyPlugin,
							},
							{
								path: DEVICES_THIRD_PARTY_PLUGIN_PREFIX,
								module: DevicesThirdPartyPlugin,
							},
							{
								path: DEVICES_SHELLY_NG_PLUGIN_PREFIX,
								module: DevicesShellyNgPlugin,
							},
							{
								path: DEVICES_RETERMINAL_PLUGIN_PREFIX,
								module: DevicesReTerminalPlugin,
							},
							{
								path: DEVICES_VIRTUAL_PLUGIN_PREFIX,
								module: DevicesVirtualPlugin,
							},
							{
								path: DEVICES_SHELLY_V1_PLUGIN_PREFIX,
								module: DevicesShellyV1Plugin,
							},
							{
								path: DEVICES_MODBUS_PLUGIN_PREFIX,
								module: DevicesModbusPlugin,
							},
							{
								path: DEVICES_WLED_PLUGIN_PREFIX,
								module: DevicesWledPlugin,
							},
							{
								path: DEVICES_ZIGBEE2MQTT_PLUGIN_PREFIX,
								module: DevicesZigbee2mqttPlugin,
							},
							{
								path: SIMULATOR_PLUGIN_PREFIX,
								module: SimulatorPlugin,
							},
							{
								path: WEATHER_OPEN_METEO_PLUGIN_PREFIX,
								module: WeatherOpenMeteoPlugin,
							},
							{
								path: WEATHER_OPENWEATHERMAP_PLUGIN_PREFIX,
								module: WeatherOpenweathermapPlugin,
							},
							{
								path: WEATHER_OPENWEATHERMAP_ONECALL_PLUGIN_PREFIX,
								module: WeatherOpenweathermapOnecallPlugin,
							},
							{
								path: BUDDY_OPENAI_PLUGIN_PREFIX,
								module: BuddyOpenaiPlugin,
							},
							{
								path: BUDDY_CLAUDE_PLUGIN_PREFIX,
								module: BuddyClaudePlugin,
							},
							{
								path: BUDDY_OLLAMA_PLUGIN_PREFIX,
								module: BuddyOllamaPlugin,
							},
							{
								path: BUDDY_OPENAI_CODEX_PLUGIN_PREFIX,
								module: BuddyOpenaiCodexPlugin,
							},
							{
								path: BUDDY_CLAUDE_SETUP_TOKEN_PLUGIN_PREFIX,
								module: BuddyClaudeSetupTokenPlugin,
							},
							{
								path: BUDDY_ELEVENLABS_PLUGIN_PREFIX,
								module: BuddyElevenlabsPlugin,
							},
							{
								path: BUDDY_VOICEAI_PLUGIN_PREFIX,
								module: BuddyVoiceaiPlugin,
							},
							{
								path: BUDDY_SYSTEM_TTS_PLUGIN_PREFIX,
								module: BuddySystemTtsPlugin,
							},
							{
								path: BUDDY_STT_WHISPER_LOCAL_PLUGIN_PREFIX,
								module: BuddySttWhisperLocalPlugin,
							},
							{
								path: BUDDY_TELEGRAM_PLUGIN_PREFIX,
								module: BuddyTelegramPlugin,
							},
							{
								path: BUDDY_WHATSAPP_PLUGIN_PREFIX,
								module: BuddyWhatsappPlugin,
							},
							{
								path: BUDDY_DISCORD_PLUGIN_PREFIX,
								module: BuddyDiscordPlugin,
							},
							{
								path: REMOTE_ACCESS_TAILSCALE_PLUGIN_PREFIX,
								module: RemoteAccessTailscalePlugin,
							},
							{
								path: REMOTE_ACCESS_CLOUDFLARE_TUNNEL_PLUGIN_PREFIX,
								module: RemoteAccessCloudflareTunnelPlugin,
							},
							{
								path: DEVICES_UNIFI_PROTECT_PLUGIN_PREFIX,
								module: DevicesUnifiProtectPlugin,
							},
							...pluginRoutes,
						],
					},
				]),
				ModuleRegistryModule,
				ExtensionRegistryModule,
				BackupContributionModule,
				FactoryResetModule,
				PrivilegedWorkerModule,
				AuthModule,
				ApiModule,
				ConfigModule,
				DashboardModule,
				DevicesModule,
				DisplaysModule,
				DisplaySnapshotModule,
				ExtensionsModule,
				PlatformModule,
				ScenesModule,
				SecurityModule,
				BuddyModule,
				McpModule,
				NotificationsModule,
				CamerasModule,
				AutomationsModule,
				SpacesModule,
				SeedModule,
				StatsModule,
				EnergyModule,
				SystemModule,
				UsersModule,
				WeatherModule,
				WebsocketModule,
				SwaggerModule,
				IntentsModule,
				MdnsModule,
				DevicesDisplayPlugin,
				DevicesReTerminalPlugin,
				DevicesThirdPartyPlugin,
				DevicesHomeAssistantPlugin,
				DevicesHomeKitPlugin,
				DevicesHomeyPlugin,
				DevicesShellyNgPlugin,
				DevicesShellyV1Plugin,
				DevicesModbusPlugin,
				DevicesWledPlugin,
				DevicesZigbee2mqttPlugin,
				DevicesVirtualPlugin,
				SimulatorPlugin,
				PagesCardsPlugin,
				SpacesHomeControlPlugin,
				SpacesSyntheticMasterPlugin,
				SpacesSyntheticEntryPlugin,
				SpacesSignageInfoPanelPlugin,
				PagesDeviceDetailPlugin,
				PagesTilesPlugin,
				TilesDevicePreviewPlugin,
				TilesScenePlugin,
				TilesTimePlugin,
				TilesWeatherPlugin,
				DataSourcesDeviceChannelPlugin,
				DataSourcesWeatherPlugin,
				LoggerRotatingFilePlugin,
				WeatherOpenMeteoPlugin,
				WeatherOpenweathermapPlugin,
				WeatherOpenweathermapOnecallPlugin,
				BuddyOpenaiPlugin,
				BuddyOpenaiCodexPlugin,
				BuddyClaudePlugin,
				BuddyClaudeSetupTokenPlugin,
				BuddyElevenlabsPlugin,
				BuddyOllamaPlugin,
				BuddyVoiceaiPlugin,
				BuddySystemTtsPlugin,
				BuddySttWhisperLocalPlugin,
				BuddyTelegramPlugin,
				BuddyWhatsappPlugin,
				BuddyDiscordPlugin,
				NotificationsWebhookPlugin,
				NotificationsDiscordPlugin,
				NotificationsSlackPlugin,
				NotificationsTelegramPlugin,
				ScenesLocalPlugin,
				InfluxV1Plugin,
				InfluxV2Plugin,
				MemoryStoragePlugin,
				RemoteAccessModule,
				RemoteAccessTailscalePlugin,
				RemoteAccessCloudflareTunnelPlugin,
				DevicesUnifiProtectPlugin,

				// Static file serving is registered directly on the Fastify instance
				// in main.ts via @fastify/static, bypassing @nestjs/serve-static
				// which hardcodes wildcard:false and breaks subdirectory serving.
				// SPA deep link fallback is handled by NotFoundExceptionFilter.

				// Finally import discovered extension modules so DI can wire them
				...(moduleExtensions || []).map((p) => p.extensionClass),
				...(pluginExtensions || []).map((p) => p.extensionClass),
			],
		};
	}
}
