import { SecurityStatusModel } from '../models/security-status.model';

export interface AggregationResult {
	status: SecurityStatusModel;
	providerErrors: number;
	/** Alerts that can be neither raised nor ruled out, because a property that decides it has no known value */
	undecidedAlertIds: string[];
}

export interface SecurityAggregatorInterface {
	aggregate(): Promise<SecurityStatusModel>;
	aggregateWithErrors(): Promise<AggregationResult>;
}
