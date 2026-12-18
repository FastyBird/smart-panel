/*
eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
*/
import { useContainer } from 'class-validator';
import request from 'supertest';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { ActionObserverService } from '../src/modules/buddy/services/action-observer.service';
import { LlmProviderService } from '../src/modules/buddy/services/llm-provider.service';
import { IntentType } from '../src/modules/intents/intents.constants';

describe('Buddy module (e2e)', () => {
	let app: INestApplication;
	let actionObserver: ActionObserverService;
	let accessToken: string;
	let llmSendMessage: jest.Mock;

	beforeAll(async () => {
		const dynamicAppModule = AppModule.register({
			moduleExtensions: [],
			pluginExtensions: [],
		});

		const moduleFixture = await Test.createTestingModule({
			imports: [dynamicAppModule],
		})
			.overrideProvider(LlmProviderService)
			.useValue({
				sendMessage: jest.fn().mockResolvedValue({
					content: 'Mocked buddy response',
					meta: {
						provider: 'mock',
						model: null,
						inputTokens: null,
						outputTokens: null,
						finishReason: null,
					},
				}),
				supportsTools: jest.fn().mockReturnValue(false),
				supportsNativeToolResults: jest.fn().mockReturnValue(false),
			})
			.compile();

		app = moduleFixture.createNestApplication();

		app.useGlobalPipes(
			new ValidationPipe({
				whitelist: true,
				forbidNonWhitelisted: true,
				transform: true,
			}),
		);

		useContainer(moduleFixture, { fallbackOnErrors: true });

		await app.init();

		// Wait for all modules to initialize
		await new Promise((resolve) => setTimeout(resolve, 100));

		actionObserver = moduleFixture.get<ActionObserverService>(ActionObserverService);
		llmSendMessage = moduleFixture.get<{ sendMessage: jest.Mock }>(LlmProviderService).sendMessage;

		// Register and login to obtain an access token
		await request(app.getHttpServer())
			.post('/modules/auth/auth/register')
			.send({
				data: {
					username: 'buddytest',
					password: 'securePassword123!',
					email: 'buddytest@example.com',
				},
			});

		const loginResponse = await request(app.getHttpServer())
			.post('/modules/auth/auth/login')
			.send({
				data: {
					username: 'buddytest',
					password: 'securePassword123!',
				},
			});

		const loginBody = loginResponse.body as { data?: { access_token?: string } };

		if (!loginBody.data?.access_token) {
			throw new Error(
				`E2E setup failed: login returned status ${loginResponse.status} — ${JSON.stringify(loginResponse.body)}`,
			);
		}

		accessToken = loginBody.data.access_token;
	}, 30_000);

	afterAll(async () => {
		await app.close();
	});

	beforeEach(() => {
		// Suggestions are now DB-persisted; each test operates on a clean in-memory DB
	});

	// Helper to make authenticated requests
	function authGet(path: string) {
		return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${accessToken}`);
	}

	function authPost(path: string) {
		return request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${accessToken}`);
	}

	function authDelete(path: string) {
		return request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${accessToken}`);
	}

	// ─── Conversation endpoints ──────────────────────────────────────

	describe('GET /modules/buddy/conversations', () => {
		it('should return an empty list initially', async () => {
			const response = await authGet('/modules/buddy/conversations').expect(200);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data).toBeInstanceOf(Array);
		});
	});

	describe('POST /modules/buddy/conversations', () => {
		it('should create a new conversation', async () => {
			const response = await authPost('/modules/buddy/conversations')
				.send({
					data: {
						title: 'Test chat',
					},
				})
				.expect(201);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data).toHaveProperty('id');
			expect(response.body.data).toHaveProperty('title', 'Test chat');
		});

		it('should create a conversation with no data body', async () => {
			const response = await authPost('/modules/buddy/conversations').send({}).expect(201);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data).toHaveProperty('id');
		});
	});

	describe('GET /modules/buddy/conversations/:id', () => {
		it('should return a conversation by ID', async () => {
			const createResponse = await authPost('/modules/buddy/conversations')
				.send({ data: { title: 'Lookup test' } })
				.expect(201);

			const conversationId = createResponse.body.data.id as string;

			const response = await authGet(`/modules/buddy/conversations/${conversationId}`).expect(200);

			expect(response.body.data.id).toBe(conversationId);
			expect(response.body.data.title).toBe('Lookup test');
		});

		it('should return 404 for non-existent conversation', async () => {
			await authGet('/modules/buddy/conversations/00000000-0000-4000-a000-000000000000').expect(404);
		});

		it('should return 400 for invalid UUID', async () => {
			await authGet('/modules/buddy/conversations/not-a-uuid').expect(400);
		});
	});

	describe('POST /modules/buddy/conversations/:id/messages', () => {
		it('should send a message and return the buddy response', async () => {
			const createResponse = await authPost('/modules/buddy/conversations')
				.send({ data: { title: 'Message test' } })
				.expect(201);

			const conversationId = createResponse.body.data.id as string;

			const msgResponse = await authPost(`/modules/buddy/conversations/${conversationId}/messages`)
				.send({ data: { content: 'Hello buddy!' } })
				.expect(201);

			expect(msgResponse.body).toHaveProperty('data');
			expect(msgResponse.body.data).toHaveProperty('content', 'Mocked buddy response');
			expect(msgResponse.body.data).toHaveProperty('role', 'assistant');
		});

		it('should return 404 when conversation does not exist', async () => {
			await authPost('/modules/buddy/conversations/00000000-0000-4000-a000-000000000000/messages')
				.send({ data: { content: 'Hello' } })
				.expect(404);
		});

		it('should return 400 for empty message content', async () => {
			const createResponse = await authPost('/modules/buddy/conversations')
				.send({ data: { title: 'Validation test' } })
				.expect(201);

			const conversationId = createResponse.body.data.id as string;

			await authPost(`/modules/buddy/conversations/${conversationId}/messages`)
				.send({ data: { content: '' } })
				.expect(400);
		});
	});

	describe('POST /modules/buddy/conversations/:id/messages idempotency', () => {
		async function createConversation(title: string): Promise<string> {
			const res = await authPost('/modules/buddy/conversations').send({ data: { title } }).expect(201);

			return res.body.data.id as string;
		}

		const key = () => crypto.randomUUID();

		it('returns the stored reply for a repeated idempotency key without asking the provider again', async () => {
			const id = await createConversation('Idempotent');
			const idempotencyKey = key();
			const before = llmSendMessage.mock.calls.length;

			const first = await authPost(`/modules/buddy/conversations/${id}/messages`)
				.send({ data: { content: 'Hello', idempotency_key: idempotencyKey } })
				.expect(201);
			const second = await authPost(`/modules/buddy/conversations/${id}/messages`)
				.send({ data: { content: 'Hello', idempotency_key: idempotencyKey } })
				.expect(201);

			expect(second.body.data.id).toBe(first.body.data.id);
			expect(llmSendMessage.mock.calls.length - before).toBe(1);

			const messages = await authGet(`/modules/buddy/conversations/${id}/messages`).expect(200);

			expect(messages.body.data).toHaveLength(2);
		});

		it('answers 409 while the first send with the key is still running', async () => {
			const id = await createConversation('In progress');
			const idempotencyKey = key();

			let release!: (value: unknown) => void;
			const gate = new Promise((resolve) => {
				release = resolve;
			});

			llmSendMessage.mockImplementationOnce(async () => {
				await gate;

				return {
					content: 'Late reply',
					meta: { provider: 'mock', model: null, inputTokens: null, outputTokens: null, finishReason: null },
				};
			});

			const callsBefore = llmSendMessage.mock.calls.length;

			const firstPromise = authPost(`/modules/buddy/conversations/${id}/messages`)
				.send({ data: { content: 'Slow', idempotency_key: idempotencyKey } })
				.then((res) => res);

			// The first send is running once it has reached the LLM
			for (let i = 0; i < 100 && llmSendMessage.mock.calls.length <= callsBefore; i++) {
				await new Promise((resolve) => setTimeout(resolve, 20));
			}

			try {
				expect(llmSendMessage.mock.calls.length).toBeGreaterThan(callsBefore);

				await authPost(`/modules/buddy/conversations/${id}/messages`)
					.send({ data: { content: 'Slow', idempotency_key: idempotencyKey } })
					.expect(409);
			} finally {
				release(undefined);
				await firstPromise;
			}

			const first = await firstPromise;

			expect(first.status).toBe(201);
			expect(first.body.data.content).toBe('Late reply');
		});

		it('answers 422 when a key is reused with different content', async () => {
			const id = await createConversation('Reused');
			const idempotencyKey = key();

			await authPost(`/modules/buddy/conversations/${id}/messages`)
				.send({ data: { content: 'One', idempotency_key: idempotencyKey } })
				.expect(201);

			await authPost(`/modules/buddy/conversations/${id}/messages`)
				.send({ data: { content: 'Two', idempotency_key: idempotencyKey } })
				.expect(422);
		});

		it.each([
			['not a UUID', 'not-a-uuid'],
			['null', null],
		])('rejects an idempotency key that is %s with 400', async (_label, idempotencyKey) => {
			const id = await createConversation('Invalid key');

			await authPost(`/modules/buddy/conversations/${id}/messages`)
				.send({ data: { content: 'Hi', idempotency_key: idempotencyKey } })
				.expect(400);
		});
	});

	describe('GET /modules/buddy/conversations/:id/messages', () => {
		it('should return messages for a conversation', async () => {
			const createResponse = await authPost('/modules/buddy/conversations')
				.send({ data: { title: 'History test' } })
				.expect(201);

			const conversationId = createResponse.body.data.id as string;

			// Send a message first
			await authPost(`/modules/buddy/conversations/${conversationId}/messages`)
				.send({ data: { content: 'Test message' } })
				.expect(201);

			const response = await authGet(`/modules/buddy/conversations/${conversationId}/messages`).expect(200);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data).toBeInstanceOf(Array);
			// Should have both user message and assistant response
			expect(response.body.data.length).toBeGreaterThanOrEqual(2);

			const roles = (response.body.data as Array<{ role: string }>).map((m) => m.role);

			expect(roles).toContain('user');
			expect(roles).toContain('assistant');
		});
	});

	describe('DELETE /modules/buddy/conversations/:id', () => {
		it('should delete a conversation', async () => {
			const createResponse = await authPost('/modules/buddy/conversations')
				.send({ data: { title: 'Delete test' } })
				.expect(201);

			const conversationId = createResponse.body.data.id as string;

			await authDelete(`/modules/buddy/conversations/${conversationId}`).expect(204);

			// Verify it's gone
			await authGet(`/modules/buddy/conversations/${conversationId}`).expect(404);
		});

		it('should return 404 when deleting non-existent conversation', async () => {
			await authDelete('/modules/buddy/conversations/00000000-0000-4000-a000-000000000000').expect(404);
		});
	});

	// ─── Suggestion endpoints ────────────────────────────────────────

	describe('GET /modules/buddy/suggestions', () => {
		it('should return an empty list when no patterns are detected', async () => {
			const response = await authGet('/modules/buddy/suggestions').expect(200);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data).toBeInstanceOf(Array);
		});

		it('should return suggestions after recording repeated actions', async () => {
			// Record enough actions to trigger pattern detection (3+ same type, same space, similar time)
			for (let i = 1; i <= 4; i++) {
				const ts = new Date();

				ts.setDate(ts.getDate() - i);
				ts.setHours(23, 0, 0, 0);

				actionObserver.recordAction({
					intentId: `e2e-intent-${i}`,
					type: IntentType.LIGHT_TOGGLE,
					spaceId: 'e2e-space-1',
					deviceIds: ['e2e-dev-1'],
					timestamp: ts,
				});
			}

			const response = await authGet('/modules/buddy/suggestions').expect(200);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data.length).toBeGreaterThanOrEqual(1);

			const suggestion = response.body.data[0];

			expect(suggestion).toHaveProperty('id');
			expect(suggestion).toHaveProperty('type');
			expect(suggestion).toHaveProperty('title');
			expect(suggestion).toHaveProperty('reason');
			expect(suggestion).toHaveProperty('space_id', 'e2e-space-1');
		});
	});

	describe('POST /modules/buddy/suggestions/:id/feedback', () => {
		const suggestSceneFor = async (spaceId: string): Promise<string> => {
			for (let i = 1; i <= 4; i++) {
				const ts = new Date();

				ts.setDate(ts.getDate() - i);
				ts.setHours(22, 0, 0, 0);

				actionObserver.recordAction({
					intentId: `e2e-fb-intent-${spaceId}-${i}`,
					type: IntentType.SPACE_LIGHTING_OFF,
					spaceId,
					deviceIds: ['e2e-dev-fb'],
					timestamp: ts,
				});
			}

			const response = await authGet('/modules/buddy/suggestions').expect(200);
			const suggestion = (response.body.data as Array<{ id: string; space_id: string }>).find(
				(s) => s.space_id === spaceId,
			);

			expect(suggestion).toBeDefined();

			return suggestion.id;
		};

		it('should create the scene of an applied suggestion', async () => {
			const space = await authPost('/modules/spaces/spaces')
				.send({ data: { name: 'Feedback room', type: 'room' } })
				.expect(201);
			const spaceId = space.body.data.id as string;
			const suggestionId = await suggestSceneFor(spaceId);

			const response = await authPost(`/modules/buddy/suggestions/${suggestionId}/feedback`)
				.send({ data: { feedback: 'applied' } })
				.expect(201);

			expect(response.body.data).toHaveProperty('success', true);

			const scenes = await authGet('/modules/scenes/scenes').expect(200);

			// The scene has the id of the suggestion, so a repeated attempt cannot create a second one
			expect(
				(scenes.body.data as Array<{ id: string; primary_space_id: string }>)
					.filter((s) => s.primary_space_id === spaceId)
					.map(({ id }) => id),
			).toEqual([suggestionId]);
		});

		it('should keep a suggestion whose scene cannot be created', async () => {
			// No such space, so the scene is refused
			const suggestionId = await suggestSceneFor('e2e-space-fb');

			const response = await authPost(`/modules/buddy/suggestions/${suggestionId}/feedback`)
				.send({ data: { feedback: 'applied' } })
				.expect(201);

			expect(response.body.data).toHaveProperty('success', false);

			const active = await authGet('/modules/buddy/suggestions').expect(200);

			expect((active.body.data as Array<{ id: string }>).map(({ id }) => id)).toContain(suggestionId);
		});

		it('should return 404 for non-existent suggestion', async () => {
			await authPost('/modules/buddy/suggestions/00000000-0000-4000-a000-000000000000/feedback')
				.send({ data: { feedback: 'dismissed' } })
				.expect(404);
		});

		it('should return 400 for invalid feedback value', async () => {
			await authPost('/modules/buddy/suggestions/00000000-0000-4000-a000-000000000000/feedback')
				.send({ data: { feedback: 'invalid' } })
				.expect(400);
		});
	});

	// ─── Auth enforcement ────────────────────────────────────────────

	describe('Authentication', () => {
		it('should return 401 for unauthenticated requests', async () => {
			await request(app.getHttpServer()).get('/modules/buddy/conversations').expect(401);
		});
	});
});
