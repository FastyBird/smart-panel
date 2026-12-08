export interface IDevicesRowActionsProps {
	/** What the row holds, for the buttons' test ids (`edit-device`, `more-device`, `remove-device`) */
	kind: 'device' | 'channel' | 'property';
	/** The row's name, for the buttons' accessible names ("Edit Living room lamp") */
	name: string;
	/** Adds a Detail item above Delete, for rows whose record has its own page */
	withDetail?: boolean;
}
