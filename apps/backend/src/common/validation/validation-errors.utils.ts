import type { ValidationError } from 'class-validator';

/**
 * Describes class-validator errors by property path and failed constraint names only. The errors themselves carry
 * `target` and `value` (a raw token or password), which must never reach a log.
 * ESLint refuses `JSON.stringify` of validation errors; use this instead.
 */
export const describeValidationErrors = (errors: ValidationError[], parent = ''): string =>
	errors
		.map((error) => {
			const path = parent ? `${parent}.${error.property}` : error.property;
			const own = error.constraints ? [`${path}: ${Object.keys(error.constraints).join(', ')}`] : [];
			const nested = error.children?.length ? [describeValidationErrors(error.children, path)] : [];

			return [...own, ...nested].join('; ');
		})
		.filter((line) => line.length > 0)
		.join('; ');
