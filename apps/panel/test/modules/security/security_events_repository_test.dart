import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/security/module.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_events.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'scoped history is on demand and a late response after disposal is ignored',
    () async {
      final socket = SocketService();
      addTearDown(socket.dispose);
      final dio = Dio();
      addTearDown(dio.close);
      final requests = <RequestOptions>[];
      final release = Completer<void>();
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            requests.add(options);
            await release.future;
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': [
                    {
                      'id': 'e1',
                      'timestamp': '2026-12-31T12:00:00Z',
                      'event_type': 'alert_raised',
                    },
                  ],
                },
              ),
            );
          },
        ),
      );
      final module = SecurityModuleService(dio: dio, socketService: socket);
      addTearDown(module.dispose);
      addTearDown(module.statusRepository.dispose);
      await module.initialize(scoped: true);
      final events = module.eventsRepository;
      expect(events.state, SecurityEventsState.initial);
      expect(requests, isEmpty);

      final load = events.fetchEvents(limit: 10);
      final duplicate = events.fetchEvents(limit: 10);
      await pumpEventQueue();
      expect(events.state, SecurityEventsState.loading);
      expect(requests.single.path, '/modules/security/events');
      expect(requests.single.queryParameters, {'limit': 10});

      events.dispose();
      release.complete();
      await Future.wait([load, duplicate]);
      expect(events.events, isEmpty);
    },
  );
}
