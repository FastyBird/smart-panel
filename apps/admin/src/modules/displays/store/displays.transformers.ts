import { DisplaysValidationException } from '../displays.exceptions';

import { DisplayCreateReqSchema, DisplaySchema, DisplayUpdateReqSchema } from './displays.store.schemas';
import type { IDisplay, IDisplayCreateReq, IDisplayRes, IDisplayUpdateReq, IDisplaysAddActionPayload, IDisplaysEditActionPayload } from './displays.store.types';

export const transformDisplayResponse = (response: IDisplayRes): IDisplay => {
	const parsedDisplay = DisplaySchema.safeParse({
		id: response.id,
		macAddress: response.mac_address,
		name: response.name ?? null, // Handle undefined by converting to null
		version: response.version,
		build: response.build ?? null,
		screenWidth: response.screen_width ?? 0,
		screenHeight: response.screen_height ?? 0,
		pixelRatio: response.pixel_ratio ?? 1,
		unitSize: response.unit_size ?? 8,
		rows: response.rows ?? 12,
		cols: response.cols ?? 24,
		darkMode: response.dark_mode ?? false,
		brightness: response.brightness ?? 100,
		screenLockDuration: response.screen_lock_duration ?? 30,
		screenSaver: response.screen_saver ?? true,
		screenPowerOff: response.screen_power_off ?? false,
		doorbellOverlay: response.doorbell_overlay ?? true,
		// Audio capabilities
		audioOutputSupported: response.audio_output_supported ?? false,
		audioInputSupported: response.audio_input_supported ?? false,
		// Audio settings
		speaker: response.speaker ?? false,
		speakerVolume: response.speaker_volume ?? 50,
		microphone: response.microphone ?? false,
		microphoneVolume: response.microphone_volume ?? 50,
		// Home page configuration
		homeMode: response.home_mode ?? 'auto_space',
		homePageId: response.home_page_id ?? null,
		resolvedHomePageId: response.resolved_home_page_id ?? null,
		// Space assignment (the space's type decides what the panel renders)
		spaceId: response.space_id ?? null,
		// Unit overrides (null = use system default)
		numberFormat: response.number_format ?? null,
		temperatureUnit: response.temperature_unit ?? null,
		windSpeedUnit: response.wind_speed_unit ?? null,
		pressureUnit: response.pressure_unit ?? null,
		precipitationUnit: response.precipitation_unit ?? null,
		distanceUnit: response.distance_unit ?? null,
		// Weather location override (null = use primary from weather config)
		weatherLocationId: response.weather_location_id ?? null,
		registeredFromIp: response.registered_from_ip ?? null,
		currentIpAddress: response.current_ip_address ?? null,
		online: response.online ?? false,
		status: (response.status ?? 'unknown') as 'connected' | 'disconnected' | 'lost' | 'unknown',
		createdAt: response.created_at,
		updatedAt: response.updated_at ?? null,
	});

	if (!parsedDisplay.success) {
		throw new DisplaysValidationException('Failed to validate received display data.');
	}

	return parsedDisplay.data;
};

export const transformDisplayCreateRequest = (display: IDisplaysAddActionPayload['data'] & { id?: string }): IDisplayCreateReq => {
	const parsedRequest = DisplayCreateReqSchema.safeParse({
		mac_address: display.macAddress,
		version: display.version,
		build: display.build ?? undefined, // Convert null to undefined
		screen_width: display.screenWidth,
		screen_height: display.screenHeight,
		pixel_ratio: display.pixelRatio,
		unit_size: display.unitSize,
		rows: display.rows,
		cols: display.cols,
	});

	if (!parsedRequest.success) {
		throw new DisplaysValidationException('Failed to validate create display request.');
	}

	return parsedRequest.data;
};

export const transformDisplayUpdateRequest = (display: IDisplaysEditActionPayload['data']): IDisplayUpdateReq => {
	const baseData: Record<string, unknown> = {
		name: display.name,
		unit_size: display.unitSize,
		rows: display.rows,
		cols: display.cols,
		dark_mode: display.darkMode,
		brightness: display.brightness,
		screen_lock_duration: display.screenLockDuration,
		screen_saver: display.screenSaver,
		screen_power_off: display.screenPowerOff,
		doorbell_overlay: display.doorbellOverlay,
	};

	// Only include audio settings if they are defined (i.e., display supports audio)
	if (display.speaker !== undefined) {
		baseData.speaker = display.speaker;
	}
	if (display.speakerVolume !== undefined) {
		baseData.speaker_volume = display.speakerVolume;
	}
	if (display.microphone !== undefined) {
		baseData.microphone = display.microphone;
	}
	if (display.microphoneVolume !== undefined) {
		baseData.microphone_volume = display.microphoneVolume;
	}

	// Home page configuration
	if (display.homeMode !== undefined) {
		baseData.home_mode = display.homeMode;
	}
	if (display.homePageId !== undefined) {
		baseData.home_page_id = display.homePageId;
	}

	// Space assignment - explicitly include null to unassign
	if ('spaceId' in display) {
		baseData.space_id = display.spaceId ?? null;
	}

	// Unit overrides - explicitly include null to reset to system default
	if ('numberFormat' in display) {
		baseData.number_format = display.numberFormat ?? null;
	}
	if ('temperatureUnit' in display) {
		baseData.temperature_unit = display.temperatureUnit ?? null;
	}
	if ('windSpeedUnit' in display) {
		baseData.wind_speed_unit = display.windSpeedUnit ?? null;
	}
	if ('pressureUnit' in display) {
		baseData.pressure_unit = display.pressureUnit ?? null;
	}
	if ('precipitationUnit' in display) {
		baseData.precipitation_unit = display.precipitationUnit ?? null;
	}
	if ('distanceUnit' in display) {
		baseData.distance_unit = display.distanceUnit ?? null;
	}

	// Weather location override - explicitly include null to reset to system default
	if ('weatherLocationId' in display) {
		baseData.weather_location_id = display.weatherLocationId ?? null;
	}

	const parsedRequest = DisplayUpdateReqSchema.safeParse(baseData);

	if (!parsedRequest.success) {
		throw new DisplaysValidationException('Failed to validate update display request.');
	}

	return parsedRequest.data;
};
