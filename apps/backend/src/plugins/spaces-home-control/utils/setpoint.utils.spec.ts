import { DataTypeType } from '../../../modules/devices/devices.constants';
import { ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import { validatePropertyCommandValue } from '../../../modules/devices/utils/property-command-value.utils';

import {
	SetpointConstraints,
	alignSetpoint,
	getAgreedSetpoint,
	getSetpointRange,
	isSetpointMixed,
} from './setpoint.utils';

const setpoint = (
	step: number | null,
	format: ChannelPropertyEntity['format'] = [16, 30],
	dataType = DataTypeType.FLOAT,
): SetpointConstraints => ({ step, format, dataType });

const align = (value: number, property: SetpointConstraints, from?: number) =>
	alignSetpoint(value, property, getSetpointRange(property), from);

describe('setpoint utils', () => {
	it.each([
		['whole degrees', 22.5, setpoint(1), 23],
		['a range that starts between half degrees', 16.6, setpoint(0.5, [16.2, 30]), 16.7],
		['the lower end', 10, setpoint(0.5, [16.2, 30]), 16.2],
		['the last step inside the range', 30, setpoint(0.5, [16.2, 30]), 29.7],
		['fine steps', 21.34, setpoint(0.1), 21.3],
		['no step', 21.3, setpoint(null), 21.5],
		['no step at an end between half degrees', 10, setpoint(null, [16.2, 30]), 16.2],
		['an integer property without a step', 22.4, setpoint(null, [16, 30], DataTypeType.UCHAR), 22],
		['a whole number at a fractional end', 10, setpoint(null, [16.2, 30], DataTypeType.UCHAR), 17],
		['an integer property with a half step', 22.4, setpoint(0.5, [16, 30], DataTypeType.UCHAR), 22],
		['an integer property that starts at a half', 22, setpoint(0.5, [16.5, 30], DataTypeType.UCHAR), 22],
		['an integer property with a step of one and a half', 2, setpoint(1.5, [0, 30], DataTypeType.UCHAR), 3],
		['an integer property with a very fine step', 22.5, setpoint(0.001, [16, 30], DataTypeType.UCHAR), 23],
		[
			'an integer property whose steps rarely meet a whole number',
			22.5,
			setpoint(0.003, [16, 30], DataTypeType.UCHAR),
			22,
		],
		['a step finer than the noise that is removed', 21.12345678912, setpoint(1e-11), 21.12345678912],
		['the exact end of a 32-bit range', 10, setpoint(0.5, [Math.fround(16.2), 30]), Math.fround(16.2)],
		['no property', 21.3, null, 21.5],
	])('rounds to %s', (_label, value, property, expected) => {
		expect(alignSetpoint(value, property, getSetpointRange(property))).toBe(expected);
	});

	it.each([
		setpoint(1),
		setpoint(0.1),
		setpoint(0.5, [16.2, 30]),
		setpoint(0.3, [15.1, 29.9]),
		setpoint(0.2, null),
		setpoint(0.5, [Math.fround(16.2), Math.fround(29.7)]),
		setpoint(0.1, [Math.fround(16.2), Math.fround(29.7)]),
		setpoint(0.5, [16.5, 30], DataTypeType.UCHAR),
		setpoint(null),
		setpoint(null, [16.2, 29.8]),
		setpoint(null, [16, 30], DataTypeType.UCHAR),
		setpoint(null, [16.2, 29.8], DataTypeType.UCHAR),
		setpoint(0.5, [16, 30], DataTypeType.UCHAR),
		setpoint(1.5, [0, 30], DataTypeType.UCHAR),
		setpoint(0.001, [16, 30], DataTypeType.UCHAR),
		setpoint(0.003, [16, 30], DataTypeType.UCHAR),
		setpoint(0.1, [16.2, 29.7], DataTypeType.UCHAR),
		setpoint(2, [16, 30], DataTypeType.UCHAR),
	])('always gives a value the command check accepts for %j', (property) => {
		for (let tenth = 0; tenth <= 500; tenth++) {
			const value = align(tenth / 10, property);

			expect(validatePropertyCommandValue({ ...property, invalid: null }, value)).toEqual({ valid: true, value });
		}
	});

	it('moves by at least one step when a target is changed, and stays when it is not', () => {
		expect(align(22.5, setpoint(1), 22)).toBe(23);
		expect(align(21.5, setpoint(1), 22)).toBe(21);
		expect(align(21.5, setpoint(2), 22)).toBe(20);
		expect(align(22, setpoint(1), 22)).toBe(22);
		expect(align(16, setpoint(1), 16)).toBe(16);
		expect(align(16, setpoint(1), 16.5)).toBe(16);
		// The coarse device is already where the finer one gets to
		expect(align(22, setpoint(1), 21.5)).toBe(22);
	});

	it.each([1, -1])('keeps a coarse device with the room over repeated deltas (direction %d)', (direction) => {
		let room = 22;
		let coarse = 22;

		for (let press = 0; press < 10; press++) {
			const target = room + 0.5 * direction;
			const next = align(target, setpoint(1), room);

			// It never moves away from the request, and never lags by more than its own rounding
			expect((next - coarse) * direction).toBeGreaterThanOrEqual(0);
			expect(Math.abs(next - target)).toBeLessThanOrEqual(0.5);
			coarse = next;
			room = align(target, setpoint(0.5), room);
		}

		expect(coarse).toBe(22 + 5 * direction);
	});

	it('takes the target of the finest device when others only differ by rounding', () => {
		const coarse = { value: 23, property: setpoint(1) };
		const offset = { value: 22.3, property: setpoint(0.5, [16.3, 30]) };

		expect(getAgreedSetpoint([coarse, { value: 22.5, property: setpoint(0.5) }])).toBe(22.5);
		expect(getAgreedSetpoint([coarse, offset])).toBe(22.3);
		expect(isSetpointMixed(22.3, [coarse, offset])).toBe(false);
	});

	it('still reports devices with really different targets', () => {
		const at = (value: number, step: number | null = 1) => ({ value, property: setpoint(step) });

		expect(getAgreedSetpoint([at(21), at(22)])).toBeNull();
		expect(isSetpointMixed(null, [at(21), at(22)])).toBe(true);
		expect(isSetpointMixed(21, [at(21), at(22)])).toBe(true);
		expect(isSetpointMixed(21, [at(21, null), at(22)])).toBe(true);
		// Both are close to the room's target, but not to each other
		expect(isSetpointMixed(22, [at(22, 0.5), at(21, 2), at(23, 2)])).toBe(true);
		expect(isSetpointMixed(21, [])).toBe(false);
		expect(isSetpointMixed(null, [at(21)])).toBe(false);
	});

	it.each([
		[[16, 30], 16, 30],
		['16:30', 16, 30],
		['16|30', 16, 30],
		[null, 5, 35],
		[[null, 30], 5, 35],
	])('reads the range from %j', (format, min, max) => {
		expect(getSetpointRange({ format } as unknown as ChannelPropertyEntity)).toEqual({ min, max });
	});
});
