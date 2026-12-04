import type { IWizardOptionValue, IWizardRow, IWizardRowOption } from './device-wizard.types';

/** The chosen value of an option, or its default while the user has not chosen one. */
export const rowOptionValue = (option: IWizardRowOption, values: Record<string, IWizardOptionValue> | undefined): IWizardOptionValue =>
	values?.[option.key] ?? option.default;

/** The row's options that currently apply: those without a condition, or whose condition holds. */
export const visibleRowOptions = (row: IWizardRow, values: Record<string, IWizardOptionValue> | undefined): IWizardRowOption[] => {
	const options = row.options ?? [];

	return options.filter((option) => {
		// Chains are not supported: the controlling option must itself be unconditional.
		const condition = option.visibleWhen;

		if (!condition) {
			return true;
		}

		const controller = options.find((item) => item.key === condition.key);

		return (controller ? rowOptionValue(controller, values) : values?.[condition.key]) === condition.equals;
	});
};
