import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The factory reset finished.
class FactoryResetDoneEvent {
  /// The device the action ran on.
  final SystemActionTarget target;

  FactoryResetDoneEvent({this.target = SystemActionTarget.panel});
}
