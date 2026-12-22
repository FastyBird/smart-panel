import { Injectable } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { ChannelCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import {
	ClimateEntityAttribute,
	DEVICES_HOME_ASSISTANT_PLUGIN_NAME,
	ENTITY_MAIN_STATE_ATTRIBUTE,
	HomeAssistantDomain,
} from '../devices-home-assistant.constants';
import { HomeAssistantStateDto } from '../dto/home-assistant-state.dto';
import { HomeAssistantChannelPropertyEntity } from '../entities/devices-home-assistant.entity';

import { EntityMapper, EntityServiceCall, ReadCurrentHaValue } from './entity.mapper';

@Injectable()
export class ClimateEntityMapperService extends EntityMapper {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_HOME_ASSISTANT_PLUGIN_NAME,
		'ClimateEntityMapperService',
	);

	get domain(): HomeAssistantDomain {
		return HomeAssistantDomain.CLIMATE;
	}

	async mapFromHA(
		properties: HomeAssistantChannelPropertyEntity[],
		state: HomeAssistantStateDto,
	): Promise<Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean | null>> {
		const mapped: Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean | null> = new Map();

		const currentTemperature = state.attributes[ClimateEntityAttribute.CURRENT_TEMPERATURE];

		if (typeof currentTemperature === 'number') {
			const temperatureProp = await this.getValidProperty(
				properties,
				PropertyCategory.TEMPERATURE,
				ClimateEntityAttribute.CURRENT_TEMPERATURE,
				[ChannelCategory.TEMPERATURE],
			);

			if (temperatureProp) {
				mapped.set(temperatureProp.id, currentTemperature);
			}
		}

		const currentHumidity = state.attributes[ClimateEntityAttribute.CURRENT_HUMIDITY];

		if (typeof currentHumidity === 'number') {
			const humidityProp = await this.getValidProperty(
				properties,
				PropertyCategory.HUMIDITY,
				ClimateEntityAttribute.CURRENT_HUMIDITY,
				[ChannelCategory.HUMIDITY],
			);

			if (humidityProp) {
				mapped.set(humidityProp.id, currentHumidity);
			}
		}

		const targetTemperature = state.attributes[ClimateEntityAttribute.TEMPERATURE];

		if (typeof targetTemperature === 'number') {
			const heaterTargetTemperatureProp = await this.getValidProperty(
				properties,
				PropertyCategory.TEMPERATURE,
				ClimateEntityAttribute.TEMPERATURE,
				[ChannelCategory.HEATER],
			);

			if (heaterTargetTemperatureProp) {
				mapped.set(heaterTargetTemperatureProp.id, targetTemperature);
			}

			const coolerTargetTemperatureProp = await this.getValidProperty(
				properties,
				PropertyCategory.TEMPERATURE,
				ClimateEntityAttribute.TEMPERATURE,
				[ChannelCategory.COOLER],
			);

			if (coolerTargetTemperatureProp) {
				mapped.set(coolerTargetTemperatureProp.id, targetTemperature);
			}
		}

		const targetTemperatureLow = state.attributes[ClimateEntityAttribute.TARGET_TEMP_LOW];

		if (typeof targetTemperatureLow === 'number') {
			const heaterTargetTemperatureProp = await this.getValidProperty(
				properties,
				PropertyCategory.TEMPERATURE,
				ClimateEntityAttribute.TARGET_TEMP_LOW,
				[ChannelCategory.HEATER],
			);

			if (heaterTargetTemperatureProp) {
				mapped.set(heaterTargetTemperatureProp.id, targetTemperatureLow);
			}
		}

		const targetTemperatureHigh = state.attributes[ClimateEntityAttribute.TARGET_TEMP_HIGH];

		if (typeof targetTemperatureHigh === 'number') {
			const coolerTargetTemperatureProp = await this.getValidProperty(
				properties,
				PropertyCategory.TEMPERATURE,
				ClimateEntityAttribute.TARGET_TEMP_HIGH,
				[ChannelCategory.COOLER],
			);

			if (coolerTargetTemperatureProp) {
				mapped.set(coolerTargetTemperatureProp.id, targetTemperatureHigh);
			}
		}

		const hvacAction = state.attributes[ClimateEntityAttribute.HVAC_ACTION];

		if (typeof hvacAction === 'string') {
			const heating = hvacAction.toLowerCase() === 'heating';
			const cooling = hvacAction.toLowerCase() === 'cooling';

			const heaterStateProp = await this.getValidProperty(
				properties,
				PropertyCategory.STATUS,
				ClimateEntityAttribute.HVAC_ACTION,
				[ChannelCategory.HEATER],
			);

			if (heaterStateProp) {
				mapped.set(heaterStateProp.id, heating);
			}

			const coolerStateProp = await this.getValidProperty(
				properties,
				PropertyCategory.STATUS,
				ClimateEntityAttribute.HVAC_ACTION,
				[ChannelCategory.COOLER],
			);

			if (coolerStateProp) {
				mapped.set(coolerStateProp.id, cooling);
			}
		}

		let heaterOnState: boolean = false;
		let coolerOnState: boolean = false;

		switch (state.state.toLowerCase()) {
			case 'off':
				break;

			case 'heat':
				heaterOnState = true;
				break;

			case 'cool':
				coolerOnState = true;
				break;

			case 'heat_cool':
			case 'auto':
				heaterOnState = true;
				coolerOnState = true;
				break;
		}

		const heaterOnProp = await this.getValidProperty(properties, PropertyCategory.ON, ENTITY_MAIN_STATE_ATTRIBUTE, [
			ChannelCategory.HEATER,
		]);

		if (heaterOnProp) {
			mapped.set(heaterOnProp.id, heaterOnState);
		}

		const coolerOnProp = await this.getValidProperty(properties, PropertyCategory.ON, ENTITY_MAIN_STATE_ATTRIBUTE, [
			ChannelCategory.COOLER,
		]);

		if (coolerOnProp) {
			mapped.set(coolerOnProp.id, coolerOnState);
		}

		return mapped;
	}

	async mapToHA(
		properties: HomeAssistantChannelPropertyEntity[],
		values: Map<HomeAssistantChannelPropertyEntity['id'], string | number | boolean>,
		readCurrent: ReadCurrentHaValue,
	): Promise<EntityServiceCall[]> {
		const setpoint = (category: ChannelCategory, attribute: ClimateEntityAttribute) =>
			this.getValidProperty(properties, PropertyCategory.TEMPERATURE, attribute, [category]);
		const temperatures: EntityServiceCall[] = [];
		const shared: HomeAssistantChannelPropertyEntity[] = [];

		for (const category of [ChannelCategory.HEATER, ChannelCategory.COOLER]) {
			const property = await setpoint(category, ClimateEntityAttribute.TEMPERATURE);

			if (!property || !values.has(property.id)) continue;

			// One shared setpoint cannot follow two different requests: the second one is not sent.
			if (shared.length === 0 || values.get(shared[0].id) === values.get(property.id)) shared.push(property);
		}

		if (shared.length > 0) {
			const value = values.get(shared[0].id);

			temperatures.push({
				state: value.toString(),
				service: 'set_temperature',
				attributes: new Map([[ClimateEntityAttribute.TEMPERATURE, value]]),
				properties: shared,
			});
		}

		const low = await setpoint(ChannelCategory.HEATER, ClimateEntityAttribute.TARGET_TEMP_LOW);
		const high = await setpoint(ChannelCategory.COOLER, ClimateEntityAttribute.TARGET_TEMP_HIGH);
		const limits = [low, high].map((property) =>
			property ? (values.get(property.id) ?? readCurrent(property)) : null,
		);
		const commandedLimits = [low, high].filter((property) => !!property && values.has(property.id));

		// Home Assistant accepts the limits of a range only together. Without the other one the command is not sent.
		if (commandedLimits.length > 0 && limits.every((limit) => typeof limit === 'number')) {
			temperatures.push({
				state: values.get(commandedLimits[0].id).toString(),
				service: 'set_temperature',
				attributes: new Map([
					[ClimateEntityAttribute.TARGET_TEMP_LOW, limits[0]],
					[ClimateEntityAttribute.TARGET_TEMP_HIGH, limits[1]],
				]),
				properties: commandedLimits,
			});
		}

		const heaterOnProp = await this.getValidProperty(properties, PropertyCategory.ON, ENTITY_MAIN_STATE_ATTRIBUTE, [
			ChannelCategory.HEATER,
		]);

		const coolerOnProp = await this.getValidProperty(properties, PropertyCategory.ON, ENTITY_MAIN_STATE_ATTRIBUTE, [
			ChannelCategory.COOLER,
		]);

		// Determine if either property is being changed in this call
		const heaterChanged = heaterOnProp && values.has(heaterOnProp.id);
		const coolerChanged = coolerOnProp && values.has(coolerOnProp.id);

		// Only send HVAC mode change if at least one ON property is being changed
		if (!heaterChanged && !coolerChanged) {
			return temperatures;
		}

		// Compute combined HVAC mode from heater and cooler ON states.
		// Use value from `values` map if being set in this call, otherwise use current property value.
		//
		// IMPORTANT: This logic assumes the property's `value` field reflects the persisted state.
		// Flutter sends heater/cooler changes sequentially with await, so the first request should
		// complete (including DB persistence) before the second request arrives. If there's a race
		// condition where the property value hasn't been updated yet, the wrong mode may be computed.
		//
		// Write order strategy (Flutter):
		// - HEAT/OFF modes: cooler writes first, heater writes last → heater determines final mode
		// - COOL/AUTO modes: heater writes first, cooler writes last → cooler determines final mode
		const heaterOn = heaterOnProp
			? values.has(heaterOnProp.id)
				? this.isOn(values.get(heaterOnProp.id))
				: heaterOnProp.value?.value === true
			: false;
		const coolerOn = coolerOnProp
			? values.has(coolerOnProp.id)
				? this.isOn(values.get(coolerOnProp.id))
				: coolerOnProp.value?.value === true
			: false;

		const hvacMode = heaterOn && coolerOn ? 'heat_cool' : heaterOn ? 'heat' : coolerOn ? 'cool' : 'off';
		const mode: EntityServiceCall = {
			state: hvacMode,
			service: 'set_hvac_mode',
			attributes: new Map([['hvac_mode', hvacMode]]),
			properties: [heaterChanged && heaterOnProp, coolerChanged && coolerOnProp].filter((property) => !!property),
		};

		// Many devices refuse a setpoint while they are off, so it goes out while the device is on.
		return hvacMode === 'off' ? [...temperatures, mode] : [mode, ...temperatures];
	}
}
