import { type ComputedRef, type Reactive, type Ref, computed, reactive, ref } from 'vue';

import type { DevicesModuleDeviceCategory } from '../../../openapi.constants';
import { rowOptionValue, visibleRowOptions } from '../components/wizard/device-wizard-options';
import type { IWizardAdoptSelection, IWizardOptionValue, IWizardRow, IWizardStep } from '../components/wizard/device-wizard.types';

export interface IUseDeviceWizardState {
	activeStep: Ref<IWizardStep>;
	activeStepIndex: ComputedRef<number>;
	selected: Reactive<Record<string, boolean>>;
	nameByKey: Reactive<Record<string, string>>;
	categoryByKey: Reactive<Record<string, DevicesModuleDeviceCategory | null>>;
	optionsByKey: Reactive<Record<string, Record<string, IWizardOptionValue>>>;
	adoptableRows: ComputedRef<IWizardRow[]>;
	selectedRows: ComputedRef<IWizardRow[]>;
	canContinue: ComputedRef<boolean>;
	allSelected: ComputedRef<boolean>;
	someSelected: ComputedRef<boolean>;
	toggleAll: (value: boolean) => void;
	toggleRows: (keys: string[], value: boolean) => void;
	reconcile: (rows: IWizardRow[]) => void;
	reset: () => void;
	buildSelection: (reviewedRows?: readonly IWizardRow[]) => IWizardAdoptSelection[];
}

export const STEP_ORDER: IWizardStep[] = ['discover', 'select', 'confirm', 'results'];

export const useDeviceWizardState = (rows: Ref<IWizardRow[]> | ComputedRef<IWizardRow[]> = ref([])): IUseDeviceWizardState => {
	const selected = reactive<Record<string, boolean>>({});
	const nameByKey = reactive<Record<string, string>>({});
	const categoryByKey = reactive<Record<string, DevicesModuleDeviceCategory | null>>({});

	const optionsByKey = reactive<Record<string, Record<string, IWizardOptionValue>>>({});

	// Rows observed on the previous reconcile, used to detect status transitions.
	const previousRows = ref<IWizardRow[]>([]);

	// Keys that have been seen in the `ready` state at least once. Guards against
	// re-selecting a device the user deliberately deselected: without it, every poll
	// that reports the device as still `ready` would flip the checkbox back on.
	const everReady = new Set<string>();

	const activeStep = ref<IWizardStep>('discover');

	// Discover → Select → Confirm → Results
	const activeStepIndex = computed<number>(() => STEP_ORDER.indexOf(activeStep.value));

	const adoptableRows = computed<IWizardRow[]>(() => rows.value.filter((item) => item.adoptable));

	const selectedRows = computed<IWizardRow[]>(() => adoptableRows.value.filter((item) => selected[item.key] === true));

	const canContinue = computed<boolean>(() => {
		if (selectedRows.value.length === 0) {
			return false;
		}

		return selectedRows.value.every((item) => {
			const name = nameByKey[item.key];
			const category = categoryByKey[item.key];

			return typeof name === 'string' && name.trim().length > 0 && category !== null && category !== undefined;
		});
	});

	const allSelected = computed<boolean>(() => adoptableRows.value.length > 0 && adoptableRows.value.every((item) => selected[item.key] === true));

	const someSelected = computed<boolean>(() => adoptableRows.value.some((item) => selected[item.key] === true));

	const toggleRows = (keys: string[], value: boolean): void => {
		const adoptableKeys = new Set(adoptableRows.value.map((item) => item.key));

		for (const key of keys) {
			if (adoptableKeys.has(key)) {
				selected[key] = value;
			}
		}
	};

	const toggleAll = (value: boolean): void => {
		toggleRows(
			adoptableRows.value.map((item) => item.key),
			value
		);
	};

	const buildSelection = (reviewedRows?: readonly IWizardRow[]): IWizardAdoptSelection[] =>
		(reviewedRows ? reviewedRows.filter((item) => item.adoptable && selected[item.key]) : selectedRows.value).map((item) => {
			const selection: IWizardAdoptSelection = {
				key: item.key,
				name: (nameByKey[item.key] ?? item.suggestedName).trim(),
				category: categoryByKey[item.key] as DevicesModuleDeviceCategory,
			};

			if (item.options?.length) {
				const values = optionsByKey[item.key];

				selection.options = Object.fromEntries(visibleRowOptions(item, values).map((option) => [option.key, rowOptionValue(option, values)]));
			}

			return selection;
		});

	const reconcile = (rows: IWizardRow[]): void => {
		for (const row of rows) {
			const previous = previousRows.value.find((item) => item.key === row.key);

			const selectedByDefault = row.selectedByDefault ?? row.status === 'ready';
			const firstTimeReady = row.status === 'ready' && selectedByDefault && !everReady.has(row.key);
			const becameAlreadyRegistered = previous !== undefined && previous.status !== 'already_registered' && row.status === 'already_registered';
			const becameAdoptable = previous !== undefined && !previous.adoptable && row.adoptable;

			// Pre-select ready devices on first sight and on their first transition to ready,
			// but never resurrect a selection the user cleared.
			if (selected[row.key] === undefined || firstTimeReady) {
				selected[row.key] = selectedByDefault;
			} else if (becameAlreadyRegistered) {
				// The background connector adopted this device mid-session. Updating it is now
				// an explicit opt-in rather than the default.
				selected[row.key] = false;
			}

			// Fill the editable name from the adapter's suggestion. Refresh it when a device
			// finishes inspection while the field still shows the raw identifier placeholder —
			// otherwise an `already_registered` device would keep the placeholder and overwrite
			// the existing registered name on update.
			if (nameByKey[row.key] === undefined || (becameAdoptable && nameByKey[row.key] === row.identifier)) {
				nameByKey[row.key] = row.suggestedName;
			}

			// Fill in a late-arriving suggestion, but never overwrite a real choice.
			if (categoryByKey[row.key] === undefined || (categoryByKey[row.key] === null && row.suggestedCategory !== null)) {
				categoryByKey[row.key] = row.suggestedCategory;
			}

			// Fill option defaults, also for options that appear on a later reconcile, but never overwrite a choice.
			for (const option of row.options ?? []) {
				const values = (optionsByKey[row.key] ??= {});

				if (values[option.key] === undefined) {
					values[option.key] = option.default;
				}
			}

			if (row.status === 'ready') {
				everReady.add(row.key);
			}
		}

		previousRows.value = rows.slice();
	};

	const reset = (): void => {
		for (const key of Object.keys(selected)) {
			delete selected[key];
		}

		for (const key of Object.keys(nameByKey)) {
			delete nameByKey[key];
		}

		for (const key of Object.keys(categoryByKey)) {
			delete categoryByKey[key];
		}

		for (const key of Object.keys(optionsByKey)) {
			delete optionsByKey[key];
		}

		everReady.clear();
		previousRows.value = [];
	};

	return {
		activeStep,
		activeStepIndex,
		selected,
		nameByKey,
		categoryByKey,
		optionsByKey,
		adoptableRows,
		selectedRows,
		canContinue,
		allSelected,
		someSelected,
		toggleAll,
		toggleRows,
		reconcile,
		reset,
		buildSelection,
	};
};
