// How a command to a device group went, in the outcome vocabulary of
// docs/display-ui-design-spec.md §7, and the gateway's reasons in plain
// words (§8, "Long sentences replaced").

import 'package:flutter/foundation.dart';

import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';

/// What one member of the group made of a command.
@immutable
class CompositeMemberResult {
  const CompositeMemberResult({
    required this.identity,
    required this.outcome,
    this.timedOut = false,
    this.reason,
  });

  /// The member's channel, as the group keeps it.
  final String identity;
  final AppOutcome outcome;

  /// Whether the member was asked and did not answer.
  final bool timedOut;
  final String? reason;
}

/// One member's result of one part of a group command.
AppOutcome compositeChildOutcome(CompositeChildOutcome child) =>
    switch (child.status) {
      'confirmed' => AppOutcome.completed,
      'accepted' || 'pending' => AppOutcome.pending,
      'failed' => AppOutcome.failed,
      'superseded' => AppOutcome.superseded,
      'unavailable' => AppOutcome.unavailable,
      _ => AppOutcome.notConfirmed,
    };

/// What every member made of [command]. A command may reach a member in
/// parts, such as a colour or a brightness that keeps the power as it was:
/// the member then has the worst of their results.
List<CompositeMemberResult> compositeMemberResults(
  CompositeCommandOutcome command,
) {
  const worst = [
    AppOutcome.failed,
    AppOutcome.unavailable,
    AppOutcome.notConfirmed,
    AppOutcome.superseded,
    AppOutcome.pending,
    AppOutcome.completed,
  ];
  final results = <String, CompositeMemberResult>{};
  for (final child in command.children) {
    final identity = child.memberIdentity ?? child.memberId;
    final outcome = compositeChildOutcome(child);
    final known = results[identity];
    if (known != null &&
        worst.indexOf(known.outcome) <= worst.indexOf(outcome)) {
      continue;
    }
    results[identity] = CompositeMemberResult(
      identity: identity,
      outcome: outcome,
      timedOut: child.status == 'timed_out',
      reason: child.reason,
    );
  }

  return results.values.toList();
}

/// The result of [command] as a whole.
AppOutcome compositeOutcome(CompositeCommandOutcome command) {
  if (!command.terminal) return AppOutcome.pending;

  switch (command.status) {
    case 'confirmed':
      return AppOutcome.completed;
    case 'partial':
      return AppOutcome.partial;
    case 'pending' || 'accepted':
      return AppOutcome.pending;
    case 'failed':
      final results = compositeMemberResults(command);
      if (results.isEmpty) return AppOutcome.failed;
      if (results.every((result) => result.timedOut)) {
        return AppOutcome.notConfirmed;
      }
      if (results.every((r) => r.outcome == AppOutcome.superseded)) {
        return AppOutcome.superseded;
      }

      return AppOutcome.failed;
    default:
      return AppOutcome.notConfirmed;
  }
}

/// The one line of [command]: "Partial · 1 light did not answer". [lights]
/// names the members lights, not devices.
String compositeOutcomeLine(
  AppLocalizations l,
  CompositeCommandOutcome command, {
  bool lights = false,
}) {
  final outcome = compositeOutcome(command);
  final results = compositeMemberResults(command);

  return switch (outcome) {
    AppOutcome.partial => outcomeLine([
      l.outcome_partial,
      _missing(l, results, lights: lights),
    ]),
    AppOutcome.notConfirmed => outcomeLine([
      results.isNotEmpty && results.every((result) => result.timedOut)
          ? l.outcome_timed_out
          : l.outcome_not_confirmed,
      l.outcome_refresh_before_retry,
    ]),
    _ => outcomeLabel(l, outcome),
  };
}

String? _missing(
  AppLocalizations l,
  List<CompositeMemberResult> results, {
  required bool lights,
}) {
  final missing = results
      .where((result) => result.outcome != AppOutcome.completed)
      .toList();
  if (missing.isEmpty) return null;
  if (!missing.every((result) => result.timedOut)) {
    return l.group_not_completed(missing.length, results.length);
  }

  return lights
      ? l.group_lights_no_answer(missing.length)
      : l.group_devices_no_answer(missing.length);
}

/// A member's result in the details layer: the gateway's reason in plain
/// words, or the outcome when it gave none.
String compositeResultText(AppLocalizations l, CompositeMemberResult result) {
  if (result.outcome == AppOutcome.completed) return l.outcome_completed;
  if (result.timedOut) return l.thermostat_answer_unknown;

  return groupReasonText(l, result.reason) ??
      (result.outcome == AppOutcome.unavailable
          ? l.groupUnavailable
          : outcomeLabel(l, result.outcome));
}

/// Why a member of a group does not take part, in plain words. Null without
/// a reason, or with a code this panel does not know: a code says nothing to
/// the reader, while a sentence is kept as the gateway wrote it.
String? groupReasonText(AppLocalizations l, String? reason) {
  if (reason == null || reason.trim().isEmpty) return null;

  final codes = reason.split(',').map((code) => code.trim());
  final isCode = codes.every(RegExp(r'^[a-z0-9_]+$').hasMatch);
  if (!isCode) {
    if (reason.startsWith('Member is missing')) {
      return l.group_reason_unavailable;
    }
    if (reason.startsWith('Qualified member power')) {
      return l.group_reason_power_unknown;
    }

    return reason;
  }

  for (final code in codes) {
    final text = switch (code) {
      'missing_channel' ||
      'missing_device' ||
      'missing_property' ||
      'member_or_capability_missing' => l.group_reason_missing,
      'offline' => l.device_status_offline,
      'disabled' => l.virtual_measurement_state_disabled,
      'no_fresh_provider_feedback' => l.group_reason_no_report,
      'metadata_incompatible' ||
      'cover_type_incompatible' ||
      'cover_type_unconfigured' ||
      'group_capability_incomplete_tuple' => l.group_reason_incompatible,
      'position_unavailable_uncalibrated' => l.group_reason_not_calibrated,
      'qualified_cover_adapter_unavailable' ||
      'qualified_cover_adapter_or_ordering_unavailable' ||
      'qualified_cover_position_or_tilt_adapter_unavailable' =>
        l.outcome_not_supported,
      _ when code.startsWith('cover_contract') => l.group_reason_incompatible,
      _ when code.startsWith('graph_') => l.group_reason_repair,
      _ => null,
    };
    if (text != null) return text;
  }

  return null;
}
