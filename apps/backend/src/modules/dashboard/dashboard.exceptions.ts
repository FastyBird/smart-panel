export class DashboardException extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DashboardException';
	}
}

export class DashboardNotFoundException extends DashboardException {
	constructor(message: string) {
		super(message);
		this.name = 'DashboardNotFoundException';
	}
}

export class DashboardValidationException extends DashboardException {
	constructor(message: string) {
		super(message);
		this.name = 'DashboardValidationException';
	}
}

/**
 * A creation with the identifier of a page that already exists.
 */
export class DashboardAlreadyExistsException extends DashboardException {
	constructor(message: string) {
		super(message);
		this.name = 'DashboardAlreadyExistsException';
	}
}

/**
 * A write based on a page revision the page no longer holds: another client changed the page since it was read.
 */
export class DashboardRevisionConflictException extends DashboardException {
	constructor(message: string) {
		super(message);
		this.name = 'DashboardRevisionConflictException';
	}
}
