import { Global, Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AutomationsModule } from '../../modules/automations/automations.module';
import { AutomationNodeTypeRegistryService } from '../../modules/automations/services/node-type-registry.service';
import { PluginsTypeMapperService } from '../../modules/config/services/plugins-type-mapper.service';
import { DevicesModule } from '../../modules/devices/devices.module';
import { ChannelEntity, DeviceEntity } from '../../modules/devices/entities/devices.entity';
import { DisplaysModule } from '../../modules/displays/displays.module';
import { DisplaySpaceScopeRegistryService } from '../../modules/displays/services/display-space-scope-registry.service';
import { SpaceHomePageResolverRegistryService } from '../../modules/displays/services/space-home-page-resolver-registry.service';
import { ExtensionsModule } from '../../modules/extensions/extensions.module';
import { ExtensionsService } from '../../modules/extensions/services/extensions.service';
import { ManagedServiceManagerService } from '../../modules/extensions/services/managed-service-manager.service';
import { IntentsModule } from '../../modules/intents/intents.module';
import { SeedModule } from '../../modules/seed/seeding.module';
import { SeedRegistryService } from '../../modules/seed/services/seed-registry.service';
import { CreateSpaceDto } from '../../modules/spaces/dto/create-space.dto';
import { UpdateSpaceDto } from '../../modules/spaces/dto/update-space.dto';
import { SpaceEntity } from '../../modules/spaces/entities/space.entity';
import { SpaceRolesTypeMapperService } from '../../modules/spaces/services/space-roles-type-mapper.service';
import { SpacesTypeMapperService } from '../../modules/spaces/services/spaces-type-mapper.service';
import { SpaceRoleType, SpaceType } from '../../modules/spaces/spaces.constants';
import { SpacesModule } from '../../modules/spaces/spaces.module';
import { ApiTag } from '../../modules/swagger/decorators/api-tag.decorator';
import { ExtendedDiscriminatorService } from '../../modules/swagger/services/extended-discriminator.service';
import { SwaggerModelsRegistryService } from '../../modules/swagger/services/swagger-models-registry.service';
import { SwaggerModule } from '../../modules/swagger/swagger.module';
import { ToolProviderRegistryService } from '../../modules/tools/services/tool-provider-registry.service';
import { ToolsModule } from '../../modules/tools/tools.module';
import { WebsocketModule } from '../../modules/websocket/websocket.module';

import { SpaceAutomationEventsService } from './automations/space-automation-events.service';
import { SpaceAutomationNodeTypesService } from './automations/space-automation-node-types.service';
import { CreateHomeControlSpaceDto } from './dto/create-home-control-space.dto';
import { SpacesHomeControlUpdatePluginConfigDto } from './dto/update-config.dto';
import { UpdateHomeControlSpaceDto } from './dto/update-home-control-space.dto';
import { RoomSpaceEntity } from './entities/room-space.entity';
import { SpaceActiveMediaActivityEntity } from './entities/space-active-media-activity.entity';
import { SpaceActivityConfigEntity } from './entities/space-activity-config.entity';
import { SpaceActivityStateEntity } from './entities/space-activity-state.entity';
import { SpaceClimateRoleEntity } from './entities/space-climate-role.entity';
import { SpaceCoversRoleEntity } from './entities/space-covers-role.entity';
import { SpaceLightingRoleEntity } from './entities/space-lighting-role.entity';
import { SpaceMediaActivityBindingEntity } from './entities/space-media-activity-binding.entity';
import { SpaceModeScheduleEntity } from './entities/space-mode-schedule.entity';
import { SpaceOccupancyEntity } from './entities/space-occupancy.entity';
import { SpaceSensorRoleEntity } from './entities/space-sensor-role.entity';
import { ZoneSpaceEntity } from './entities/zone-space.entity';
import { SpaceActivityListener } from './listeners/space-activity.listener';
import { SpaceClimateStateListener } from './listeners/space-climate-state.listener';
import { SpaceLightingStateListener } from './listeners/space-lighting-state.listener';
import { SpaceSensorStateListener } from './listeners/space-sensor-state.listener';
import { WebsocketExchangeListener } from './listeners/websocket-exchange.listener';
import { SpacesHomeControlConfigModel } from './models/config.model';
import { ClimateContributionPlannerService } from './services/climate-contribution-planner.service';
import { ClimateIntentService } from './services/climate-intent.service';
import { CoverGroupIntentPort } from './services/cover-group-intent.port';
import { CoversIntentService } from './services/covers-intent.service';
import { DerivedMediaEndpointService } from './services/derived-media-endpoint.service';
import { HomeControlDisplayScopeService } from './services/home-control-display-scope.service';
import { HomeControlHomePageResolver } from './services/home-control-home-page.resolver';
import { HomeControlSpacesService } from './services/home-control-spaces.service';
import { LightingContributionPlannerService } from './services/lighting-contribution-planner.service';
import { LightingIntentService } from './services/lighting-intent.service';
import { MediaCapabilityService } from './services/media-capability.service';
import { SpaceActivityConfigService } from './services/space-activity-config.service';
import { SpaceActivityDomainsService } from './services/space-activity-domains.service';
import { SPACE_CLIMATE_AUTOMATION_PORT } from './services/space-climate-automation.port';
import { SpaceClimateAutomationService } from './services/space-climate-automation.service';
import { SpaceClimateRoleService } from './services/space-climate-role.service';
import { SpaceClimateStateService } from './services/space-climate-state.service';
import { SpaceContextSnapshotService } from './services/space-context-snapshot.service';
import { SpaceCoversRoleService } from './services/space-covers-role.service';
import { SpaceCoversStateService } from './services/space-covers-state.service';
import { SpaceIntentBaseService } from './services/space-intent-base.service';
import { SpaceIntentService } from './services/space-intent.service';
import { SpaceLightingRoleService } from './services/space-lighting-role.service';
import { SpaceLightingStateService } from './services/space-lighting-state.service';
import { SpaceLightingToolService } from './services/space-lighting-tool.service';
import { SpaceMediaActivityBindingService } from './services/space-media-activity-binding.service';
import { SpaceMediaActivityService } from './services/space-media-activity.service';
import { SpaceModeScheduleConfigService } from './services/space-mode-schedule-config.service';
import { SpaceModeSchedulerService } from './services/space-mode-scheduler.service';
import { SpaceModeService } from './services/space-mode.service';
import { SpaceOccupancyConfigService } from './services/space-occupancy-config.service';
import { SpaceOccupancyInputsService } from './services/space-occupancy-inputs.service';
import { SpaceOccupancyService } from './services/space-occupancy.service';
import { SpaceSensorRoleService } from './services/space-sensor-role.service';
import { SpaceSensorStateService } from './services/space-sensor-state.service';
import { SpaceStateReadService } from './services/space-state-read.service';
import { SpaceSuggestionHeartbeatService } from './services/space-suggestion-heartbeat.service';
import { SpaceSuggestionService } from './services/space-suggestion.service';
import { SpaceUndoHistoryService } from './services/space-undo-history.service';
import { SpacesSeederService } from './services/spaces-seeder.service';
import {
	SPACES_HOME_CONTROL_PLUGIN_API_TAG_DESCRIPTION,
	SPACES_HOME_CONTROL_PLUGIN_API_TAG_NAME,
	SPACES_HOME_CONTROL_PLUGIN_NAME,
} from './spaces-home-control.constants';
import { SPACES_HOME_CONTROL_PLUGIN_SWAGGER_EXTRA_MODELS } from './spaces-home-control.openapi';
import { IntentSpecLoaderService } from './spec';

/**
 * Spaces Home Control plugin.
 *
 * Owns Room and Zone space types along with their lighting, climate,
 * covers, sensor, and media role domains, intent catalog, suggestions,
 * and undo history. Domain endpoints live in the plugin's
 * `SpacesDomainController` but it is registered on `SpacesModule` (core)
 * so its routes keep their historical `/api/v1/modules/spaces/spaces/...`
 * URLs — critical for admin and panel clients that target those paths.
 * Generic space CRUD stays in `modules/spaces/SpacesController`.
 */
@ApiTag({
	tagName: SPACES_HOME_CONTROL_PLUGIN_NAME,
	displayName: SPACES_HOME_CONTROL_PLUGIN_API_TAG_NAME,
	description: SPACES_HOME_CONTROL_PLUGIN_API_TAG_DESCRIPTION,
})
// `@Global()` keeps the exported services reachable from any module
// without each one importing this plugin (and sidesteps a circular
// SpacesModule → plugin → DisplaysModule → SpacesModule chain). It also
// lets `SpacesModule` register `SpacesDomainController` (physically
// defined in this plugin) without a reciprocal module import — the
// controller injects every domain service directly from the @Global
// provider pool.
@Global()
@Module({
	imports: [
		NestConfigModule,
		// Repositories for the plugin's own entities + the Devices entities
		// the listeners / role services inject. Repeating the registrations
		// from SpacesModule is fine — TypeORM scopes per-module and both
		// owners get their own repository instance.
		TypeOrmModule.forFeature([
			SpaceEntity,
			RoomSpaceEntity,
			ZoneSpaceEntity,
			SpaceLightingRoleEntity,
			SpaceClimateRoleEntity,
			SpaceCoversRoleEntity,
			SpaceSensorRoleEntity,
			SpaceMediaActivityBindingEntity,
			SpaceActiveMediaActivityEntity,
			SpaceActivityConfigEntity,
			SpaceActivityStateEntity,
			SpaceModeScheduleEntity,
			SpaceOccupancyEntity,
			DeviceEntity,
			ChannelEntity,
		]),
		SwaggerModule,
		AutomationsModule,
		DevicesModule,
		DisplaysModule,
		ExtensionsModule,
		IntentsModule,
		SpacesModule,
		SeedModule,
		ToolsModule,
		WebsocketModule,
	],
	providers: [
		SpaceClimateAutomationService,
		{ provide: SPACE_CLIMATE_AUTOMATION_PORT, useExisting: SpaceClimateAutomationService },
		SpaceActivityConfigService,
		SpaceActivityDomainsService,
		SpaceModeService,
		SpaceModeScheduleConfigService,
		SpaceModeSchedulerService,
		SpaceOccupancyConfigService,
		SpaceOccupancyInputsService,
		SpaceOccupancyService,
		CoverGroupIntentPort,
		LightingContributionPlannerService,
		ClimateContributionPlannerService,
		// Resolvers + loader
		HomeControlDisplayScopeService,
		HomeControlHomePageResolver,
		HomeControlSpacesService,
		IntentSpecLoaderService,
		// Listeners
		SpaceActivityListener,
		SpaceClimateStateListener,
		SpaceLightingStateListener,
		SpaceSensorStateListener,
		WebsocketExchangeListener,
		// Intent services
		ClimateIntentService,
		CoversIntentService,
		LightingIntentService,
		SpaceIntentBaseService,
		SpaceIntentService,
		// Role services
		SpaceClimateRoleService,
		SpaceCoversRoleService,
		SpaceLightingRoleService,
		SpaceSensorRoleService,
		SpaceStateReadService,
		// State services
		SpaceClimateStateService,
		SpaceCoversStateService,
		SpaceLightingStateService,
		SpaceSensorStateService,
		// Media services
		DerivedMediaEndpointService,
		MediaCapabilityService,
		SpaceMediaActivityBindingService,
		SpaceMediaActivityService,
		// Support services
		SpaceContextSnapshotService,
		SpaceLightingToolService,
		SpaceSuggestionHeartbeatService,
		SpaceSuggestionService,
		SpaceUndoHistoryService,
		SpacesSeederService,
		// Automation cards
		SpaceAutomationEventsService,
		SpaceAutomationNodeTypesService,
	],
	controllers: [],
	exports: [
		SpaceOccupancyConfigService,
		SpaceOccupancyInputsService,
		SpaceOccupancyService,
		SpaceActivityConfigService,
		SpaceModeService,
		SpaceModeScheduleConfigService,
		SpaceModeSchedulerService,
		HomeControlSpacesService,
		IntentSpecLoaderService,
		ClimateIntentService,
		CoversIntentService,
		LightingIntentService,
		SpaceIntentBaseService,
		SpaceIntentService,
		SpaceClimateRoleService,
		SpaceCoversRoleService,
		SpaceLightingRoleService,
		SpaceSensorRoleService,
		SpaceClimateStateService,
		SpaceCoversStateService,
		SpaceLightingStateService,
		SpaceSensorStateService,
		DerivedMediaEndpointService,
		MediaCapabilityService,
		SpaceMediaActivityBindingService,
		SpaceMediaActivityService,
		SpaceContextSnapshotService,
		SpaceLightingToolService,
		SpaceSuggestionHeartbeatService,
		SpaceSuggestionService,
		SpaceUndoHistoryService,
	],
})
export class SpacesHomeControlPlugin implements OnModuleInit {
	constructor(
		private readonly configMapper: PluginsTypeMapperService,
		private readonly swaggerRegistry: SwaggerModelsRegistryService,
		private readonly discriminatorRegistry: ExtendedDiscriminatorService,
		private readonly extensionsService: ExtensionsService,
		private readonly managedServiceManager: ManagedServiceManagerService,
		private readonly spaceHomePageResolverRegistry: SpaceHomePageResolverRegistryService,
		private readonly homeControlHomePageResolver: HomeControlHomePageResolver,
		private readonly spacesTypeMapper: SpacesTypeMapperService,
		private readonly spaceRolesTypeMapper: SpaceRolesTypeMapperService,
		private readonly seedRegistry: SeedRegistryService,
		private readonly moduleSeeder: SpacesSeederService,
		private readonly toolProviderRegistry: ToolProviderRegistryService,
		private readonly spaceLightingTool: SpaceLightingToolService,
		private readonly spaceSuggestionHeartbeat: SpaceSuggestionHeartbeatService,
		private readonly spaceModeScheduler: SpaceModeSchedulerService,
		private readonly spaceOccupancy: SpaceOccupancyService,
		private readonly automationNodeTypeRegistry: AutomationNodeTypeRegistryService,
		private readonly spaceAutomationNodeTypes: SpaceAutomationNodeTypesService,
		private readonly displayScopes: DisplaySpaceScopeRegistryService,
		private readonly homeControlScope: HomeControlDisplayScopeService,
	) {}

	onModuleInit() {
		// Register with PluginsTypeMapperService so the Extensions module lists
		// this plugin alongside the other module- and plugin-level extensions
		// (enable/disable toggle, metadata view). Without this call the
		// plugin is invisible to `/extensions/plugins`.
		this.configMapper.registerMapping<SpacesHomeControlConfigModel, SpacesHomeControlUpdatePluginConfigDto>({
			type: SPACES_HOME_CONTROL_PLUGIN_NAME,
			class: SpacesHomeControlConfigModel,
			configDto: SpacesHomeControlUpdatePluginConfigDto,
		});

		for (const model of SPACES_HOME_CONTROL_PLUGIN_SWAGGER_EXTRA_MODELS) {
			this.swaggerRegistry.register(model);
		}

		this.spaceHomePageResolverRegistry.register(SpaceType.ROOM, this.homeControlHomePageResolver);
		this.spaceHomePageResolverRegistry.register(SpaceType.ZONE, this.homeControlHomePageResolver);
		this.displayScopes.register(SpaceType.ROOM, SPACES_HOME_CONTROL_PLUGIN_NAME, this.homeControlScope);
		this.displayScopes.register(SpaceType.ZONE, SPACES_HOME_CONTROL_PLUGIN_NAME, this.homeControlScope);

		// Room/Zone space type mappings — entity files moved into this plugin
		// in Phase 3a step 4. DTOs use CreateHomeControlSpaceDto /
		// UpdateHomeControlSpaceDto which add category / suggestions_enabled /
		// status_widgets on top of the generic base — those fields are
		// home-control-specific and don't belong on master/entry/signage
		// types.
		// `subtypeColumns` maps each shared-STI-table column this plugin owns
		// to the value core should write when transitioning AWAY from
		// room/zone to a subtype that doesn't whitelist it. NOT NULL columns
		// (like `suggestionsEnabled`) must wipe to their declared default,
		// not `null`, or the UPDATE violates the constraint and the client
		// gets a 500. Nullable columns can use `null`.
		//
		// Defaults mirror `@Column({ default: ... })` on RoomSpaceEntity /
		// ZoneSpaceEntity — keep in lockstep.
		const HOME_CONTROL_SUBTYPE_COLUMNS = {
			category: null,
			suggestionsEnabled: true,
			statusWidgets: null,
		} as const;

		this.spacesTypeMapper.registerMapping<RoomSpaceEntity, CreateHomeControlSpaceDto, UpdateHomeControlSpaceDto>({
			type: SpaceType.ROOM,
			class: RoomSpaceEntity,
			createDto: CreateHomeControlSpaceDto,
			updateDto: UpdateHomeControlSpaceDto,
			subtypeColumns: HOME_CONTROL_SUBTYPE_COLUMNS,
		});
		this.spacesTypeMapper.registerMapping<ZoneSpaceEntity, CreateHomeControlSpaceDto, UpdateHomeControlSpaceDto>({
			type: SpaceType.ZONE,
			class: ZoneSpaceEntity,
			createDto: CreateHomeControlSpaceDto,
			updateDto: UpdateHomeControlSpaceDto,
			subtypeColumns: HOME_CONTROL_SUBTYPE_COLUMNS,
		});

		// Register discriminator mappings so OpenAPI emits proper `oneOf` schemas
		// for every surface that speaks polymorphic spaces. Mirrors the pattern in
		// spaces-synthetic-master / spaces-synthetic-entry / spaces-signage-info-panel.
		// Without these, `/spaces` request/response schemas stay flat on the base
		// DTO and generated clients can't see `category` / `suggestions_enabled` /
		// `status_widgets` on Room/Zone without unsafe casts.
		//
		// Room and Zone share the same Create/Update DTO (`CreateHomeControlSpaceDto`
		// / `UpdateHomeControlSpaceDto`) — register each discriminator value against
		// that shared class. Entity side gets per-type mappings because Room and
		// Zone have distinct `@ChildEntity` classes and Swagger names.
		this.discriminatorRegistry.register({
			parentClass: SpaceEntity,
			discriminatorProperty: 'type',
			discriminatorValue: SpaceType.ROOM,
			modelClass: RoomSpaceEntity,
		});
		this.discriminatorRegistry.register({
			parentClass: SpaceEntity,
			discriminatorProperty: 'type',
			discriminatorValue: SpaceType.ZONE,
			modelClass: ZoneSpaceEntity,
		});
		this.discriminatorRegistry.register({
			parentClass: CreateSpaceDto,
			discriminatorProperty: 'type',
			discriminatorValue: SpaceType.ROOM,
			modelClass: CreateHomeControlSpaceDto,
		});
		this.discriminatorRegistry.register({
			parentClass: CreateSpaceDto,
			discriminatorProperty: 'type',
			discriminatorValue: SpaceType.ZONE,
			modelClass: CreateHomeControlSpaceDto,
		});
		this.discriminatorRegistry.register({
			parentClass: UpdateSpaceDto,
			discriminatorProperty: 'type',
			discriminatorValue: SpaceType.ROOM,
			modelClass: UpdateHomeControlSpaceDto,
		});
		this.discriminatorRegistry.register({
			parentClass: UpdateSpaceDto,
			discriminatorProperty: 'type',
			discriminatorValue: SpaceType.ZONE,
			modelClass: UpdateHomeControlSpaceDto,
		});

		// Role subtype mappings — entities live in this plugin.
		this.spaceRolesTypeMapper.registerMapping<SpaceActivityConfigEntity>({
			type: SpaceRoleType.ACTIVITY_CONFIG,
			class: SpaceActivityConfigEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceActivityStateEntity>({
			type: SpaceRoleType.ACTIVITY_STATE,
			class: SpaceActivityStateEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceLightingRoleEntity>({
			type: SpaceRoleType.LIGHTING,
			class: SpaceLightingRoleEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceClimateRoleEntity>({
			type: SpaceRoleType.CLIMATE,
			class: SpaceClimateRoleEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceCoversRoleEntity>({
			type: SpaceRoleType.COVERS,
			class: SpaceCoversRoleEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceSensorRoleEntity>({
			type: SpaceRoleType.SENSOR,
			class: SpaceSensorRoleEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceMediaActivityBindingEntity>({
			type: SpaceRoleType.MEDIA_BINDING,
			class: SpaceMediaActivityBindingEntity,
		});
		this.spaceRolesTypeMapper.registerMapping<SpaceActiveMediaActivityEntity>({
			type: SpaceRoleType.ACTIVE_MEDIA,
			class: SpaceActiveMediaActivityEntity,
		});

		// Register the space lighting tool provider (moved here from
		// SpacesModule.onModuleInit; the tool is plugin-owned).
		this.toolProviderRegistry.register(this.spaceLightingTool);

		// Register the space automation cards: occupancy and activity mode triggers and conditions, and the
		// actions that set the activity mode and the lighting (ADR 0003, decision 13). They name the plugin as
		// their owner, so they are offered and run only while it is enabled.
		for (const nodeType of this.spaceAutomationNodeTypes.create()) {
			this.automationNodeTypeRegistry.register(nodeType);
		}

		// Seed the spaces module — Room/Zone structure + seeded lighting /
		// climate roles. The seeder itself owns the role-service injections
		// so it belongs to the plugin. Priority 125 stays after the core
		// spaces reset handler at priority 280 runs during factory reset,
		// while still letting the seeder run in its natural 120–130 range.
		this.seedRegistry.register(
			SPACES_HOME_CONTROL_PLUGIN_NAME,
			async (): Promise<void> => {
				await this.moduleSeeder.seed();
			},
			125,
		);

		this.extensionsService.registerPluginMetadata({
			type: SPACES_HOME_CONTROL_PLUGIN_NAME,
			name: 'Spaces Home Control',
			description:
				'Provides the built-in Room and Zone space types along with lighting, climate, covers, sensor, and media role domains, intent catalog, suggestions, and undo history.',
			author: 'FastyBird',
			readme: `# Home Control Spaces

> Plugin · by FastyBird · platform: spaces

Contributes the **Room** and **Zone** space types — the home-control surface that turns the Smart Panel into an interactive room / zone controller. Owns the lighting, climate, covers, sensor and media role domains, the intent catalog, the suggestions engine and the undo history. This is the plugin that makes "the living room lights" a thing instead of "channel \`onoff\` of device \`abc\`".

## What you get

- A real room-centric model: every room becomes a switchable, dimmable, climate-controllable space without per-device wiring
- A semantic layer: lights, blinds, thermostats and sensors are bound by their *role* in the room, so swapping a bulb doesn't break a scene
- Intents that compose: "turn off the lights" / "set living room to 22°C" / "close all blinds" map to validated, reversible operations
- Suggestions and undo: the panel can propose smart actions and let you walk them back if they overshoot

## Features

- **Room & Zone space types** — physical rooms and logical zone groupings; zones can contain rooms and inherit device membership
- **Lighting domain** — main / accent / decorative light targets; roles for on / off, brightness, colour temperature, RGB; lighting modes (reading, movie, dim, off, …)
- **Climate domain** — HVAC and setpoint roles with climate intents (set mode, set temperature, set humidity); merges multiple climate devices in the same room into a single coherent surface
- **Covers domain** — blinds, shades and curtains with open / close / set-position intents; honours per-cover position limits
- **Sensor domain** — sensor roles and aggregated readings (temperature, humidity, CO₂, motion, contact); the room exposes a single best value when several sensors are present
- **Media domain** — media activity bindings and orchestrated playback (play / pause / volume / source) across the room's media-capable devices
- **Intent catalog** — YAML-driven intent definitions used by the Buddy assistant and any other text / voice client
- **Suggestions** — pattern-based automation hints scoped to the room; the user can accept or dismiss
- **Undo history** — every space-scoped intent is recorded with an inverse so a user can revert recent actions in one tap`,
			links: {
				documentation: 'https://smart-panel.fastybird.com/docs',
				repository: 'https://github.com/FastyBird/smart-panel',
			},
		});

		this.managedServiceManager.register(this.spaceSuggestionHeartbeat);
		this.managedServiceManager.register(this.spaceModeScheduler);
		this.managedServiceManager.register(this.spaceOccupancy);
	}
}
