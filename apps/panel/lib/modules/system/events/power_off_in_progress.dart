import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The power off started.
class PowerOffInProgressEvent {
  /// The device the action ran on.
  final SystemActionTarget target;

  PowerOffInProgressEvent({this.target = SystemActionTarget.panel});
}
