import { isUUID } from 'class-validator';
import { FastifyRequest as Request, FastifyReply as Response } from 'fastify';

import type { Multipart } from '@fastify/multipart';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiNoContentResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import { MULTIPART_MAX_FILE_SIZE_BYTES } from '../../../app.constants';
import { createExtensionLogger } from '../../../common/logger';
import { setLocationHeader } from '../../api/utils/location-header.utils';
import {
	ApiBadRequestResponse,
	ApiBinarySuccessResponse,
	ApiConflictResponse,
	ApiCreatedSuccessResponse,
	ApiInternalServerErrorResponse,
	ApiNotFoundResponse,
	ApiServiceUnavailableResponse,
	ApiSuccessResponse,
	ApiUnprocessableEntityResponse,
} from '../../swagger/decorators/api-documentation.decorator';
import {
	BUDDY_MODULE_API_TAG_NAME,
	BUDDY_MODULE_NAME,
	BUDDY_MODULE_PREFIX,
	STT_ALLOWED_MIME_TYPES,
} from '../buddy.constants';
import {
	BuddyAudioMissingException,
	BuddyAudioTooLargeException,
	BuddyAudioUnsupportedFormatException,
	BuddyAudioUploadTooManyPartsException,
	BuddyIdempotencyKeyInvalidException,
	BuddyMessageNotFoundException,
	BuddySttNotConfiguredException,
	BuddyTranscriptionEmptyException,
	BuddyTtsNotConfiguredException,
} from '../buddy.exceptions';
import { CreateConversationDto, ReqCreateConversationDto } from '../dto/create-conversation.dto';
import { ReqSendMessageDto } from '../dto/send-message.dto';
import { ConversationResponseModel, ConversationsResponseModel } from '../models/conversation-response.model';
import { MessageResponseModel, MessagesResponseModel } from '../models/message-response.model';
import { BuddyConversationService } from '../services/buddy-conversation.service';
import { BuddyDeferredMessageContent, hashBuddyAudioContent } from '../services/buddy-message-request.service';
import { SttProviderService } from '../services/stt-provider.service';
import { TtsProviderService } from '../services/tts-provider.service';

/**
 * An audio message has one recording and an optional idempotency key. The parser stops a request at a second file
 * and cuts each field at 1 KiB, so a request cannot stream more files or large fields without bound.
 */
const AUDIO_UPLOAD_LIMITS = { files: 1, fieldSize: 1024 };

/**
 * Fields are counted while reading rather than by the parser: its fields limit can end the request while the file is
 * being read, which then fails as a closed stream instead of the limit.
 */
const AUDIO_UPLOAD_MAX_FIELDS = 4;

/** What @fastify/multipart throws when a request passes the limits above */
const MULTIPART_LIMIT_ERROR_CODES = new Set(['FST_FILES_LIMIT', 'FST_PARTS_LIMIT']);

@ApiTags(BUDDY_MODULE_API_TAG_NAME)
@Controller('conversations')
export class BuddyConversationsController {
	private readonly logger = createExtensionLogger(BUDDY_MODULE_NAME, 'BuddyConversationsController');

	constructor(
		private readonly conversationService: BuddyConversationService,
		private readonly sttProviderService: SttProviderService,
		private readonly ttsProviderService: TtsProviderService,
	) {}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'List all conversations',
		description:
			'Retrieves a list of all buddy conversations, ordered by most recent first. Each conversation includes its metadata (ID, title, space, timestamps).',
		operationId: 'get-buddy-module-conversations',
	})
	@ApiSuccessResponse(ConversationsResponseModel, 'A list of conversations successfully retrieved.')
	@ApiQuery({
		name: 'space_id',
		required: false,
		type: 'string',
		description: 'Filter conversations by space ID',
	})
	@ApiBadRequestResponse('Invalid request parameters')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get()
	async findAll(@Query('space_id') spaceId?: string): Promise<ConversationsResponseModel> {
		this.logger.debug('Fetching all conversations');

		const conversations = await this.conversationService.findAll(spaceId);

		this.logger.debug(`Retrieved ${conversations.length} conversations`);

		const response = new ConversationsResponseModel();

		response.data = conversations;

		return response;
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Get a conversation',
		description:
			'Retrieves the metadata of a specific conversation by its unique ID (title, space, timestamps). Use GET /conversations/:id/messages to retrieve the messages.',
		operationId: 'get-buddy-module-conversation',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Conversation ID' })
	@ApiSuccessResponse(ConversationResponseModel, 'The conversation details were successfully retrieved.')
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Conversation not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id')
	async findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ConversationResponseModel> {
		this.logger.debug(`Fetching conversation id=${id}`);

		const conversation = await this.conversationService.findOneOrThrow(id);

		this.logger.debug(`Found conversation id=${conversation.id}`);

		const response = new ConversationResponseModel();

		response.data = conversation;

		return response;
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Get messages for a conversation',
		description: 'Retrieves all messages for a specific conversation in chronological order.',
		operationId: 'get-buddy-module-conversation-messages',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Conversation ID' })
	@ApiSuccessResponse(MessagesResponseModel, 'The conversation messages were successfully retrieved.')
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Conversation not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id/messages')
	async getMessages(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<MessagesResponseModel> {
		this.logger.debug(`Fetching messages for conversation id=${id}`);

		await this.conversationService.findOneOrThrow(id);

		const messages = await this.conversationService.getMessages(id);

		this.logger.debug(`Retrieved ${messages.length} messages for conversation id=${id}`);

		const response = new MessagesResponseModel();

		response.data = messages;

		return response;
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Start a new conversation',
		description:
			'Creates a new buddy conversation. Optionally provide a title and a space ID to scope the context. A Location header is provided with the URI of the newly created resource.',
		operationId: 'create-buddy-module-conversation',
	})
	@ApiBody({ type: ReqCreateConversationDto, description: 'The data required to create a new conversation' })
	@ApiCreatedSuccessResponse(
		ConversationResponseModel,
		'The conversation was successfully created.',
		'/api/v1/modules/buddy/conversations/123e4567-e89b-12d3-a456-426614174000',
	)
	@ApiBadRequestResponse('Invalid request data')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post()
	async create(
		@Body() body: ReqCreateConversationDto,
		@Res({ passthrough: true }) res: Response,
		@Req() req: Request,
	): Promise<ConversationResponseModel> {
		this.logger.debug('Incoming request to create a new conversation');

		const dto: CreateConversationDto = body.data ?? {};

		const conversation = await this.conversationService.create(dto.title, dto.spaceId);

		this.logger.debug(`Successfully created conversation id=${conversation.id}`);

		setLocationHeader(req, res, BUDDY_MODULE_PREFIX, 'conversations', conversation.id);

		const response = new ConversationResponseModel();

		response.data = conversation;

		return response;
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Send a message to the buddy',
		description:
			'Sends a user message to the buddy in a specific conversation. The buddy processes the message using the configured AI provider and returns a response. The user message and assistant response are both persisted. An optional idempotency key makes the send safe to repeat: the same key returns the stored reply instead of running the buddy again.',
		operationId: 'send-buddy-module-conversation-message',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Conversation ID' })
	@ApiBody({ type: ReqSendMessageDto, description: 'The message to send to the buddy' })
	@ApiCreatedSuccessResponse(MessageResponseModel, 'The message was sent and the buddy responded successfully.')
	@ApiBadRequestResponse('Invalid request data')
	@ApiNotFoundResponse('Conversation not found')
	@ApiConflictResponse('The message with this idempotency key is still being processed')
	@ApiUnprocessableEntityResponse('The idempotency key was already used for a different message')
	@ApiServiceUnavailableResponse('AI provider not configured')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post(':id/messages')
	async sendMessage(
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Body() body: ReqSendMessageDto,
	): Promise<MessageResponseModel> {
		this.logger.debug(`Incoming message for conversation id=${id}`);

		const assistantMessage = await this.conversationService.sendMessage(id, body.data.content, {
			idempotencyKey: body.data.idempotencyKey,
		});

		this.logger.debug(`Buddy responded in conversation id=${id}, message id=${assistantMessage.id}`);

		const response = new MessageResponseModel();

		response.data = assistantMessage;

		return response;
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Send an audio message to the buddy',
		description:
			'Uploads an audio file, transcribes it using the configured STT provider, and sends the transcribed text as a user message. Returns the assistant response. Accepts WAV, WebM, OGG, and MP3 audio formats (max 25 MB). An optional idempotency key makes the send safe to repeat: the same key with the same audio returns the stored reply without transcribing or running the buddy again.',
		operationId: 'send-buddy-module-conversation-audio-message',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Conversation ID' })
	@ApiConsumes('multipart/form-data')
	@ApiBody({
		description: 'Audio file to transcribe and send as a message',
		schema: {
			type: 'object',
			properties: {
				audio: {
					type: 'string',
					format: 'binary',
					description: 'Audio file (WAV, WebM, OGG, or MP3, max 25 MB). The only file of the request.',
				},
				idempotency_key: {
					type: 'string',
					format: 'uuid',
					description:
						'Client-generated UUID v4, sent once, before or after the file. A repeated send with the same key and the same audio returns the stored reply, 409 while the first send is still running, or the status of its failure. Other audio under the same key is rejected with 422. Keys expire after 24 hours.',
				},
			},
			required: ['audio'],
		},
	})
	@ApiCreatedSuccessResponse(MessageResponseModel, 'The audio was transcribed and the buddy responded successfully.')
	@ApiBadRequestResponse('No audio file provided, more than one file or too many fields, or an invalid idempotency key')
	@ApiNotFoundResponse('Conversation not found')
	@ApiConflictResponse('The message with this idempotency key is still being processed')
	@ApiUnprocessableEntityResponse('The idempotency key was already used for a different message')
	@ApiServiceUnavailableResponse('STT or AI provider not configured')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post(':id/audio')
	async sendAudioMessage(
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Req() req: Request,
	): Promise<MessageResponseModel> {
		this.logger.debug(`Incoming audio message for conversation id=${id}`);

		// Validate conversation exists before expensive STT transcription
		await this.conversationService.findOneOrThrow(id);

		// Fail fast if no STT provider is configured — avoids consuming the
		// multipart upload body only to reject it afterwards.
		if (!this.sttProviderService.isConfigured()) {
			throw new BuddySttNotConfiguredException();
		}

		const { buffer, mimeType, idempotencyKey } = await this.readAudioUpload(req);

		// Transcribed only once the key is claimed: a repeated key never reaches the STT provider
		const content: BuddyDeferredMessageContent = {
			hash: hashBuddyAudioContent(buffer, mimeType),
			resolve: async () => {
				const transcription = await this.sttProviderService.transcribe(buffer, mimeType);

				this.logger.debug(`Audio transcribed for conversation id=${id}: "${transcription.substring(0, 100)}..."`);

				if (!transcription.trim()) {
					throw new BuddyTranscriptionEmptyException();
				}

				return transcription;
			},
		};

		const assistantMessage = await this.conversationService.sendMessage(id, content, { idempotencyKey });

		this.logger.debug(`Buddy responded to audio in conversation id=${id}, message id=${assistantMessage.id}`);

		const response = new MessageResponseModel();

		response.data = assistantMessage;

		return response;
	}

	/**
	 * Reads the recording (the only file) and the optional idempotency key, in whichever order they arrive.
	 * Another file, more than AUDIO_UPLOAD_MAX_FIELDS fields, or a field longer than its fieldSize rejects the request.
	 */
	private async readAudioUpload(
		req: Request,
	): Promise<{ buffer: Buffer; mimeType: string; idempotencyKey: string | undefined }> {
		// @fastify/multipart augments FastifyRequest at runtime
		const parts = (
			req as Request & { parts: (options: { limits: typeof AUDIO_UPLOAD_LIMITS }) => AsyncIterableIterator<Multipart> }
		).parts({ limits: AUDIO_UPLOAD_LIMITS });

		let audio: { buffer: Buffer; mimeType: string } | undefined;
		let idempotencyKey: string | undefined;
		let keySeen = false;
		// Reported after the audio checks, so a request answers the same whatever order its parts come in
		let keyInvalid = false;
		let fields = 0;
		// The parser cuts a longer field at fieldSize without failing; reported after the audio checks too
		let fieldTruncated = false;

		try {
			for await (const part of parts) {
				if (part.type === 'file') {
					if (audio) {
						throw new BuddyAudioUploadTooManyPartsException();
					}

					if (!STT_ALLOWED_MIME_TYPES.includes(part.mimetype)) {
						throw new BuddyAudioUnsupportedFormatException();
					}

					// Read the file buffer (must call toBuffer before checking truncated)
					const buffer = await part.toBuffer();

					if (part.file.truncated) {
						throw new BuddyAudioTooLargeException(Math.round(MULTIPART_MAX_FILE_SIZE_BYTES / (1024 * 1024)));
					}

					audio = { buffer, mimeType: part.mimetype };

					continue;
				}

				fields += 1;

				if (fields > AUDIO_UPLOAD_MAX_FIELDS) {
					throw new BuddyAudioUploadTooManyPartsException();
				}

				if (part.valueTruncated) {
					fieldTruncated = true;
				}

				if (part.fieldname === 'idempotency_key') {
					// Only a missing key is optional; a second one would leave it unclear which applies
					if (keySeen || typeof part.value !== 'string' || !isUUID(part.value, '4')) {
						keyInvalid = true;
					} else {
						idempotencyKey = part.value;
					}

					keySeen = true;
				}
			}
		} catch (error) {
			if (error instanceof Error && MULTIPART_LIMIT_ERROR_CODES.has((error as Error & { code?: string }).code ?? '')) {
				throw new BuddyAudioUploadTooManyPartsException();
			}

			throw error;
		}

		if (!audio) {
			throw new BuddyAudioMissingException();
		}

		if (fieldTruncated) {
			throw new BuddyAudioUploadTooManyPartsException();
		}

		if (keyInvalid) {
			throw new BuddyIdempotencyKeyInvalidException();
		}

		return { ...audio, idempotencyKey };
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Get audio for a message',
		description:
			'Generates and returns audio (MP3 or WAV) for a specific assistant message using the configured TTS provider. Audio is cached for the session to avoid redundant synthesis.',
		operationId: 'get-buddy-module-conversation-message-audio',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Conversation ID' })
	@ApiParam({ name: 'messageId', type: 'string', description: 'Message ID' })
	@ApiBinarySuccessResponse(
		{
			'audio/mpeg': { type: 'string', format: 'binary' },
			'audio/wav': { type: 'string', format: 'binary' },
		},
		'Audio data for the message',
	)
	@ApiNotFoundResponse('Conversation or message not found')
	@ApiServiceUnavailableResponse('TTS provider not configured')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id/messages/:messageId/audio')
	async getMessageAudio(
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Param('messageId', new ParseUUIDPipe({ version: '4' })) messageId: string,
		@Res() res: Response,
	): Promise<void> {
		this.logger.debug(`Fetching audio for message id=${messageId} in conversation id=${id}`);

		// Validate conversation exists
		await this.conversationService.findOneOrThrow(id);

		// Find the message
		const message = await this.conversationService.findMessage(id, messageId);

		if (!message) {
			throw new BuddyMessageNotFoundException(messageId);
		}

		// Only generate audio for assistant messages
		if (message.role !== 'assistant') {
			throw new BuddyMessageNotFoundException(messageId);
		}

		if (!this.ttsProviderService.isConfigured()) {
			throw new BuddyTtsNotConfiguredException();
		}

		const { buffer, contentType } = await this.ttsProviderService.synthesize(message.content, messageId);

		void res.header('Content-Type', contentType);
		void res.header('Content-Length', String(buffer.length));
		void res.header('Cache-Control', 'private, max-age=300');
		void res.send(buffer);
	}

	@ApiOperation({
		tags: [BUDDY_MODULE_API_TAG_NAME],
		summary: 'Delete a conversation',
		description: 'Deletes a specific conversation and all associated messages. This action is irreversible.',
		operationId: 'delete-buddy-module-conversation',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Conversation ID' })
	@ApiNoContentResponse({ description: 'Conversation deleted successfully' })
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Conversation not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Delete(':id')
	@HttpCode(204)
	async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
		this.logger.debug(`Incoming request to delete conversation id=${id}`);

		await this.conversationService.remove(id);

		this.logger.debug(`Successfully deleted conversation id=${id}`);
	}
}
