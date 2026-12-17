import { Transform } from 'class-transformer';
import {
	IsBoolean,
	IsDateString,
	IsIn,
	IsOptional,
	Validate,
	ValidationArguments,
	ValidatorConstraint,
	ValidatorConstraintInterface,
} from 'class-validator';

import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

import { TIMESERIES_BUCKETS, type TimeseriesBucket } from '../services/property-timeseries.service';

/**
 * Custom validator to ensure:
 * - either both `from` and `to` are provided, or neither
 * - and if both are provided, then from < to
 */
@ValidatorConstraint({ name: 'timeRangeValid', async: false })
export class TimeRangeValidator implements ValidatorConstraintInterface {
	validate(_: unknown, args: ValidationArguments): boolean {
		const obj = args.object as QueryPropertyTimeseriesDto;
		const { from, to } = obj;

		const bothProvided = from != null && to != null;
		const neitherProvided = from == null && to == null;

		if (!bothProvided && !neitherProvided) {
			return false;
		}

		if (bothProvided) {
			const fromDate = new Date(from);
			const toDate = new Date(to);

			return fromDate < toDate;
		}

		return true;
	}

	defaultMessage(): string {
		return 'Both "from" and "to" must be provided together, and "from" must be before "to"';
	}
}

@ApiSchema({ name: 'DevicesModuleQueryPropertyTimeseries' })
export class QueryPropertyTimeseriesDto {
	@ApiPropertyOptional({
		description: 'Start date for timeseries query',
		type: 'string',
		format: 'date-time',
		example: '2024-01-01T00:00:00Z',
	})
	@IsOptional()
	@IsDateString()
	@Validate(TimeRangeValidator)
	from?: string;

	@ApiPropertyOptional({
		description: 'End date for timeseries query',
		type: 'string',
		format: 'date-time',
		example: '2024-01-31T23:59:59Z',
	})
	@IsOptional()
	@IsDateString()
	@Validate(TimeRangeValidator)
	to?: string;

	@ApiPropertyOptional({
		description:
			'Time bucket aggregation interval, or `raw` for every stored point. A range with too many points for `raw`, or with numbers that are stored as summaries only, is returned in longer buckets; the bucket in the response is the one used. Of such numbers, the five minutes that the range ends in are left out.',
		enum: TIMESERIES_BUCKETS,
		example: '1h',
	})
	@IsOptional()
	@IsIn(TIMESERIES_BUCKETS)
	bucket?: TimeseriesBucket;

	@ApiPropertyOptional({
		description: 'Also return the last value stored before the range, which is the one the range starts with',
		type: 'boolean',
		default: false,
		example: true,
	})
	@IsOptional()
	// A query string has text only, and the implicit conversion of the app makes any text true, so it is read from the
	// original query
	@Transform(({ obj }: { obj: { include_previous?: unknown } }) =>
		obj.include_previous === 'true' ? true : obj.include_previous === 'false' ? false : obj.include_previous,
	)
	@IsBoolean()
	include_previous?: boolean;
}
