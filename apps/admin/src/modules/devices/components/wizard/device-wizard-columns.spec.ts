import { describe, expect, it } from 'vitest';

import { WIZARD_COLUMN_DEFAULT_WIDTH, fitWizardColumns, wizardColumnWidth } from './device-wizard-columns';
import type { IWizardColumn } from './device-wizard.types';

const columns: IWizardColumn[] = [
	{ key: 'kind', label: 'Type', steps: ['select'], width: 120, priority: 'low' },
	{ key: 'mapping', label: 'Mapping', steps: ['select'], minWidth: 140 },
	{ key: 'streams', label: 'Streams', steps: ['select'], minWidth: 160 },
];

// 600 base + 150 identifier + 420 columns
const FULL = 1170;

describe('fitWizardColumns', () => {
	it('measures a column by its width, then its minimum width, then the default', () => {
		expect(wizardColumnWidth({ width: 120, minWidth: 200 })).toBe(120);
		expect(wizardColumnWidth({ minWidth: 200 })).toBe(200);
		expect(wizardColumnWidth({})).toBe(WIZARD_COLUMN_DEFAULT_WIDTH);
	});

	it('keeps every column while the table is not measured yet', () => {
		const fit = fitWizardColumns({ available: 0, baseWidth: 600, identifierWidth: 150, identifierPriority: 'low', columns });

		expect(fit).toEqual({ columns, identifierInline: false });
	});

	it('keeps every column when the whole table fits', () => {
		const fit = fitWizardColumns({ available: FULL, baseWidth: 600, identifierWidth: 150, identifierPriority: 'low', columns });

		expect(fit.columns.map((column) => column.key)).toEqual(['kind', 'mapping', 'streams']);
		expect(fit.identifierInline).toBe(false);
	});

	it('drops the low-priority columns and folds a low-priority identifier under the name when it does not fit', () => {
		const fit = fitWizardColumns({ available: FULL - 1, baseWidth: 600, identifierWidth: 150, identifierPriority: 'low', columns });

		expect(fit.columns.map((column) => column.key)).toEqual(['mapping', 'streams']);
		expect(fit.identifierInline).toBe(true);
	});

	it('keeps an identifier the adapter did not mark low', () => {
		const fit = fitWizardColumns({ available: 700, baseWidth: 600, identifierWidth: 150, columns });

		expect(fit.columns.map((column) => column.key)).toEqual(['mapping', 'streams']);
		expect(fit.identifierInline).toBe(false);
	});
});
