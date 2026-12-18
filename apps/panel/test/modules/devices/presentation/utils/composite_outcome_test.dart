import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/composite_outcome.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final en = AppLocalizationsEn();

  CompositeCommandOutcome outcome(
    String status, {
    List<(String, String, String?)> members = const [],
    bool terminal = true,
  }) => CompositeCommandOutcome(
    id: 'parent',
    requestId: 'request',
    status: status,
    terminal: terminal,
    children: [
      for (final (member, status, reason) in members)
        CompositeChildOutcome(
          memberId: member,
          memberIdentity: member,
          status: status,
          reason: reason,
        ),
    ],
  );

  test('maps the group status onto the outcome vocabulary', () {
    expect(compositeOutcome(outcome('confirmed')), AppOutcome.completed);
    expect(compositeOutcome(outcome('partial')), AppOutcome.partial);
    expect(compositeOutcome(outcome('failed')), AppOutcome.failed);
    expect(compositeOutcome(outcome('accepted')), AppOutcome.pending);
    expect(
      compositeOutcome(outcome('confirmed', terminal: false)),
      AppOutcome.pending,
    );
    expect(compositeOutcome(outcome('unknown')), AppOutcome.notConfirmed);
  });

  test('a failure says what it was when every member had the same', () {
    CompositeCommandOutcome all(String status) =>
        outcome('failed', members: [('a', status, null), ('b', status, null)]);

    expect(compositeOutcome(all('timed_out')), AppOutcome.notConfirmed);
    expect(
      compositeOutcomeLine(en, all('timed_out')),
      'Timed out · refresh before retrying',
    );
    expect(compositeOutcome(all('superseded')), AppOutcome.superseded);
    expect(compositeOutcome(all('unavailable')), AppOutcome.failed);
    expect(
      compositeOutcomeLine(en, outcome('unknown')),
      'Not confirmed · refresh before retrying',
    );
  });

  test('Partial counts the members and names why', () {
    final silent = outcome(
      'partial',
      members: [
        ('a', 'confirmed', null),
        ('b', 'timed_out', null),
        ('c', 'timed_out', null),
      ],
    );
    expect(
      compositeOutcomeLine(en, silent, lights: true),
      'Partial · 2 lights did not answer',
    );
    expect(
      compositeOutcomeLine(en, silent),
      'Partial · 2 devices did not answer',
    );
    expect(
      compositeOutcomeLine(
        en,
        outcome(
          'partial',
          members: [('a', 'confirmed', null), ('b', 'unavailable', null)],
        ),
      ),
      'Partial · 1 of 2 did not complete',
    );
  });

  test('a member reached in parts has the worst of their results', () {
    final results = compositeMemberResults(
      outcome(
        'partial',
        members: [
          ('a', 'confirmed', null),
          ('a', 'timed_out', null),
          ('b', 'confirmed', null),
          ('b', 'confirmed', null),
        ],
      ),
    );
    expect(results, hasLength(2));
    expect(results.first.timedOut, isTrue);
    expect(results.last.outcome, AppOutcome.completed);
  });

  test('a reason is told in plain words, an unknown code not at all', () {
    expect(groupReasonText(en, null), isNull);
    expect(groupReasonText(en, ''), isNull);
    expect(groupReasonText(en, 'missing_channel'), 'Device no longer exists');
    expect(
      groupReasonText(en, 'cover_contract_binding_missing_or_remapped'),
      'Does not fit the group',
    );
    expect(groupReasonText(en, 'some_new_code'), isNull);
    expect(groupReasonText(en, 'some_new_code, offline'), 'Offline');
    expect(
      groupReasonText(
        en,
        'Member is missing, disabled, offline, incompatible or quarantined',
      ),
      'Missing, disabled or offline',
    );
    expect(
      groupReasonText(en, 'Binding revision changed'),
      'Binding revision changed',
    );
  });

  test('a member without a reason says its outcome', () {
    String text(String status, [String? reason]) => compositeResultText(
      en,
      compositeMemberResults(
        outcome('partial', members: [('a', status, reason)]),
      ).single,
    );
    expect(text('confirmed'), 'Completed');
    expect(text('timed_out', 'ignored'), 'No answer');
    expect(text('unavailable'), 'Unavailable');
    expect(text('superseded'), 'Replaced by a newer request');
    expect(text('failed', 'offline'), 'Offline');
  });
}
