import { Expose, Transform, Type } from 'class-transformer';
import {
	IsBoolean,
	IsEnum,
	IsInt,
	IsNumber,
	IsOptional,
	IsString,
	IsUUID,
	Max,
	Min,
	ValidateIf,
	ValidateNested,
} from 'class-validator';

import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

import {
	DistanceUnitType,
	NumberFormatType,
	PrecipitationUnitType,
	PressureUnitType,
	TemperatureUnitType,
	WindSpeedUnitType,
} from '../../system/system.constants';
import { HomeMode } from '../displays.constants';

// Older Displays clients sent fractional percentages. Check the original value first
// so implicit conversion or rounding cannot admit strings or out-of-range levels.
function displayLevel({ obj, key }: { obj: Record<string, unknown>; key: string }): unknown {
	const value = obj[key];
	return typeof value === 'number' && value >= 0 && value <= 100 ? Math.round(value) : (value ?? undefined);
}

@ApiSchema({ name: 'DisplaysModuleUpdateDisplay' })
export class UpdateDisplayDto {
	@ApiPropertyOptional({
		description: 'Application version running on the display',
		type: 'string',
		example: '1.0.0',
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsString({ message: '[{"field":"version","reason":"Version must be a string."}]' })
	version?: string;

	@ApiPropertyOptional({
		description: 'Build number or identifier of the app',
		type: 'string',
		nullable: true,
		example: '42',
	})
	@Expose()
	@IsOptional()
	@IsString({ message: '[{"field":"build","reason":"Build must be a string."}]' })
	@ValidateIf((_, value) => value !== null)
	build?: string | null;

	@ApiPropertyOptional({
		name: 'screen_width',
		description: 'Display screen width in pixels',
		type: 'integer',
		example: 1920,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsInt({ message: '[{"field":"screen_width","reason":"Screen width must be an integer."}]' })
	screen_width?: number;

	@ApiPropertyOptional({
		name: 'screen_height',
		description: 'Display screen height in pixels',
		type: 'integer',
		example: 1080,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsInt({ message: '[{"field":"screen_height","reason":"Screen height must be an integer."}]' })
	screen_height?: number;

	@ApiPropertyOptional({
		name: 'pixel_ratio',
		description: 'Display pixel ratio',
		type: 'number',
		example: 1.5,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsNumber({}, { message: '[{"field":"pixel_ratio","reason":"Pixel ratio must be a number."}]' })
	pixel_ratio?: number;

	@ApiPropertyOptional({
		name: 'unit_size',
		description: 'Display unit size',
		type: 'number',
		example: 8,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsNumber({}, { message: '[{"field":"unit_size","reason":"Unit size must be a number."}]' })
	unit_size?: number;

	@ApiPropertyOptional({
		description: 'Number of grid rows',
		type: 'integer',
		example: 12,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsInt({ message: '[{"field":"rows","reason":"Rows must be an integer."}]' })
	rows?: number;

	@ApiPropertyOptional({
		description: 'Number of grid columns',
		type: 'integer',
		example: 24,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsInt({ message: '[{"field":"cols","reason":"Cols must be an integer."}]' })
	cols?: number;

	@ApiPropertyOptional({
		name: 'dark_mode',
		description: 'Dark mode enabled state',
		type: 'boolean',
		example: false,
	})
	@Expose()
	// The raw JSON value: implicit conversion would turn the string "false" into true before it is validated
	@Transform(({ obj }: { obj: { dark_mode?: unknown } }) => (obj.dark_mode === null ? undefined : obj.dark_mode), {
		toClassOnly: true,
	})
	@IsOptional()
	@IsBoolean({ message: '[{"field":"dark_mode","reason":"Dark mode must be a boolean."}]' })
	dark_mode?: boolean;

	@ApiPropertyOptional({
		description: 'Display brightness level (0-100)',
		type: 'integer',
		minimum: 0,
		maximum: 100,
		example: 100,
	})
	@Expose()
	@Transform(displayLevel, { toClassOnly: true })
	@IsOptional()
	@IsInt({ message: '[{"field":"brightness","reason":"Brightness must be an integer."}]' })
	@Min(0, { message: '[{"field":"brightness","reason":"Brightness must be at least 0."}]' })
	@Max(100, { message: '[{"field":"brightness","reason":"Brightness must be at most 100."}]' })
	brightness?: number;

	@ApiPropertyOptional({
		name: 'screen_lock_duration',
		description: 'Screen lock duration in seconds (0-3600, 0 = disabled)',
		type: 'integer',
		minimum: 0,
		maximum: 3600,
		example: 30,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsNumber({}, { message: '[{"field":"screen_lock_duration","reason":"Screen lock duration must be a number."}]' })
	@Min(0, { message: '[{"field":"screen_lock_duration","reason":"Screen lock duration must be at least 0."}]' })
	@Max(3600, {
		message: '[{"field":"screen_lock_duration","reason":"Screen lock duration must be at most 3600."}]',
	})
	screen_lock_duration?: number;

	@ApiPropertyOptional({
		name: 'screen_saver',
		description: 'Screen saver enabled state',
		type: 'boolean',
		example: true,
	})
	@Expose()
	// The raw JSON value: implicit conversion would turn the string "false" into true before it is validated
	@Transform(
		({ obj }: { obj: { screen_saver?: unknown } }) => (obj.screen_saver === null ? undefined : obj.screen_saver),
		{ toClassOnly: true },
	)
	@IsOptional()
	@IsBoolean({ message: '[{"field":"screen_saver","reason":"Screen saver must be a boolean."}]' })
	screen_saver?: boolean;

	@ApiPropertyOptional({
		name: 'screen_power_off',
		description: 'Turn off the display when screen is locked',
		type: 'boolean',
		example: false,
	})
	@Expose()
	// The raw JSON value: implicit conversion would turn the string "false" into true before it is validated
	@Transform(
		({ obj }: { obj: { screen_power_off?: unknown } }) =>
			obj.screen_power_off === null ? undefined : obj.screen_power_off,
		{ toClassOnly: true },
	)
	@IsOptional()
	@IsBoolean({ message: '[{"field":"screen_power_off","reason":"Screen power off must be a boolean."}]' })
	screen_power_off?: boolean;

	@ApiPropertyOptional({
		name: 'doorbell_overlay',
		description: "Wake the display and show the doorbell's camera when someone rings",
		type: 'boolean',
		example: true,
	})
	@Expose()
	// The raw JSON value: implicit conversion would turn the string "false" into true before it is validated
	@Transform(
		({ obj }: { obj: { doorbell_overlay?: unknown } }) =>
			obj.doorbell_overlay === null ? undefined : obj.doorbell_overlay,
		{ toClassOnly: true },
	)
	@IsOptional()
	@IsBoolean({ message: '[{"field":"doorbell_overlay","reason":"Doorbell overlay must be a boolean."}]' })
	doorbell_overlay?: boolean;

	@ApiPropertyOptional({
		description: 'Display friendly name',
		type: 'string',
		nullable: true,
		example: 'Living Room Panel',
	})
	@Expose()
	@IsOptional()
	@IsString({ message: '[{"field":"name","reason":"Name must be a string."}]' })
	@ValidateIf((_, value) => value !== null)
	name?: string | null;

	// === Space Assignment ===

	@ApiPropertyOptional({
		name: 'space_id',
		description:
			'Space this display is assigned to. The space type (room, zone, master, entry, signage_*) decides what the panel renders.',
		type: 'string',
		format: 'uuid',
		nullable: true,
		example: 'f1e09ba1-429f-4c6a-a2fd-aca6a7c4a8c6',
	})
	@Expose()
	@IsOptional()
	@IsUUID('4', { message: '[{"field":"space_id","reason":"Space ID must be a valid UUID (version 4)."}]' })
	@ValidateIf((_, value) => value !== null)
	space_id?: string | null;

	// === Home Page Configuration ===

	@ApiPropertyOptional({
		name: 'home_mode',
		description:
			'Home page resolution mode (auto_space: use space page if available, explicit: use configured home page, first_page: use first assigned page)',
		type: 'string',
		enum: HomeMode,
		example: HomeMode.AUTO_SPACE,
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (value === null ? undefined : value))
	@IsOptional()
	@IsEnum(HomeMode, {
		message: '[{"field":"home_mode","reason":"Home mode must be one of: auto_space, explicit, first_page."}]',
	})
	home_mode?: HomeMode;

	@ApiPropertyOptional({
		name: 'home_page_id',
		description: 'Explicitly configured home page ID (used when home_mode is explicit)',
		type: 'string',
		format: 'uuid',
		nullable: true,
		example: 'f1e09ba1-429f-4c6a-a2fd-aca6a7c4a8c6',
	})
	@Expose()
	@IsOptional()
	@IsUUID('4', { message: '[{"field":"home_page_id","reason":"Home page ID must be a valid UUID (version 4)."}]' })
	@ValidateIf((_, value) => value !== null)
	home_page_id?: string | null;

	// === Audio Settings (only editable if the display supports the feature) ===

	@ApiPropertyOptional({
		description: 'Speaker enabled state (only applicable if display supports audio output)',
		type: 'boolean',
		example: true,
	})
	@Expose()
	// The raw JSON value: implicit conversion would turn the string "false" into true before it is validated
	@Transform(({ obj }: { obj: { speaker?: unknown } }) => (obj.speaker === null ? undefined : obj.speaker), {
		toClassOnly: true,
	})
	@IsOptional()
	@IsBoolean({ message: '[{"field":"speaker","reason":"Speaker must be a boolean."}]' })
	speaker?: boolean;

	@ApiPropertyOptional({
		name: 'speaker_volume',
		description: 'Speaker volume level (0-100, only applicable if display supports audio output)',
		type: 'integer',
		minimum: 0,
		maximum: 100,
		example: 50,
	})
	@Expose()
	@Transform(displayLevel, { toClassOnly: true })
	@IsOptional()
	@IsInt({ message: '[{"field":"speaker_volume","reason":"Speaker volume must be an integer."}]' })
	@Min(0, { message: '[{"field":"speaker_volume","reason":"Speaker volume must be at least 0."}]' })
	@Max(100, { message: '[{"field":"speaker_volume","reason":"Speaker volume must be at most 100."}]' })
	speaker_volume?: number;

	@ApiPropertyOptional({
		description: 'Microphone enabled state (only applicable if display supports audio input)',
		type: 'boolean',
		example: false,
	})
	@Expose()
	// The raw JSON value: implicit conversion would turn the string "false" into true before it is validated
	@Transform(({ obj }: { obj: { microphone?: unknown } }) => (obj.microphone === null ? undefined : obj.microphone), {
		toClassOnly: true,
	})
	@IsOptional()
	@IsBoolean({ message: '[{"field":"microphone","reason":"Microphone must be a boolean."}]' })
	microphone?: boolean;

	@ApiPropertyOptional({
		name: 'microphone_volume',
		description: 'Microphone volume level (0-100, only applicable if display supports audio input)',
		type: 'integer',
		minimum: 0,
		maximum: 100,
		example: 50,
	})
	@Expose()
	@Transform(displayLevel, { toClassOnly: true })
	@IsOptional()
	@IsInt({ message: '[{"field":"microphone_volume","reason":"Microphone volume must be an integer."}]' })
	@Min(0, { message: '[{"field":"microphone_volume","reason":"Microphone volume must be at least 0."}]' })
	@Max(100, { message: '[{"field":"microphone_volume","reason":"Microphone volume must be at most 100."}]' })
	microphone_volume?: number;

	// === Unit Overrides (null = use system default) ===

	@ApiPropertyOptional({
		name: 'number_format',
		description: 'Number format override (null = use system default)',
		type: 'string',
		enum: NumberFormatType,
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsEnum(NumberFormatType, {
		message: '[{"field":"number_format","reason":"Number format must be comma_dot, dot_comma, space_comma or none."}]',
	})
	@ValidateIf((_, value) => value !== null)
	number_format?: NumberFormatType | null;

	@ApiPropertyOptional({
		name: 'temperature_unit',
		description: 'Temperature display unit override (null = use system default)',
		type: 'string',
		enum: TemperatureUnitType,
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsEnum(TemperatureUnitType, {
		message: '[{"field":"temperature_unit","reason":"Temperature unit must be celsius or fahrenheit."}]',
	})
	@ValidateIf((_, value) => value !== null)
	temperature_unit?: TemperatureUnitType | null;

	@ApiPropertyOptional({
		name: 'wind_speed_unit',
		description: 'Wind speed display unit override (null = use system default)',
		type: 'string',
		enum: WindSpeedUnitType,
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsEnum(WindSpeedUnitType, {
		message: '[{"field":"wind_speed_unit","reason":"Wind speed unit must be ms, kmh, mph or knots."}]',
	})
	@ValidateIf((_, value) => value !== null)
	wind_speed_unit?: WindSpeedUnitType | null;

	@ApiPropertyOptional({
		name: 'pressure_unit',
		description: 'Pressure display unit override (null = use system default)',
		type: 'string',
		enum: PressureUnitType,
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsEnum(PressureUnitType, {
		message: '[{"field":"pressure_unit","reason":"Pressure unit must be hpa, mbar, inhg or mmhg."}]',
	})
	@ValidateIf((_, value) => value !== null)
	pressure_unit?: PressureUnitType | null;

	@ApiPropertyOptional({
		name: 'precipitation_unit',
		description: 'Precipitation display unit override (null = use system default)',
		type: 'string',
		enum: PrecipitationUnitType,
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsEnum(PrecipitationUnitType, {
		message: '[{"field":"precipitation_unit","reason":"Precipitation unit must be mm or inches."}]',
	})
	@ValidateIf((_, value) => value !== null)
	precipitation_unit?: PrecipitationUnitType | null;

	@ApiPropertyOptional({
		name: 'distance_unit',
		description: 'Distance display unit override (null = use system default)',
		type: 'string',
		enum: DistanceUnitType,
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsEnum(DistanceUnitType, {
		message: '[{"field":"distance_unit","reason":"Distance unit must be km, miles, meters or feet."}]',
	})
	@ValidateIf((_, value) => value !== null)
	distance_unit?: DistanceUnitType | null;

	// === Weather Location Override (null = use system default) ===

	@ApiPropertyOptional({
		name: 'weather_location_id',
		description: 'Weather location ID override (null = use primary location from weather config)',
		type: 'string',
		format: 'uuid',
		nullable: true,
	})
	@Expose()
	@IsOptional()
	@IsUUID('4', {
		message: '[{"field":"weather_location_id","reason":"Weather location ID must be a valid UUID (version 4)."}]',
	})
	@ValidateIf((_, value) => value !== null)
	weather_location_id?: string | null;

	@ApiPropertyOptional({
		name: 'current_ip_address',
		description: 'Current IP address from which the display is connected via WebSocket',
		type: 'string',
		nullable: true,
		example: '192.168.1.100',
	})
	@Expose()
	@IsOptional()
	@IsString({ message: '[{"field":"current_ip_address","reason":"Current IP address must be a string."}]' })
	@ValidateIf((_, value) => value !== null)
	current_ip_address?: string | null;
}

@ApiSchema({ name: 'DisplaysModuleReqUpdateDisplay' })
export class ReqUpdateDisplayDto {
	@ApiPropertyOptional({
		description: 'Display update data',
		type: () => UpdateDisplayDto,
	})
	@Expose()
	@ValidateNested()
	@Type(() => UpdateDisplayDto)
	data: UpdateDisplayDto;
}
