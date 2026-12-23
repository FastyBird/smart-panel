import { Injectable } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { IDevicePlatform, IDevicePropertyData } from '../../../modules/devices/platforms/device.platform';
import {
	DEVICES_RETERMINAL_PLUGIN_NAME,
	DEVICES_RETERMINAL_TYPE,
	RETERMINAL_CHANNEL_IDENTIFIERS,
	RETERMINAL_SYSFS,
	ReTerminalVariant,
} from '../devices-reterminal.constants';
import { ReTerminalDeviceEntity } from '../entities/devices-reterminal.entity';
import { ReTerminalDeviceMapperService } from '../services/device-mapper.service';
import { ReTerminalSysfsService } from '../services/reterminal-sysfs.service';

@Injectable()
export class ReTerminalDevicePlatform implements IDevicePlatform {
	private readonly logger = createExtensionLogger(DEVICES_RETERMINAL_PLUGIN_NAME, ReTerminalDevicePlatform.name);

	// Track the last active STA LED color so it can be restored after off→on
	private lastStaColor: 'green' | 'red' = 'green';

	constructor(
		private readonly sysfsService: ReTerminalSysfsService,
		private readonly deviceMapper: ReTerminalDeviceMapperService,
	) {}

	getType(): string {
		return DEVICES_RETERMINAL_TYPE;
	}

	async process({ device, channel, property, value }: IDevicePropertyData): Promise<boolean> {
		return this.processBatch([{ device, channel, property, value }]);
	}

	async processBatch(updates: Array<IDevicePropertyData>): Promise<boolean> {
		let allSucceeded = true;
		const written = new Map<string, ReTerminalVariant | null>();

		for (const { device, channel, property, value } of updates) {
			const variant = (device as ReTerminalDeviceEntity).variant ?? null;

			try {
				const channelIdentifier = channel.identifier;
				const propertyIdentifier = property.identifier;
				let handled = false;

				if (
					channelIdentifier === RETERMINAL_CHANNEL_IDENTIFIERS.USR_LED ||
					channelIdentifier === RETERMINAL_CHANNEL_IDENTIFIERS.STA_LED
				) {
					handled = await this.handleIndicatorWrite(channelIdentifier, propertyIdentifier, value, variant);
				} else if (channelIdentifier === RETERMINAL_CHANNEL_IDENTIFIERS.BUZZER) {
					handled = await this.handleBuzzerWrite(propertyIdentifier, value);
				}

				if (handled) {
					written.set(device.id, variant);
				} else {
					this.logger.warn(`Unsupported write to channel=${channelIdentifier} property=${propertyIdentifier}`);
					allSucceeded = false;
				}
			} catch (error) {
				this.logger.error(`Failed to process property update: ${error}`);
				// The status LED is two files, and the first one may have been written.
				written.set(device.id, variant);
				allSucceeded = false;
			}
		}

		// Store the written state now instead of with the next poll. The command does not wait for it.
		for (const [deviceId, variant] of written) {
			this.deviceMapper
				.updateOutputStates(deviceId, variant ?? ReTerminalVariant.RETERMINAL)
				.catch((error) => this.logger.warn(`Failed to refresh the state after a command: ${error}`));
		}

		return allSucceeded;
	}

	private async handleIndicatorWrite(
		channelIdentifier: string,
		propertyIdentifier: string,
		value: string | number | boolean,
		variant: ReTerminalVariant | null,
	): Promise<boolean> {
		if (channelIdentifier === RETERMINAL_CHANNEL_IDENTIFIERS.USR_LED) {
			if (propertyIdentifier === 'on') {
				const brightness = this.coerceBoolean(value) ? 255 : 0;

				await this.sysfsService.writeFile(RETERMINAL_SYSFS.USR_LED, String(brightness));

				return true;
			} else if (propertyIdentifier === 'brightness') {
				const brightness = this.coerceNumber(value, 0, 255);

				await this.sysfsService.writeFile(RETERMINAL_SYSFS.USR_LED, String(brightness));

				return true;
			}
		} else if (channelIdentifier === RETERMINAL_CHANNEL_IDENTIFIERS.STA_LED) {
			if (variant === ReTerminalVariant.RETERMINAL_DM) {
				// DM has a single status LED — only 'on' property is supported
				if (propertyIdentifier === 'on') {
					const brightness = this.coerceBoolean(value) ? 255 : 0;

					await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_DM, String(brightness));

					return true;
				}
			} else {
				// CM4 has separate green/red LED channels
				return this.handleStaLedCm4Write(propertyIdentifier, value);
			}
		}

		return false;
	}

	private async handleStaLedCm4Write(propertyIdentifier: string, value: string | number | boolean): Promise<boolean> {
		if (propertyIdentifier === 'on') {
			if (this.coerceBoolean(value)) {
				// Restore the last known color (tracked in memory — sysfs reads 0 after off)
				if (this.lastStaColor === 'red') {
					await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_RED, '255');
				} else {
					await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_GREEN, '255');
				}
			} else {
				// Turn off both channels
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_GREEN, '0');
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_RED, '0');
			}
		} else if (propertyIdentifier === 'brightness') {
			const brightness = this.coerceNumber(value, 0, 255);

			// Apply brightness to the last known active color channel
			if (this.lastStaColor === 'red') {
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_RED, String(brightness));
			} else {
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_GREEN, String(brightness));
			}
		} else if (propertyIdentifier === 'color') {
			const color = String(value);

			if (color === 'red') {
				this.lastStaColor = 'red';
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_RED, '255');
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_GREEN, '0');
			} else if (color === 'green') {
				this.lastStaColor = 'green';
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_RED, '0');
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_GREEN, '255');
			} else if (color === 'off') {
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_RED, '0');
				await this.sysfsService.writeFile(RETERMINAL_SYSFS.STA_LED_GREEN, '0');
			} else {
				return false;
			}
		} else {
			return false;
		}

		return true;
	}

	private async handleBuzzerWrite(propertyIdentifier: string, value: string | number | boolean): Promise<boolean> {
		if (propertyIdentifier !== 'on') {
			return false;
		}

		// Buzzer max_brightness is 1 (not 255 like LEDs)
		const buzzerValue = this.coerceBoolean(value) ? 1 : 0;

		await this.sysfsService.writeFile(RETERMINAL_SYSFS.BUZZER, String(buzzerValue));

		return true;
	}

	private coerceBoolean(value: string | number | boolean): boolean {
		if (typeof value === 'boolean') return value;
		if (typeof value === 'number') return value !== 0;

		return value === 'true' || value === '1';
	}

	private coerceNumber(value: string | number | boolean, min: number, max: number): number {
		const num = typeof value === 'number' ? value : Number(value);

		if (Number.isNaN(num)) {
			this.logger.warn(`coerceNumber received non-numeric value: ${String(value)}, defaulting to ${min}`);

			return min;
		}

		return Math.max(min, Math.min(max, Math.round(num)));
	}
}
