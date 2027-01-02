import { Module, OnModuleInit } from '@nestjs/common';
import { PickType } from '@nestjs/swagger';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ConfigModule } from '../../modules/config/config.module';
import { UpdatePluginConfigDto } from '../../modules/config/dto/config.dto';
import { PluginConfigModel } from '../../modules/config/models/config.model';
import { PluginsTypeMapperService } from '../../modules/config/services/plugins-type-mapper.service';
import { DevicesNotAllowedException } from '../../modules/devices/devices.exceptions';
import { DevicesModule } from '../../modules/devices/devices.module';
import { CreateChannelPropertyDto } from '../../modules/devices/dto/create-channel-property.dto';
import { CreateChannelDto } from '../../modules/devices/dto/create-channel.dto';
import { CreateDeviceDto } from '../../modules/devices/dto/create-device.dto';
import { UpdateChannelPropertyDto } from '../../modules/devices/dto/update-channel-property.dto';
import { UpdateChannelDto } from '../../modules/devices/dto/update-channel.dto';
import { UpdateDeviceDto } from '../../modules/devices/dto/update-device.dto';
import { ChannelsTypeMapperService } from '../../modules/devices/services/channels-type-mapper.service';
import { ChannelsPropertiesTypeMapperService } from '../../modules/devices/services/channels.properties-type-mapper.service';
import { DevicesTypeMapperService } from '../../modules/devices/services/devices-type-mapper.service';
import { DisplaysModule } from '../../modules/displays/displays.module';
import { DisplaysService } from '../../modules/displays/services/displays.service';
import { ExtensionsModule } from '../../modules/extensions/extensions.module';
import { ExtensionsService } from '../../modules/extensions/services/extensions.service';
import { ManagedServiceManagerService } from '../../modules/extensions/services/managed-service-manager.service';
import { ApiTag } from '../../modules/swagger/decorators/api-tag.decorator';
import { WebsocketModule } from '../../modules/websocket/websocket.module';

import { DisplayHardwareController } from './controllers/display-hardware.controller';
import {
	DEVICES_DISPLAY_PLUGIN_API_TAG_NAME,
	DEVICES_DISPLAY_PLUGIN_NAME,
	DEVICES_DISPLAY_TYPE,
} from './devices-display.constants';
import {
	DisplayChannelEntity,
	DisplayChannelPropertyEntity,
	DisplayDeviceEntity,
} from './entities/devices-display.entity';
import { DisplayCapabilitiesService } from './services/display-capabilities.service';
import { DisplayCommandTransport } from './services/display-command-transport.service';
import { DisplayCommandPlatform } from './services/display-command.platform';
import { DisplayDeviceLifecycleService } from './services/display-device-lifecycle.service';
import { DisplayHardwareService } from './services/display-hardware.service';
import { DisplayTelemetryFreshnessService } from './services/display-telemetry-freshness.service';
import { DisplayTelemetryService } from './services/display-telemetry.service';

class DisplayDeviceConfig extends PluginConfigModel {
	type = DEVICES_DISPLAY_PLUGIN_NAME;
	enabled = true;
}

// The connection service reports values. The registration owns all structural fields.
class DisplayPropertyReport extends PickType(UpdateChannelPropertyDto, ['type', 'value']) {}

function refuseStructuralUpdate(): never {
	throw new DevicesNotAllowedException('Change the registered display through Displays.');
}

@ApiTag({
	tagName: DEVICES_DISPLAY_PLUGIN_NAME,
	displayName: DEVICES_DISPLAY_PLUGIN_API_TAG_NAME,
	description: 'Registered display hardware, permissions and command outcomes.',
})
@Module({
	imports: [
		TypeOrmModule.forFeature([DisplayDeviceEntity, DisplayChannelEntity, DisplayChannelPropertyEntity]),
		ConfigModule,
		DevicesModule,
		DisplaysModule,
		ExtensionsModule,
		WebsocketModule,
	],
	controllers: [DisplayHardwareController],
	providers: [
		DisplayDeviceLifecycleService,
		DisplayCapabilitiesService,
		DisplayHardwareService,
		DisplayTelemetryFreshnessService,
		DisplayTelemetryService,
		DisplayCommandTransport,
		DisplayCommandPlatform,
	],
	exports: [DisplayDeviceLifecycleService, DisplayCapabilitiesService],
})
export class DevicesDisplayPlugin implements OnModuleInit {
	constructor(
		private readonly config: PluginsTypeMapperService,
		private readonly devices: DevicesTypeMapperService,
		private readonly channels: ChannelsTypeMapperService,
		private readonly properties: ChannelsPropertiesTypeMapperService,
		private readonly extensions: ExtensionsService,
		private readonly services: ManagedServiceManagerService,
		private readonly displays: DisplaysService,
		private readonly lifecycle: DisplayDeviceLifecycleService,
	) {}

	onModuleInit(): void {
		this.config.registerMapping({
			type: DEVICES_DISPLAY_PLUGIN_NAME,
			class: DisplayDeviceConfig,
			configDto: UpdatePluginConfigDto,
		});
		this.devices.registerMapping({
			type: DEVICES_DISPLAY_TYPE,
			class: DisplayDeviceEntity,
			createDto: CreateDeviceDto,
			updateDto: UpdateDeviceDto,
			requiresCreationContext: true,
			creationRoute: 'display registration',
			beforeUpdate: refuseStructuralUpdate,
		});
		this.channels.registerMapping({
			type: DEVICES_DISPLAY_TYPE,
			class: DisplayChannelEntity,
			createDto: CreateChannelDto,
			updateDto: UpdateChannelDto,
			beforeUpdate: refuseStructuralUpdate,
		});
		this.properties.registerMapping({
			type: DEVICES_DISPLAY_TYPE,
			class: DisplayChannelPropertyEntity,
			createDto: CreateChannelPropertyDto,
			updateDto: DisplayPropertyReport,
		});
		this.extensions.registerPluginMetadata({
			type: DEVICES_DISPLAY_PLUGIN_NAME,
			name: 'Registered displays',
			description: 'Show registered displays and their connection state in Devices. Manage them through Displays.',
			author: 'FastyBird',
		});
		this.displays.registerDeviceLifecycle(this.lifecycle);
		this.services.register(this.lifecycle);
	}
}
