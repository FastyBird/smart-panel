import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Map<String, dynamic> query;
  Object? points;
  late PropertyTimeseriesService service;

  setUp(() {
    final dio = Dio()
      ..interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            query = options.queryParameters;
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': {'points': points},
                },
              ),
            );
          },
        ),
      );
    service = PropertyTimeseriesService(dio: dio);
    points = <dynamic>[];
  });

  Future<PropertyTimeseries?> load(TimeRange range, {bool states = false}) =>
      service.getTimeseries(
        channelId: 'channel',
        propertyId: 'property',
        timeRange: range,
        states: states,
      );

  Duration span() => DateTime.parse(
    query['to'] as String,
  ).difference(DateTime.parse(query['from'] as String));

  test('30 days asks for 30 days', () async {
    await load(TimeRange.thirtyDays);

    expect(span(), const Duration(days: 30));
    expect(query['bucket'], '1h');
  });

  test('an hour also asks for the value it started with', () async {
    await load(TimeRange.oneHour);

    expect(span(), const Duration(hours: 2));
  });

  test('states ask for shorter buckets', () async {
    await load(TimeRange.sevenDays);
    expect(query['bucket'], '1h');

    await load(TimeRange.sevenDays, states: true);
    expect(query['bucket'], '5m');
  });

  test(
    'reads numbers, yes or no and names, and skips missing values',
    () async {
      const time = '2026-12-15T12:00:00.000Z';
      points = [
        for (final value in [21.5, true, 'false', 'good', null])
          {'time': time, 'value': value},
      ];
      final history = await load(TimeRange.oneDay);

      expect(history!.points.map((p) => (p.numericValue, p.text)), [
        (21.5, null),
        (1, null),
        (0, 'false'),
        (0, 'good'),
      ]);
    },
  );
}
