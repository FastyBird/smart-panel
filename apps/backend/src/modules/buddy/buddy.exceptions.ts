import {
	BadRequestException,
	ConflictException,
	GatewayTimeoutException,
	HttpException,
	InternalServerErrorException,
	NotFoundException,
	PayloadTooLargeException,
	ServiceUnavailableException,
	UnprocessableEntityException,
	UnsupportedMediaTypeException,
} from '@nestjs/common';

import { BUDDY_MESSAGE_REQUEST_FAILED_CODE } from './buddy.constants';

export class BuddyProviderNotConfiguredException extends ServiceUnavailableException {
	constructor() {
		super('No AI provider is configured. Configure an AI provider in admin settings to enable chat.');
	}
}

export class BuddyProviderTimeoutException extends GatewayTimeoutException {
	constructor() {
		super('AI provider timeout. The provider did not respond in time.');
	}
}

export class BuddyConversationNotFoundException extends NotFoundException {
	constructor(id: string) {
		super(`Conversation with ID "${id}" was not found.`);
	}
}

export class BuddySuggestionNotFoundException extends NotFoundException {
	constructor(id: string) {
		super(`Suggestion with ID "${id}" was not found.`);
	}
}

export class BuddyProviderErrorException extends InternalServerErrorException {
	constructor(detail?: string) {
		super(detail ? `AI provider error: ${detail}` : 'AI provider encountered an error. Please try again later.');
	}
}

export class BuddyTtsNotConfiguredException extends ServiceUnavailableException {
	constructor() {
		super('No TTS provider is configured. Configure a TTS provider in admin settings to enable voice output.');
	}
}

export class BuddyMessageNotFoundException extends NotFoundException {
	constructor(id: string) {
		super(`Message with ID "${id}" was not found.`);
	}
}

export class BuddySttNotConfiguredException extends ServiceUnavailableException {
	constructor() {
		super('No STT provider is configured. Configure an STT provider in admin settings to enable voice input.');
	}
}

export class BuddyAudioTooLargeException extends PayloadTooLargeException {
	constructor(maxSizeMb: number) {
		super(`Audio file exceeds maximum allowed size of ${maxSizeMb} MB.`);
	}
}

export class BuddyAudioUnsupportedFormatException extends UnsupportedMediaTypeException {
	constructor() {
		super('Unsupported audio format. Accepted formats: WAV, WebM, OGG, MP3.');
	}
}

export class BuddyAudioMissingException extends BadRequestException {
	constructor() {
		super('No audio file provided. Upload an audio file in the "audio" field.');
	}
}

export class BuddyAudioUploadTooManyPartsException extends BadRequestException {
	constructor() {
		super('An audio message takes one audio file and an optional idempotency key, with fields of at most 1 KiB.');
	}
}

export class BuddyTranscriptionEmptyException extends BadRequestException {
	constructor() {
		super('No speech was detected in the audio. Please try again and speak clearly.');
	}
}

export class BuddySttProviderErrorException extends InternalServerErrorException {
	constructor(detail?: string) {
		super(detail ? `STT provider error: ${detail}` : 'STT provider encountered an error. Please try again later.');
	}
}

export class BuddySttProviderTimeoutException extends GatewayTimeoutException {
	constructor() {
		super('STT provider timeout. The provider did not respond in time.');
	}
}

export class BuddyTtsProviderErrorException extends InternalServerErrorException {
	constructor(detail?: string) {
		super(detail ? `TTS provider error: ${detail}` : 'TTS provider encountered an error. Please try again later.');
	}
}

export class BuddyTtsProviderTimeoutException extends GatewayTimeoutException {
	constructor() {
		super('TTS provider timeout. The provider did not respond in time.');
	}
}

export class BuddyMessageInProgressException extends ConflictException {
	constructor() {
		super('This message is still being processed.');
	}
}

export class BuddyIdempotencyKeyReusedException extends UnprocessableEntityException {
	constructor() {
		super('The idempotency key was already used for a different message.');
	}
}

/** The same shape the validation pipe gives the key of a text message */
export class BuddyIdempotencyKeyInvalidException extends BadRequestException {
	constructor() {
		super(['[{"field":"idempotency_key","reason":"Idempotency key must be a valid UUID v4, sent once."}]']);
	}
}

export class BuddyMessageRequestFailedException extends HttpException {
	/** @param actionsMayHaveRun whether sending the message again may repeat actions of the failed send */
	constructor(
		status: number,
		readonly actionsMayHaveRun: boolean,
		message = 'The message could not be processed.',
	) {
		// An object, not a string: the HTTP exception filter sends it unchanged as the JSON body
		super(
			{
				statusCode: status,
				code: BUDDY_MESSAGE_REQUEST_FAILED_CODE,
				message: actionsMayHaveRun ? `${message} Some of its actions may already have run.` : message,
				actions_may_have_run: actionsMayHaveRun,
			},
			status,
		);
	}
}
