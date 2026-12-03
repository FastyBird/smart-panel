/** The form's messages, merged into the admin's i18n under `exampleExtension` when the extension installs */
export const exampleExtensionMessages = {
	'en-US': {
		sections: {
			connection: {
				title: 'Connection',
				description: 'Where the example extension sends its requests.',
			},
		},
		fields: {
			endpoint: {
				label: 'Endpoint',
				placeholder: 'https://example.com/api',
				invalid: 'Enter a full URL, such as https://example.com/api.',
			},
			apiToken: {
				label: 'API token',
				help: 'Stored on the server and never shown again. Replace it to change it.',
			},
		},
		messages: {
			notSaved: 'The settings could not be saved. Try again.',
		},
		test: {
			ok: 'The endpoint answered (HTTP {status}).',
			noEndpoint: 'Enter an endpoint to test.',
			tokenRequired: 'The saved token is sent only to the saved endpoint. Enter the token again to test this one.',
			insecure: 'The API token is sent only over HTTPS. Use an https:// endpoint, or remove the token to test without it.',
			blocked: 'This address is not allowed: use a LAN or internet address, not a loopback or link-local one.',
			unreachable: 'The endpoint could not be reached.',
			rejected: 'The endpoint answered with HTTP {status}.',
			failed: 'The connection could not be tested. Try again.',
		},
	},
};
