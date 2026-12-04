import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The restart started.
class RebootInProgressEvent {
  /// The device the action ran on.
  final SystemActionTarget target;

  RebootInProgressEvent({this.target = SystemActionTarget.panel});
}
