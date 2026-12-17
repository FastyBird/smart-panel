/*
eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access
*/
import { useContainer } from 'class-validator';
import request from 'supertest';

import fastifyMultipart from '@fastify/multipart';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { MULTIPART_MAX_FILE_SIZE_BYTES } from '../src/app.constants';
import { AppModule } from '../src/app.module';
import { createGlobalExceptionFilters } from '../src/common/filters/global-filters';
import { ValidationExceptionFactory } from '../src/common/validation/validation-exception-factory';
import { BUDDY_MESSAGE_REQUEST_FAILED_CODE } from '../src/modules/buddy/buddy.constants';
import { BuddyProviderTimeoutException } from '../src/modules/buddy/buddy.exceptions';
import { LlmProviderService } from '../src/modules/buddy/services/llm-provider.service';
import { SttProviderService } from '../src/modules/buddy/services/stt-provider.service';

const reply = (content: string) => ({
	content,
	meta: { provider: 'mock', model: null, inputTokens: null, outputTokens: null, finishReason: null },
});

describe('Buddy audio messages (e2e)', () => {
	let app: NestFastifyApplication;
	let accessToken: string;
	let llmSendMessage: jest.Mock;
	let transcribe: jest.Mock;

	beforeAll(async () => {
		const moduleFixture = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		})
			.overrideProvider(LlmProviderService)
			.useValue({
				sendMessage: jest.fn().mockResolvedValue(reply('Mocked buddy response')),
				supportsTools: jest.fn().mockReturnValue(false),
				supportsNativeToolResults: jest.fn().mockReturnValue(false),
			})
			.overrideProvider(SttProviderService)
			.useValue({
				isConfigured: jest.fn().mockReturnValue(true),
				transcribe: jest.fn().mockResolvedValue('Turn on the light'),
			})
			.compile();

		app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());

		// Mirror the production wiring of main.ts, so the multipart parser and the error bodies are the real ones
		await app.register(fastifyMultipart as any, { limits: { fileSize: MULTIPART_MAX_FILE_SIZE_BYTES } });
		app.useGlobalFilters(...createGlobalExceptionFilters(moduleFixture.get(ConfigService)));
		app.useGlobalPipes(
			new ValidationPipe({
				whitelist: true,
				forbidNonWhitelisted: true,
				transform: true,
				transformOptions: { enableImplicitConversion: true },
				exceptionFactory: (errors) => ValidationExceptionFactory.createException(errors),
			}),
		);
		useContainer(moduleFixture, { fallbackOnErrors: true });

		await app.init();
		await app.getHttpAdapter().getInstance().ready();

		llmSendMessage = moduleFixture.get<{ sendMessage: jest.Mock }>(LlmProviderService).sendMessage;
		transcribe = moduleFixture.get<{ transcribe: jest.Mock }>(SttProviderService).transcribe;

		await request(app.getHttpServer())
			.post('/modules/auth/auth/register')
			.send({ data: { username: 'buddyaudio', password: 'securePassword123!', email: 'buddyaudio@example.com' } });

		const login = await request(app.getHttpServer())
			.post('/modules/auth/auth/login')
			.send({ data: { username: 'buddyaudio', password: 'securePassword123!' } });

		accessToken = (login.body as { data: { access_token: string } }).data.access_token;
	}, 30_000);

	afterAll(async () => {
		await app.close();
	});

	const createConversation = async (title: string): Promise<string> => {
		const res = await request(app.getHttpServer())
			.post('/modules/buddy/conversations')
			.set('Authorization', `Bearer ${accessToken}`)
			.send({ data: { title } })
			.expect(201);

		return res.body.data.id as string;
	};

	const postAudio = (conversationId: string, audio: Buffer, idempotencyKey?: string) => {
		const req = request(app.getHttpServer())
			.post(`/modules/buddy/conversations/${conversationId}/audio`)
			.set('Authorization', `Bearer ${accessToken}`);

		if (idempotencyKey !== undefined) {
			req.field('idempotency_key', idempotencyKey);
		}

		return req.attach('audio', audio, { filename: 'audio.wav', contentType: 'audio/wav' });
	};

	const getMessages = async (conversationId: string): Promise<unknown[]> => {
		const res = await request(app.getHttpServer())
			.get(`/modules/buddy/conversations/${conversationId}/messages`)
			.set('Authorization', `Bearer ${accessToken}`)
			.expect(200);

		return res.body.data as unknown[];
	};

	const audio = (seed: number) => Buffer.from([82, 73, 70, 70, seed, seed, seed, seed]);

	it('returns the stored reply for a repeated key without transcribing or asking the provider again', async () => {
		const id = await createConversation('Audio duplicate');
		const key = crypto.randomUUID();
		const llmBefore = llmSendMessage.mock.calls.length;
		const sttBefore = transcribe.mock.calls.length;

		const first = await postAudio(id, audio(1), key).expect(201);
		const second = await postAudio(id, audio(1), key).expect(201);

		expect(second.body.data.id).toBe(first.body.data.id);
		expect(llmSendMessage.mock.calls.length - llmBefore).toBe(1);
		expect(transcribe.mock.calls.length - sttBefore).toBe(1);
		expect(await getMessages(id)).toHaveLength(2);
	});

	it('answers 409 while the first send with the key is still running', async () => {
		const id = await createConversation('Audio in progress');
		const key = crypto.randomUUID();

		let release!: (value: unknown) => void;
		const gate = new Promise((resolve) => {
			release = resolve;
		});

		llmSendMessage.mockImplementationOnce(async () => {
			await gate;

			return reply('Late reply');
		});

		const llmBefore = llmSendMessage.mock.calls.length;
		const sttBefore = transcribe.mock.calls.length;
		const firstPromise = postAudio(id, audio(2), key).then((res) => res);

		for (let i = 0; i < 100 && llmSendMessage.mock.calls.length <= llmBefore; i++) {
			await new Promise((resolve) => setTimeout(resolve, 20));
		}

		try {
			expect(llmSendMessage.mock.calls.length).toBeGreaterThan(llmBefore);

			await postAudio(id, audio(2), key).expect(409);
		} finally {
			release(undefined);
		}

		const first = await firstPromise;

		expect(first.status).toBe(201);
		expect(first.body.data.content).toBe('Late reply');
		expect(transcribe.mock.calls.length - sttBefore).toBe(1);
		expect(await getMessages(id)).toHaveLength(2);
	});

	it('replays the stored failure of a key without transcribing or asking the provider again', async () => {
		const id = await createConversation('Audio failed');
		const key = crypto.randomUUID();

		llmSendMessage.mockRejectedValueOnce(new BuddyProviderTimeoutException());

		const llmBefore = llmSendMessage.mock.calls.length;
		const sttBefore = transcribe.mock.calls.length;

		const first = await postAudio(id, audio(3), key).expect(504);
		const second = await postAudio(id, audio(3), key).expect(504);

		for (const res of [first, second]) {
			expect(res.body).toEqual(
				expect.objectContaining({ code: BUDDY_MESSAGE_REQUEST_FAILED_CODE, actions_may_have_run: false }),
			);
		}

		expect(llmSendMessage.mock.calls.length - llmBefore).toBe(1);
		expect(transcribe.mock.calls.length - sttBefore).toBe(1);
		expect(await getMessages(id)).toHaveLength(0);
	});

	it('answers 422 when a key is reused with other audio, without transcribing it', async () => {
		const id = await createConversation('Audio reused');
		const key = crypto.randomUUID();

		await postAudio(id, audio(4), key).expect(201);

		const sttBefore = transcribe.mock.calls.length;

		await postAudio(id, audio(5), key).expect(422);

		expect(transcribe.mock.calls.length - sttBefore).toBe(0);
	});

	it('accepts the key after the file', async () => {
		const id = await createConversation('Audio key last');
		const key = crypto.randomUUID();
		const send = () =>
			request(app.getHttpServer())
				.post(`/modules/buddy/conversations/${id}/audio`)
				.set('Authorization', `Bearer ${accessToken}`)
				.attach('audio', audio(6), { filename: 'audio.wav', contentType: 'audio/wav' })
				.field('idempotency_key', key);

		const first = await send().expect(201);
		const second = await send().expect(201);

		expect(second.body.data.id).toBe(first.body.data.id);
		expect(await getMessages(id)).toHaveLength(2);
	});

	it('rejects an invalid key with 400 before transcribing', async () => {
		const id = await createConversation('Audio invalid key');
		const sttBefore = transcribe.mock.calls.length;

		await postAudio(id, audio(7), 'not-a-uuid').expect(400);

		expect(transcribe.mock.calls.length - sttBefore).toBe(0);
	});

	it('rejects a second file with 400 before transcribing', async () => {
		const id = await createConversation('Audio two files');
		const sttBefore = transcribe.mock.calls.length;

		await request(app.getHttpServer())
			.post(`/modules/buddy/conversations/${id}/audio`)
			.set('Authorization', `Bearer ${accessToken}`)
			.attach('audio', audio(9), { filename: 'audio.wav', contentType: 'audio/wav' })
			.attach('extra', audio(10), { filename: 'extra.wav', contentType: 'audio/wav' })
			.expect(400);

		expect(transcribe.mock.calls.length - sttBefore).toBe(0);
		expect(await getMessages(id)).toHaveLength(0);
	});

	it('rejects more fields than an audio message takes with 400', async () => {
		const id = await createConversation('Audio many fields');
		const req = request(app.getHttpServer())
			.post(`/modules/buddy/conversations/${id}/audio`)
			.set('Authorization', `Bearer ${accessToken}`);

		for (let i = 0; i < 5; i++) {
			req.field(`extra_${i}`, 'x');
		}

		await req.attach('audio', audio(11), { filename: 'audio.wav', contentType: 'audio/wav' }).expect(400);

		expect(await getMessages(id)).toHaveLength(0);
	});

	it.each([
		[1024, 201],
		[1025, 400],
	])('answers a field of %i bytes with %i', async (size, status) => {
		const id = await createConversation(`Audio field ${size}`);

		await request(app.getHttpServer())
			.post(`/modules/buddy/conversations/${id}/audio`)
			.set('Authorization', `Bearer ${accessToken}`)
			.field('extra', 'x'.repeat(size))
			.attach('audio', audio(12), { filename: 'audio.wav', contentType: 'audio/wav' })
			.expect(status);

		expect(await getMessages(id)).toHaveLength(status === 201 ? 2 : 0);
	});

	it('still sends audio without a key, each time', async () => {
		const id = await createConversation('Audio unkeyed');

		await postAudio(id, audio(8)).expect(201);
		await postAudio(id, audio(8)).expect(201);

		expect(await getMessages(id)).toHaveLength(4);
	});
});
