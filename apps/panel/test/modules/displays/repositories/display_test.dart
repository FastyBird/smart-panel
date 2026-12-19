import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/displays_module/displays_module_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_req_update_display.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_res_display.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retrofit/retrofit.dart';

import '../display_fixtures.dart';

class _ApiClient extends Mock implements ApiClient {}

class _DisplaysClient extends Mock implements DisplaysModuleClient {}

class _Answer extends Fake implements HttpResponse<DisplaysModuleResDisplay> {
  _Answer(int status)
    : response = Response<dynamic>(
        requestOptions: RequestOptions(),
        statusCode: status,
      );

  @override
  final Response<dynamic> response;
}

class _Body extends Fake implements DisplaysModuleReqUpdateDisplay {}

void main() {
  late _DisplaysClient client;
  late DisplayRepository repository;
  late List<bool?> sent;
  late int status;
  // When set, a save is answered only when the test does so.
  late List<Completer<void>>? held;

  setUpAll(() => registerFallbackValue(_Body()));

  setUp(() {
    client = _DisplaysClient();
    final api = _ApiClient();
    when(() => api.displaysModule).thenReturn(client);
    sent = [];
    status = 200;
    held = null;
    when(
      () => client.updateDisplaysModuleDisplayMe(body: any(named: 'body')),
    ).thenAnswer((invocation) async {
      final body =
          invocation.namedArguments[#body] as DisplaysModuleReqUpdateDisplay;
      sent.add(body.data!.doorbellOverlay);
      if (held case final held?) {
        final answer = Completer<void>();
        held.add(answer);
        await answer.future;
      }
      if (status == 0) throw DioException(requestOptions: RequestOptions());

      return _Answer(status);
    });
    repository = DisplayRepository(apiClient: api, dio: Dio());
  });

  test('the doorbell overlay is on until the backend says otherwise', () {
    expect(repository.hasDoorbellOverlay, isTrue);

    repository.insertDisplay(displayJson({'doorbell_overlay': false}));
    expect(repository.hasDoorbellOverlay, isFalse);

    repository.insertDisplay(displayJson());
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('saves the doorbell overlay', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    var told = 0;
    repository.addListener(() => told++);

    expect(await repository.setDisplayDoorbellOverlay(false), isTrue);
    expect(sent, [false]);
    expect(repository.hasDoorbellOverlay, isFalse);
    expect(told, 1);

    expect(await repository.setDisplayDoorbellOverlay(true), isTrue);
    expect(sent, [false, true]);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('keeps the doorbell overlay when saving fails', () async {
    expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
    expect(sent, isEmpty);

    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    for (final failure in [500, 0]) {
      status = failure;
      expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
      expect(repository.hasDoorbellOverlay, isTrue, reason: '$failure');
    }
  });

  test('saves the doorbell overlay one switch after the other', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = held = [];

    final off = repository.setDisplayDoorbellOverlay(false);
    final on = repository.setDisplayDoorbellOverlay(true);
    await pumpEventQueue();
    // The second could otherwise overtake the first, here or on the backend.
    expect(sent, [false]);

    answers.single.complete();
    expect(await off, isTrue);
    await pumpEventQueue();
    expect(sent, [false, true]);

    answers.last.complete();
    expect(await on, isTrue);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('a failed save does not hold up the next one', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = held = [];
    status = 0;

    final first = repository.setDisplayDoorbellOverlay(false);
    final second = repository.setDisplayDoorbellOverlay(false);
    await pumpEventQueue();
    answers.single.complete();
    expect(await first, isFalse);

    status = 200;
    await pumpEventQueue();
    answers.last.complete();
    expect(await second, isTrue);
    expect(sent, [false, false]);
    expect(repository.hasDoorbellOverlay, isFalse);
  });

  test('another setting leaves the doorbell overlay out', () async {
    // The admin may just have switched it, and this panel not know yet.
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    expect(await repository.setDisplayScreenSaver(false), isTrue);
    expect(sent, [null]);
  });
}
