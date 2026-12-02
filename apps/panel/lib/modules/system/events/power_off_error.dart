/// The power off failed.
class PowerOffErrorEvent {
  /// Whether starting the power off again through `SystemModuleService` would
  /// repeat this same action on the same device. False when the failure came
  /// from somewhere else, such as the gateway's own system action or a
  /// request sent from another client.
  final bool retryable;

  PowerOffErrorEvent({this.retryable = false});
}
