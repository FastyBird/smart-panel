import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The power off finished.
class PowerOffDoneEvent {
  /// The device the action ran on.
  final SystemActionTarget target;

  PowerOffDoneEvent({this.target = SystemActionTarget.panel});
}
