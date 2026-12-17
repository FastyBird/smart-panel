import { FastifyRequest as Request } from 'fastify';
import { Readable } from 'node:stream';

import { BadRequestException } from '@nestjs/common';

import {
	BuddyAudioMissingException,
	BuddyAudioUnsupportedFormatException,
	BuddyAudioUploadTooManyPartsException,
	BuddyConversationNotFoundException,
	BuddySttNotConfiguredException,
	BuddyTranscriptionEmptyException,
} from '../buddy.exceptions';
import { BuddyConversationService } from '../services/buddy-conversation.service';
import { BuddyDeferredMessageContent, hashBuddyAudioContent } from '../services/buddy-message-request.service';
import { SttProviderService } from '../services/stt-provider.service';
import { TtsProviderService } from '../services/tts-provider.service';

import { BuddyConversationsController } from './buddy-conversations.controller';

const KEY = '5b2f8f0e-4b8c-4f43-9a38-2d3f1c0a7e11';
const AUDIO = Buffer.from([82, 73, 70, 70, 1, 2, 3, 4]);

type Part =
	| { type: 'field'; fieldname: string; value: unknown; valueTruncated?: boolean }
	| { type: 'file'; fieldname: string; mimetype: string; bytes: Buffer };

const audioPart = (bytes: Buffer = AUDIO, mimetype = 'audio/wav'): Part => ({
	type: 'file',
	fieldname: 'audio',
	mimetype,
	bytes,
});

const keyPart = (value: unknown = KEY): Part => ({ type: 'field', fieldname: 'idempotency_key', value });

/** A request whose multipart parts arrive in the given order, as @fastify/multipart yields them */
const multipartRequest = (parts: Part[]): Request & { drained: string[] } => {
	const drained: string[] = [];

	const toMultipart = (part: Part): unknown => {
		if (part.type === 'field') {
			return part;
		}

		const stream = Readable.from([part.bytes]);
		const resume = stream.resume.bind(stream) as () => Readable;

		stream.resume = () => {
			drained.push(part.fieldname);

			return resume();
		};

		const file = Object.assign(stream, { truncated: false });

		return {
			type: 'file',
			fieldname: part.fieldname,
			mimetype: part.mimetype,
			file,
			toBuffer: (): Promise<Buffer> => {
				drained.push(part.fieldname);

				return Promise.resolve(part.bytes);
			},
		};
	};

	const iterate = async function* (): AsyncGenerator<unknown> {
		for (const part of parts) {
			yield await Promise.resolve(toMultipart(part));
		}
	};

	return { parts: () => iterate(), drained } as unknown as Request & { drained: string[] };
};

describe('BuddyConversationsController audio messages', () => {
	let controller: BuddyConversationsController;
	let conversationService: {
		findOneOrThrow: jest.Mock;
		sendMessage: jest.Mock<Promise<unknown>, [string, BuddyDeferredMessageContent, unknown]>;
	};
	let sttProviderService: { isConfigured: jest.Mock; transcribe: jest.Mock };

	const sentContent = (): BuddyDeferredMessageContent => conversationService.sendMessage.mock.calls[0][1];

	beforeEach(() => {
		conversationService = {
			findOneOrThrow: jest.fn().mockResolvedValue({ id: 'conv-1' }),
			sendMessage: jest
				.fn<Promise<unknown>, [string, BuddyDeferredMessageContent, unknown]>()
				.mockResolvedValue({ id: 'm-1', role: 'assistant', content: 'Done' }),
		};
		sttProviderService = {
			isConfigured: jest.fn().mockReturnValue(true),
			transcribe: jest.fn().mockResolvedValue('Turn on the light'),
		};

		controller = new BuddyConversationsController(
			conversationService as unknown as BuddyConversationService,
			sttProviderService as unknown as SttProviderService,
			{} as TtsProviderService,
		);
	});

	it.each([
		['before the file', () => [keyPart(), audioPart()]],
		['after the file', () => [audioPart(), keyPart()]],
	])('passes the idempotency key sent %s with the hash of the audio', async (_label, parts) => {
		const response = await controller.sendAudioMessage('conv-1', multipartRequest(parts()));

		expect(response.data).toEqual(expect.objectContaining({ id: 'm-1' }));
		expect(conversationService.sendMessage).toHaveBeenCalledWith(
			'conv-1',
			expect.objectContaining({ hash: hashBuddyAudioContent(AUDIO, 'audio/wav') }),
			{ idempotencyKey: KEY },
		);
	});

	it('sends without a key when none is given', async () => {
		await controller.sendAudioMessage('conv-1', multipartRequest([audioPart()]));

		expect(conversationService.sendMessage).toHaveBeenCalledWith('conv-1', expect.any(Object), {
			idempotencyKey: undefined,
		});
	});

	it('transcribes only when the service resolves the content', async () => {
		await controller.sendAudioMessage('conv-1', multipartRequest([keyPart(), audioPart()]));

		expect(sttProviderService.transcribe).not.toHaveBeenCalled();

		await expect(sentContent().resolve()).resolves.toBe('Turn on the light');
		expect(sttProviderService.transcribe).toHaveBeenCalledWith(AUDIO, 'audio/wav');
	});

	it('rejects an empty transcription when the content is resolved', async () => {
		sttProviderService.transcribe.mockResolvedValue('   ');

		await controller.sendAudioMessage('conv-1', multipartRequest([keyPart(), audioPart()]));

		await expect(sentContent().resolve()).rejects.toBeInstanceOf(BuddyTranscriptionEmptyException);
	});

	it.each([
		['not a UUID', [keyPart('not-a-uuid'), audioPart()]],
		['a UUID that is not v4', [keyPart('5b2f8f0e-4b8c-1f43-9a38-2d3f1c0a7e11'), audioPart()]],
		['empty', [keyPart(''), audioPart()]],
		['sent twice', [keyPart(), audioPart(), keyPart()]],
	])('rejects an idempotency key that is %s with 400', async (_label, parts) => {
		const error = await controller.sendAudioMessage('conv-1', multipartRequest(parts)).catch((e: unknown) => e);

		expect(error).toBeInstanceOf(BadRequestException);
		expect(JSON.stringify((error as BadRequestException).getResponse())).toContain('idempotency_key');
		expect(JSON.stringify((error as BadRequestException).getResponse())).not.toContain('not-a-uuid');
		expect(conversationService.sendMessage).not.toHaveBeenCalled();
	});

	it.each([
		['before', (bad: Part) => [keyPart('not-a-uuid'), bad]],
		['after', (bad: Part) => [bad, keyPart('not-a-uuid')]],
	])('checks the audio before an invalid key sent %s it', async (_label, parts) => {
		await expect(
			controller.sendAudioMessage('conv-1', multipartRequest(parts(audioPart(AUDIO, 'text/plain')))),
		).rejects.toBeInstanceOf(BuddyAudioUnsupportedFormatException);
		await expect(
			controller.sendAudioMessage('conv-1', multipartRequest([keyPart('not-a-uuid')])),
		).rejects.toBeInstanceOf(BuddyAudioMissingException);
	});

	it('rejects a request without audio with 400', async () => {
		await expect(controller.sendAudioMessage('conv-1', multipartRequest([keyPart()]))).rejects.toBeInstanceOf(
			BuddyAudioMissingException,
		);
		expect(conversationService.sendMessage).not.toHaveBeenCalled();
	});

	it('rejects an unsupported audio format with 415', async () => {
		await expect(
			controller.sendAudioMessage('conv-1', multipartRequest([keyPart(), audioPart(AUDIO, 'text/plain')])),
		).rejects.toBeInstanceOf(BuddyAudioUnsupportedFormatException);
		expect(conversationService.sendMessage).not.toHaveBeenCalled();
	});

	it('rejects a second file without reading it', async () => {
		const req = multipartRequest([
			audioPart(),
			{ type: 'file', fieldname: 'extra', mimetype: 'audio/wav', bytes: Buffer.from([9, 9, 9]) },
			keyPart(),
		]);

		await expect(controller.sendAudioMessage('conv-1', req)).rejects.toBeInstanceOf(
			BuddyAudioUploadTooManyPartsException,
		);
		expect(req.drained).toEqual(['audio']);
		expect(conversationService.sendMessage).not.toHaveBeenCalled();
	});

	it('bounds the files and fields the parser reads', async () => {
		const parts = jest.fn(() => multipartRequest([audioPart()]).parts());

		await controller.sendAudioMessage('conv-1', { parts } as unknown as Request);

		expect(parts).toHaveBeenCalledWith({ limits: { files: 1, fieldSize: 1024 } });
	});

	it('rejects a fifth field before reading the recording', async () => {
		const extra = (i: number): Part => ({ type: 'field', fieldname: `extra_${i}`, value: 'x' });
		const req = multipartRequest([keyPart(), extra(1), extra(2), extra(3), extra(4), audioPart()]);

		await expect(controller.sendAudioMessage('conv-1', req)).rejects.toBeInstanceOf(
			BuddyAudioUploadTooManyPartsException,
		);
		expect(req.drained).toEqual([]);
		expect(conversationService.sendMessage).not.toHaveBeenCalled();
	});

	it('rejects a field that the parser cut at its fieldSize', async () => {
		const long: Part = { type: 'field', fieldname: 'extra', value: 'x'.repeat(1024), valueTruncated: true };

		await expect(
			controller.sendAudioMessage('conv-1', multipartRequest([long, audioPart(), keyPart()])),
		).rejects.toBeInstanceOf(BuddyAudioUploadTooManyPartsException);
		expect(conversationService.sendMessage).not.toHaveBeenCalled();
	});

	it('reports a missing recording before a cut field', async () => {
		const long: Part = { type: 'field', fieldname: 'extra', value: 'x'.repeat(1024), valueTruncated: true };

		await expect(controller.sendAudioMessage('conv-1', multipartRequest([long]))).rejects.toBeInstanceOf(
			BuddyAudioMissingException,
		);
	});

	it('accepts four fields with the recording', async () => {
		const extra = (i: number): Part => ({ type: 'field', fieldname: `extra_${i}`, value: 'x' });

		await controller.sendAudioMessage(
			'conv-1',
			multipartRequest([keyPart(), extra(1), extra(2), audioPart(), extra(3)]),
		);

		expect(conversationService.sendMessage).toHaveBeenCalledTimes(1);
	});

	it.each(['FST_FILES_LIMIT', 'FST_PARTS_LIMIT'])(
		'answers 400 when the parser stops the upload with %s',
		async (code) => {
			const parts = async function* (): AsyncGenerator<unknown> {
				yield await Promise.reject(Object.assign(new Error('reach limit'), { code }));
			};

			await expect(controller.sendAudioMessage('conv-1', { parts } as unknown as Request)).rejects.toBeInstanceOf(
				BuddyAudioUploadTooManyPartsException,
			);
			expect(conversationService.sendMessage).not.toHaveBeenCalled();
		},
	);

	it('does not read the upload of a conversation that does not exist', async () => {
		conversationService.findOneOrThrow.mockRejectedValue(new BuddyConversationNotFoundException('conv-1'));
		const parts = jest.fn();

		await expect(controller.sendAudioMessage('conv-1', { parts } as unknown as Request)).rejects.toBeInstanceOf(
			BuddyConversationNotFoundException,
		);
		expect(parts).not.toHaveBeenCalled();
	});

	it('does not read the upload when no STT provider is configured', async () => {
		sttProviderService.isConfigured.mockReturnValue(false);
		const parts = jest.fn();

		await expect(controller.sendAudioMessage('conv-1', { parts } as unknown as Request)).rejects.toBeInstanceOf(
			BuddySttNotConfiguredException,
		);
		expect(parts).not.toHaveBeenCalled();
	});
});
