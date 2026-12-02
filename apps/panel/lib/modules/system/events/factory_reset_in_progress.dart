import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';

/// The factory reset started.
class FactoryResetInProgressEvent {
  /// The device the action ran on.
  final SystemActionTarget target;

  FactoryResetInProgressEvent({this.target = SystemActionTarget.panel});
}
