import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/buddy_config.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/conversation.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/message.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/buddy_chat_page.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/buddy_parts.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/voice_activation_indicator.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/voice_input_overlay.dart';
import 'package:fastybird_smart_panel/modules/buddy/repositories/buddy.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/audio_playback_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/audio_recording_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _MockConfigModuleService extends Mock implements ConfigModuleService {}

class _MockBuddyConfigRepository extends Mock
    implements ModuleConfigRepository<BuddyConfigModel> {}

class _MockDisplayRepository extends Mock implements DisplayRepository {}

class _FakePlayback extends ChangeNotifier implements AudioPlaybackService {
  @override
  bool canRecord = true;

  void allowRecording(bool value) {
    canRecord = value;
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _MockVoiceActivationService extends Mock
    implements VoiceActivationService {}

/// The parts of [BuddyService] the presentation reads, driven by the test.
class _FakeBuddyService extends ChangeNotifier implements BuddyService {
  @override
  List<BuddyMessageModel> messages = [];

  @override
  bool hasActiveConversation = true;

  @override
  String? activeConversationId = 'c1';

  @override
  bool isProviderNotConfigured = false;

  @override
  bool isSttNotConfigured = false;

  @override
  bool isSendingMessage = false;

  @override
  bool isLoadingMessages = false;

  @override
  bool isModuleEnabled = true;

  @override
  bool isTtsConfigured = false;

  @override
  BuddyErrorType? errorType;

  /// What [startNewConversation] answers; none by default.
  Future<BuddyConversationModel?> Function() onStart = () async => null;

  /// What [sendMessage] answers for each text.
  Future<BuddyMessageModel?> Function(String text) onSend = (_) async => null;

  final List<String> sent = [];
  int starts = 0;

  @override
  bool get hasError => errorType != null;

  @override
  void clearError() => errorType = null;

  @override
  Future<BuddyConversationModel?> startNewConversation({
    String? title,
    String? spaceId,
  }) {
    starts++;

    return onStart();
  }

  /// Whether the repository still keeps the key of a failed send.
  bool keptSend = true;

  @override
  bool canRetrySend(String content) => keptSend;

  /// Whether the key is still kept when the send takes it; when unset, the
  /// same as [keptSend].
  bool? keptAtSend;

  @override
  Future<BuddyMessageModel?> sendMessage(
    String content, {
    bool onlyIfKept = false,
  }) {
    if (onlyIfKept && !(keptAtSend ?? keptSend)) return Future.value();

    sent.add(content);

    return onSend(content);
  }

  // Create the pending reply in the widget test clock when the send starts.
  late final audioReply = Completer<BuddyMessageModel?>();
  final audioTokens = <CancelToken?>[];
  VoidCallback? answerAudio;

  @override
  Future<BuddyMessageModel?> sendAudioMessage(
    Uint8List audioBytes,
    String mimeType, {
    String placeholderText = '',
    CancelToken? cancelToken,
    VoidCallback? onAnswered,
  }) {
    audioTokens.add(cancelToken);
    answerAudio = onAnswered;
    return audioReply.future;
  }

  @override
  String? getMessageAudioUrl(String messageId) => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A recording that is running 3 s in and never ends by itself.
class _FakeRecording extends ChangeNotifier implements AudioRecordingService {
  final stopped = Completer<RecordedAudio?>();
  int cancels = 0;
  RecordedAudio? answered;

  @override
  void uploadAnswered(RecordedAudio recording) {
    answered = recording;
    recording.clear();
  }

  @override
  bool get isRecording => true;

  @override
  bool get wasAutoStopped => false;

  @override
  Duration get recordingDuration => const Duration(seconds: 3);

  @override
  Future<bool> startRecording() async => true;

  @override
  Future<RecordedAudio?> stopRecording() => stopped.future;

  @override
  Future<void> cancelRecording() async => cancels++;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

BuddyMessageModel _message(String id, BuddyMessageRole role, String text) =>
    BuddyMessageModel(
      id: id,
      conversationId: 'c1',
      role: role,
      content: text,
      createdAt: DateTime(2026, 12, 24, 21, 44),
    );

void main() {
  late _FakeBuddyService buddy;
  late _MockDisplayRepository display;

  setUp(() async {
    await locator.reset();
    locator.registerSingleton(VisualDensityService(pixelRatio: 2));

    final config = _MockConfigModuleService();
    final repo = _MockBuddyConfigRepository();
    when(() => repo.data).thenReturn(null);
    when(
      () => config.getModuleRepository<BuddyConfigModel>(any()),
    ).thenReturn(repo);
    locator.registerSingleton<ConfigModuleService>(config);

    display = _MockDisplayRepository();
    when(() => display.display).thenReturn(null);
    when(() => display.audioInputSupported).thenReturn(true);
    when(() => display.hasMicrophoneEnabled).thenReturn(true);
    when(() => display.audioOutputSupported).thenReturn(false);
    when(() => display.hasSpeakerEnabled).thenReturn(false);
    locator.registerSingleton<DisplayRepository>(display);

    buddy = _FakeBuddyService();
  });

  tearDown(() => locator.reset());

  Future<void> pump(
    WidgetTester tester,
    Widget child, {
    Size canvas = const Size(640, 400),
    bool dark = false,
  }) async {
    if (locator.isRegistered<ScreenService>()) {
      locator.unregister<ScreenService>();
    }
    locator.registerSingleton(
      ScreenService(
        screenWidth: canvas.width * 2,
        screenHeight: canvas.height * 2,
        pixelRatio: 2,
      ),
    );

    tester.view.physicalSize = canvas * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      ChangeNotifierProvider<BuddyService>.value(
        value: buddy,
        child: MaterialApp(
          theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('en'),
          home: child,
        ),
      ),
    );
    await tester.pump();
  }

  Widget chat() => BuddyChatPage(audioPlaybackService: _FakePlayback());

  group('Buddy chat', () {
    testWidgets(
      'says it is loading in the thread until the conversation starts',
      (tester) async {
        final started = Completer<BuddyConversationModel?>();
        buddy.hasActiveConversation = false;
        buddy.onStart = () => started.future;

        await pump(tester, chat());

        expect(find.text('Loading the conversation'), findsOneWidget);
        expect(find.text('Loading'), findsOneWidget);
        expect(find.byType(CircularProgressIndicator), findsNothing);

        buddy.hasActiveConversation = true;
        started.complete(
          BuddyConversationModel(
            id: 'c1',
            createdAt: DateTime(2026),
            updatedAt: DateTime(2026),
          ),
        );
        await tester.pump();
        await tester.pump();

        // The conversation is there: the empty thread invites a question.
        expect(find.text('Ask about your home'), findsOneWidget);
        expect(find.text('Ready'), findsOneWidget);
      },
    );

    testWidgets('Speak follows playback isolation without reopening the chat', (
      tester,
    ) async {
      final playback = _FakePlayback();
      await pump(tester, BuddyChatPage(audioPlaybackService: playback));
      await tester.pump();
      bool enabled() => tester
          .widget<Semantics>(find.bySemanticsLabel('Speak'))
          .properties
          .enabled!;
      expect(enabled(), isTrue);
      playback.allowRecording(false);
      await tester.pump();
      expect(enabled(), isFalse);
      playback.allowRecording(true);
      await tester.pump();
      expect(enabled(), isTrue);
    });

    testWidgets(
      'Speak follows local microphone access in a chat opened muted',
      (tester) async {
        final choices = SettingChoices();
        when(() => display.choices).thenReturn(choices);
        when(() => display.hasMicrophoneEnabled).thenReturn(false);
        final microphone = BuddyMicrophone(display);
        final playback = AudioPlaybackService(microphone: microphone);
        addTearDown(() {
          playback.dispose();
          microphone.dispose();
          choices.dispose();
        });
        await pump(tester, BuddyChatPage(audioPlaybackService: playback));
        await tester.pump();
        bool enabled() => tester
            .widget<Semantics>(find.bySemanticsLabel('Speak'))
            .properties
            .enabled!;
        expect(enabled(), isFalse);
        when(() => display.hasMicrophoneEnabled).thenReturn(true);
        choices.choose(SettingChoices.microphone, true);
        await tester.pump();
        expect(enabled(), isTrue);
        choices.choose(SettingChoices.microphone, false);
        await tester.pump();
        expect(enabled(), isFalse);
        choices.clear();
        await tester.pump();
        expect(enabled(), isTrue);
      },
    );

    testWidgets('sends a starter question when it is tapped', (tester) async {
      buddy.onSend = (_) async =>
          _message('a1', BuddyMessageRole.assistant, 'Nothing is on.');

      await pump(tester, chat());

      await tester.tap(find.text('What is on right now?'));
      await tester.pump();

      expect(buddy.sent, ['What is on right now?']);
    });

    testWidgets('sends a starter once however fast it is tapped', (
      tester,
    ) async {
      buddy.onSend = (_) {
        buddy.isSendingMessage = true;

        return Completer<BuddyMessageModel?>().future;
      };

      await pump(tester, chat());

      // The second tap lands before the page rebuilds.
      await tester.tap(find.text('What is on right now?'));
      await tester.tap(find.text('What is on right now?'));
      await tester.pump();

      expect(buddy.sent, ['What is on right now?']);
    });

    testWidgets('keeps the draft when Send is tapped during a send', (
      tester,
    ) async {
      await pump(tester, chat());

      await tester.enterText(find.byType(TextField), 'Turn them off.');
      // A send started elsewhere, before the page rebuilt.
      buddy.isSendingMessage = true;
      await tester.tap(find.bySemanticsLabel('Send'));
      await tester.pump();

      expect(buddy.sent, isEmpty);
      expect(find.text('Turn them off.'), findsOneWidget);
    });

    testWidgets('shows two starters on Compact and three above', (
      tester,
    ) async {
      await pump(tester, chat(), canvas: const Size(240, 400));
      expect(find.text('How warm is it inside?'), findsNothing);
      expect(find.text('Is any window open?'), findsOneWidget);

      await pump(tester, chat());
      expect(find.text('How warm is it inside?'), findsOneWidget);
    });

    testWidgets('puts your messages in the accent and Buddy on a card', (
      tester,
    ) async {
      buddy.messages = [
        _message('u1', BuddyMessageRole.user, 'Is anything still on?'),
        _message('a1', BuddyMessageRole.assistant, 'The floor lamp.'),
      ];

      await pump(tester, chat());

      BoxDecoration bubbleOf(String text) => tester
          .widgetList<Container>(
            find.ancestor(
              of: find.text(text),
              matching: find.byType(Container),
            ),
          )
          .map((c) => c.decoration)
          .whereType<BoxDecoration>()
          .first;

      final theme = AppTheme.lightTheme;
      expect(bubbleOf('Is anything still on?').color, theme.accent.fill);
      expect(bubbleOf('The floor lamp.').color, theme.neutrals.surfaceCard);
      // The time stands under the bubble on Regular.
      expect(find.text('21:44'), findsNWidgets(2));
    });

    testWidgets('leaves the time out on Compact', (tester) async {
      buddy.messages = [
        _message('u1', BuddyMessageRole.user, 'Is anything still on?'),
      ];

      await pump(tester, chat(), canvas: const Size(240, 240));

      expect(find.text('Is anything still on?'), findsOneWidget);
      expect(find.text('21:44'), findsNothing);
    });

    testWidgets('says Thinking in the thread and the header while it answers', (
      tester,
    ) async {
      buddy.messages = [_message('u1', BuddyMessageRole.user, 'Hello')];
      buddy.isSendingMessage = true;

      await pump(tester, chat());

      expect(find.text('Thinking'), findsNWidgets(2));
    });

    testWidgets('keeps a failed send in the thread with Retry, not a toast', (
      tester,
    ) async {
      // The real service tells its listeners after a debounce, so the
      // page sees the error first.
      buddy.onSend = (_) async {
        buddy.errorType = BuddyErrorType.connectionError;

        return null;
      };

      await pump(tester, chat());

      await tester.enterText(find.byType(TextField), 'Turn them off.');
      await tester.tap(find.bySemanticsLabel('Send'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Turn them off.'), findsOneWidget);
      expect(find.text('Buddy did not answer.'), findsOneWidget);
      expect(find.text('Connection problem'), findsOneWidget);
      // No toast with the long error.
      expect(
        find.text('Connection error. Please check your network.'),
        findsNothing,
      );

      buddy.onSend = (_) async =>
          _message('a1', BuddyMessageRole.assistant, 'Done.');
      await tester.tap(find.text('Retry'));
      await tester.pump();

      expect(buddy.sent, ['Turn them off.', 'Turn them off.']);
      expect(find.text('Buddy did not answer.'), findsNothing);
    });

    testWidgets(
      'does not bring a failed send into a conversation opened meanwhile',
      (tester) async {
        buddy.onSend = (_) async {
          buddy.activeConversationId = 'c2';
          buddy.errorType = BuddyErrorType.connectionError;

          return null;
        };

        await pump(tester, chat());

        await tester.enterText(find.byType(TextField), 'Turn them off.');
        await tester.tap(find.bySemanticsLabel('Send'));
        await tester.pump();

        expect(find.text('Buddy did not answer.'), findsNothing);
        expect(find.text('Retry'), findsNothing);
      },
    );

    testWidgets('drops a failed send when another conversation opens', (
      tester,
    ) async {
      buddy.onSend = (_) async {
        buddy.errorType = BuddyErrorType.requestTimeout;

        return null;
      };

      await pump(tester, chat());

      await tester.enterText(find.byType(TextField), 'Turn them off.');
      await tester.tap(find.bySemanticsLabel('Send'));
      await tester.pump();
      expect(find.text('Buddy did not answer.'), findsOneWidget);
      expect(find.text('Connection problem'), findsOneWidget);

      buddy.activeConversationId = 'c2';
      buddy.notifyListeners();
      await tester.pump();

      expect(find.text('Buddy did not answer.'), findsNothing);
      expect(find.text('Retry'), findsNothing);
      expect(find.text('Connection problem'), findsNothing);
      expect(find.text('Ready'), findsOneWidget);
    });

    testWidgets('keeps the failure when the key goes during the Retry tap', (
      tester,
    ) async {
      buddy.onSend = (_) async {
        buddy.errorType = BuddyErrorType.requestTimeout;

        return null;
      };

      await pump(tester, chat());

      await tester.enterText(find.byType(TextField), 'Turn them off.');
      await tester.tap(find.bySemanticsLabel('Send'));
      await tester.pump();

      // Kept when Retry checks, gone when the send takes it.
      buddy.keptAtSend = false;
      await tester.tap(find.text('Retry'));
      await tester.pump();

      expect(buddy.sent, ['Turn them off.']);
      expect(find.text('Buddy did not answer.'), findsOneWidget);
      expect(find.text('Turn them off.'), findsOneWidget);
    });

    testWidgets('offers no Retry once the key of the failed send is gone', (
      tester,
    ) async {
      buddy.onSend = (_) async {
        buddy.errorType = BuddyErrorType.requestTimeout;

        return null;
      };

      await pump(tester, chat());

      await tester.enterText(find.byType(TextField), 'Turn them off.');
      await tester.tap(find.bySemanticsLabel('Send'));
      await tester.pump();
      expect(find.text('Retry'), findsOneWidget);

      // The page sat idle while the key expired: the tap sends nothing and
      // Retry goes, while the message and the note stay.
      buddy.keptSend = false;
      await tester.tap(find.text('Retry'));
      await tester.pump();

      expect(buddy.sent, ['Turn them off.']);
      expect(find.text('Retry'), findsNothing);
      expect(find.text('Buddy did not answer.'), findsOneWidget);
      expect(find.text('Turn them off.'), findsOneWidget);
    });

    testWidgets('keeps the toast for an answer that may have run actions', (
      tester,
    ) async {
      buddy.onSend = (_) async {
        buddy.errorType = BuddyErrorType.actionsMayHaveRun;

        return null;
      };

      await pump(tester, chat());

      await tester.enterText(find.byType(TextField), 'Turn them off.');
      await tester.tap(find.bySemanticsLabel('Send'));
      await tester.pump();

      // No Retry: sending again might repeat what already ran.
      expect(find.text('Buddy did not answer.'), findsNothing);
      expect(buddy.errorType, BuddyErrorType.actionsMayHaveRun);
    });

    testWidgets('turns the input off and says where to set Buddy up', (
      tester,
    ) async {
      buddy.isProviderNotConfigured = true;

      await pump(tester, chat());

      expect(
        find.text(
          'The assistant is not set up yet. Choose a provider in the admin app.',
        ),
        findsOneWidget,
      );
      expect(find.text('Not set up'), findsOneWidget);
      expect(find.text('Unavailable'), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).enabled, isFalse);
      // No invitation either: there is nothing to ask yet.
      expect(find.text('Ask about your home'), findsNothing);

      await tester.tap(find.bySemanticsLabel('Send'), warnIfMissed: false);
      expect(buddy.sent, isEmpty);
    });

    testWidgets('says Buddy could not start in the thread and retries', (
      tester,
    ) async {
      buddy.hasActiveConversation = false;

      await pump(tester, chat());
      await tester.pump();

      expect(find.text('Buddy could not start.'), findsOneWidget);
      expect(find.text('Not available'), findsOneWidget);
      expect(buddy.starts, 1);

      await tester.tap(find.text('Retry'));
      await tester.pump();

      expect(buddy.starts, 2);
    });

    for (final size in const [
      Size(240, 240),
      Size(208, 400),
      Size(240, 400),
      Size(400, 240),
      Size(640, 400),
      Size(400, 640),
      Size(1280, 800),
    ]) {
      for (final dark in [false, true]) {
        testWidgets('fits at ${size.width.toInt()}×${size.height.toInt()}'
            '${dark ? ' in dark' : ''}', (tester) async {
          buddy.messages = [
            _message(
              'u1',
              BuddyMessageRole.user,
              'Is anything still on downstairs?',
            ),
            _message(
              'a1',
              BuddyMessageRole.assistant,
              'Two things: the floor lamp in the living room and the TV.',
            ),
          ];
          buddy.isSendingMessage = true;

          await pump(tester, chat(), canvas: size, dark: dark);
          expect(tester.takeException(), isNull);

          buddy.messages = [];
          buddy.isSendingMessage = false;
          await pump(tester, chat(), canvas: size, dark: dark);
          expect(tester.takeException(), isNull);
          expect(find.text('Ask about your home'), findsOneWidget);
        });
      }
    }
  });

  group('Voice screen', () {
    testWidgets('draws rings while listening and an arc while sending', (
      tester,
    ) async {
      await pump(
        tester,
        const Center(
          child: VoiceMic(size: 144, iconSize: 34, processing: false),
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(tester.getSize(find.byType(VoiceMic)), const Size(144, 144));

      await pump(
        tester,
        const Center(
          child: VoiceMic(size: 144, iconSize: 34, processing: true),
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
    });

    Future<_FakeRecording> openVoice(
      WidgetTester tester, {
      ValueChanged<bool?>? onClose,
    }) async {
      final recording = _FakeRecording();

      await pump(
        tester,
        Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(context)
                  .push<bool>(
                    MaterialPageRoute<bool>(
                      builder: (_) =>
                          VoiceInputOverlay(recordingService: recording),
                    ),
                  )
                  .then((value) => onClose?.call(value)),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));

      return recording;
    }

    testWidgets('says it is listening, the time left and Cancel', (
      tester,
    ) async {
      final recording = await openVoice(tester);

      expect(find.text('Listening'), findsOneWidget);
      // 30 s at most, 3 s gone.
      expect(find.text('Stops by itself in 0:27'), findsOneWidget);

      await tester.tap(find.text('Cancel'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));

      expect(recording.cancels, 1);
      expect(find.byType(VoiceInputOverlay), findsNothing);
    });

    testWidgets(
      'reply playback during reconciliation preserves manual send success',
      (tester) async {
        bool? result;
        final recording = await openVoice(
          tester,
          onClose: (value) => result = value,
        );
        final sample = RecordedAudio(
          bytes: Uint8List.fromList(List.filled(100, 42)),
          mimeType: 'audio/wav',
          duration: const Duration(seconds: 1),
        );
        await tester.tap(find.bySemanticsLabel('Send now'));
        recording.stopped.complete(sample);
        await tester.pump();
        buddy.answerAudio!();
        expect(recording.answered, same(sample));
        expect(sample.bytes, everyElement(0));
        expect(result, isNull);
        buddy.audioReply.complete(
          _message('reply', BuddyMessageRole.assistant, 'ok'),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        expect(result, isTrue);
      },
    );

    for (final beforeSend in [true, false]) {
      testWidgets(
        "manual cancellation ${beforeSend ? 'before' : 'during'} send wipes the WAV",
        (tester) async {
          final recording = await openVoice(tester);
          final sample = RecordedAudio(
            bytes: Uint8List.fromList(List.filled(100, 42)),
            mimeType: 'audio/wav',
            duration: const Duration(seconds: 1),
          );
          await tester.tap(find.bySemanticsLabel('Send now'));
          if (beforeSend) sample.cancelToken.cancel();
          recording.stopped.complete(sample);
          await tester.pump();
          if (beforeSend) {
            expect(buddy.audioTokens, isEmpty);
          } else {
            expect(buddy.audioTokens.single, same(sample.cancelToken));
            sample.cancelToken.cancel();
            buddy.audioReply.complete(
              _message('late', BuddyMessageRole.assistant, 'late'),
            );
            await tester.pump();
          }
          await tester.pump(const Duration(milliseconds: 500));
          expect(sample.bytes, everyElement(0));
          expect(find.byType(VoiceInputOverlay), findsNothing);
        },
      );
    }

    testWidgets('sends at a tap on the microphone and hides Cancel', (
      tester,
    ) async {
      await openVoice(tester);

      await tester.tap(find.bySemanticsLabel('Send now'));
      await tester.pump();

      expect(find.text('Working on it'), findsOneWidget);
      expect(find.text('One moment'), findsOneWidget);
      expect(find.text('Cancel').hitTestable(), findsNothing);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
    });

    for (final size in const [
      Size(240, 240),
      Size(208, 400),
      Size(1280, 800),
    ]) {
      testWidgets('fits at ${size.width.toInt()}×${size.height.toInt()}', (
        tester,
      ) async {
        await pump(
          tester,
          VoiceInputOverlay(recordingService: _FakeRecording()),
          canvas: size,
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.text('Listening'), findsOneWidget);
      });
    }

    test('the microphone is smaller on the square', () {
      expect(BuddyMetrics.micFor(ScreenSizeClass.compact, square: true), 88);
      expect(BuddyMetrics.micFor(ScreenSizeClass.compact, square: false), 104);
      expect(BuddyMetrics.micFor(ScreenSizeClass.regular, square: false), 144);
      expect(BuddyMetrics.micFor(ScreenSizeClass.expanded, square: false), 200);
    });

    test('counts down as minutes and seconds', () {
      expect(buddyClock(const Duration(seconds: 7)), '0:07');
      expect(buddyClock(const Duration(seconds: 75)), '1:15');
      expect(buddyClock(const Duration(seconds: -2)), '0:00');
    });
  });

  group('Wake-word pill', () {
    late _MockVoiceActivationService voice;

    setUp(() {
      voice = _MockVoiceActivationService();
      when(() => voice.config).thenReturn(const VoiceActivationConfig());
      when(
        () => voice.recordingDuration,
      ).thenReturn(const Duration(seconds: 3));
    });

    Future<void> pumpPill(WidgetTester tester, VoiceActivationState state) {
      when(() => voice.state).thenReturn(state);

      return pump(
        tester,
        Scaffold(
          body: Center(
            child: VoiceActivationIndicator(voiceActivationService: voice),
          ),
        ),
      );
    }

    testWidgets('says Listening with the outline in the accent', (
      tester,
    ) async {
      await pumpPill(tester, VoiceActivationState.listening);

      expect(find.text('Listening'), findsOneWidget);

      final pill = tester.widget<Container>(
        find
            .ancestor(
              of: find.text('Listening'),
              matching: find.byType(Container),
            )
            .first,
      );
      final decoration = pill.decoration! as BoxDecoration;
      expect(
        (decoration.border! as Border).top.color,
        AppTheme.lightTheme.accent.text,
      );
    });

    testWidgets('counts down the recording time left', (tester) async {
      await pumpPill(tester, VoiceActivationState.recording);

      // 10 s at most, 3 s gone.
      expect(find.text('Recording 0:07'), findsOneWidget);
    });

    testWidgets('says Processing', (tester) async {
      await pumpPill(tester, VoiceActivationState.processing);

      expect(find.text('Processing'), findsOneWidget);
    });

    testWidgets('is not there while stopped', (tester) async {
      await pumpPill(tester, VoiceActivationState.stopped);

      expect(
        find.descendant(
          of: find.byType(VoiceActivationIndicator),
          matching: find.byType(Container),
        ),
        findsNothing,
      );
    });
  });

  group('Buddy button', () {
    testWidgets('is round, in the accent, and opens Buddy', (tester) async {
      var opened = 0;

      await pump(
        tester,
        Scaffold(
          body: Center(child: BuddyButton(onTap: () => opened++)),
        ),
      );

      expect(tester.getSize(find.byType(BuddyButton)), const Size(48, 48));

      final circle = tester.widget<Container>(
        find
            .descendant(
              of: find.byType(BuddyButton),
              matching: find.byType(Container),
            )
            .first,
      );
      expect(
        (circle.decoration! as BoxDecoration).color,
        AppTheme.lightTheme.accent.fill,
      );

      await tester.tap(find.bySemanticsLabel('Open Buddy'));
      expect(opened, 1);
    });

    testWidgets('is not shown while the Buddy module is off', (tester) async {
      buddy.isModuleEnabled = false;

      await pump(
        tester,
        Scaffold(
          body: Center(child: BuddyButton(onTap: () {})),
        ),
      );

      expect(find.bySemanticsLabel('Open Buddy'), findsNothing);
    });
  });
}
