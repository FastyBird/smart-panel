import { ChannelCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { HomeAssistantDomain } from '../devices-home-assistant.constants';
import { DevicesHomeAssistantException } from '../devices-home-assistant.exceptions';
import { HomeAssistantStateDto } from '../dto/home-assistant-state.dto';
import { HomeAssistantChannelPropertyEntity } from '../entities/devices-home-assistant.entity';

/** One Home Assistant service call. `properties` are the commanded properties whose values it really carries. */
export interface EntityServiceCall {
	state: string;
	service: string;
	attributes?: Map<string, string | number | number[] | boolean | null>;
	properties: HomeAssistantChannelPropertyEntity[];
}

export type ReadCurrentHaValue = (property: HomeAssistantChannelPropertyEntity) => string | number | boolean | null;

export interface IEntityMapper {
	get domain(): HomeAssistantDomain;

	mapFromHA(
		properties: HomeAssistantChannelPropertyEntity[],
		state: HomeAssistantStateDto,
	): Promise<Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean | null>>;

	/**
	 * The calls, in order, that apply `values`. A property no call lists cannot be sent and counts as failed.
	 * `readCurrent` gives the value a property has now, translated to Home Assistant like the commanded ones.
	 */
	mapToHA(
		properties: HomeAssistantChannelPropertyEntity[],
		values: Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean>,
		readCurrent: ReadCurrentHaValue,
	): Promise<EntityServiceCall[]>;
}

export abstract class EntityMapper implements IEntityMapper {
	constructor(private readonly channelsService: ChannelsService) {}

	abstract get domain(): HomeAssistantDomain;

	mapFromHA(
		_properties: HomeAssistantChannelPropertyEntity[],
		_state: HomeAssistantStateDto,
	): Promise<Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean | null>> {
		throw new DevicesHomeAssistantException('Method not implemented.');
	}

	mapToHA(
		_properties: HomeAssistantChannelPropertyEntity[],
		_values: Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean>,
		_readCurrent: ReadCurrentHaValue,
	): Promise<EntityServiceCall[]> {
		return Promise.resolve<EntityServiceCall[]>([]);
	}

	/** A commanded ON value arrives here already translated to Home Assistant's `on` / `off`. */
	protected isOn(value: unknown): boolean {
		return value === true || value === 'on';
	}

	protected async getValidProperty(
		properties: HomeAssistantChannelPropertyEntity[],
		expectedPropertyCategory: PropertyCategory,
		haAttribute: string,
		expectedChannelCategories: ChannelCategory[],
	): Promise<HomeAssistantChannelPropertyEntity | undefined> {
		// A heater and a cooler of one entity carry the same category and attribute; only the channel tells them apart.
		for (const property of properties) {
			if (property.category !== expectedPropertyCategory || property.haAttribute !== haAttribute) continue;

			const channel =
				typeof property.channel === 'string' ? await this.channelsService.findOne(property.channel) : property.channel;

			if (channel && expectedChannelCategories.includes(channel.category)) {
				return property;
			}
		}

		return undefined;
	}
}
