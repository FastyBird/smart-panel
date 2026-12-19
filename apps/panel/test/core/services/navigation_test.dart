import 'package:fastybird_smart_panel/core/services/navigation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('shows a page once, however often it is asked for', (
    tester,
  ) async {
    final navigation = NavigationService();
    await tester.pumpWidget(
      MaterialApp(
        navigatorKey: navigation.navigatorKey,
        home: const Text('home'),
        onGenerateRoute: (settings) => MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => Text(settings.name!),
        ),
      ),
    );

    navigation.showOnce('/device/door');
    await tester.pumpAndSettle();
    navigation.showOnce('/device/door');
    await tester.pumpAndSettle();
    expect(find.text('/device/door'), findsOneWidget);
    navigation.goBack();
    await tester.pumpAndSettle();
    expect(find.text('home'), findsOneWidget);

    // It was closed, so it opens again; another page goes on top.
    navigation.showOnce('/device/door');
    await tester.pumpAndSettle();
    navigation.showOnce('/device/gate');
    await tester.pumpAndSettle();
    expect(find.text('/device/gate'), findsOneWidget);
    navigation.goBack();
    await tester.pumpAndSettle();
    expect(find.text('/device/door'), findsOneWidget);
  });
}
