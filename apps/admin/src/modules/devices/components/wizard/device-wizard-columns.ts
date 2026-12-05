import { type ComputedRef, type MaybeRefOrGetter, type Ref, computed, toValue } from 'vue';

import { useElementSize } from '@vueuse/core';

import type { IWizardColumn } from './device-wizard.types';

/** Room an adapter column takes when it declares neither a width nor a minimum width. */
export const WIZARD_COLUMN_DEFAULT_WIDTH = 150;

export const wizardColumnWidth = (column: Pick<IWizardColumn, 'width' | 'minWidth'>): number =>
	column.width ?? column.minWidth ?? WIZARD_COLUMN_DEFAULT_WIDTH;

export interface IWizardTableFitInput {
	/** Width the table may take; 0 or less when it is not measured yet. */
	available: number;
	/** The shell's own columns, without the identifier. */
	baseWidth: number;
	identifierWidth: number;
	identifierPriority?: 'low';
	columns: IWizardColumn[];
}

export interface IWizardTableFit {
	columns: IWizardColumn[];
	/** The identifier column is dropped and the identifier is shown under the name instead. */
	identifierInline: boolean;
}

/**
 * Drops the low-priority columns, the identifier among them when the adapter marks it low, once the table no longer fits
 * its card. Whatever still does not fit scrolls inside the card with the name pinned.
 */
export const fitWizardColumns = (input: IWizardTableFitInput): IWizardTableFit => {
	const full = input.columns.reduce((width, column) => width + wizardColumnWidth(column), input.baseWidth + input.identifierWidth);

	if (input.available <= 0 || input.available >= full) {
		return { columns: input.columns, identifierInline: false };
	}

	return {
		columns: input.columns.filter((column) => column.priority !== 'low'),
		identifierInline: input.identifierPriority === 'low',
	};
};

export const useWizardTableFit = (
	target: Ref<HTMLElement | null | undefined>,
	options: {
		baseWidth: MaybeRefOrGetter<number>;
		identifierWidth: number;
		identifierPriority: MaybeRefOrGetter<'low' | undefined>;
		columns: MaybeRefOrGetter<IWizardColumn[]>;
	}
): ComputedRef<IWizardTableFit> => {
	const { width } = useElementSize(target);

	return computed<IWizardTableFit>(() =>
		fitWizardColumns({
			available: width.value,
			baseWidth: toValue(options.baseWidth),
			identifierWidth: options.identifierWidth,
			identifierPriority: toValue(options.identifierPriority),
			columns: toValue(options.columns),
		})
	);
};
