/*
eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-assignment,
@typescript-eslint/no-unsafe-member-access,
@typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await
*/
import { EventEmitter2 } from '@nestjs/event-emitter';

import { IntentType } from '../../intents/intents.constants';
import { SpacesService } from '../../spaces/services/spaces.service';
import { SuggestionFeedback } from '../../spaces/spaces.constants';
import { EventType, SuggestionType } from '../buddy.constants';
import { BuddySuggestionNotFoundException } from '../buddy.exceptions';
import { BuddySuggestionEntity } from '../entities/buddy-suggestion.entity';

import { EvaluatorResult } from './heartbeat.types';
import { DetectedPattern, PatternDetectorService } from './pattern-detector.service';
import { SceneSuggestionEvaluator } from './scene-suggestion-evaluator.service';
import { BuddySuggestion, SuggestionEngineService } from './suggestion-engine.service';

function makePattern(overrides: Partial<DetectedPattern> = {}): DetectedPattern {
	return {
		intentType: overrides.intentType ?? IntentType.LIGHT_TOGGLE,
		spaceId: overrides.spaceId ?? 'space-1',
		timeOfDay: overrides.timeOfDay ?? { hour: 23, minute: 0 },
		occurrences: overrides.occurrences ?? 5,
		confidence: overrides.confidence ?? 0.71,
		firstSeen: overrides.firstSeen ?? new Date('2025-01-01'),
		lastSeen: overrides.lastSeen ?? new Date('2025-01-05'),
	};
}

/**
 * In-memory mock for TypeORM Repository<BuddySuggestionEntity>.
 * Simulates basic CRUD so the service can be tested without a database.
 */
function matchesOperator(value: unknown, operator: any): boolean {
	if (operator === undefined || operator === null) return true;

	if (typeof operator === 'object' && operator._type) {
		switch (operator._type) {
			case 'not':
				return value !== operator._value;
			case 'in':
				return Array.isArray(operator._value) && (operator._value as unknown[]).includes(value);
			case 'moreThan':
				return value instanceof Date
					? value.getTime() > new Date(operator._value as string).getTime()
					: (value as number) > (operator._value as number);
			case 'lessThanOrEqual':
				return value instanceof Date
					? value.getTime() <= new Date(operator._value as string).getTime()
					: (value as number) <= (operator._value as number);
			default:
				return true;
		}
	}

	return value === operator;
}

function createMockRepository() {
	const store = new Map<string, BuddySuggestionEntity>();

	return {
		_store: store,
		create: jest.fn((data: Partial<BuddySuggestionEntity>) => {
			const entity = { ...data, createdAt: data.createdAt ?? new Date() } as BuddySuggestionEntity;

			return entity;
		}),
		save: jest.fn(async (entity: BuddySuggestionEntity) => {
			// Mutate in-place like TypeORM does
			if (!entity.createdAt) {
				entity.createdAt = new Date();
			}

			store.set(entity.id, entity);

			return entity;
		}),
		findOne: jest.fn(async ({ where, order }: any) => {
			if (where?.id) {
				return store.get(where.id) ?? null;
			}

			const candidates = [...store.values()].filter((entity) => {
				if (!matchesOperator(entity.spaceId, where?.spaceId)) return false;
				if (!matchesOperator(entity.type, where?.type)) return false;
				if (!matchesOperator(entity.status, where?.status)) return false;
				if (!matchesOperator(entity.feedbackAt, where?.feedbackAt)) return false;

				return true;
			});

			if (order?.feedbackAt === 'DESC') {
				candidates.sort((a, b) => (b.feedbackAt?.getTime() ?? 0) - (a.feedbackAt?.getTime() ?? 0));
			}

			return candidates[0] ?? null;
		}),
		find: jest.fn(async ({ where, order }: any = {}) => {
			let results = [...store.values()];

			if (where) {
				results = results.filter((e) => {
					if (!matchesOperator(e.spaceId, where.spaceId)) return false;
					if (!matchesOperator(e.type, where.type)) return false;
					if (!matchesOperator(e.status, where.status)) return false;
					if (!matchesOperator(e.expiresAt, where.expiresAt)) return false;
					if (!matchesOperator(e.feedbackAt, where.feedbackAt)) return false;

					return true;
				});
			}

			if (order?.createdAt === 'DESC') {
				results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
			}

			return results;
		}),
		count: jest.fn(async ({ where }: any = {}) => {
			let count = 0;

			for (const entity of store.values()) {
				if (where?.status && entity.status !== where.status) continue;
				count++;
			}

			return count;
		}),
		update: jest.fn(async (criteria: any, update: any) => {
			let affected = 0;

			for (const entity of store.values()) {
				if (!matchesOperator(entity.status, criteria.status)) continue;
				if (!matchesOperator(entity.expiresAt, criteria.expiresAt)) continue;

				Object.assign(entity, update);
				affected++;
			}

			return { affected };
		}),
	};
}

describe('SuggestionEngineService', () => {
	let service: SuggestionEngineService;
	let patternDetector: { detectPatterns: jest.Mock };
	let spacesService: { findOne: jest.Mock };
	let eventEmitter: jest.Mocked<EventEmitter2>;
	let sceneSuggestion: { createSceneFromSuggestion: jest.Mock };
	let mockRepo: ReturnType<typeof createMockRepository>;

	beforeEach(() => {
		patternDetector = {
			detectPatterns: jest.fn().mockReturnValue([]),
		};

		spacesService = {
			findOne: jest.fn().mockResolvedValue({ name: 'Living Room' }),
		};

		eventEmitter = {
			emit: jest.fn(),
		} as any;

		sceneSuggestion = {
			createSceneFromSuggestion: jest.fn().mockResolvedValue({ sceneId: 'scene-1', name: 'Evening', actionCount: 2 }),
		};

		mockRepo = createMockRepository();

		service = new SuggestionEngineService(
			mockRepo as any,
			patternDetector as unknown as PatternDetectorService,
			spacesService as unknown as SpacesService,
			eventEmitter,
			sceneSuggestion as unknown as SceneSuggestionEvaluator,
		);
	});

	afterEach(() => {
		service.onModuleDestroy();
	});

	describe('generateSuggestions', () => {
		it('should create a suggestion from a detected pattern', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);

			const suggestions = await service.generateSuggestions();

			expect(suggestions).toHaveLength(1);
			expect(suggestions[0].type).toBe(SuggestionType.PATTERN_SCENE_CREATE);
			expect(suggestions[0].spaceId).toBe('space-1');
			expect(suggestions[0].title).toBe('Create a scene for this?');
			expect(suggestions[0].reason).toContain('Living Room');
			expect(suggestions[0].reason).toContain('11 PM');
		});

		it('should emit SUGGESTION_CREATED event for each new suggestion', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);

			const suggestions = await service.generateSuggestions();

			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.SUGGESTION_CREATED, suggestions[0]);
		});

		it('should not create duplicate suggestions for the same pattern', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);

			await service.generateSuggestions();
			const second = await service.generateSuggestions();

			expect(second).toHaveLength(0);
		});

		it('should skip patterns that are on cooldown', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);
			const initial = await service.generateSuggestions();

			await service.recordFeedback(initial[0].id, SuggestionFeedback.APPLIED);

			patternDetector.detectPatterns.mockReturnValue([makePattern()]);
			const suggestions = await service.generateSuggestions();

			expect(suggestions).toHaveLength(0);
		});

		it('should return empty array when no patterns are detected', async () => {
			patternDetector.detectPatterns.mockReturnValue([]);

			const suggestions = await service.generateSuggestions();

			expect(suggestions).toHaveLength(0);
		});

		it('should create suggestions for multiple different patterns', async () => {
			patternDetector.detectPatterns.mockReturnValue([
				makePattern({ spaceId: 'living-room', intentType: IntentType.LIGHT_TOGGLE }),
				makePattern({ spaceId: 'bedroom', intentType: IntentType.SPACE_LIGHTING_OFF }),
			]);

			const suggestions = await service.generateSuggestions();

			expect(suggestions).toHaveLength(2);
		});

		it('should handle space service failure gracefully', async () => {
			spacesService.findOne.mockRejectedValue(new Error('DB error'));
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);

			const suggestions = await service.generateSuggestions();

			expect(suggestions).toHaveLength(1);
			expect(suggestions[0].reason).toContain('unknown space');
		});
	});

	describe('getActiveSuggestions', () => {
		it('should return active (non-expired) suggestions', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);
			await service.generateSuggestions();

			const active = await service.getActiveSuggestions();

			expect(active).toHaveLength(1);
		});

		it('should filter by space ID when provided', async () => {
			patternDetector.detectPatterns.mockReturnValue([
				makePattern({ spaceId: 'living-room' }),
				makePattern({ spaceId: 'bedroom', intentType: IntentType.SCENE_RUN }),
			]);
			await service.generateSuggestions();

			const active = await service.getActiveSuggestions('living-room');

			expect(active).toHaveLength(1);
			expect(active[0].spaceId).toBe('living-room');
		});

		it('should return empty array when no suggestions exist', async () => {
			const active = await service.getActiveSuggestions();

			expect(active).toHaveLength(0);
		});

		it('should exclude suggestions whose space+type is on cooldown', async () => {
			patternDetector.detectPatterns.mockReturnValue([
				makePattern({ spaceId: 'living-room', intentType: IntentType.LIGHT_TOGGLE }),
				makePattern({ spaceId: 'bedroom', intentType: IntentType.SCENE_RUN }),
			]);
			const created = await service.generateSuggestions();

			// Dismiss one suggestion for living-room — sets cooldown for that space+type
			await service.recordFeedback(created[0].id, SuggestionFeedback.DISMISSED);

			const active = await service.getActiveSuggestions();

			// Only the bedroom suggestion should remain; living-room is on cooldown
			expect(active).toHaveLength(1);
			expect(active[0].spaceId).toBe('bedroom');
		});
	});

	describe('getSuggestionOrThrow', () => {
		it('should return a suggestion by ID', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);
			const created = await service.generateSuggestions();

			const suggestion = await service.getSuggestionOrThrow(created[0].id);

			expect(suggestion.id).toBe(created[0].id);
		});

		it('should throw BuddySuggestionNotFoundException for unknown ID', async () => {
			await expect(service.getSuggestionOrThrow('nonexistent')).rejects.toThrow(BuddySuggestionNotFoundException);
		});
	});

	describe('recordFeedback', () => {
		let createdSuggestion: BuddySuggestion;

		beforeEach(async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);
			const created = await service.generateSuggestions();

			createdSuggestion = created[0];
		});

		it('should return success for applied feedback', async () => {
			const result = await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED);

			expect(result.success).toBe(true);
		});

		it('should return success for dismissed feedback', async () => {
			const result = await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.DISMISSED);

			expect(result.success).toBe(true);
		});

		it('should create the scene of an applied scene suggestion', async () => {
			const result = await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED);

			expect(sceneSuggestion.createSceneFromSuggestion).toHaveBeenCalledWith(
				createdSuggestion.id,
				'space-1',
				createdSuggestion.metadata,
			);
			expect(result.scene).toEqual({ sceneId: 'scene-1', name: 'Evening', actionCount: 2 });
		});

		it('should create one scene when a suggestion is applied twice at once', async () => {
			const results = await Promise.allSettled([
				service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED),
				service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED),
			]);

			expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
			expect(sceneSuggestion.createSceneFromSuggestion).toHaveBeenCalledTimes(1);
		});

		it('should keep the suggestion active when its scene could not be created', async () => {
			sceneSuggestion.createSceneFromSuggestion.mockResolvedValueOnce({ error: 'Space not found' });

			const failed = await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED);

			expect(failed).toMatchObject({ success: false, scene: { error: 'Space not found' } });
			expect(await service.getActiveSuggestions()).toHaveLength(1);

			const retried = await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED);

			expect(retried.success).toBe(true);
			expect(await service.getActiveSuggestions()).toHaveLength(0);
		});

		it('should reject an expired suggestion that the cleanup has not marked yet', async () => {
			mockRepo._store.get(createdSuggestion.id).expiresAt = new Date(Date.now() - 1);

			await expect(service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED)).rejects.toThrow(
				BuddySuggestionNotFoundException,
			);
			expect(sceneSuggestion.createSceneFromSuggestion).not.toHaveBeenCalled();
		});

		it('should not create a scene for dismissed or other suggestions', async () => {
			await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.DISMISSED);

			const [other] = await service.createFromEvaluatorResults([
				{ type: SuggestionType.CONFLICT_HEATING_WINDOW, title: 'T', reason: 'R', spaceId: 'space-1', metadata: {} },
			]);

			expect(await service.recordFeedback(other.id, SuggestionFeedback.APPLIED)).toMatchObject({ success: true });
			expect(sceneSuggestion.createSceneFromSuggestion).not.toHaveBeenCalled();
		});

		it('should set cooldown after feedback', async () => {
			await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED);

			const onCooldown = await service.isOnCooldown('space-1', SuggestionType.PATTERN_SCENE_CREATE);

			expect(onCooldown).toBe(true);
		});

		it('should throw for non-existent suggestion ID', async () => {
			await expect(service.recordFeedback('nonexistent', SuggestionFeedback.APPLIED)).rejects.toThrow(
				BuddySuggestionNotFoundException,
			);
		});

		it('should reject feedback on already-processed suggestion', async () => {
			await service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED);

			await expect(service.recordFeedback(createdSuggestion.id, SuggestionFeedback.APPLIED)).rejects.toThrow(
				BuddySuggestionNotFoundException,
			);
		});
	});

	describe('automation suggestions', () => {
		const automationResult = (metadata: Record<string, unknown> = {}): EvaluatorResult => ({
			type: SuggestionType.PATTERN_AUTOMATION_CREATE,
			title: 'Automate this routine?',
			reason: 'You perform 2 actions in Living Room around 7 PM regularly.',
			spaceId: 'space-1',
			metadata: {
				sequence: 'multi-action',
				sequenceHash: 'hash-a',
				draft: { name: 'Living Room Evening' },
				...metadata,
			},
		});

		it('stores the draft with the suggestion and does not announce it', async () => {
			const [created] = await service.createFromEvaluatorResults([automationResult()]);

			expect(created.type).toBe(SuggestionType.PATTERN_AUTOMATION_CREATE);
			expect(created.metadata.draft).toEqual({ name: 'Living Room Evening' });
			// The panel and the messaging channels could only "accept" it without anything happening
			expect(eventEmitter.emit).not.toHaveBeenCalled();
			expect(await service.getActiveSuggestions('space-1')).toHaveLength(1);
		});

		it('offers one automation per routine and space', async () => {
			const created = await service.createFromEvaluatorResults([
				automationResult(),
				automationResult(),
				automationResult({ sequenceHash: 'hash-b' }),
			]);

			expect(created.map((suggestion) => suggestion.metadata.sequenceHash)).toEqual(['hash-a', 'hash-b']);
		});

		it('is offered next to the scene suggestion for the same routine', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern()]);

			await service.createFromEvaluatorResults([
				automationResult({ sequence: 'single', sequenceHash: undefined, intentType: IntentType.LIGHT_TOGGLE }),
			]);

			const scenes = await service.generateSuggestions();

			expect(scenes).toHaveLength(1);
			expect(scenes[0].type).toBe(SuggestionType.PATTERN_SCENE_CREATE);
		});

		it('does not offer a routine again once it was answered', async () => {
			const [dismissed] = await service.createFromEvaluatorResults([automationResult()]);

			await service.recordFeedback(dismissed.id, SuggestionFeedback.DISMISSED);

			// Past the cooldown, the routine is still in the action history
			const feedbackAt = mockRepo._store.get(dismissed.id).feedbackAt;

			mockRepo._store.get(dismissed.id).feedbackAt = new Date(feedbackAt.getTime() - 5 * 60 * 60 * 1000);

			expect(await service.createFromEvaluatorResults([automationResult()])).toEqual([]);
			expect(await service.createFromEvaluatorResults([automationResult({ sequenceHash: 'hash-b' })])).toHaveLength(1);
		});

		it('offers a routine again once its answer is older than the action history', async () => {
			const [accepted] = await service.createFromEvaluatorResults([automationResult()]);

			await service.recordFeedback(accepted.id, SuggestionFeedback.APPLIED);

			mockRepo._store.get(accepted.id).feedbackAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);

			expect(await service.createFromEvaluatorResults([automationResult()])).toHaveLength(1);
		});
	});

	describe('concurrency', () => {
		it('should not create duplicates when generateSuggestions and createFromEvaluatorResults overlap', async () => {
			patternDetector.detectPatterns.mockReturnValue([makePattern({ spaceId: 'room-1' })]);

			const evalResult: EvaluatorResult = {
				type: SuggestionType.PATTERN_SCENE_CREATE,
				title: 'Create a scene for this?',
				reason: 'Detected a pattern in room-1',
				spaceId: 'room-1',
				metadata: { intentType: IntentType.LIGHT_TOGGLE },
			};

			// Fire both concurrently — mutex should serialize them
			const [generated, fromEval] = await Promise.all([
				service.generateSuggestions(),
				service.createFromEvaluatorResults([evalResult]),
			]);

			// Only one should have created a suggestion; the other should see the duplicate
			const total = generated.length + fromEval.length;

			expect(total).toBe(1);
		});
	});
});
