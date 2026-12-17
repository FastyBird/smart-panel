import { Type } from 'class-transformer';
import { IsInt, IsString, MinLength, ValidateNested, validate } from 'class-validator';
import 'reflect-metadata';

import { toInstance } from '../utils/transform.utils';

import { describeValidationErrors } from './validation-errors.utils';

class CredentialsDto {
	@IsString()
	@MinLength(50)
	password: string;
}

class AccountDto {
	@IsInt()
	age: unknown;

	@ValidateNested()
	@Type(() => CredentialsDto)
	credentials: CredentialsDto;

	@ValidateNested({ each: true })
	@Type(() => CredentialsDto)
	history: CredentialsDto[];
}

const validateAccount = (secret: string) =>
	validate(
		toInstance(
			AccountDto,
			{ age: secret, credentials: { password: secret }, history: [{ password: secret }] },
			{ excludeExtraneousValues: false },
		),
	);

describe('describeValidationErrors', () => {
	it('names the property path and the failed constraints, also of nested objects and lists', async () => {
		expect(describeValidationErrors(await validateAccount('hunter2'))).toBe(
			'age: isInt; credentials.password: minLength; history.0.password: minLength',
		);
	});

	it('never contains a submitted value', async () => {
		const secret = 'sk-live-0123456789';
		const errors = await validateAccount(secret);

		// The errors themselves do carry it, which is why they must not be logged.
		expect(JSON.stringify(errors)).toContain(secret);
		expect(describeValidationErrors(errors)).not.toContain(secret);
	});

	it('returns an empty string without errors', () => {
		expect(describeValidationErrors([])).toBe('');
	});
});
