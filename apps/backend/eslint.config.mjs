// @ts-check
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import eslint from '@eslint/js';

export default tseslint.config(
	{
		ignores: ['eslint.config.mjs', 'src/openapi.d.ts', 'src/migrations/*', 'src/spec/*'],
	},
	eslint.configs.recommended,
	...tseslint.configs.recommendedTypeChecked,
	eslintPluginPrettierRecommended,
	{
		languageOptions: {
			globals: {
				...globals.node,
				...globals.jest,
			},
			ecmaVersion: 5,
			sourceType: 'module',
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
	},
	{
		rules: {
			'@typescript-eslint/no-explicit-any': 'off',
			'@typescript-eslint/no-floating-promises': 'warn',
			'@typescript-eslint/no-unsafe-argument': 'warn',
			'comma-dangle': ['error', 'always-multiline'],
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			'no-useless-assignment': 'warn',
			'preserve-caught-error': 'warn',
		},
	},
	{
		files: ['src/**/*.ts'],
		ignores: ['src/**/*.spec.ts'],
		rules: {
			// A class-validator error carries the submitted `value` and `target`, which can hold passwords and tokens.
			'no-restricted-syntax': [
				'error',
				{
					selector:
						'CallExpression[callee.object.name="JSON"][callee.property.name="stringify"] > Identifier.arguments[name=/errors$/i]',
					message: 'Validation errors contain the submitted data; use describeValidationErrors() instead.',
				},
			],
		},
	},
);
