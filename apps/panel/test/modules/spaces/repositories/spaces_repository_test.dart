import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_space_type.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_res_spaces.dart';
import 'package:fastybird_smart_panel/api/spaces_module/spaces_module_client.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retrofit/retrofit.dart';

class MockSpacesClient extends Mock implements SpacesModuleClient {}

class FakeSpacesBody extends Fake implements SpacesModuleResSpaces {}

const _kitchen = '550e8400-e29b-41d4-a716-446655440001';
const _hall = '550e8400-e29b-41d4-a716-446655440002';
const _office = '550e8400-e29b-41d4-a716-446655440003';

Map<String, dynamic> _space(String id, String name, {String type = 'room'}) => {
  'id': id,
  'type': type,
  'name': name,
  'display_order': 1,
};

void main() {
  late MockSpacesClient client;
  late SpacesRepository repository;
  late Completer<HttpResponse<SpacesModuleResSpaces>> answer;

  HttpResponse<SpacesModuleResSpaces> listOf(
    List<Map<String, dynamic>> spaces,
  ) {
    final options = RequestOptions(path: '/modules/spaces/spaces');

    return HttpResponse(
      FakeSpacesBody(),
      Response(
        requestOptions: options,
        statusCode: 200,
        data: {'data': spaces},
      ),
    );
  }

  setUp(() {
    client = MockSpacesClient();
    repository = SpacesRepository(apiClient: client);
    answer = Completer();
    when(() => client.getSpacesModuleSpaces()).thenAnswer((_) => answer.future);
  });

  test('a refresh does not bring back a room deleted while it ran', () async {
    repository.insert([_space(_kitchen, 'Kitchen'), _space(_hall, 'Hall')]);

    final refresh = repository.fetchAll();
    repository.delete(_kitchen);
    answer.complete(
      listOf([_space(_kitchen, 'Kitchen'), _space(_hall, 'Hall')]),
    );

    expect(await refresh, isTrue);
    expect(repository.getSpace(_kitchen), isNull);
    expect(repository.rooms.map((s) => s.id), [_hall]);
  });

  test('a refresh keeps a type change received while it ran', () async {
    repository.insert([_space(_kitchen, 'Kitchen')]);

    final refresh = repository.fetchAll();
    repository.insert([_space(_kitchen, 'Kitchen', type: 'zone')]);
    answer.complete(listOf([_space(_kitchen, 'Kitchen')]));
    await refresh;

    expect(repository.getSpace(_kitchen)?.type, SpacesModuleDataSpaceType.zone);
    expect(repository.rooms, isEmpty);
  });

  test('a refresh keeps a room created while it ran', () async {
    final refresh = repository.fetchAll();
    repository.insert([_space(_office, 'Office')]);
    answer.complete(listOf([_space(_hall, 'Hall')]));
    await refresh;

    expect(
      repository.rooms.map((s) => s.id),
      unorderedEquals([_hall, _office]),
    );
  });

  test('a refresh drops the rooms the server no longer has', () async {
    repository.insert([_space(_kitchen, 'Kitchen'), _space(_hall, 'Hall')]);

    final refresh = repository.fetchAll();
    answer.complete(listOf([_space(_hall, 'Hall Renamed')]));
    await refresh;

    expect(repository.getSpace(_kitchen), isNull);
    expect(repository.getSpace(_hall)?.name, 'Hall Renamed');
  });

  test('a live change held back one refresh, not the next one', () async {
    repository.insert([_space(_kitchen, 'Kitchen')]);

    final first = repository.fetchAll();
    repository.insert([_space(_kitchen, 'Kitchen Live')]);
    answer.complete(listOf([_space(_kitchen, 'Kitchen Old')]));
    await first;
    expect(repository.getSpace(_kitchen)?.name, 'Kitchen Live');

    answer = Completer();
    final second = repository.fetchAll();
    answer.complete(listOf([_space(_kitchen, 'Kitchen New')]));
    await second;

    expect(repository.getSpace(_kitchen)?.name, 'Kitchen New');
  });

  test('an older refresh answering last does not undo a newer one', () async {
    repository.insert([_space(_kitchen, 'Kitchen'), _space(_hall, 'Hall')]);

    final older = answer;
    final first = repository.fetchAll();
    answer = Completer();
    final second = repository.fetchAll();

    answer.complete(listOf([_space(_hall, 'Hall Renamed')]));
    await second;
    older.complete(
      listOf([_space(_kitchen, 'Kitchen'), _space(_hall, 'Hall')]),
    );
    expect(await first, isTrue);

    expect(repository.getSpace(_kitchen), isNull);
    expect(repository.getSpace(_hall)?.name, 'Hall Renamed');
  });

  test(
    'a newer refresh with an unreadable answer leaves the older one in',
    () async {
      repository.insert([_space(_kitchen, 'Kitchen')]);

      final older = answer;
      final first = repository.fetchAll();
      answer = Completer();
      final second = repository.fetchAll();

      answer.complete(
        HttpResponse(
          FakeSpacesBody(),
          Response(
            requestOptions: RequestOptions(path: '/modules/spaces/spaces'),
            statusCode: 200,
            data: {'data': 'broken'},
          ),
        ),
      );
      expect(await second, isFalse);
      older.complete(listOf([_space(_kitchen, 'Kitchen Renamed')]));
      await first;

      expect(repository.getSpace(_kitchen)?.name, 'Kitchen Renamed');
    },
  );

  test('an answer with an entry without an ID drops nothing', () async {
    repository.insert([_space(_kitchen, 'Kitchen'), _space(_hall, 'Hall')]);

    final refresh = repository.fetchAll();
    answer.complete(
      listOf([
        _space(_hall, 'Hall'),
        {'type': 'room', 'name': 'Kitchen', 'display_order': 1},
      ]),
    );
    await refresh;

    expect(repository.getSpace(_kitchen), isNotNull);
  });

  test('an unreadable live event does not hold back a refresh', () async {
    repository.insert([_space(_kitchen, 'Kitchen')]);

    final refresh = repository.fetchAll();
    repository.insert([
      {'id': _kitchen, 'type': 'room'},
    ]);
    answer.complete(listOf([_space(_kitchen, 'Kitchen Renamed')]));
    await refresh;

    expect(repository.getSpace(_kitchen)?.name, 'Kitchen Renamed');
  });

  test('stays loading until the last running refresh ends', () async {
    final older = answer;
    final first = repository.fetchAll();
    answer = Completer();
    final second = repository.fetchAll();

    older.complete(listOf([]));
    await first;
    expect(repository.isLoading, isTrue);

    answer.complete(listOf([]));
    await second;
    expect(repository.isLoading, isFalse);
  });
}
