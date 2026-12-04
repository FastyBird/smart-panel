import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The restart finished.
class RebootDoneEvent {
  /// The device the action ran on.
  final SystemActionTarget target;

  RebootDoneEvent({this.target = SystemActionTarget.panel});
}
