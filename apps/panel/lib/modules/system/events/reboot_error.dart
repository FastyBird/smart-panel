/// The restart failed.
class RebootErrorEvent {
  /// Whether starting the restart again through `SystemModuleService` would
  /// repeat this same action on the same device. False when the failure came
  /// from somewhere else, such as the gateway's own system action or a
  /// request sent from another client.
  final bool retryable;

  RebootErrorEvent({this.retryable = false});
}
