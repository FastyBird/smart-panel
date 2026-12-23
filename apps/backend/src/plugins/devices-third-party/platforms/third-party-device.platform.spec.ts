/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { v4 as uuid } from 'uuid';

import { Logger } from '@nestjs/common';

import { ChannelCategory, PermissionType } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import { ThirdPartyPropertiesUpdateStatus } from '../devices-third-party.constants';
import { ReqUpdatePropertiesDto } from '../dto/third-party-property-update-request.dto';
import { PropertiesUpdateResultModel } from '../dto/third-party-property-update-response.dto';
import { ThirdPartyDeviceEntity } from '../entities/devices-third-party.entity';

import { ThirdPartyDevicePlatform } from './third-party-device.platform';

describe('ThirdPartyDevicePlatform', () => {
	let platform: ThirdPartyDevicePlatform;
	let mockDevice: ThirdPartyDeviceEntity;
	let mockChannel: ChannelEntity;
	let mockChannelProperty: ChannelPropertyEntity;
	let loggerErrorSpy: jest.SpiedFunction<any>;
	let loggerWarnSpy: jest.SpiedFunction<any>;
	let loggerLogSpy: jest.SpiedFunction<any>;
	let mockSendCommand: jest.SpiedFunction<any>;

	beforeEach(() => {
		platform = new ThirdPartyDevicePlatform();

		mockDevice = { id: uuid().toString(), serviceAddress: 'http://device.local' } as ThirdPartyDeviceEntity;
		mockChannel = { id: uuid().toString(), category: ChannelCategory.LIGHT } as ChannelEntity;
		mockChannelProperty = {
			id: uuid().toString(),
			permissions: [PermissionType.READ_WRITE],
		} as ChannelPropertyEntity;

		// Spy on logger methods
		loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
		loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
		loggerLogSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

		// Mock sendCommand method
		mockSendCommand = jest.spyOn(platform as any, 'sendCommand');

		jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		jest.clearAllMocks();
	});

	it('should return true on successful 204 response', async () => {
		mockSendCommand.mockResolvedValue(new Response(null, { status: 204 }));

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(true);
		expect(loggerLogSpy).toHaveBeenCalledWith(
			'[ThirdPartyDevicePlatform] Successfully updated properties',
			expect.objectContaining({ tag: 'devices-third-party-plugin' }),
		);
	});

	it('should return true when all updates succeed (207 response)', async () => {
		const mockResponseBody = {
			properties: [
				{
					device: mockDevice.id,
					channel: mockChannel.id,
					property: mockChannelProperty.id,
					status: ThirdPartyPropertiesUpdateStatus.SUCCESS,
				},
			],
		};

		mockSendCommand.mockResolvedValue(new Response(JSON.stringify(mockResponseBody), { status: 207 }));

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(true);
		expect(loggerLogSpy).toHaveBeenCalledWith(
			`[ThirdPartyDevicePlatform] Successfully processed all property updates for device id=${mockDevice.id}`,
			expect.objectContaining({ tag: 'devices-third-party-plugin' }),
		);
	});

	it('should return false when some properties fail (207 response)', async () => {
		const mockResponseBody = {
			properties: [
				{
					device: mockDevice.id,
					channel: mockChannel.id,
					property: mockChannelProperty.id,
					status: ThirdPartyPropertiesUpdateStatus.INVALID_VALUE,
				},
			],
		};

		mockSendCommand.mockResolvedValue(new Response(JSON.stringify(mockResponseBody), { status: 207 }));

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(false);
		expect(loggerWarnSpy).toHaveBeenCalledWith(
			`[ThirdPartyDevicePlatform] Some properties failed to update for device id=${mockDevice.id}: ${JSON.stringify(mockResponseBody.properties)}`,
			expect.objectContaining({ tag: 'devices-third-party-plugin' }),
		);
	});

	it('should return false on unexpected response status', async () => {
		mockSendCommand.mockResolvedValue(new Response(null, { status: 500 }));

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(false);
		expect(loggerErrorSpy).toHaveBeenCalledWith(
			`[ThirdPartyDevicePlatform] Unexpected response status=500 id=${mockDevice.id}`,
			undefined,
			expect.objectContaining({ tag: 'devices-third-party-plugin' }),
		);
	});

	it('should return false on network error', async () => {
		mockSendCommand.mockRejectedValue(new Error('Network error'));

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(false);
		expect(loggerErrorSpy).toHaveBeenCalledWith(
			expect.stringContaining('[ThirdPartyDevicePlatform] Error processing property update'),
			undefined,
			expect.objectContaining({ tag: 'devices-third-party-plugin' }),
		);
	});

	it('should return false if request payload validation fails', async () => {
		const validateSpy = jest.spyOn(platform as any, 'validateDto').mockResolvedValue(false);

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(false);
		expect(validateSpy).toHaveBeenCalledWith(ReqUpdatePropertiesDto, expect.any(Object), 'request');
	});

	it('should return false if response payload validation fails', async () => {
		const validateSpy = jest.spyOn(platform as any, 'validateDto').mockImplementation((_, __, context) => {
			return context === 'request';
		});

		mockSendCommand.mockResolvedValue(new Response(JSON.stringify({}), { status: 207 }));

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: mockChannel,
				property: mockChannelProperty,
				value: 50,
			},
		]);

		expect(result).toBe(false);
		expect(validateSpy).toHaveBeenCalledWith(PropertiesUpdateResultModel, expect.any(Object), 'response');
	});

	it('should refuse to send command to actuator webhook if property is event-only or input channel', async () => {
		const buttonChannel = { id: uuid().toString(), category: ChannelCategory.BUTTON } as ChannelEntity;
		const eventProp = {
			id: uuid().toString(),
			permissions: [PermissionType.EVENT_ONLY],
		} as ChannelPropertyEntity;

		const result = await platform.processBatch([
			{
				device: mockDevice,
				channel: buttonChannel,
				property: eventProp,
				value: 'press',
			},
		]);

		expect(result).toBe(false);
		expect(mockSendCommand).not.toHaveBeenCalled();
		expect(loggerWarnSpy).toHaveBeenCalledWith(
			expect.stringContaining('Refusing to dispatch actuator command for non-actuator/event-only property'),
			expect.objectContaining({ resource: mockDevice.id }),
		);
	});

	it('should send the accepted properties but report failure when others were refused', async () => {
		mockSendCommand.mockResolvedValue(new Response(null, { status: 204 }));

		const result = await platform.processBatch([
			{ device: mockDevice, channel: mockChannel, property: mockChannelProperty, value: 50 },
			{
				device: mockDevice,
				channel: { id: uuid().toString(), category: ChannelCategory.BUTTON } as ChannelEntity,
				property: { id: uuid().toString(), permissions: [PermissionType.EVENT_ONLY] } as ChannelPropertyEntity,
				value: 'press',
			},
		]);

		expect(result).toBe(false);
		expect(mockSendCommand).toHaveBeenCalledTimes(1);
	});
});
