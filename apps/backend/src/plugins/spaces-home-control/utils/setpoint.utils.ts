import { DataTypeType } from '../../../modules/devices/devices.constants';
import { ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import { matchesStep } from '../../../modules/devices/utils/property-command-value.utils';
import {
	DEFAULT_MAX_SETPOINT,
	DEFAULT_MIN_SETPOINT,
	SETPOINT_CONSENSUS_TOLERANCE,
	SETPOINT_PRECISION,
} from '../spaces-home-control.constants';

/** The part of a setpoint property that decides which targets its device takes. */
export type SetpointConstraints = Pick<ChannelPropertyEntity, 'dataType' | 'format' | 'step'>;

export interface SetpointReading {
	readonly value: number;
	readonly property: SetpointConstraints | null;
}

/** Hides binary rounding noise (30.1 - 30 is not exactly 0.1) without touching a device's own fine steps. */
const EPSILON = 1e-9;

interface SetpointGrid {
	readonly step: number;
	readonly base: number;
	/** Without a step the ends of the range are valid targets themselves, wherever they are. */
	readonly takesRangeEnds: boolean;
}

/** The whole numbers on a grid: 0, 3, 6 … for a step of 1.5. Null when there are none within a reasonable distance. */
const wholeNumbersOf = (step: number, base: number): Pick<SetpointGrid, 'step' | 'base'> | null => {
	// The usual fractions of a degree, however fine: every whole number is on the grid or none is
	if (matchesStep(1, step, 0)) {
		return matchesStep(Math.ceil(base), step, base) ? { step: 1, base: Math.ceil(base) } : null;
	}

	const isWhole = (value: number): boolean => matchesStep(value, 1, 0);
	const indexes = Array.from({ length: 1000 }, (_, index) => index);
	const first = indexes.find((index) => isWhole(base + index * step));
	const period = indexes.find((index) => index > 0 && isWhole(index * step));

	return first === undefined || period === undefined
		? null
		: { step: Math.round(period * step), base: Math.round(base + first * step) };
};

/** Counted the way `validatePropertyCommandValue` counts: from a numeric lower limit, otherwise from zero. */
const setpointGrid = (property: SetpointConstraints | null | undefined): SetpointGrid => {
	// An integer property takes whole degrees only, also when it has no step or a fractional one
	const integer = !!property?.dataType && property.dataType !== DataTypeType.FLOAT;

	if (property?.step > 0) {
		const base = typeof property.format?.[0] === 'number' ? property.format[0] : 0;

		return {
			step: property.step,
			base,
			...(integer ? wholeNumbersOf(property.step, base) : null),
			takesRangeEnds: false,
		};
	}

	return { step: integer ? 1 : SETPOINT_PRECISION, base: 0, takesRangeEnds: !integer };
};

/**
 * Get min/max range from a property's format field for climate setpoints.
 * Handles both array format [min, max] and string formats "min:max" or "min|max".
 */
export const getSetpointRange = (
	property: Pick<ChannelPropertyEntity, 'format'> | null | undefined,
): { min: number; max: number } => {
	// The format may be a string at runtime despite the entity typing
	const format: unknown = property?.format;
	const parts: unknown[] = Array.isArray(format) ? format : typeof format === 'string' ? format.split(/[:|]/) : [];

	if (parts.length >= 2) {
		const [min, max] = parts.map((part) => (typeof part === 'string' ? parseFloat(part) : Number(part ?? NaN)));

		if (!isNaN(min) && !isNaN(max)) {
			return { min, max };
		}
	}

	return { min: DEFAULT_MIN_SETPOINT, max: DEFAULT_MAX_SETPOINT };
};

export const clampSetpoint = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** The value at a grid position, written without rounding noise unless that would take it off the grid. */
const atPosition = ({ step, base }: SetpointGrid, index: number): number => {
	const exact = base + index * step;
	const short = Number(exact.toPrecision(12));

	return matchesStep(short, step, base) && Math.round((short - base) / step) === index ? short : exact;
};

/**
 * The closest target the device takes, inside its limits.
 *
 * With `from`, the value is a change of that current target: a device whose step is larger than the change
 * still moves by one step instead of being rounded back to where it was.
 */
export const alignSetpoint = (
	value: number,
	property: SetpointConstraints | null | undefined,
	range: { min: number; max: number },
	from?: number | null,
): number => {
	const grid = setpointGrid(property);
	const { step, base } = grid;
	const lowest = Math.ceil((range.min - base) / step - EPSILON);
	const highest = Math.floor((range.max - base) / step + EPSILON);
	const direction = from === null || from === undefined ? 0 : Math.sign(value - from);
	const position = (clampSetpoint(value, range.min, range.max) - base) / step;

	// Halfway values go up, unless the target is being lowered
	let index = direction < 0 ? Math.ceil(position - 0.5 - EPSILON) : Math.floor(position + 0.5 + EPSILON);

	if (direction !== 0 && (base + index * step - from) * direction <= EPSILON) {
		index += direction;
	}

	if (lowest > highest) {
		return clampSetpoint(value, range.min, range.max);
	}

	if (!grid.takesRangeEnds) {
		index = Math.max(lowest, Math.min(highest, index));
	}

	return clampSetpoint(atPosition(grid, index), range.min, range.max);
};

/** How far apart two devices can be after one request, only because each of them was rounded to its own steps. */
const getTolerance = (
	first: SetpointConstraints | null | undefined,
	second: SetpointConstraints | null | undefined,
): number => {
	const a = setpointGrid(first);
	const b = setpointGrid(second);
	const sameGrid = a.step === b.step && matchesStep(a.base, b.step, b.base);

	return (
		(sameGrid ? SETPOINT_CONSENSUS_TOLERANCE : Math.max(SETPOINT_CONSENSUS_TOLERANCE, (a.step + b.step) / 2)) + EPSILON
	);
};

const getFinest = (readings: readonly SetpointReading[]): SetpointReading =>
	readings.reduce((finest, reading) =>
		setpointGrid(reading.property).step < setpointGrid(finest.property).step ? reading : finest,
	);

/** The common target of the devices, taken from the one with the finest steps, or null when they differ. */
export const getAgreedSetpoint = (readings: readonly SetpointReading[]): number | null => {
	if (readings.length === 0) {
		return null;
	}

	const agreed = readings.every((first, index) =>
		readings
			.slice(index + 1)
			.every((second) => Math.abs(first.value - second.value) <= getTolerance(first.property, second.property)),
	);

	return agreed ? getFinest(readings).value : null;
};

/** Whether the devices differ from each other, or any of them from the room's target, more than rounding explains. */
export const isSetpointMixed = (target: number | null, readings: readonly SetpointReading[]): boolean => {
	if (readings.length === 0) {
		return false;
	}

	if (getAgreedSetpoint(readings) === null) {
		return true;
	}

	if (target === null) {
		return false;
	}

	const finest = getFinest(readings);

	return readings.some((reading) => Math.abs(reading.value - target) > getTolerance(reading.property, finest.property));
};
