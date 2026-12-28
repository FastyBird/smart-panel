import type { IRelayStatus } from '../store/relay-status.store.types';

export interface IRelayStatusChipProps {
	status: IRelayStatus | null;
	/** The status could not be refreshed, so it is only the last known one. */
	stale?: boolean;
	/** Say how many live views are open of the most allowed */
	sessions?: boolean;
}
