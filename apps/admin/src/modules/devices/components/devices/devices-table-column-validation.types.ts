import type { IDevice } from '../../store/devices.store.types';

export interface IDevicesTableColumnValidationProps {
	device: IDevice;
	/** Shows only the Invalid tag with its issues, for a cell that carries the validation beside another value */
	issuesOnly?: boolean;
}
