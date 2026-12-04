import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The factory reset failed.
class FactoryResetErrorEvent {
  /// Whether starting the factory reset again through `SystemModuleService` would
  /// repeat this same action on the same device. False when the failure came
  /// from somewhere else, such as the gateway's own system action or a
  /// request sent from another client.
  final bool retryable;

  /// The device the action ran on.
  final SystemActionTarget target;

  FactoryResetErrorEvent({
    this.retryable = false,
    this.target = SystemActionTarget.panel,
  });
}
