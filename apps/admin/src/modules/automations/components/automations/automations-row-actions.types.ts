import type { IAutomation } from '../../store/automations.store.types';

export interface IAutomationsRowActionsProps {
	automation: IAutomation;
	exporting?: boolean;
}
