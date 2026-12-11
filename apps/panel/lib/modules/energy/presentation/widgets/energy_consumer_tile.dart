import 'package:flutter/material.dart';

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_breakdown.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_format.dart';

/// One device in the Top consumers list: the list row (spec §5) with the
/// device, its room and the energy it used, over a bar for its share of the
/// largest consumer.
class EnergyConsumerTile extends StatelessWidget {
  final EnergyBreakdownDevice device;
  final double maxConsumption;

  const EnergyConsumerTile({
    super.key,
    required this.device,
    required this.maxConsumption,
  });

  /// The device name without a leading room name ("Kitchen Oven" in the
  /// kitchen reads "Oven").
  String get _name {
    final room = device.roomName;
    if (room == null || !device.deviceName.startsWith(room)) {
      return device.deviceName;
    }
    final rest = device.deviceName.substring(room.length).trimLeft();

    return rest.isEmpty ? device.deviceName : rest;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final family = theme.domain(ThemeColors.energy);
    final scaled = formatEnergyScaled(device.consumption);
    final ratio = maxConsumption > 0
        ? (device.consumption / maxConsumption).clamp(0.0, 1.0)
        : 0.0;
    final barHeight = AppSpacings.scale(4);
    final radius = BorderRadius.circular(AppSpacings.scale(2));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.scale(4),
      children: [
        AppListRow(
          title: _name,
          subtitle: device.roomName,
          trailing: Text(
            '${scaled.value} ${scaled.unit}',
            maxLines: 1,
            style: TextStyle(
              fontSize: AppFontSize.small,
              fontWeight: FontWeight.w500,
              color: neutrals.textPrimary,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ),
        ExcludeSemantics(
          child: Container(
            height: barHeight,
            decoration: BoxDecoration(
              color: neutrals.fillBase,
              borderRadius: radius,
            ),
            alignment: AlignmentDirectional.centerStart,
            child: FractionallySizedBox(
              widthFactor: ratio,
              heightFactor: 1,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: family.base,
                  borderRadius: radius,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
