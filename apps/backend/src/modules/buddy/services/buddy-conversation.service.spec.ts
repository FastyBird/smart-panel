/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { DataSource as OrmDataSource, Repository } from 'typeorm';
import { z } from 'zod';

import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { ConfigService } from '../../config/services/config.service';
import { PropertyCategory } from '../../devices/devices.constants';
import {
	ToolAccessKind,
	ToolAudience,
	ToolExecutionStatus,
	createToolDefinition,
} from '../../tools/platforms/tool-provider.platform';
import {
	MAX_SCOPED_SHORT_ID_MAPPINGS_PER_CONVERSATION,
	ScopedShortIdTargetKind,
	ShortIdMappingService,
} from '../../tools/services/short-id-mapping.service';
import { ToolProviderRegistryService } from '../../tools/services/tool-provider-registry.service';
import { BUDDY_MESSAGE_REQUEST_FAILED_CODE, EventType, MessageRole } from '../buddy.constants';
import {
	BuddyConversationNotFoundException,
	BuddyIdempotencyKeyReusedException,
	BuddyMessageInProgressException,
	BuddyMessageNotFoundException,
	BuddyMessageRequestFailedException,
	BuddyProviderNotConfiguredException,
	BuddyProviderTimeoutException,
	BuddySttProviderTimeoutException,
	BuddyTranscriptionEmptyException,
} from '../buddy.exceptions';
import { BuddyConversationEntity } from '../entities/buddy-conversation.entity';
import { BuddyMessageEntity } from '../entities/buddy-message.entity';
import { buildOpenAiRequestPayload } from '../platforms/openai-sdk.utils';
import {
	BUDDY_CONTEXT_SCALE_DEVICE_COUNTS,
	createBuddyContextFixture,
} from '../testing/buddy-context-evaluation.fixtures';
import { BUDDY_CONTEXT_EVALUATION_MATRIX } from '../testing/buddy-context-evaluation.matrix';
import {
	estimateConservativeTokens,
	measureJsonUtf8Bytes,
	measureLlmRequestPayload,
} from '../testing/llm-request-measurement.helper';

import { BuddyContextService } from './buddy-context.service';
import { BuddyConversationService } from './buddy-conversation.service';
import { BuddyMessageRequestService } from './buddy-message-request.service';
import { BuddyPersonalityService } from './buddy-personality.service';
import { BuddyToolSelectionService } from './buddy-tool-selection.service';
import { QUERY_HOME_STATE_TOOL_NAME, SEARCH_HOME_TOOL_NAME } from './home-context-tool-provider.service';
import { LlmProviderService } from './llm-provider.service';

const BUDDY_EVALUATION_HISTORY: Partial<BuddyMessageEntity>[] = Array.from({ length: 19 }, (_, index) => ({
	role: index % 2 === 0 ? MessageRole.USER : MessageRole.ASSISTANT,
	content:
		index % 2 === 0
			? `Earlier request ${index + 1}: report the living-room temperature and lighting state.`
			: `Earlier response ${index + 1}: the room is comfortable and its main light is available.`,
}));

const toolOutputSchema = z.object({ success: z.boolean(), message: z.string() });
const BUDDY_EVALUATION_TOOLS = [
	createToolDefinition({
		name: 'search_home_entities',
		description: 'Find devices, spaces, properties, and scenes matching a user-provided name or capability.',
		audiences: [ToolAudience.BUDDY],
		access: ToolAccessKind.READ,
		inputSchema: z.object({
			query: z.string().min(1).describe('Name or capability to find'),
			space_id: z.string().optional().describe('Optional space identifier used to narrow the search'),
			limit: z.number().int().min(1).max(25).default(10),
		}),
		outputSchema: toolOutputSchema,
	}),
	createToolDefinition({
		name: 'get_device_state',
		description: 'Read the current state and selected properties of an exact smart-home device.',
		audiences: [ToolAudience.BUDDY],
		access: ToolAccessKind.READ,
		inputSchema: z.object({
			device_id: z.string().min(1).describe('Exact device identifier returned by entity search'),
			property_categories: z.array(z.string()).max(20).optional(),
		}),
		outputSchema: toolOutputSchema,
	}),
	createToolDefinition({
		name: 'set_device_property',
		description: 'Set one writable property on an exact device after resolving an unambiguous target.',
		audiences: [ToolAudience.BUDDY],
		access: ToolAccessKind.WRITE,
		inputSchema: z.object({
			device_id: z.string().min(1),
			property_id: z.string().min(1),
			value: z.union([z.boolean(), z.number(), z.string()]),
		}),
		outputSchema: toolOutputSchema,
	}),
	createToolDefinition({
		name: 'run_scene',
		description: 'Trigger an enabled scene by its exact identifier.',
		audiences: [ToolAudience.BUDDY],
		access: ToolAccessKind.TRIGGER,
		inputSchema: z.object({ scene_id: z.string().min(1) }),
		outputSchema: toolOutputSchema,
	}),
];
const BUDDY_SELECTION_TOOLS = [
	SEARCH_HOME_TOOL_NAME,
	QUERY_HOME_STATE_TOOL_NAME,
	'control_device',
	'run_scene',
	'set_space_lighting',
].map((name) =>
	createToolDefinition({
		name,
		description: `${name} test tool`,
		audiences: [ToolAudience.BUDDY],
		access:
			name === 'control_device'
				? ToolAccessKind.WRITE
				: name === SEARCH_HOME_TOOL_NAME || name === QUERY_HOME_STATE_TOOL_NAME
					? ToolAccessKind.READ
					: ToolAccessKind.TRIGGER,
		inputSchema: z.object({}),
		outputSchema: toolOutputSchema,
	}),
);

describe('BuddyConversationService', () => {
	let service: BuddyConversationService;
	let conversationRepo: Record<string, jest.Mock>;
	let messageRepo: Record<string, jest.Mock>;
	let dataSource: Record<string, jest.Mock>;
	let llmProvider: Record<string, jest.Mock>;
	let contextService: Record<string, jest.Mock>;
	let personalityService: Record<string, jest.Mock>;
	let toolProviderRegistry: Record<string, jest.Mock>;
	let eventEmitter: jest.Mocked<EventEmitter2>;
	let shortIdMapping: ShortIdMappingService;
	let configService: Record<string, jest.Mock>;
	let toolSelection: BuddyToolSelectionService;
	let messageRequests: Record<string, jest.Mock>;

	const mockConversation: BuddyConversationEntity = {
		id: 'conv-1',
		title: null,
		spaceId: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	};

	beforeEach(() => {
		conversationRepo = {
			find: jest.fn().mockResolvedValue([mockConversation]),
			findOne: jest.fn().mockResolvedValue(mockConversation),
			create: jest.fn((data: Partial<BuddyConversationEntity>) => ({ ...data }) as BuddyConversationEntity),
			save: jest.fn((entity: BuddyConversationEntity) => Promise.resolve(entity)),
			delete: jest.fn().mockResolvedValue({ affected: 1 }),
		};

		messageRepo = {
			find: jest.fn().mockResolvedValue([]),
			findOne: jest.fn().mockResolvedValue(null),
			delete: jest.fn().mockResolvedValue({ affected: 0 }),
		};

		messageRequests = {
			claim: jest.fn().mockResolvedValue({ kind: 'new' }),
			complete: jest.fn().mockResolvedValue(undefined),
			fail: jest.fn().mockResolvedValue(undefined),
			removeForConversation: jest.fn().mockResolvedValue(undefined),
		};

		const mockQueryBuilder = {
			update: jest.fn().mockReturnThis(),
			set: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			execute: jest.fn().mockResolvedValue({ affected: 1 }),
		};

		dataSource = {
			transaction: jest.fn(async (fn: (manager: Record<string, jest.Mock>) => Promise<unknown>) => {
				const manager = {
					create: jest.fn((_Entity: unknown, data: Partial<BuddyMessageEntity>) => ({ ...data }) as BuddyMessageEntity),
					save: jest.fn((entity: BuddyMessageEntity) => Promise.resolve(entity)),
					update: jest.fn().mockResolvedValue(undefined),
					createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
				};

				return fn(manager);
			}),
		};

		llmProvider = {
			sendMessage: jest.fn().mockResolvedValue({
				content: 'Mocked response',
				meta: {
					provider: 'buddy-claude-plugin',
					model: 'claude-sonnet-4-20250514',
					inputTokens: 100,
					outputTokens: 50,
					finishReason: 'end_turn',
					durationMs: 1200,
					cacheReadTokens: null,
					cacheWriteTokens: null,
				},
			}),
			supportsTools: jest.fn().mockReturnValue(false),
			supportsNativeToolResults: jest.fn().mockReturnValue(false),
		};

		contextService = {
			buildContext: jest.fn().mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [],
				devices: [],
				scenes: [],
				weather: null,
				energy: null,
				recentIntents: [],
			}),
		};

		personalityService = {
			getPersonality: jest
				.fn()
				.mockResolvedValue(
					'You are a helpful smart home assistant. Be concise, friendly, and practical.\nFocus on actionable suggestions. Use simple language.',
				),
		};

		toolProviderRegistry = {
			getAllToolDefinitions: jest.fn().mockReturnValue([]),
			executeTool: jest.fn().mockResolvedValue({ success: true, message: 'done' }),
		};

		eventEmitter = {
			emit: jest.fn(),
		} as any;

		configService = {
			getModuleConfig: jest.fn().mockReturnValue({ name: 'Buddy', maxToolIterations: 5, contextWindowTokens: 8_000 }),
		};
		shortIdMapping = new ShortIdMappingService();
		toolSelection = new BuddyToolSelectionService();

		service = new BuddyConversationService(
			conversationRepo as unknown as Repository<BuddyConversationEntity>,
			messageRepo as unknown as Repository<BuddyMessageEntity>,
			dataSource as unknown as OrmDataSource,
			llmProvider as unknown as LlmProviderService,
			contextService as unknown as BuddyContextService,
			personalityService as unknown as BuddyPersonalityService,
			toolProviderRegistry as unknown as ToolProviderRegistryService,
			eventEmitter,
			shortIdMapping,
			configService as unknown as ConfigService,
			toolSelection,
			messageRequests as unknown as BuddyMessageRequestService,
		);
	});

	describe('findAll', () => {
		it('should return all conversations when no spaceId filter', async () => {
			const result = await service.findAll();

			expect(result).toHaveLength(1);
			expect(conversationRepo.find).toHaveBeenCalledWith({ where: undefined, order: { updatedAt: 'DESC' } });
		});

		it('should filter conversations by spaceId when provided', async () => {
			await service.findAll('space-1');

			expect(conversationRepo.find).toHaveBeenCalledWith({
				where: { spaceId: 'space-1' },
				order: { updatedAt: 'DESC' },
			});
		});
	});

	describe('findOne', () => {
		it('should return a conversation by ID', async () => {
			const result = await service.findOne('conv-1');

			expect(result).toEqual(mockConversation);
			expect(conversationRepo.findOne).toHaveBeenCalledWith({ where: { id: 'conv-1' } });
		});

		it('should return null when conversation not found', async () => {
			conversationRepo.findOne.mockResolvedValue(null);

			const result = await service.findOne('nonexistent');

			expect(result).toBeNull();
		});
	});

	describe('findOneOrThrow', () => {
		it('should return a conversation when found', async () => {
			const result = await service.findOneOrThrow('conv-1');

			expect(result.id).toBe('conv-1');
		});

		it('should throw BuddyConversationNotFoundException when not found', async () => {
			conversationRepo.findOne.mockResolvedValue(null);

			await expect(service.findOneOrThrow('nonexistent')).rejects.toThrow(BuddyConversationNotFoundException);
		});
	});

	describe('create', () => {
		it('should create a new conversation', async () => {
			const result = await service.create('My Chat', 'space-1');

			expect(result.title).toBe('My Chat');
			expect(result.spaceId).toBe('space-1');
			expect(conversationRepo.save).toHaveBeenCalled();
		});

		it('should create conversation with null title and spaceId when not provided', async () => {
			const result = await service.create();

			expect(result.title).toBeNull();
			expect(result.spaceId).toBeNull();
		});
	});

	describe('sendMessage', () => {
		it('should send a message and return the assistant response', async () => {
			const result = await service.sendMessage('conv-1', 'Hello buddy!');

			expect(result.role).toBe(MessageRole.ASSISTANT);
			expect(result.content).toBe('Mocked response');
			expect(result.metadata).toEqual(
				expect.objectContaining({
					provider: 'buddy-claude-plugin',
					model: 'claude-sonnet-4-20250514',
					inputTokens: 100,
					outputTokens: 50,
				}),
			);
		});

		it('should build context from context service', async () => {
			await service.sendMessage('conv-1', 'Hello');

			expect(contextService.buildContext).toHaveBeenCalled();
		});

		it.each(BUDDY_CONTEXT_EVALUATION_MATRIX)(
			'should eagerly build one full context snapshot for $id',
			async ({ conversationSpaceId, message, priorTurns = [] }) => {
				conversationRepo.findOne.mockResolvedValue({
					...mockConversation,
					spaceId: conversationSpaceId,
				});
				messageRepo.find.mockResolvedValue(
					[...priorTurns].reverse().map(({ role, content }) => ({ role: role as MessageRole, content })),
				);

				await service.sendMessage('conv-1', message);

				expect(contextService.buildContext).toHaveBeenCalledTimes(1);
				expect(contextService.buildContext).toHaveBeenCalledWith(conversationSpaceId ?? undefined);
				const providerMessages = llmProvider.sendMessage.mock.calls[0][1] as Array<{
					role: MessageRole;
					content: string;
				}>;

				expect(providerMessages.slice(0, priorTurns.length)).toEqual(
					priorTurns.map(({ role, content }) => ({ role, content })),
				);
			},
		);

		it('should call LLM provider with system prompt and messages', async () => {
			await service.sendMessage('conv-1', 'What is the temperature?');

			expect(llmProvider.sendMessage).toHaveBeenCalledWith(
				expect.stringContaining('smart home assistant'),
				expect.arrayContaining([
					expect.objectContaining({ role: MessageRole.USER, content: 'What is the temperature?' }),
				]),
				expect.objectContaining({}),
			);
		});

		it('does not advertise structured home read tools without native tool-result support', async () => {
			const legacyCompatibleTool = createToolDefinition({
				name: 'run_scene',
				description: 'Run a scene.',
				audiences: [ToolAudience.BUDDY],
				access: ToolAccessKind.TRIGGER,
				inputSchema: z.object({ scene_id: z.string() }),
				outputSchema: toolOutputSchema,
			});
			const structuredReadTools = [SEARCH_HOME_TOOL_NAME, QUERY_HOME_STATE_TOOL_NAME].map((name) =>
				createToolDefinition({
					name,
					description: 'Return structured home data.',
					audiences: [ToolAudience.BUDDY],
					access: ToolAccessKind.READ,
					inputSchema: z.object({}),
					outputSchema: toolOutputSchema,
				}),
			);
			llmProvider.supportsTools.mockReturnValue(true);
			llmProvider.supportsNativeToolResults.mockReturnValue(false);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue([...structuredReadTools, legacyCompatibleTool]);

			await service.sendMessage('conv-1', 'Run a scene.');

			expect(llmProvider.sendMessage).toHaveBeenCalledWith(expect.any(String), expect.any(Array), {
				tools: [legacyCompatibleTool],
			});
		});

		it('omits built-in schemas and action references for general conversation', async () => {
			contextService.buildContext.mockResolvedValue(createBuddyContextFixture(1));
			llmProvider.supportsTools.mockReturnValue(true);
			llmProvider.supportsNativeToolResults.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-1', 'Hello! Tell me a joke.');

			const [systemPrompt, , options] = llmProvider.sendMessage.mock.calls[0] as [
				string,
				unknown[],
				{ tools?: unknown[] },
			];
			expect(options.tools).toBeUndefined();
			expect(systemPrompt).not.toContain('You can control the home');
			expect(systemPrompt).not.toContain('[id=');
			expect(systemPrompt).not.toContain('[p=');
			expect(shortIdMapping.scopedSize).toBe(0);
		});

		it('advertises only the dependent read schemas for a focused state request', async () => {
			llmProvider.supportsTools.mockReturnValue(true);
			llmProvider.supportsNativeToolResults.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-1', 'What is the bedroom temperature?');

			const options = llmProvider.sendMessage.mock.calls[0][2] as { tools?: Array<{ name: string }> };
			expect(options.tools?.map((definition) => definition.name)).toEqual([
				SEARCH_HOME_TOOL_NAME,
				QUERY_HOME_STATE_TOOL_NAME,
			]);
		});

		it('should format energy values with kW units and omit battery when absent', async () => {
			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [],
				devices: [],
				scenes: [],
				weather: null,
				energy: { solarProduction: 3.5, gridConsumption: 1.2, gridExport: 2.3 },
				recentIntents: [],
			});

			await service.sendMessage('conv-1', 'Tell me about energy');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			expect(systemPrompt).toContain('Solar production: 3.5 kW');
			expect(systemPrompt).toContain('Grid consumption: 1.2 kW');
			expect(systemPrompt).toContain('Grid export: 2.3 kW');
			expect(systemPrompt).not.toContain('Battery');
			expect(systemPrompt).not.toContain('null');
		});

		it('should include battery level in energy section when present', async () => {
			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [],
				devices: [],
				scenes: [],
				weather: null,
				energy: { solarProduction: 3.5, gridConsumption: 1.2, gridExport: 2.3, batteryLevel: 85 },
				recentIntents: [],
			});

			await service.sendMessage('conv-1', 'Tell me about energy');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			expect(systemPrompt).toContain('Battery level: 85%');
		});

		it('should render enriched weather in system prompt', async () => {
			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [],
				devices: [],
				scenes: [],
				weather: {
					current: {
						temperature: 22.5,
						feelsLike: 21.0,
						conditions: 'partly cloudy',
						humidity: 55,
						pressure: 1013,
						wind: { speed: 3.5, deg: 250, gust: 5.2 },
						clouds: 40,
						rain: null,
						snow: null,
						sunrise: '2025-01-16T07:15:00.000Z',
						sunset: '2025-01-16T16:30:00.000Z',
					},
					forecast: [],
					alerts: [],
				},
				energy: null,
				recentIntents: [],
			});

			await service.sendMessage('conv-1', 'Weather?');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			expect(systemPrompt).toContain('Temperature: 22.5°C (feels like 21°C)');
			expect(systemPrompt).toContain('Conditions: partly cloudy, Clouds: 40%');
			expect(systemPrompt).toContain('Humidity: 55%, Pressure: 1013 hPa');
			expect(systemPrompt).toContain('Wind: 3.5 m/s (gusts 5.2 m/s)');
			expect(systemPrompt).not.toContain('Rain:');
			expect(systemPrompt).toContain('Sunrise:');
			expect(systemPrompt).toContain('Sunset:');
		});

		it('should render weather forecast in system prompt', async () => {
			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [],
				devices: [],
				scenes: [],
				weather: {
					current: {
						temperature: 22.5,
						feelsLike: 21.0,
						conditions: 'partly cloudy',
						humidity: 55,
						pressure: 1013,
						wind: { speed: 3.5, deg: 250, gust: null },
						clouds: 40,
						rain: null,
						snow: null,
						sunrise: '2025-01-16T07:15:00.000Z',
						sunset: '2025-01-16T16:30:00.000Z',
					},
					forecast: [
						{
							date: '2025-01-17T12:00:00.000Z',
							tempDay: 12,
							tempMin: 8,
							tempMax: 15,
							conditions: 'partly cloudy',
							humidity: 60,
							wind: 4.2,
							rain: null,
							snow: null,
						},
					],
					alerts: [],
				},
				energy: null,
				recentIntents: [],
			});

			await service.sendMessage('conv-1', 'Forecast?');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			expect(systemPrompt).toContain('## Weather Forecast');
			expect(systemPrompt).toContain('8–15°C');
			expect(systemPrompt).toContain('wind 4.2 m/s');
			expect(systemPrompt).toContain('humidity 60%');
		});

		it('should render weather alerts in system prompt', async () => {
			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [],
				devices: [],
				scenes: [],
				weather: {
					current: {
						temperature: 22.5,
						feelsLike: 21.0,
						conditions: 'clear',
						humidity: 55,
						pressure: 1013,
						wind: { speed: 3.5, deg: 250, gust: null },
						clouds: 0,
						rain: null,
						snow: null,
						sunrise: '2025-01-16T07:15:00.000Z',
						sunset: '2025-01-16T16:30:00.000Z',
					},
					forecast: [],
					alerts: [
						{
							event: 'Heat Advisory',
							start: '2025-01-16T12:00:00.000Z',
							end: '2025-01-17T00:00:00.000Z',
							description: 'High temperatures expected',
						},
					],
				},
				energy: null,
				recentIntents: [],
			});

			await service.sendMessage('conv-1', 'Any alerts?');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			expect(systemPrompt).toContain('## Weather Alerts');
			expect(systemPrompt).toContain('Heat Advisory');
			expect(systemPrompt).toContain('High temperatures expected');
		});

		it('should emit CONVERSATION_MESSAGE_RECEIVED event', async () => {
			await service.sendMessage('conv-1', 'Hello');

			expect(eventEmitter.emit).toHaveBeenCalledWith(
				EventType.CONVERSATION_MESSAGE_RECEIVED,
				expect.objectContaining({
					conversation_id: 'conv-1',
					role: MessageRole.ASSISTANT,
					content: 'Mocked response',
				}),
			);
		});

		it('should throw BuddyConversationNotFoundException for non-existent conversation', async () => {
			conversationRepo.findOne.mockResolvedValue(null);

			await expect(service.sendMessage('nonexistent', 'Hello')).rejects.toThrow(BuddyConversationNotFoundException);
		});

		it('should propagate BuddyProviderNotConfiguredException from LLM provider', async () => {
			llmProvider.sendMessage.mockRejectedValue(new BuddyProviderNotConfiguredException());

			await expect(service.sendMessage('conv-1', 'Hello')).rejects.toThrow(BuddyProviderNotConfiguredException);
		});

		it('should load recent message history for LLM context', async () => {
			// Messages are loaded in DESC order and then reversed
			const previousMessages: Partial<BuddyMessageEntity>[] = [
				{ role: MessageRole.ASSISTANT, content: 'Previous answer' },
				{ role: MessageRole.USER, content: 'Previous question' },
			];

			messageRepo.find.mockResolvedValue(previousMessages);

			await service.sendMessage('conv-1', 'Follow-up');

			expect(llmProvider.sendMessage).toHaveBeenCalledWith(
				expect.any(String),
				expect.arrayContaining([
					expect.objectContaining({ role: MessageRole.USER, content: 'Previous question' }),
					expect.objectContaining({ role: MessageRole.ASSISTANT, content: 'Previous answer' }),
					expect.objectContaining({ role: MessageRole.USER, content: 'Follow-up' }),
				]),
				expect.objectContaining({}),
			);
		});

		it('exposes prompt action references only inside the active conversation scope', async () => {
			const context = createBuddyContextFixture(1, { spaceId: 'space-1' });
			const propertyId = context.devices[0].channels[0].properties[0].id;
			context.scenes = [{ id: 'scene-1', name: 'Evening', enabled: true, space: 'space-1' }];
			contextService.buildContext.mockResolvedValue(context);
			llmProvider.supportsTools.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-1', 'Set the evening mood.');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;
			const spaceToken = systemPrompt.match(/\[id=(sp_[^\]]+)\]/)?.[1];
			const sceneToken = systemPrompt.match(/\[id=(sc_[^\]]+)\]/)?.[1];
			const propertyToken = systemPrompt.match(/\[p=(pr_[^\]]+)\]/)?.[1];

			expect(spaceToken).toBeDefined();
			expect(sceneToken).toBeDefined();
			expect(propertyToken).toBeDefined();
			expect(shortIdMapping.resolveScoped('conv-1', spaceToken ?? '', ScopedShortIdTargetKind.SPACE)).toBe('space-1');
			expect(shortIdMapping.resolveScoped('conv-1', sceneToken ?? '', ScopedShortIdTargetKind.SCENE)).toBe('scene-1');
			expect(shortIdMapping.resolveScoped('conv-1', propertyToken ?? '', ScopedShortIdTargetKind.PROPERTY)).toBe(
				propertyId,
			);
			expect(
				shortIdMapping.resolveScoped('another-conversation', propertyToken ?? '', ScopedShortIdTargetKind.PROPERTY),
			).toBeNull();
		});

		it('does not allocate action references for providers without tool support', async () => {
			const context = createBuddyContextFixture(1, { spaceId: 'space-read-only' });
			context.scenes = [{ id: 'scene-read-only', name: 'Read-only Scene', enabled: true, space: 'space-read-only' }];
			contextService.buildContext.mockResolvedValue(context);
			llmProvider.supportsTools.mockReturnValue(false);

			await service.sendMessage('conv-1', 'Describe the home.');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			expect(systemPrompt).toContain('Evaluation space-read-only');
			expect(systemPrompt).toContain('Read-only Scene');
			expect(systemPrompt).not.toContain('[id=');
			expect(systemPrompt).not.toContain('[p=');
			expect(shortIdMapping.scopedSize).toBe(0);
		});

		it('keeps read context visible without emitting invalid action references when the scope is full', async () => {
			for (let index = 0; index < MAX_SCOPED_SHORT_ID_MAPPINGS_PER_CONVERSATION; index += 1) {
				shortIdMapping.exposeScoped('conv-1', `existing-property-${index}`, ScopedShortIdTargetKind.PROPERTY);
			}
			const context = createBuddyContextFixture(1, { spaceId: 'space-overflow' });
			context.scenes = [{ id: 'scene-overflow', name: 'Overflow Scene', enabled: true, space: 'space-overflow' }];
			contextService.buildContext.mockResolvedValue(context);
			llmProvider.supportsTools.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-1', 'Describe the visible home context.');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;
			expect(systemPrompt).toContain('Evaluation space-overflow');
			expect(systemPrompt).toContain('Overflow Scene');
			expect(systemPrompt).toContain(PropertyCategory.ON);
			expect(systemPrompt).not.toContain('id=null');
			expect(systemPrompt).not.toContain('p=null');
		});

		it('allocates action references only for detail that is retained in the prompt', async () => {
			for (let index = 0; index < MAX_SCOPED_SHORT_ID_MAPPINGS_PER_CONVERSATION - 2; index += 1) {
				shortIdMapping.exposeScoped('conv-1', `existing-property-${index}`, ScopedShortIdTargetKind.PROPERTY);
			}

			const context = createBuddyContextFixture(1, { spaceId: 'space-discarded' });
			const baseProperty = context.devices[0].channels[0].properties[0];
			context.devices[0].channels[0].properties = Array.from({ length: 500 }, (_, index) => ({
				...baseProperty,
				id: `discarded-property-${index}`,
			}));
			for (const channel of context.devices[0].channels.slice(1)) {
				channel.properties = [];
			}
			context.scenes = [{ id: 'scene-retained', name: 'Retained Scene', enabled: true, space: 'space-discarded' }];
			contextService.buildContext.mockResolvedValue(context);
			llmProvider.supportsTools.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);
			const exposeScoped = jest.spyOn(shortIdMapping, 'exposeScoped');

			await service.sendMessage('conv-1', 'Summarize this home.');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;
			const sceneToken = systemPrompt.match(/\[id=(sc_[^\]]+)\]/)?.[1];

			expect(systemPrompt).toContain('[Evaluation space-discarded: 1 device(s) — ask for details]');
			expect(systemPrompt).not.toContain('[p=');
			expect(sceneToken).toBeDefined();
			expect(shortIdMapping.resolveScoped('conv-1', sceneToken ?? '', ScopedShortIdTargetKind.SCENE)).toBe(
				'scene-retained',
			);
			expect(exposeScoped.mock.calls.map(([, , kind]) => kind)).toEqual([
				ScopedShortIdTargetKind.SPACE,
				ScopedShortIdTargetKind.SCENE,
			]);
			expect(shortIdMapping.scopedSize).toBe(MAX_SCOPED_SHORT_ID_MAPPINGS_PER_CONVERSATION);
		});

		it('should use atomic title update with WHERE title IS NULL', async () => {
			let capturedManager: Record<string, jest.Mock> | undefined;

			dataSource.transaction.mockImplementation(
				async (fn: (manager: Record<string, jest.Mock>) => Promise<unknown>) => {
					const mockQueryBuilder = {
						update: jest.fn().mockReturnThis(),
						set: jest.fn().mockReturnThis(),
						where: jest.fn().mockReturnThis(),
						execute: jest.fn().mockResolvedValue({ affected: 1 }),
					};

					const manager = {
						create: jest.fn(
							(_Entity: unknown, data: Partial<BuddyMessageEntity>) => ({ ...data }) as BuddyMessageEntity,
						),
						save: jest.fn((entity: BuddyMessageEntity) => Promise.resolve(entity)),
						update: jest.fn().mockResolvedValue(undefined),
						createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
					};

					capturedManager = manager;

					return fn(manager);
				},
			);

			await service.sendMessage('conv-1', 'First message');

			expect(capturedManager?.createQueryBuilder).toHaveBeenCalled();

			const qb = capturedManager?.createQueryBuilder.mock.results[0].value;

			expect(qb.where).toHaveBeenCalledWith('id = :id AND title IS NULL', { id: 'conv-1' });
		});
	});

	describe('sendMessage - Phase 0 complete request measurements', () => {
		it('should snapshot the native provider request for 10, 100, and 1,000 devices', async () => {
			const measurements: Array<Record<string, unknown>> = [];

			llmProvider.supportsTools.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_EVALUATION_TOOLS);
			messageRepo.find.mockResolvedValue(BUDDY_EVALUATION_HISTORY);

			for (const deviceCount of BUDDY_CONTEXT_SCALE_DEVICE_COUNTS) {
				contextService.buildContext.mockResolvedValue(createBuddyContextFixture(deviceCount));

				await service.sendMessage('conv-1', 'Give me a complete status overview for the current home.');

				const [systemPrompt, messages, options] = llmProvider.sendMessage.mock.calls.at(-1) as [
					string,
					Array<{ role: MessageRole.USER | MessageRole.ASSISTANT; content: string }>,
					{ tools: typeof BUDDY_EVALUATION_TOOLS },
				];
				const payload = buildOpenAiRequestPayload('gpt-4o', systemPrompt, messages, 1_024, options.tools);
				const measurement = measureLlmRequestPayload(payload, {
					contextWindowTokens: 128_000,
					requestedOutputTokens: 1_024,
					providerFramingTokens: 32,
					safetyMarginTokens: 256,
				});
				const nativeMessages = payload.messages as Array<{ role: string; content: string }>;
				const payloadTools = payload.tools as Array<{ function: { name: string } }> | undefined;

				expect(nativeMessages).toHaveLength(21);
				expect(nativeMessages[0]).toEqual({ role: 'system', content: systemPrompt });
				expect(nativeMessages.slice(1, -1)).toHaveLength(19);
				expect(nativeMessages.at(-1)).toEqual({
					role: 'user',
					content: 'Give me a complete status overview for the current home.',
				});
				expect(payloadTools?.map((item) => item.function.name)).toEqual([
					'search_home_entities',
					'get_device_state',
					'set_device_property',
				]);
				expect(measurement.components.history.estimatedTokens).toBeGreaterThan(0);
				expect(measurement.components.current.estimatedTokens).toBeGreaterThan(0);
				expect(measurement.components.tools.estimatedTokens).toBeGreaterThan(0);
				expect(measurement.components.toolResults.estimatedTokens).toBe(0);
				expect(measurement.jsonUtf8Bytes).toBeGreaterThan(measureJsonUtf8Bytes(systemPrompt));
				expect(measurement.estimatedInputTokens).toBeGreaterThan(estimateConservativeTokens(systemPrompt));
				expect(measurement.output).toEqual({
					requestedTokens: 1_024,
					nativeCapTokens: 1_024,
					status: 'enforced',
				});

				measurements.push({
					deviceCount,
					jsonUtf8Bytes: measurement.jsonUtf8Bytes,
					estimatedInputTokens: measurement.estimatedInputTokens,
					availableInputTokens: measurement.availableInputTokens,
					fitsWindow: measurement.fitsWindow,
					components: measurement.components,
				});
			}

			expect(measurements).toMatchInlineSnapshot(`
			[
			  {
			    "availableInputTokens": 126688,
			    "components": {
			      "current": {
			        "estimatedTokens": 29,
			        "jsonUtf8Bytes": 86,
			      },
			      "history": {
			        "estimatedTokens": 674,
			        "jsonUtf8Bytes": 2021,
			      },
			      "other": {
			        "estimatedTokens": 6,
			        "jsonUtf8Bytes": 18,
			      },
			      "system": {
			        "estimatedTokens": 1626,
			        "jsonUtf8Bytes": 4878,
			      },
			      "toolResults": {
			        "estimatedTokens": 0,
			        "jsonUtf8Bytes": 0,
			      },
			      "tools": {
			        "estimatedTokens": 461,
			        "jsonUtf8Bytes": 1382,
			      },
			    },
			    "deviceCount": 10,
			    "estimatedInputTokens": 2802,
			    "fitsWindow": true,
			    "jsonUtf8Bytes": 8433,
			  },
			  {
			    "availableInputTokens": 126688,
			    "components": {
			      "current": {
			        "estimatedTokens": 29,
			        "jsonUtf8Bytes": 86,
			      },
			      "history": {
			        "estimatedTokens": 674,
			        "jsonUtf8Bytes": 2021,
			      },
			      "other": {
			        "estimatedTokens": 6,
			        "jsonUtf8Bytes": 18,
			      },
			      "system": {
			        "estimatedTokens": 3792,
			        "jsonUtf8Bytes": 11374,
			      },
			      "toolResults": {
			        "estimatedTokens": 0,
			        "jsonUtf8Bytes": 0,
			      },
			      "tools": {
			        "estimatedTokens": 461,
			        "jsonUtf8Bytes": 1382,
			      },
			    },
			    "deviceCount": 100,
			    "estimatedInputTokens": 4967,
			    "fitsWindow": true,
			    "jsonUtf8Bytes": 14929,
			  },
			  {
			    "availableInputTokens": 126688,
			    "components": {
			      "current": {
			        "estimatedTokens": 29,
			        "jsonUtf8Bytes": 86,
			      },
			      "history": {
			        "estimatedTokens": 674,
			        "jsonUtf8Bytes": 2021,
			      },
			      "other": {
			        "estimatedTokens": 6,
			        "jsonUtf8Bytes": 18,
			      },
			      "system": {
			        "estimatedTokens": 352,
			        "jsonUtf8Bytes": 1054,
			      },
			      "toolResults": {
			        "estimatedTokens": 0,
			        "jsonUtf8Bytes": 0,
			      },
			      "tools": {
			        "estimatedTokens": 461,
			        "jsonUtf8Bytes": 1382,
			      },
			    },
			    "deviceCount": 1000,
			    "estimatedInputTokens": 1527,
			    "fitsWindow": true,
			    "jsonUtf8Bytes": 4609,
			  },
			]
		`);
		});

		it('should record the current eager request as over budget for a 2k-token model', async () => {
			configService.getModuleConfig.mockReturnValue({
				name: 'Buddy',
				maxToolIterations: 5,
				contextWindowTokens: 2_000,
			});
			llmProvider.supportsTools.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_EVALUATION_TOOLS);
			messageRepo.find.mockResolvedValue(BUDDY_EVALUATION_HISTORY);
			contextService.buildContext.mockResolvedValue(createBuddyContextFixture(10));

			await service.sendMessage('conv-1', 'Give me a complete status overview for the current home.');

			const [systemPrompt, messages, options] = llmProvider.sendMessage.mock.calls[0] as [
				string,
				Array<{ role: MessageRole.USER | MessageRole.ASSISTANT; content: string }>,
				{ tools: typeof BUDDY_EVALUATION_TOOLS },
			];
			const payload = buildOpenAiRequestPayload('gpt-4o', systemPrompt, messages, 1_024, options.tools);
			const measurement = measureLlmRequestPayload(payload, {
				contextWindowTokens: 2_000,
				requestedOutputTokens: 1_024,
				providerFramingTokens: 32,
				safetyMarginTokens: 128,
			});

			expect(estimateConservativeTokens(systemPrompt)).toBeLessThanOrEqual(1_600);
			expect(measurement.availableInputTokens).toBe(816);
			expect(measurement.estimatedInputTokens).toBeGreaterThan(measurement.availableInputTokens);
			expect(measurement.fitsWindow).toBe(false);
			expect(measurement.output.status).toBe('enforced');
			expect({
				jsonUtf8Bytes: measurement.jsonUtf8Bytes,
				estimatedInputTokens: measurement.estimatedInputTokens,
				availableInputTokens: measurement.availableInputTokens,
				fitsWindow: measurement.fitsWindow,
				components: measurement.components,
			}).toMatchInlineSnapshot(`
			{
			  "availableInputTokens": 816,
			  "components": {
			    "current": {
			      "estimatedTokens": 29,
			      "jsonUtf8Bytes": 86,
			    },
			    "history": {
			      "estimatedTokens": 674,
			      "jsonUtf8Bytes": 2021,
			    },
			    "other": {
			      "estimatedTokens": 6,
			      "jsonUtf8Bytes": 18,
			    },
			    "system": {
			      "estimatedTokens": 1390,
			      "jsonUtf8Bytes": 4170,
			    },
			    "toolResults": {
			      "estimatedTokens": 0,
			      "jsonUtf8Bytes": 0,
			    },
			    "tools": {
			      "estimatedTokens": 461,
			      "jsonUtf8Bytes": 1382,
			    },
			  },
			  "estimatedInputTokens": 2566,
			  "fitsWindow": false,
			  "jsonUtf8Bytes": 7725,
			}
		`);
		});
	});

	describe('sendMessage - prompt truncation', () => {
		it('should include all devices for a small home (no truncation)', async () => {
			const fixture = createBuddyContextFixture(5);
			const devices = fixture.devices;

			contextService.buildContext.mockResolvedValue({
				...fixture,
				spaces: [{ id: 'space-1', name: 'Living Room', category: 'room', deviceCount: 5 }],
			});

			await service.sendMessage('conv-1', 'Status?');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			// All 5 devices should be listed
			for (const device of devices) {
				expect(systemPrompt).toContain(device.name);
			}

			// No truncation note
			expect(systemPrompt).not.toContain('omitted for brevity');
		});

		it('should truncate devices for a large global conversation', async () => {
			// Global conversation (spaceId=null) with 100 devices across two spaces
			// exceeds the 8k * 0.8 = 6.4k token budget
			const space1Devices = createBuddyContextFixture(10, { spaceId: 'space-1' }).devices;
			const space2Devices = createBuddyContextFixture(90, {
				spaceId: 'space-2',
				deviceIndexOffset: 10,
			}).devices;
			const allDevices = [...space1Devices, ...space2Devices];

			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [
					{ id: 'space-1', name: 'Living Room', category: 'room', deviceCount: 10 },
					{ id: 'space-2', name: 'Garage', category: 'room', deviceCount: 90 },
				],
				devices: allDevices,
				scenes: [],
				weather: null,
				energy: null,
				recentIntents: [],
			});

			llmProvider.supportsTools.mockReturnValue(true);
			llmProvider.supportsNativeToolResults.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-1', 'What is the temperature?');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			// Should include truncation notice
			expect(systemPrompt).toContain('omitted for brevity');

			// The prompt should be within a reasonable size
			const estimatedTokens = estimateConservativeTokens(systemPrompt);

			expect(estimatedTokens).toBeLessThan(8_000);
		});

		it('should prioritize current space devices for a scoped conversation', async () => {
			// Scoped conversation with spaceId='space-1' — current space devices
			// should get full detail, while other spaces are summarized
			const scopedConversation: BuddyConversationEntity = {
				id: 'conv-scoped',
				title: 'Living Room Chat',
				spaceId: 'space-1',
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			conversationRepo.findOne.mockResolvedValue(scopedConversation);

			const currentDevices = createBuddyContextFixture(5, { spaceId: 'space-1' }).devices;
			const otherDevices = createBuddyContextFixture(80, {
				spaceId: 'space-2',
				deviceIndexOffset: 5,
			}).devices;
			const allDevices = [...currentDevices, ...otherDevices];

			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces: [
					{ id: 'space-1', name: 'Living Room', category: 'room', deviceCount: 5 },
					{ id: 'space-2', name: 'Garage', category: 'room', deviceCount: 80 },
				],
				devices: allDevices,
				scenes: [],
				weather: null,
				energy: null,
				recentIntents: [],
			});

			llmProvider.supportsTools.mockReturnValue(true);
			llmProvider.supportsNativeToolResults.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-scoped', 'What is the temperature?');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			// Current space (Living Room) devices should have full detail with property IDs
			for (const device of currentDevices) {
				expect(systemPrompt).toContain(device.name);
			}

			// Other space should be summarized, not listed device-by-device
			expect(systemPrompt).toContain('Garage');
			expect(systemPrompt).toContain('ask for details');
			expect(systemPrompt).toContain('omitted for brevity');

			// Prompt should stay within budget
			const estimatedTokens = Math.ceil(systemPrompt.length / 4);

			expect(estimatedTokens).toBeLessThan(8_000);
		});

		it('should aggressively truncate for a very large home', async () => {
			// Generate 200 devices — far beyond budget, global conversation
			const allDevices = createBuddyContextFixture(200, { spaceId: 'space-other' }).devices;
			const spaces = [
				{ id: 'space-1', name: 'Master Bedroom', category: 'room', deviceCount: 5 },
				{ id: 'space-other', name: 'Whole House', category: 'zone', deviceCount: 200 },
			];

			contextService.buildContext.mockResolvedValue({
				timestamp: new Date().toISOString(),
				timezone: 'Europe/Prague',
				spaces,
				devices: allDevices,
				scenes: [],
				weather: null,
				energy: null,
				recentIntents: [],
			});

			llmProvider.supportsTools.mockReturnValue(true);
			llmProvider.supportsNativeToolResults.mockReturnValue(true);
			toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);

			await service.sendMessage('conv-1', 'Overview');

			const systemPrompt = llmProvider.sendMessage.mock.calls[0][0] as string;

			// Should have truncation note
			expect(systemPrompt).toContain('omitted for brevity');
			// Should still have the Devices section
			expect(systemPrompt).toContain('## Devices');
			// Prompt should stay within budget
			const estimatedTokens = Math.ceil(systemPrompt.length / 4);

			expect(estimatedTokens).toBeLessThan(8_000);
		});
	});

	describe('idempotent sends', () => {
		const KEY = '5b2f8f0e-4b8c-4f43-9a38-2d3f1c0a7e11';
		const llmResponse = {
			content: 'Mocked response',
			meta: { provider: 'p', model: 'm', inputTokens: 1, outputTokens: 1, finishReason: 'stop', durationMs: 1 },
		};

		it('sends without a key exactly as before and never touches the ledger', async () => {
			await service.sendMessage('conv-1', 'Hello');

			expect(messageRequests.claim).not.toHaveBeenCalled();
			expect(messageRequests.complete).not.toHaveBeenCalled();
			expect(messageRequests.fail).not.toHaveBeenCalled();
			expect(llmProvider.sendMessage).toHaveBeenCalledTimes(1);
		});

		it('claims the key after the conversation is found and completes it in the persistence transaction', async () => {
			const saved = await service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY });

			expect(messageRequests.claim).toHaveBeenCalledWith('conv-1', KEY, 'Hello');
			expect(messageRequests.claim.mock.invocationCallOrder[0]).toBeLessThan(
				llmProvider.sendMessage.mock.invocationCallOrder[0],
			);
			expect(messageRequests.complete).toHaveBeenCalledWith(
				expect.objectContaining({ save: expect.any(Function) }),
				'conv-1',
				KEY,
				saved.id,
			);
			expect(messageRequests.fail).not.toHaveBeenCalled();
		});

		it('returns the stored reply for a completed key without calling the LLM or emitting events', async () => {
			const stored = { id: 'm-2', conversationId: 'conv-1', role: MessageRole.ASSISTANT, content: 'Old reply' };

			messageRequests.claim.mockResolvedValue({ kind: 'completed', assistantMessageId: 'm-2' });
			messageRepo.findOne.mockResolvedValue(stored);

			await expect(service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY })).resolves.toBe(stored);

			expect(messageRepo.findOne).toHaveBeenCalledWith({ where: { id: 'm-2', conversationId: 'conv-1' } });
			expect(llmProvider.sendMessage).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('throws BuddyMessageInProgressException for a pending key without calling the LLM', async () => {
			messageRequests.claim.mockResolvedValue({ kind: 'pending' });

			await expect(service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY })).rejects.toBeInstanceOf(
				BuddyMessageInProgressException,
			);
			expect(llmProvider.sendMessage).not.toHaveBeenCalled();
			expect(messageRequests.fail).not.toHaveBeenCalled();
		});

		it('replays a failed key as BuddyMessageRequestFailedException with its status', async () => {
			messageRequests.claim.mockResolvedValue({ kind: 'failed', status: 504, actionsMayHaveRun: true });

			const error = await service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY }).catch((e: unknown) => e);

			expect(error).toBeInstanceOf(BuddyMessageRequestFailedException);
			expect((error as BuddyMessageRequestFailedException).getStatus()).toBe(504);
			expect((error as BuddyMessageRequestFailedException).actionsMayHaveRun).toBe(true);
			expect(llmProvider.sendMessage).not.toHaveBeenCalled();
			expect(messageRequests.fail).not.toHaveBeenCalled();
		});

		it.each([
			['completed', { kind: 'completed', assistantMessageId: 'm-2' }],
			['pending', { kind: 'pending' }],
			['failed', { kind: 'failed', status: 500, actionsMayHaveRun: false }],
		])('tells the caller that a %s key is a repeat', async (kind, claim) => {
			const onRepeat = jest.fn();

			messageRequests.claim.mockResolvedValue(claim);
			messageRepo.findOne.mockResolvedValue({ id: 'm-2', conversationId: 'conv-1', role: MessageRole.ASSISTANT });

			await service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY, onRepeat }).catch(() => undefined);

			expect(onRepeat).toHaveBeenCalledTimes(1);
			expect(onRepeat).toHaveBeenCalledWith(kind);
			expect(onRepeat.mock.invocationCallOrder[0]).toBeLessThan(
				messageRepo.findOne.mock.invocationCallOrder[0] ?? Infinity,
			);
		});

		it('does not report a new key or a send without a key as a repeat', async () => {
			const onRepeat = jest.fn();

			await service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY, onRepeat });
			await service.sendMessage('conv-1', 'Hello', { onRepeat });

			expect(onRepeat).not.toHaveBeenCalled();
		});

		it('propagates a reused key with different content', async () => {
			messageRequests.claim.mockRejectedValue(new BuddyIdempotencyKeyReusedException());

			await expect(service.sendMessage('conv-1', 'Other', { idempotencyKey: KEY })).rejects.toBeInstanceOf(
				BuddyIdempotencyKeyReusedException,
			);
			expect(llmProvider.sendMessage).not.toHaveBeenCalled();
		});

		it('marks the key failed and answers with the status and message of the error, recognisable as the end of the send', async () => {
			const failure = new BuddyProviderTimeoutException();

			llmProvider.sendMessage.mockRejectedValue(failure);

			const error = await service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY }).catch((e: unknown) => e);

			expect(error).toBeInstanceOf(BuddyMessageRequestFailedException);
			expect((error as BuddyMessageRequestFailedException).getResponse()).toEqual({
				statusCode: 504,
				code: BUDDY_MESSAGE_REQUEST_FAILED_CODE,
				message: failure.message,
				actions_may_have_run: false,
			});
			expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 504, false);
			expect(messageRequests.complete).not.toHaveBeenCalled();
		});

		it('marks the key failed with 500 for an error that is not an HttpException, and keeps its message to the log', async () => {
			const logged = jest
				.spyOn((service as unknown as { logger: { error: (message: string) => void } }).logger, 'error')
				.mockImplementation();

			llmProvider.sendMessage.mockRejectedValue(new Error('boom'));

			const error = await service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY }).catch((e: unknown) => e);

			expect(error).toBeInstanceOf(BuddyMessageRequestFailedException);
			expect((error as BuddyMessageRequestFailedException).getStatus()).toBe(500);
			expect(JSON.stringify((error as BuddyMessageRequestFailedException).getResponse())).not.toContain('boom');
			expect(logged).toHaveBeenCalledTimes(1);
			expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 500, false);
		});

		it('rethrows an error below 500 unchanged, as its status tells the end of the send', async () => {
			const failure = new BadRequestException('not this way');

			llmProvider.sendMessage.mockRejectedValue(failure);

			await expect(service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY })).rejects.toBe(failure);
			expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 400, false);
		});

		it('rethrows the original error of a send without a key', async () => {
			const failure = new BuddyProviderTimeoutException();

			llmProvider.sendMessage.mockRejectedValue(failure);

			await expect(service.sendMessage('conv-1', 'Hello')).rejects.toBe(failure);
		});

		it('still answers with the failure when marking the key failed also fails', async () => {
			const failure = new Error('boom');

			llmProvider.sendMessage.mockRejectedValue(failure);
			messageRequests.fail.mockRejectedValue(new Error('ledger down'));

			const warn = jest
				.spyOn((service as unknown as { logger: { warn: (message: string) => void } }).logger, 'warn')
				.mockImplementation();

			await expect(service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY })).rejects.toBeInstanceOf(
				BuddyMessageRequestFailedException,
			);

			expect(warn).toHaveBeenCalledTimes(1);

			const logged = String(warn.mock.calls[0][0]);

			expect(logged).toContain('conv-1');
			expect(logged).not.toContain(KEY);
			expect(logged).not.toContain('ledger down');
			expect(logged).not.toContain('Hello');
		});

		it('does not claim a key for a conversation that does not exist', async () => {
			conversationRepo.findOne.mockResolvedValue(null);

			await expect(service.sendMessage('nope', 'Hello', { idempotencyKey: KEY })).rejects.toThrow(
				BuddyConversationNotFoundException,
			);
			expect(messageRequests.claim).not.toHaveBeenCalled();
		});

		it('throws BuddyMessageNotFoundException when a completed key points at a missing message', async () => {
			messageRequests.claim.mockResolvedValue({ kind: 'completed', assistantMessageId: 'gone' });
			messageRepo.findOne.mockResolvedValue(null);

			await expect(service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY })).rejects.toBeInstanceOf(
				BuddyMessageNotFoundException,
			);
			expect(llmProvider.sendMessage).not.toHaveBeenCalled();
		});

		describe('after a tool was started', () => {
			const callTool = (name: string) => ({
				...llmResponse,
				content: '',
				toolCalls: [{ id: 'call-1', name, arguments: {} }],
			});

			beforeEach(() => {
				jest
					.spyOn((service as unknown as { logger: { error: (message: string) => void } }).logger, 'error')
					.mockImplementation();

				llmProvider.supportsTools.mockReturnValue(true);
				toolProviderRegistry.getAllToolDefinitions.mockReturnValue(BUDDY_SELECTION_TOOLS);
				toolProviderRegistry.executeTool.mockResolvedValue({
					success: true,
					status: ToolExecutionStatus.COMPLETED,
					message: 'done',
				});
			});

			it('stores a reply when the provider fails, also without native tool results', async () => {
				llmProvider.sendMessage
					.mockResolvedValueOnce(callTool('control_device'))
					.mockRejectedValueOnce(new BuddyProviderTimeoutException());

				const saved = await service.sendMessage('conv-1', 'Turn on the bedroom light', { idempotencyKey: KEY });

				expect(saved.content).toContain('Please check the current state before retrying.');
				expect(messageRequests.complete).toHaveBeenCalledTimes(1);
				expect(messageRequests.fail).not.toHaveBeenCalled();
			});

			it('says that actions may have run when the reply cannot be stored', async () => {
				llmProvider.sendMessage.mockResolvedValueOnce(callTool('control_device'));
				dataSource.transaction.mockRejectedValue(new Error('disk full'));

				const error = await service
					.sendMessage('conv-1', 'Turn on the bedroom light', { idempotencyKey: KEY })
					.catch((e: unknown) => e);

				expect(error).toBeInstanceOf(BuddyMessageRequestFailedException);
				expect((error as BuddyMessageRequestFailedException).getResponse()).toEqual({
					statusCode: 500,
					code: BUDDY_MESSAGE_REQUEST_FAILED_CODE,
					message: 'The message could not be processed. Some of its actions may already have run.',
					actions_may_have_run: true,
				});
				expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 500, true);
			});

			it('says so for a send without a key', async () => {
				llmProvider.sendMessage.mockResolvedValueOnce(callTool('control_device'));
				dataSource.transaction.mockRejectedValue(new Error('disk full'));

				await expect(service.sendMessage('conv-1', 'Turn on the bedroom light')).rejects.toMatchObject({
					actionsMayHaveRun: true,
				});
			});

			it('answers 500 for an error below 500, whose answer could not say it', async () => {
				llmProvider.sendMessage.mockResolvedValueOnce(callTool('control_device'));
				toolProviderRegistry.executeTool.mockRejectedValue(new BadRequestException('no'));

				await expect(
					service.sendMessage('conv-1', 'Turn on the bedroom light', { idempotencyKey: KEY }),
				).rejects.toMatchObject({ status: 500, actionsMayHaveRun: true });
				expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 500, true);
			});

			it('does not count a tool that only reads', async () => {
				llmProvider.supportsNativeToolResults.mockReturnValue(true);
				llmProvider.sendMessage.mockResolvedValueOnce(callTool(SEARCH_HOME_TOOL_NAME));
				dataSource.transaction.mockRejectedValue(new Error('disk full'));

				await expect(
					service.sendMessage('conv-1', 'What is the bedroom temperature?', { idempotencyKey: KEY }),
				).rejects.toMatchObject({ actionsMayHaveRun: false });
			});
		});

		describe('deferred content', () => {
			const HASH = 'audio:0123';
			let resolve: jest.Mock;

			beforeEach(() => {
				resolve = jest.fn().mockResolvedValue('Turn on the light');
			});

			const deferred = () => ({ hash: HASH, resolve });

			it('claims the key with the deferred content before resolving it, then sends the resolved text', async () => {
				await service.sendMessage('conv-1', deferred(), { idempotencyKey: KEY });

				expect(messageRequests.claim).toHaveBeenCalledWith('conv-1', KEY, expect.objectContaining({ hash: HASH }));
				expect(resolve).toHaveBeenCalledTimes(1);
				expect(messageRequests.claim.mock.invocationCallOrder[0]).toBeLessThan(resolve.mock.invocationCallOrder[0]);

				const providerMessages = llmProvider.sendMessage.mock.calls[0][1] as Array<{ content: string }>;

				expect(providerMessages[providerMessages.length - 1].content).toBe('Turn on the light');
				expect(messageRequests.complete).toHaveBeenCalledTimes(1);
			});

			it.each([
				['completed', { kind: 'completed', assistantMessageId: 'm-2' }],
				['pending', { kind: 'pending' }],
				['failed', { kind: 'failed', status: 502, actionsMayHaveRun: false }],
			])('does not resolve the content of a %s key', async (_label, claim) => {
				messageRequests.claim.mockResolvedValue(claim);
				messageRepo.findOne.mockResolvedValue({ id: 'm-2', conversationId: 'conv-1', role: MessageRole.ASSISTANT });

				await service.sendMessage('conv-1', deferred(), { idempotencyKey: KEY }).catch(() => undefined);

				expect(resolve).not.toHaveBeenCalled();
				expect(llmProvider.sendMessage).not.toHaveBeenCalled();
			});

			it('does not resolve the content of a reused key', async () => {
				messageRequests.claim.mockRejectedValue(new BuddyIdempotencyKeyReusedException());

				await expect(service.sendMessage('conv-1', deferred(), { idempotencyKey: KEY })).rejects.toBeInstanceOf(
					BuddyIdempotencyKeyReusedException,
				);
				expect(resolve).not.toHaveBeenCalled();
			});

			it('stores a failure of the resolve below 500 with its status and rethrows it', async () => {
				const failure = new BuddyTranscriptionEmptyException();

				resolve.mockRejectedValue(failure);

				await expect(service.sendMessage('conv-1', deferred(), { idempotencyKey: KEY })).rejects.toBe(failure);
				expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 400, false);
				expect(llmProvider.sendMessage).not.toHaveBeenCalled();
			});

			it('stores a failure of the resolve from 500 and answers it as the end of the send', async () => {
				resolve.mockRejectedValue(new BuddySttProviderTimeoutException());

				const error = await service.sendMessage('conv-1', deferred(), { idempotencyKey: KEY }).catch((e: unknown) => e);

				expect(error).toBeInstanceOf(BuddyMessageRequestFailedException);
				expect((error as BuddyMessageRequestFailedException).getStatus()).toBe(504);
				expect(messageRequests.fail).toHaveBeenCalledWith('conv-1', KEY, 504, false);
			});

			it('resolves and sends a deferred content without a key and never touches the ledger', async () => {
				const result = await service.sendMessage('conv-1', deferred());

				expect(result.role).toBe(MessageRole.ASSISTANT);
				expect(resolve).toHaveBeenCalledTimes(1);
				expect(messageRequests.claim).not.toHaveBeenCalled();
			});

			it.each([
				['with', { idempotencyKey: KEY }],
				['without', undefined],
			])(
				'runs nothing for a deferred content %s a key when the conversation was deleted meanwhile',
				async (_label, options) => {
					resolve.mockImplementation(() => {
						conversationRepo.findOne.mockResolvedValue(null);

						return Promise.resolve('Turn on the light');
					});

					await expect(service.sendMessage('conv-1', deferred(), options)).rejects.toBeInstanceOf(
						BuddyConversationNotFoundException,
					);
					expect(llmProvider.sendMessage).not.toHaveBeenCalled();
				},
			);

			it('rethrows a failure of the resolve of a send without a key unchanged', async () => {
				const failure = new BuddySttProviderTimeoutException();

				resolve.mockRejectedValue(failure);

				await expect(service.sendMessage('conv-1', deferred())).rejects.toBe(failure);
			});
		});

		it('runs the LLM once for two concurrent sends of one key', async () => {
			let release!: (value: typeof llmResponse) => void;

			llmProvider.sendMessage.mockReturnValue(new Promise((resolve) => (release = resolve)));
			messageRequests.claim.mockResolvedValueOnce({ kind: 'new' }).mockResolvedValueOnce({ kind: 'pending' });

			const first = service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY });
			const second = service.sendMessage('conv-1', 'Hello', { idempotencyKey: KEY });

			const secondError = await second.catch((e: unknown) => e);

			expect(secondError).toBeInstanceOf(BuddyMessageInProgressException);
			expect((secondError as BuddyMessageInProgressException).getStatus()).toBe(409);

			release(llmResponse);
			await expect(first).resolves.toEqual(expect.objectContaining({ role: MessageRole.ASSISTANT }));
			expect(llmProvider.sendMessage).toHaveBeenCalledTimes(1);
		});
	});

	describe('remove', () => {
		let manager: Record<string, jest.Mock>;

		beforeEach(() => {
			manager = { delete: jest.fn().mockResolvedValue({ affected: 1 }) };
			dataSource.transaction.mockImplementation((fn: (manager: Record<string, jest.Mock>) => Promise<unknown>) =>
				fn(manager),
			);
		});

		it('removes the ledger rows, the messages and the conversation in one transaction', async () => {
			await service.remove('conv-1');

			expect(dataSource.transaction).toHaveBeenCalledTimes(1);
			expect(messageRequests.removeForConversation).toHaveBeenCalledWith(manager, 'conv-1');
			expect(manager.delete.mock.calls).toEqual([
				[BuddyMessageEntity, { conversationId: 'conv-1' }],
				[BuddyConversationEntity, 'conv-1'],
			]);
		});

		it('clears the scoped action references of the deleted conversation', async () => {
			const exposed = shortIdMapping.exposeScoped('conv-1', 'property-1', ScopedShortIdTargetKind.PROPERTY);

			await service.remove('conv-1');

			expect(shortIdMapping.resolveScoped('conv-1', exposed, ScopedShortIdTargetKind.PROPERTY)).toBeNull();
		});

		it('should throw BuddyConversationNotFoundException when not found', async () => {
			conversationRepo.findOne.mockResolvedValue(null);

			await expect(service.remove('nonexistent')).rejects.toThrow(BuddyConversationNotFoundException);
		});

		it('clears scoped action references before a persistent deletion can fail', async () => {
			const exposed = shortIdMapping.exposeScoped('conv-1', 'property-1', ScopedShortIdTargetKind.PROPERTY);
			manager.delete.mockRejectedValue(new Error('database unavailable'));

			await expect(service.remove('conv-1')).rejects.toThrow('database unavailable');
			expect(shortIdMapping.resolveScoped('conv-1', exposed, ScopedShortIdTargetKind.PROPERTY)).toBeNull();
			expect(manager.delete).toHaveBeenCalledTimes(1);
		});
	});
});
