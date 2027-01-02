import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class MockEnergyService extends Mock implements EnergyService {}

void main() {
	late MockEnergyService mockService;
	late EnergyRepository repository;

	setUp(() {
		mockService = MockEnergyService();
		repository = EnergyRepository(service: mockService);
	});

	tearDown(() {
		repository.dispose();
	});

	group('EnergyRepository', () {
		group('refreshHeaderSummary', () {
			EnergySummary used(double consumption) =>
				EnergySummary(consumption: consumption, range: 'today');

			setUp(() async {
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenAnswer((_) async => used(10));
				await repository.checkSupport('home');
			});

			test('a room\'s late answer leaves the home\'s alone', () async {
				final room = Completer<EnergySummary?>();
				when(() => mockService.fetchSummary('room', EnergyRange.today))
					.thenAnswer((_) => room.future);

				final pending = repository.refreshHeaderSummary('room', EnergyRange.today);
				await repository.refreshHeaderSummary('home', EnergyRange.today);
				expect(repository.headerSummaryFor('room', EnergyRange.today), isNull);

				room.complete(used(2));
				await pending;

				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 10);
				expect(repository.headerSummaryFor('room', EnergyRange.today)!.consumption, 2);
			});

			test('the latest call for a space wins', () async {
				final first = Completer<EnergySummary?>();
				var calls = 0;
				when(() => mockService.fetchSummary('home', EnergyRange.today)).thenAnswer((_) {
					calls++;
					return calls == 1 ? first.future : Future.value(used(12));
				});

				final older = repository.refreshHeaderSummary('home', EnergyRange.today);
				await repository.refreshHeaderSummary('home', EnergyRange.today);
				first.complete(used(11));
				await older;

				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 12);
			});

			test('a failed call does not cost the answer of the one before it', () async {
				final first = Completer<EnergySummary?>();
				var calls = 0;
				when(() => mockService.fetchSummary('home', EnergyRange.today)).thenAnswer((_) {
					calls++;
					return calls == 1 ? first.future : Future.error(Exception('gateway'));
				});

				final older = repository.refreshHeaderSummary('home', EnergyRange.today);
				await repository.refreshHeaderSummary('home', EnergyRange.today);
				first.complete(used(11));
				await older;

				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 11);
			});

			test('an answer without data keeps the summary and the older answer', () async {
				final first = Completer<EnergySummary?>();
				var calls = 0;
				when(() => mockService.fetchSummary('home', EnergyRange.today)).thenAnswer((_) {
					calls++;
					return calls == 1 ? first.future : Future.value(null);
				});

				final older = repository.refreshHeaderSummary('home', EnergyRange.today);
				await repository.refreshHeaderSummary('home', EnergyRange.today);
				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 10);

				first.complete(used(11));
				await older;

				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 11);
			});

			test('a range has its own summary', () async {
				when(() => mockService.fetchSummary('home', EnergyRange.week))
					.thenAnswer((_) async => used(70));

				await repository.refreshHeaderSummary('home', EnergyRange.week);

				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 10);
				expect(repository.headerSummaryFor('home', EnergyRange.week)!.consumption, 70);
			});
		});

		group('checkSupport', () {
			test('returns true when backend returns valid summary', () async {
				final summary = EnergySummary.fromJson({
					'consumption': 10.5,
					'range': 'today',
				});

				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenAnswer((_) async => summary);

				final result = await repository.checkSupport('home');

				expect(result, isTrue);
				expect(repository.isSupported, isTrue);
				expect(repository.supportChecked, isTrue);
				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 10.5);
			});

			test('overlapping checks share one request', () async {
				final first = Completer<EnergySummary?>();
				var calls = 0;
				when(() => mockService.fetchSummary('home', EnergyRange.today)).thenAnswer((_) {
					calls++;
					return calls == 1
						? first.future
						: Future.value(const EnergySummary(consumption: 12, range: 'today'));
				});

				final older = repository.checkSupport('home');
				final newer = repository.checkSupport('home');
				first.complete(const EnergySummary(consumption: 10, range: 'today'));

				expect(await older, isTrue);
				expect(await newer, isTrue);
				expect(calls, 1);
				expect(repository.isSupported, isTrue);
				expect(repository.headerSummaryFor('home', EnergyRange.today)!.consumption, 10);
			});

			test('returns false when backend returns null summary', () async {
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenAnswer((_) async => null);

				final result = await repository.checkSupport('home');

				expect(result, isFalse);
				expect(repository.isSupported, isFalse);
				expect(repository.supportChecked, isTrue);
			});

			test('returns false on 404 response', () async {
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenThrow(DioException(
						requestOptions: RequestOptions(path: '/modules/energy/energy/spaces/home/summary'),
						response: Response(
							requestOptions: RequestOptions(path: '/modules/energy/energy/spaces/home/summary'),
							statusCode: 404,
						),
						type: DioExceptionType.badResponse,
					));

				final result = await repository.checkSupport('home');

				expect(result, isFalse);
				expect(repository.isSupported, isFalse);
				expect(repository.supportChecked, isTrue);
			});

			test('returns false on 501 response', () async {
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenThrow(DioException(
						requestOptions: RequestOptions(path: '/modules/energy/energy/spaces/home/summary'),
						response: Response(
							requestOptions: RequestOptions(path: '/modules/energy/energy/spaces/home/summary'),
							statusCode: 501,
						),
						type: DioExceptionType.badResponse,
					));

				final result = await repository.checkSupport('home');

				expect(result, isFalse);
				expect(repository.isSupported, isFalse);
			});

			test('caches support check result', () async {
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenAnswer((_) async => EnergySummary.fromJson({
						'consumption': 5.0,
						'range': 'today',
					}));

				await repository.checkSupport('home');
				await repository.checkSupport('home');

				// Should only call the service once (cached)
				verify(() => mockService.fetchSummary('home', EnergyRange.today)).called(1);
			});
		});

		group('summary rendering', () {
			test('summary with production shows hasProduction true', () {
				final summary = EnergySummary.fromJson({
					'consumption': 15.2,
					'production': 8.5,
					'net': 6.7,
					'range': 'today',
				});

				expect(summary.hasProduction, isTrue);
				expect(summary.production, 8.5);
			});

			test('summary without production shows hasProduction false', () {
				final summary = EnergySummary.fromJson({
					'consumption': 15.2,
					'range': 'today',
				});

				expect(summary.hasProduction, isFalse);
				expect(summary.production, isNull);
			});

			test('summary with zero production shows hasProduction false', () {
				final summary = EnergySummary.fromJson({
					'consumption': 10.0,
					'production': 0.0,
					'range': 'today',
				});

				expect(summary.hasProduction, isFalse);
			});
		});

		group('state management', () {
			test('initial state is initial', () {
				expect(repository.state, EnergyDataState.initial);
				expect(repository.summary, isNull);
				expect(repository.timeseries, isNull);
				expect(repository.breakdown, isNull);
			});

			test('selectedRange defaults to today', () {
				expect(repository.selectedRange, EnergyRange.today);
			});
		});

		group('range changes', () {
			EnergySummary summary(double kWh, String range) =>
				EnergySummary(consumption: kWh, range: range);

			setUp(() {
				registerFallbackValue(EnergyRange.today);
				when(() => mockService.fetchTimeseries('home', any())).thenAnswer((_) async => null);
				when(() => mockService.fetchBreakdown('home', any(), limit: any(named: 'limit')))
					.thenAnswer((_) async => null);
			});

			test('retains the open range and its pending read until the detail leaves scope', () async {
				final week = Completer<EnergySummary?>();
				when(() => mockService.fetchSummary('home', EnergyRange.week)).thenAnswer((_) => week.future);
				void refresh({bool home = true}) {
					final batch = SnapshotBatch();
					repository.stageSnapshot(batch, {
						if (home) ('home', EnergyRange.today): summary(4, 'today'),
					});
					batch.commit();
				}

				refresh();
				final pending = repository.setRange('home', EnergyRange.week);
				refresh();
				expect(repository.state, EnergyDataState.loading);
				week.complete(summary(30, 'week'));
				await pending;
				refresh();
				expect(repository.dataRange, EnergyRange.week);
				expect(repository.summary!.consumption, 30);
				refresh(home: false);
				expect(repository.dataRange, isNull);
				expect(repository.summary, isNull);
			});

			test('keeps the previous range\'s data while the new one loads', () async {
				final week = Completer<EnergySummary?>();
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenAnswer((_) async => summary(4.82, 'today'));
				when(() => mockService.fetchSummary('home', EnergyRange.week))
					.thenAnswer((_) => week.future);

				await repository.fetchData('home');
				expect(repository.dataRange, EnergyRange.today);

				final pending = repository.setRange('home', EnergyRange.week);
				expect(repository.state, EnergyDataState.loading);
				expect(repository.selectedRange, EnergyRange.week);
				expect(repository.dataRange, EnergyRange.today);
				expect(repository.summary!.consumption, 4.82);

				week.complete(summary(30, 'week'));
				await pending;
				expect(repository.dataRange, EnergyRange.week);
				expect(repository.summary!.consumption, 30);
				expect(repository.state, EnergyDataState.loaded);
			});

			test('the last fetch wins over a slower earlier one', () async {
				final week = Completer<EnergySummary?>();
				when(() => mockService.fetchSummary('home', EnergyRange.week))
					.thenAnswer((_) => week.future);
				when(() => mockService.fetchSummary('home', EnergyRange.month))
					.thenAnswer((_) async => summary(120, 'month'));

				final slow = repository.setRange('home', EnergyRange.week);
				await repository.setRange('home', EnergyRange.month);
				week.complete(summary(30, 'week'));
				await slow;

				expect(repository.dataRange, EnergyRange.month);
				expect(repository.summary!.consumption, 120);
				expect(repository.state, EnergyDataState.loaded);
			});

			test('a retry of the same range drops the older answer', () async {
				final first = Completer<EnergySummary?>();
				var calls = 0;
				when(() => mockService.fetchSummary('home', EnergyRange.today)).thenAnswer((_) {
					calls++;
					return calls == 1 ? first.future : Future.value(summary(5, 'today'));
				});

				final older = repository.fetchData('home');
				await repository.fetchData('home');
				first.complete(summary(1, 'today'));
				await older;

				expect(repository.summary!.consumption, 5);
			});

			test('a failed fetch clears the data', () async {
				when(() => mockService.fetchSummary('home', EnergyRange.today))
					.thenAnswer((_) async => summary(4.82, 'today'));
				when(() => mockService.fetchSummary('home', EnergyRange.week))
					.thenThrow(Exception('gateway'));

				await repository.fetchData('home');
				await repository.setRange('home', EnergyRange.week);

				expect(repository.state, EnergyDataState.error);
				expect(repository.dataRange, isNull);
				expect(repository.summary, isNull);
			});
		});
	});
}
