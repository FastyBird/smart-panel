import 'package:flutter/foundation.dart';

/// A value chosen for a setting
class SettingChoice {
  SettingChoice(this.value);

  final Object? value;
}

/// The settings chosen on this display that are not stored yet.
///
/// All pages share them: a page that was left is still saving its choice, and
/// the next one shows it and may replace it.
class SettingChoices extends ChangeNotifier {
  /// Capture must respect a local mute even while its save is in flight.
  static final microphone = Object();

  final Map<Object, SettingChoice> _choices = {};

  /// A pending speaker mute also blocks commands that change its volume.
  static final speaker = Object();

  /// What a page shows for a setting: the last choice, or else what is [stored]
  T shown<T>(Object setting, T stored) {
    final choice = _choices[setting];

    return choice == null ? stored : choice.value as T;
  }

  /// Choose a value, in place of an earlier one
  SettingChoice choose(Object setting, Object? value) {
    final choice = _choices[setting] = SettingChoice(value);
    notifyListeners();

    return choice;
  }

  /// Whether no other choice followed this one, and the display was not reset
  bool isLast(Object setting, SettingChoice choice) =>
      identical(_choices[setting], choice);

  /// Show the stored value again
  void remove(Object setting) {
    _choices.remove(setting);
    notifyListeners();
  }

  /// During negotiation and in command mode PATCH only saves preferences.
  bool usesHardwareCommands = false;

  /// Forget all choices, they belong to a display that was reset
  void clear() {
    _choices.clear();
    notifyListeners();
  }
}
