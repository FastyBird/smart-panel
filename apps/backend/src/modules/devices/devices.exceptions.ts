export class DevicesException extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DevicesException';
	}
}

export class DevicesNotFoundException extends DevicesException {
	constructor(message: string) {
		super(message);
		this.name = 'DevicesNotFoundException';
	}
}

export class DevicesValidationException extends DevicesException {
	constructor(message: string) {
		super(message);
		this.name = 'DevicesValidationException';
	}
}

export class DevicesNotAllowedException extends DevicesException {
	constructor(message: string) {
		super(message);
		this.name = 'DevicesNotAllowedException';
	}
}

/**
 * A caller's ChannelPropertyUpdateOptions.precondition rejected the stored row it was evaluated on, so
 * the update wrote nothing. Not a validation failure of the payload: the row changed underneath the
 * caller, and the caller decides whether that is an error.
 */
export class DevicesPreconditionFailedException extends DevicesException {
	constructor(message: string) {
		super(message);
		this.name = 'DevicesPreconditionFailedException';
	}
}
