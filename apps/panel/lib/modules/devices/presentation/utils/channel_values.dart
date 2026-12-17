import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';

/// Reads of a channel that may lack the property or its value, where the
/// views' own getters throw or fall back to a made-up one.
extension ChannelProperties on ChannelView {
  /// The channel's property of [category], if it has one.
  ChannelPropertyView? propertyOf(DevicesModulePropertyCategory category) =>
      properties.where((p) => p.category == category).firstOrNull;

  /// The channel's on-off property.
  ChannelPropertyView? get onProperty =>
      propertyOf(DevicesModulePropertyCategory.valueOn);
}

/// The yes or no [property] reports; null when it reports none.
bool? boolValueOf(ChannelPropertyView? property) => switch (property?.value) {
  BooleanValueType(:final value) => value,
  NumberValueType(:final value)
      when property?.dataType == DevicesModuleDataType.valueBool =>
    value != 0,
  _ => null,
};

/// The number [property] reports; null without one, or with one that stands
/// for no reading.
num? numberValueOf(ChannelPropertyView? property) {
  final value = property?.value;
  if (property == null || value is! NumberValueType) return null;

  final number = value.value;
  if (property.invalid?.value == number) return null;
  if (property.format case NumberListFormatType(
    value: [final min, final max],
  )) {
    if (min is num && number < min || max is num && number > max) return null;
  }

  return number;
}

/// The name [property] reports, such as a status; null without one.
String? textValueOf(ChannelPropertyView? property) {
  final text = switch (property?.value) {
    StringValueType(:final value) => value,
    // Text that looks like a number or a yes or no is kept as it was sent.
    NumberValueType(:final source) => source,
    BooleanValueType(:final source) => source,
    _ => null,
  };

  return text == null || text.isEmpty ? null : text;
}
