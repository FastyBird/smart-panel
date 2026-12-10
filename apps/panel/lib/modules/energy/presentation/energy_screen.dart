// Standalone Energy screen: the whole-home energy overview, on a deck with
// no room (a whole-home or zone panel) or pushed as a page.
//
// It is the room's Energy view ([EnergyView]) with the title "Whole-home
// energy"; the data comes from [EnergyRepository] with the space 'home'.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_view.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_meters.dart';

const String _homeSpaceId = 'home';

class EnergyScreen extends StatefulWidget {
  /// When true, hides the back button (the screen is a deck page).
  final bool embedded;

  const EnergyScreen({super.key, this.embedded = false});

  @override
  State<EnergyScreen> createState() => _EnergyScreenState();
}

class _EnergyScreenState extends State<EnergyScreen> {
  @override
  void initState() {
    super.initState();

    // The module loads on start; a screen opened before that loads itself.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final repo = context.read<EnergyRepository>();
      if (repo.state == EnergyDataState.initial) {
        repo.fetchData(_homeSpaceId);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    // Rebuilds when a meter's first reading arrives, not on every update.
    final meters = context.select<DevicesService, EnergyMeters>(
      (devices) => energyMetersOf(devices.devicesList),
    );

    return Consumer<EnergyRepository>(
      builder: (context, repo, _) {
        final dataRange = repo.dataRange;
        final failed = repo.state == EnergyDataState.error;
        final data = dataRange == null
            ? null
            : EnergyViewData(
                range: dataRange,
                summary: repo.summary,
                timeseries: repo.timeseries,
                breakdown: repo.breakdown,
                meters: meters,
              );

        return EnergyView(
          title: localizations.energy_whole_home,
          status: failed
              ? EnergyViewStatus.failed
              : data == null
              ? EnergyViewStatus.loading
              : EnergyViewStatus.ready,
          data: data,
          selectedRange: repo.selectedRange,
          reloading: repo.state == EnergyDataState.loading,
          onRangeChanged: (range) => repo.setRange(_homeSpaceId, range),
          onRetry: () => repo.fetchData(_homeSpaceId),
          onBack: widget.embedded ? null : () => Navigator.pop(context),
        );
      },
    );
  }
}
