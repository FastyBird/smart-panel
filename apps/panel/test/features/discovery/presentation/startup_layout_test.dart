import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/app_logo.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'startup_test_utils.dart';

const _sizes = {
  'square': Size(240, 240),
  'XS': Size(400, 240),
  'XS portrait': Size(240, 400),
  '208 wide': Size(208, 400),
  'M+': Size(640, 400),
  'M portrait': Size(360, 640),
  'L': Size(960, 540),
  'nearly square Expanded': Size(512, 480),
};

List<StartupChoice> _choices(int count) => [
  for (var i = 0; i < count; i++)
    StartupChoice(
      label: 'Gateway $i with a fairly long name',
      subtitle: '192.168.1.$i:3000',
      icon: MdiIcons.homeOutline,
      selected: i == 0,
      onTap: () {},
    ),
];

List<StartupAction> _three() => [
  StartupAction(
    label: 'Search again',
    icon: MdiIcons.refresh,
    onPressed: () {},
  ),
  StartupAction(
    label: 'Enter address',
    icon: MdiIcons.keyboardOutline,
    onPressed: () {},
  ),
  StartupAction(label: 'Connect', primary: true, onPressed: () {}),
];

Widget _list({int rows = 6, StartupBanner? banner}) => Scaffold(
  body: StartupLayout(
    title: 'Choose your gateway',
    text: 'These were found on your network.',
    banner: banner,
    list: StartupChoiceList(label: 'Gateways', choices: _choices(rows)),
    actions: _three(),
  ),
);

Widget _centred() => Scaffold(
  body: StartupLayout(
    title: 'The panel could not start',
    text:
        'Restarting usually fixes this. If it keeps happening, check the gateway.',
    visual: StartupVisual(
      icon: MdiIcons.alertOutline,
      tone: StartupTone.danger,
    ),
    detail: 'SocketException: Connection refused ' * 6,
    banner: const StartupBanner(text: 'Could not connect to the gateway'),
    actions: [StartupAction(label: 'Restart', primary: true, onPressed: () {})],
  ),
);

void main() {
  tearDown(() async => locator.reset());

  group('StartupLayout', () {
    for (final size in _sizes.entries) {
      testWidgets('a list screen fits at ${size.key}', (tester) async {
        await pumpStartup(
          tester,
          _list(banner: const StartupBanner(text: 'x', danger: true)),
          canvas: size.value,
        );

        expect(tester.takeException(), isNull);
        expect(find.text('Choose your gateway'), findsOneWidget);
        expect(find.byType(AppLogo), findsOneWidget);
      });

      testWidgets('a centred screen fits at ${size.key}', (tester) async {
        await pumpStartup(tester, _centred(), canvas: size.value, dark: true);

        expect(tester.takeException(), isNull);
        expect(find.text('Restart'), findsOneWidget);
      });
    }

    testWidgets('keeps a long banner over a list to two lines', (tester) async {
      final text =
          'Could not connect to ${'a gateway with a very long name ' * 8}';
      await pumpStartup(
        tester,
        _list(banner: StartupBanner(text: text)),
        canvas: const Size(240, 240),
      );

      expect(tester.takeException(), isNull);
      expect(tester.widget<Text>(find.text(text)).maxLines, 2);
    });

    testWidgets('puts the list beside the head in landscape', (tester) async {
      await pumpStartup(tester, _list(), canvas: const Size(640, 400));

      final title = tester.getRect(find.text('Choose your gateway'));
      final list = tester.getRect(find.byType(StartupChoiceList));

      expect(list.left, greaterThan(title.right));
    });

    testWidgets('puts the list under the head in portrait', (tester) async {
      await pumpStartup(tester, _list(), canvas: const Size(360, 640));

      final title = tester.getRect(find.text('Choose your gateway'));
      final list = tester.getRect(find.byType(StartupChoiceList));

      expect(list.top, greaterThan(title.bottom));
    });

    testWidgets('stacks the list under the head on the square', (tester) async {
      await pumpStartup(tester, _list(), canvas: const Size(240, 240));

      final title = tester.getRect(find.text('Choose your gateway'));
      final list = tester.getRect(find.byType(StartupChoiceList));

      expect(list.top, greaterThan(title.bottom));
    });

    testWidgets('shows the wordmark beside a list only in two panes', (
      tester,
    ) async {
      await pumpStartup(tester, _list(), canvas: const Size(640, 400));
      expect(tester.widget<AppLogo>(find.byType(AppLogo)).wordmark, isTrue);

      await pumpStartup(tester, _list(), canvas: const Size(360, 640));
      expect(tester.widget<AppLogo>(find.byType(AppLogo)).wordmark, isFalse);
    });

    testWidgets('three buttons keep their labels when there is room', (
      tester,
    ) async {
      await pumpStartup(tester, _list(), canvas: const Size(960, 540));

      expect(find.text('Search again'), findsOneWidget);
      expect(find.text('Enter address'), findsOneWidget);
    });

    testWidgets(
      'three buttons drop the labels of the ones with an icon when narrow',
      (tester) async {
        await pumpStartup(tester, _list(), canvas: const Size(640, 400));

        expect(find.text('Search again'), findsNothing);
        expect(find.text('Enter address'), findsNothing);
        expect(find.text('Connect'), findsOneWidget);
        expect(find.bySemanticsLabel('Search again'), findsOneWidget);
      },
    );

    testWidgets('a button without an action looks disabled', (tester) async {
      await pumpStartup(
        tester,
        Scaffold(
          body: StartupLayout(
            title: 'Choose',
            actions: [
              const StartupAction(label: 'Off', primary: true),
              StartupAction(label: 'On', primary: true, onPressed: () {}),
            ],
          ),
        ),
      );

      Color fill(String label) => tester
          .widget<Material>(
            find
                .ancestor(of: find.text(label), matching: find.byType(Material))
                .first,
          )
          .color!;
      final theme = Theme.of(tester.element(find.text('Off')));

      expect(fill('Off'), theme.neutrals.fillBase);
      expect(fill('On'), theme.accent.fill);
    });

    testWidgets('a busy or disabled button does not react', (tester) async {
      var taps = 0;
      await pumpStartup(
        tester,
        Scaffold(
          body: StartupLayout(
            title: 'Saving',
            actions: [
              StartupAction(
                label: 'Saving',
                busy: true,
                onPressed: () => taps++,
              ),
              const StartupAction(label: 'Confirm', primary: true),
            ],
          ),
        ),
      );

      await tester.tap(find.text('Saving').last);
      await tester.tap(find.text('Confirm'));

      expect(taps, 0);
    });
  });

  group('StartupChoiceList', () {
    testWidgets('tells screen readers which row is chosen', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpStartup(tester, _list(rows: 2));

      expect(
        tester.getSemantics(find.text('Gateway 0 with a fairly long name')),
        matchesSemantics(
          isSelected: true,
          hasSelectedState: true,
          hasTapAction: true,
          hasFocusAction: true,
          isButton: true,
          hasEnabledState: true,
          isEnabled: true,
          isFocusable: true,
          label: 'Gateway 0 with a fairly long name\n192.168.1.0:3000',
        ),
      );
      semantics.dispose();
    });
  });
}
