import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/features/suggestions/types/suggestion.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/suggestion.dart';
import 'package:fastybird_smart_panel/modules/buddy/repositories/buddy.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/buddy_suggestion_provider.dart';
import 'package:flutter_test/flutter_test.dart';

/// Answers the feedback POST with [status] and [body]; GET lists one
/// suggestion.
class _FakeAdapter implements HttpClientAdapter {
  int status;
  Map<String, dynamic> body;

  _FakeAdapter(this.status, this.body);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method == 'GET') {
      return _json(200, {
        'data': [
          {
            'id': 's1',
            'type': 'pattern_scene_create',
            'title': 'Create an evening scene',
            'reason': 'You dim the lights at 21:00 most days',
          },
        ],
      });
    }

    return _json(status, body);
  }

  ResponseBody _json(int status, Map<String, dynamic> body) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  void close({bool force = false}) {}
}

Dio _dio(_FakeAdapter adapter) {
  final dio = Dio(BaseOptions(baseUrl: 'http://panel.test'));
  dio.httpClientAdapter = adapter;

  return dio;
}

Map<String, dynamic> _result(bool success) => {
  'data': {'success': success},
};

void main() {
  group('submitSuggestionFeedback', () {
    test('a 201 answer that succeeded is recorded', () async {
      final repository = BuddyRepository(
        dio: _dio(_FakeAdapter(201, _result(true))),
      );

      expect(
        await repository.submitSuggestionFeedback('s1', 'applied'),
        SuggestionFeedbackOutcome.recorded,
      );
    });

    test('a 201 answer that did not succeed failed', () async {
      final repository = BuddyRepository(
        dio: _dio(_FakeAdapter(201, _result(false))),
      );

      expect(
        await repository.submitSuggestionFeedback('s1', 'applied'),
        SuggestionFeedbackOutcome.failed,
      );
    });

    test('a suggestion the gateway no longer has is gone', () async {
      final repository = BuddyRepository(
        dio: _dio(_FakeAdapter(404, {'message': 'Suggestion not found'})),
      );

      expect(
        await repository.submitSuggestionFeedback('s1', 'applied'),
        SuggestionFeedbackOutcome.gone,
      );
    });

    test('an error answer failed', () async {
      final repository = BuddyRepository(
        dio: _dio(_FakeAdapter(500, {'message': 'x'})),
      );

      expect(
        await repository.submitSuggestionFeedback('s1', 'applied'),
        SuggestionFeedbackOutcome.failed,
      );
    });
  });

  group('BuddySuggestionProvider', () {
    late _FakeAdapter adapter;
    late BuddyRepository repository;
    late SuggestionNotificationService notifications;
    late BuddySuggestionProvider provider;

    setUp(() async {
      await locator.reset();

      adapter = _FakeAdapter(201, _result(true));
      repository = BuddyRepository(dio: _dio(adapter));
      notifications = SuggestionNotificationService();
      provider = BuddySuggestionProvider();

      locator.registerSingleton<BuddyService>(
        BuddyService(buddyRepository: repository),
      );
      locator.registerSingleton<SuggestionNotificationService>(notifications);
      notifications.registerProvider(provider);

      await repository.fetchSuggestions();
    });

    tearDown(() async {
      await locator.reset();
    });

    Future<void> accept() async {
      notifications.enqueue(
        BuddyAppSuggestion(repository.suggestions.single),
        providerId: provider.providerId,
      );
      notifications.tapCurrent();

      // The tap's feedback is answered on the event loop.
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }

    test('a suggestion it could not apply is shown again, as failed', () async {
      adapter.body = _result(false);

      await accept();

      final AppSuggestion? shown = notifications.current;
      expect(shown?.id, 's1');
      expect(shown?.applyFailed, isTrue);
      expect(repository.suggestions.map((s) => s.id), ['s1']);
    });

    test('an applied suggestion is removed', () async {
      await accept();

      expect(notifications.current, isNull);
      expect(repository.suggestions, isEmpty);
    });

    test('a suggestion the gateway no longer has is removed', () async {
      adapter
        ..status = 404
        ..body = {'message': 'Suggestion not found'};

      await accept();

      expect(notifications.current, isNull);
      expect(repository.suggestions, isEmpty);
    });
  });
}
