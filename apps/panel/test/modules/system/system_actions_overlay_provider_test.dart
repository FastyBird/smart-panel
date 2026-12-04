import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_done.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_done.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_done.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';
import 'package:fastybird_smart_panel/modules/system/services/system_actions_overlay_provider.dart';
import 'package:flutter_test/flutter_test.dart';

final AppLocalizations _l = AppLocalizationsEn();

void main() {
  late OverlayManager manager;
  late EventBus bus;
  late SystemActionsOverlayProvider provider;
  late List<SystemActionType> retries;
  late Completer<bool> retryResult;

  AppOverlayEntry entry() => manager.getEntry(SystemActionOverlayIds.action)!;

  bool active() => manager.isActive(SystemActionOverlayIds.action);

  List<String> actionLabels() =>
      entry().actions.map((a) => a.label(_l)).toList();

  SystemActionsOverlayProvider create({bool withRetry = true}) =>
      SystemActionsOverlayProvider(
        overlayManager: manager,
        eventBus: bus,
        onRetry: withRetry
            ? (action) {
                retries.add(action);
                retryResult = Completer<bool>();

                return retryResult.future;
              }
            : null,
      )..init();

  setUp(() {
    manager = OverlayManager();
    bus = EventBus(sync: true);
    retries = [];
    retryResult = Completer<bool>();
    provider = create();
  });

  tearDown(() {
    provider.dispose();
  });

  test('a running restart is a full screen with no actions and a turning '
      'icon', () {
    bus.fire(RebootInProgressEvent());

    expect(active(), isTrue);
    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().closable, isFalse);
    expect(entry().title!(_l), 'Restarting the panel');
    expect(entry().colorScheme, OverlayColorScheme.primary);
    expect(entry().showProgress, isTrue);
    expect(entry().actions, isEmpty);
  });

  test('power off and factory reset run full screen too', () {
    bus.fire(PowerOffInProgressEvent());

    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().title!(_l), 'Turning off');
    expect(entry().actions, isEmpty);

    bus.fire(FactoryResetInProgressEvent());

    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().title!(_l), 'Resetting the panel');
    expect(entry().colorScheme, OverlayColorScheme.warning);
  });

  test('a done restart keeps the full screen for 10 s', () {
    fakeAsync((async) {
      // Subscriptions run in the zone they were made in, so the timers they
      // start must be made under fake time.
      provider.dispose();
      provider = create();

      bus.fire(RebootInProgressEvent());
      bus.fire(RebootDoneEvent());

      async.elapse(const Duration(seconds: 9));
      expect(active(), isTrue);

      async.elapse(const Duration(seconds: 2));
      expect(active(), isFalse);
    });
  });

  test('a done factory reset is a card the user confirms with Continue', () {
    fakeAsync((async) {
      // Subscriptions run in the zone they were made in, so the timers they
      // start must be made under fake time.
      provider.dispose();
      provider = create();

      bus.fire(FactoryResetInProgressEvent());
      bus.fire(FactoryResetDoneEvent());

      expect(entry().displayType, OverlayDisplayType.overlay);
      expect(entry().colorScheme, OverlayColorScheme.success);
      expect(entry().title!(_l), 'Panel reset');
      expect(actionLabels(), ['Continue']);

      entry().actions.single.onPressed!();
      expect(active(), isFalse);

      // It also goes by itself.
      bus.fire(FactoryResetDoneEvent());
      async.elapse(const Duration(seconds: 11));
      expect(active(), isFalse);
    });
  });

  test('a failed restart is a card with Close and Try again that stays', () {
    fakeAsync((async) {
      // Subscriptions run in the zone they were made in, so the timers they
      // start must be made under fake time.
      provider.dispose();
      provider = create();

      bus.fire(RebootInProgressEvent());
      bus.fire(RebootErrorEvent(retryable: true));

      expect(entry().displayType, OverlayDisplayType.overlay);
      expect(entry().colorScheme, OverlayColorScheme.error);
      expect(entry().title!(_l), 'The panel restart failed');
      expect(
        entry().message!(_l),
        'It stopped with an error before it finished.',
      );
      expect(actionLabels(), ['Close', 'Try again']);
      expect(entry().actions.first.style, OverlayActionStyle.outlined);
      expect(entry().actions.last.style, OverlayActionStyle.filled);

      async.elapse(const Duration(seconds: 30));
      expect(active(), isTrue);

      entry().actions.first.onPressed!();
      expect(active(), isFalse);
    });
  });

  test('a failed factory reset does not claim nothing was erased', () {
    bus.fire(FactoryResetErrorEvent(retryable: true));

    expect(entry().title!(_l), 'The panel reset did not finish');
    expect(
      entry().message!(_l),
      'Some settings may already be cleared. Check them before you go on.',
    );
  });

  test('Try again starts the action again and brings the card back when it '
      'cannot start', () async {
    bus.fire(RebootErrorEvent(retryable: true));

    entry().actions.last.onPressed!();

    // The running screen shows while the command waits for its
    // acknowledgement, so the panel is not usable meanwhile.
    expect(retries, [SystemActionType.reboot]);
    expect(active(), isTrue);
    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().title!(_l), 'Restarting the panel');
    expect(entry().actions, isEmpty);

    retryResult.complete(false);
    await Future<void>.delayed(Duration.zero);

    expect(active(), isTrue);
    expect(entry().title!(_l), 'The panel restart failed');
  });

  test('Try again that starts leaves the overlay to the action events', () async {
    bus.fire(RebootErrorEvent(retryable: true));

    entry().actions.last.onPressed!();
    bus.fire(RebootInProgressEvent());
    retryResult.complete(false);
    await Future<void>.delayed(Duration.zero);

    // The running screen stays; the late result does not bring back the card.
    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().title!(_l), 'Restarting the panel');
  });

  test('a completion that arrives while Try again waits is not replaced by '
      'the failed card', () {
    fakeAsync((async) {
      provider.dispose();
      provider = create();

      for (final (running, error, done) in [
        (
          RebootInProgressEvent(),
          RebootErrorEvent(retryable: true),
          RebootDoneEvent(),
        ),
        (
          PowerOffInProgressEvent(),
          PowerOffErrorEvent(retryable: true),
          PowerOffDoneEvent(),
        ),
      ]) {
        bus.fire(running);
        bus.fire(error);
        entry().actions.last.onPressed!();

        // Done hides after a delay; the late "could not start" must not
        // bring the card back or cancel that hide.
        bus.fire(done);
        retryResult.complete(false);
        async.flushMicrotasks();

        expect(entry().displayType, OverlayDisplayType.fullScreen);
        expect(entry().actions, isEmpty);

        async.elapse(const Duration(seconds: 11));
        expect(active(), isFalse);
      }

      expect(retries, [SystemActionType.reboot, SystemActionType.powerOff]);
    });
  });

  test('a done or failed event for another action or device does not end '
      'the running screen', () {
    fakeAsync((async) {
      provider.dispose();
      provider = create();

      bus.fire(FactoryResetInProgressEvent());

      // The gateway's restart finishes and its power off fails meanwhile.
      bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));
      bus.fire(RebootDoneEvent());
      bus.fire(PowerOffErrorEvent(target: SystemActionTarget.gateway));
      bus.fire(
        FactoryResetDoneEvent(target: SystemActionTarget.gateway),
      );
      async.elapse(const Duration(seconds: 11));

      expect(active(), isTrue);
      expect(entry().displayType, OverlayDisplayType.fullScreen);
      expect(entry().title!(_l), 'Resetting the panel');

      // Its own result still ends it.
      bus.fire(FactoryResetDoneEvent());
      expect(entry().title!(_l), 'Panel reset');
    });
  });

  test('a result for another action or device does not end a failure '
      'card', () {
    fakeAsync((async) {
      provider.dispose();
      provider = create();

      bus.fire(FactoryResetInProgressEvent());
      bus.fire(FactoryResetErrorEvent(retryable: true));

      bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));
      bus.fire(PowerOffErrorEvent(target: SystemActionTarget.gateway));
      async.elapse(const Duration(seconds: 11));

      expect(active(), isTrue);
      expect(entry().title!(_l), 'The panel reset did not finish');
      expect(actionLabels(), ['Close', 'Try again']);
    });
  });

  test('a running screen whose result never comes gives the panel back '
      'after runningTimeout', () {
    fakeAsync((async) {
      provider.dispose();
      provider = create();

      bus.fire(RebootErrorEvent(retryable: true));
      entry().actions.last.onPressed!();
      retryResult.complete(true);
      // The action starts; its done or error event is then lost.
      bus.fire(RebootInProgressEvent());

      async.elapse(
        SystemActionsOverlayProvider.runningTimeout - const Duration(seconds: 1),
      );
      expect(entry().title!(_l), 'Restarting the panel');

      async.elapse(const Duration(seconds: 1));
      expect(active(), isFalse);
    });
  });

  test('an all-in-one panel says the gateway stops with it', () {
    bus.fire(RebootInProgressEvent(target: SystemActionTarget.allInOne));
    expect(entry().title!(_l), 'Restarting the panel');
    expect(entry().message!(_l), contains('also runs the gateway'));
    expect(entry().message!(_l), isNot(contains('keeps working')));

    bus.fire(PowerOffInProgressEvent(target: SystemActionTarget.allInOne));
    expect(entry().message!(_l), contains('also runs the gateway'));
    expect(entry().message!(_l), isNot(contains('keeps working')));

    // Its retry keeps the all-in-one copy.
    bus.fire(PowerOffErrorEvent(
      retryable: true,
      target: SystemActionTarget.allInOne,
    ));
    entry().actions.last.onPressed!();
    expect(entry().message!(_l), contains('also runs the gateway'));
  });

  test('an all-in-one reset says the gateway is erased too', () {
    bus.fire(FactoryResetInProgressEvent(target: SystemActionTarget.allInOne));
    expect(entry().message!(_l), contains('the gateway it runs'));

    bus.fire(FactoryResetDoneEvent(target: SystemActionTarget.allInOne));
    expect(entry().message!(_l), contains('the gateway it runs'));
    expect(entry().message!(_l), isNot(contains('ask for its gateway')));
  });

  group('overlapping actions', () {
    test('a failure of an action behind another one shows when the screen '
        'is done', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        bus.fire(FactoryResetInProgressEvent());
        expect(entry().title!(_l), 'Resetting the panel');

        // The gateway restart fails behind the reset: it waits.
        bus.fire(RebootErrorEvent(target: SystemActionTarget.gateway));
        expect(entry().title!(_l), 'Resetting the panel');

        bus.fire(FactoryResetDoneEvent());
        expect(entry().title!(_l), 'Panel reset');

        entry().actions.single.onPressed!();
        expect(active(), isTrue);
        expect(entry().title!(_l), 'The gateway restart failed');
        expect(actionLabels(), ['Close']);

        entry().actions.single.onPressed!();
        expect(active(), isFalse);
      });
    });

    test('a waiting result shows after the 10 s a done screen stays', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(FactoryResetInProgressEvent());
        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        bus.fire(FactoryResetErrorEvent(retryable: true));
        expect(entry().title!(_l), 'Restarting the gateway');

        bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(seconds: 10));

        expect(entry().title!(_l), 'The panel reset did not finish');
        expect(actionLabels(), ['Close', 'Try again']);
      });
    });

    test('an action still running comes back when the newer one is done', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        bus.fire(FactoryResetInProgressEvent());
        bus.fire(FactoryResetErrorEvent(retryable: true));

        entry().actions.first.onPressed!();
        expect(active(), isTrue);
        expect(entry().displayType, OverlayDisplayType.fullScreen);
        expect(entry().title!(_l), 'Restarting the gateway');

        bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(seconds: 10));
        expect(active(), isFalse);
      });
    });

    test('an action that finished behind another one does not come back', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        bus.fire(FactoryResetInProgressEvent());
        bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));

        bus.fire(FactoryResetDoneEvent());
        entry().actions.single.onPressed!();

        expect(active(), isFalse);
      });
    });

    test('an action still running comes back with its own timeout', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        bus.fire(FactoryResetInProgressEvent());
        bus.fire(FactoryResetErrorEvent(retryable: true));
        entry().actions.first.onPressed!();

        async.elapse(
          SystemActionsOverlayProvider.runningTimeout -
              const Duration(seconds: 1),
        );
        expect(entry().title!(_l), 'Restarting the gateway');

        async.elapse(const Duration(seconds: 1));
        expect(active(), isFalse);
      });
    });

    test('a covered action times out from its own start, not when it comes '
        'back', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(minutes: 4));
        bus.fire(FactoryResetInProgressEvent());

        // The gateway's result never came; its time ran out behind the
        // reset.
        async.elapse(const Duration(minutes: 2));
        expect(entry().title!(_l), 'Resetting the panel');

        bus.fire(FactoryResetErrorEvent(retryable: true));
        entry().actions.first.onPressed!();
        expect(active(), isFalse);
      });
    });

    test('a covered action that times out leaves the screen on top', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(minutes: 1));
        bus.fire(FactoryResetInProgressEvent());

        // The gateway's time is up; the reset's is not.
        async.elapse(const Duration(minutes: 4, seconds: 30));
        expect(active(), isTrue);
        expect(entry().title!(_l), 'Resetting the panel');

        async.elapse(const Duration(minutes: 1));
        expect(active(), isFalse);
      });
    });
  });

  group('a result card a newer action covers', () {
    test('comes back when that action is done', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootErrorEvent(retryable: true));
        bus.fire(PowerOffInProgressEvent(target: SystemActionTarget.gateway));
        expect(entry().title!(_l), 'Turning off the gateway');

        bus.fire(PowerOffDoneEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(seconds: 10));

        expect(active(), isTrue);
        expect(entry().title!(_l), 'The panel restart failed');
        expect(actionLabels(), ['Close', 'Try again']);
      });
    });

    test('a done reset card comes back too', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(FactoryResetInProgressEvent());
        bus.fire(FactoryResetDoneEvent());
        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
        bus.fire(RebootErrorEvent(target: SystemActionTarget.gateway));
        expect(entry().title!(_l), 'The gateway restart failed');

        entry().actions.single.onPressed!();
        expect(entry().title!(_l), 'Panel reset');
      });
    });

    test('is replaced by a new run of its own action', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootErrorEvent(retryable: true));
        bus.fire(RebootInProgressEvent());
        bus.fire(RebootDoneEvent());
        async.elapse(const Duration(seconds: 10));

        expect(active(), isFalse);
      });
    });
  });

  group('a retry another action covers', () {
    test('is dropped after retryTimeout and does not come back', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootErrorEvent(retryable: true));
        entry().actions.last.onPressed!();
        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));

        async.elapse(SystemActionsOverlayProvider.retryTimeout);
        // The gateway's screen stays.
        expect(entry().title!(_l), 'Restarting the gateway');

        bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(seconds: 10));
        expect(active(), isFalse);
      });
    });

    test('that could not start shows its failure when the screen is done', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootErrorEvent(retryable: true));
        entry().actions.last.onPressed!();
        bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));

        retryResult.complete(false);
        async.flushMicrotasks();
        expect(entry().title!(_l), 'Restarting the gateway');

        bus.fire(RebootDoneEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(seconds: 10));
        expect(entry().title!(_l), 'The panel restart failed');
        expect(actionLabels(), ['Close', 'Try again']);
      });
    });

    test('that starts comes back, and its timeout still applies', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootErrorEvent(retryable: true));
        entry().actions.last.onPressed!();
        bus.fire(PowerOffInProgressEvent(target: SystemActionTarget.gateway));

        retryResult.complete(true);
        async.flushMicrotasks();

        bus.fire(PowerOffDoneEvent(target: SystemActionTarget.gateway));
        async.elapse(const Duration(seconds: 10));
        expect(entry().title!(_l), 'Restarting the panel');

        // Still no event of its own by retryTimeout: the panel is given back.
        async.elapse(SystemActionsOverlayProvider.retryTimeout);
        expect(active(), isFalse);
      });
    });
  });

  group('a card that was replaced', () {
    test('ignores Try again and Close tapped before the overlay rebuilds', () {
      bus.fire(RebootErrorEvent(retryable: true));
      final stale = entry().actions;

      bus.fire(FactoryResetInProgressEvent());

      stale.last.onPressed!();
      expect(retries, isEmpty);
      expect(entry().title!(_l), 'Resetting the panel');

      stale.first.onPressed!();
      expect(active(), isTrue);
      expect(entry().title!(_l), 'Resetting the panel');
    });

    test('ignores taps even when the new card is the same action', () {
      bus.fire(RebootErrorEvent(retryable: true));
      final stale = entry().actions;

      bus.fire(RebootErrorEvent(retryable: true));
      stale.first.onPressed!();
      expect(active(), isTrue);

      // The current card still works.
      entry().actions.last.onPressed!();
      expect(retries, [SystemActionType.reboot]);
    });

    test('ignores Continue on a done card that was replaced', () {
      bus.fire(FactoryResetInProgressEvent());
      bus.fire(FactoryResetDoneEvent());
      final stale = entry().actions;

      bus.fire(PowerOffInProgressEvent());

      stale.single.onPressed!();
      expect(active(), isTrue);
      expect(entry().title!(_l), 'Turning off');
    });

    test('keeps a failure card up and working after a late done event', () {
      fakeAsync((async) {
        provider.dispose();
        provider = create();

        bus.fire(RebootInProgressEvent());
        bus.fire(RebootErrorEvent(retryable: true));
        bus.fire(RebootDoneEvent());

        // The done event is late or repeated: the user still has to see
        // and close the failure.
        async.elapse(const Duration(seconds: 11));
        expect(active(), isTrue);
        expect(entry().title!(_l), 'The panel restart failed');
        expect(actionLabels(), ['Close', 'Try again']);

        entry().actions.first.onPressed!();
        expect(active(), isFalse);
      });
    });
  });

  test('a retry that hears nothing gives the panel back after the timeout', () {
    fakeAsync((async) {
      provider.dispose();
      provider = create();

      bus.fire(RebootErrorEvent(retryable: true));
      entry().actions.last.onPressed!();

      // No acknowledgement and no event: the socket dropped after sending.
      async.elapse(
        SystemActionsOverlayProvider.retryTimeout - const Duration(seconds: 1),
      );
      expect(entry().title!(_l), 'Restarting the panel');

      async.elapse(const Duration(seconds: 1));
      expect(active(), isFalse);

      // A late "could not start" does not bring back the card.
      retryResult.complete(false);
      async.flushMicrotasks();
      expect(active(), isFalse);
    });
  });

  test('a retry whose action starts is not cut short by the timeout', () {
    fakeAsync((async) {
      provider.dispose();
      provider = create();

      bus.fire(RebootErrorEvent(retryable: true));
      entry().actions.last.onPressed!();
      retryResult.complete(true);
      bus.fire(RebootInProgressEvent());

      async.elapse(SystemActionsOverlayProvider.retryTimeout * 2);
      expect(active(), isTrue);
      expect(entry().title!(_l), 'Restarting the panel');
    });
  });

  test('a retry that starts keeps the running screen until an event '
      'replaces it', () async {
    bus.fire(PowerOffErrorEvent(retryable: true));
    entry().actions.last.onPressed!();

    retryResult.complete(true);
    await Future<void>.delayed(Duration.zero);

    expect(entry().displayType, OverlayDisplayType.fullScreen);
    expect(entry().title!(_l), 'Turning off');

    bus.fire(PowerOffErrorEvent(retryable: true));
    expect(entry().displayType, OverlayDisplayType.overlay);
    expect(entry().title!(_l), 'Turning off the panel failed');
  });

  test('the gateway\'s own actions name the gateway, not the panel', () {
    bus.fire(RebootInProgressEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'Restarting the gateway');
    expect(entry().message!(_l), isNot(contains('rest of the house')));

    bus.fire(PowerOffInProgressEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'Turning off the gateway');
    expect(entry().message!(_l), isNot(contains('screen')));

    bus.fire(FactoryResetInProgressEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'Resetting the gateway');

    bus.fire(FactoryResetDoneEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'Gateway reset');
    expect(entry().message!(_l), contains('Connect this panel'));
  });

  test('a failure that is not retryable offers only Close, even with a '
      'retry', () {
    // In gateway mode a failed gateway restart is not this panel's to repeat:
    // the retry would restart the display instead.
    bus.fire(RebootErrorEvent());
    expect(entry().title!(_l), 'The panel restart failed');
    expect(actionLabels(), ['Close']);
    expect(entry().actions.single.style, OverlayActionStyle.filled);

    // Each card is closed first, so the next one is its own.
    entry().actions.single.onPressed!();
    expect(active(), isFalse);

    bus.fire(PowerOffErrorEvent());
    expect(entry().title!(_l), 'Turning off the panel failed');
    expect(actionLabels(), ['Close']);
    entry().actions.single.onPressed!();
    expect(active(), isFalse);

    bus.fire(FactoryResetErrorEvent());
    expect(entry().title!(_l), 'The panel reset did not finish');
    expect(actionLabels(), ['Close']);
    expect(retries, isEmpty);
  });

  test('a gateway failure names the gateway', () {
    bus.fire(RebootErrorEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'The gateway restart failed');
    entry().actions.single.onPressed!();

    bus.fire(PowerOffErrorEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'Turning off the gateway failed');
    entry().actions.single.onPressed!();

    bus.fire(FactoryResetErrorEvent(target: SystemActionTarget.gateway));
    expect(entry().title!(_l), 'The gateway reset did not finish');
    expect(entry().message!(_l), contains('gateway’s settings'));

    // This panel's own failure stays as it was.
    entry().actions.single.onPressed!();
    bus.fire(RebootErrorEvent());
    expect(entry().title!(_l), 'The panel restart failed');
  });

  test('without a retry the failed card offers only Close', () {
    provider.dispose();
    provider = create(withRetry: false);

    bus.fire(RebootErrorEvent(retryable: true));

    expect(actionLabels(), ['Close']);
    expect(entry().actions.single.style, OverlayActionStyle.filled);
  });
}
