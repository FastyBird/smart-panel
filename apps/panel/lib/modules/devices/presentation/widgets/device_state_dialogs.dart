import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:flutter/material.dart';

/// What a tap on a [DeviceStateRow] opens: its choices or its slider. The
/// dialogs follow the device and close with the page that opened them.
class DeviceStateDialogs {
  DeviceStateDialogs({required this.rowOf, required this.isActive});

  /// The row with this id as the device has it now; null once the device no
  /// longer has it.
  final DeviceStateRow? Function(String id) rowOf;

  /// Whether the page is there and its device can be reached.
  final bool Function() isActive;

  final ValueNotifier<int> _version = ValueNotifier(0);
  final Set<Route<dynamic>> _routes = {};
  bool _refreshScheduled = false;
  bool _isDisposed = false;

  /// Tells that the device has changed.
  Listenable get version => _version;

  /// Has what is open show the device as it is now. A dialog is another
  /// route: rebuilding it while the page builds is not allowed, so it hears
  /// of it after the frame.
  void refresh() {
    if (_refreshScheduled) return;
    _refreshScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _refreshScheduled = false;
      if (!_isDisposed) _version.value++;
    });
  }

  /// Keeps [route] to close it with the page, until it closes itself.
  void track(Route<dynamic> route) {
    if (!_routes.add(route)) return;
    unawaited(route.popped.whenComplete(() => _routes.remove(route)));
  }

  /// Closes what is open.
  void dispose() {
    _isDisposed = true;
    final routes = [..._routes];
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final route in routes) {
        if (route.isActive) route.navigator?.removeRoute(route);
      }
      // The dialogs listen to it until they are gone.
      _version.dispose();
    });
  }

  /// Does what a tap on [row] does: switches it, or opens its choices or its
  /// slider in [color].
  void open(BuildContext context, DeviceStateRow row, AppTone color) {
    if (row.onTap case final onTap?) {
      onTap();
    } else if (row.choice != null) {
      unawaited(_choose(context, row, color));
    } else {
      _showSlider(context, row.id, color);
    }
  }

  /// The id of the option that opens the slider.
  static const String _other = '\u0000other';

  Future<void> _choose(
    BuildContext context,
    DeviceStateRow row,
    AppTone color,
  ) async {
    final choice = row.choice!;
    final other = row.slider != null ? choice.other : null;
    final selected = choice.selected;
    final isOption = choice.options.any((option) => option.id == selected);
    final chosen = await showAppSelectionDialog<String>(
      context: context,
      title: row.label,
      // A value between the options is the other one.
      currentValue: isOption || other == null || selected == null
          ? selected
          : _other,
      options: [
        for (final option in choice.options)
          SelectionOption(value: option.id, label: option.label),
        if (other != null) SelectionOption(value: _other, label: other),
      ],
      onRoute: track,
    );
    if (chosen == null || !isActive()) return;
    if (chosen == _other) {
      if (context.mounted) _showSlider(context, row.id, color);

      return;
    }
    final live = rowOf(row.id)?.choice;
    if (live == null || live.options.every((o) => o.id != chosen)) return;
    live.onChosen?.call(chosen);
  }

  void _showSlider(BuildContext context, String id, AppTone color) {
    final row = rowOf(id);
    if (row == null) return;
    unawaited(
      showAppDialog<void>(
        context: context,
        builder: (context) {
          final route = ModalRoute.of(context);
          if (route != null) track(route);

          return AppDialog(
            title: row.label,
            showCloseButton: true,
            child: ListenableBuilder(
              listenable: version,
              builder: (context, _) {
                final live = rowOf(id);
                final slider = live?.slider;

                return _RowSlider(
                  // What it last showed stays once the value is gone.
                  row: live != null && slider != null ? live : row,
                  onChanged: isActive() ? slider?.onChanged : null,
                  color: color,
                  sizeClass: locator<ScreenService>().sizeClass,
                );
              },
            ),
          );
        },
      ),
    );
  }
}

/// A row's slider in its dialog, under the value it sets.
class _RowSlider extends StatefulWidget {
  const _RowSlider({
    required this.row,
    required this.color,
    required this.sizeClass,
    required this.onChanged,
  });

  final DeviceStateRow row;
  final AppTone color;
  final ScreenSizeClass sizeClass;

  /// Null while the value cannot be set.
  final ValueChanged<double>? onChanged;

  @override
  State<_RowSlider> createState() => _RowSliderState();
}

class _RowSliderState extends State<_RowSlider> {
  double? _drag;

  @override
  void didUpdateWidget(covariant _RowSlider oldWidget) {
    super.didUpdateWidget(oldWidget);
    // A slider that stops taking input drops its gesture without an end.
    if (widget.onChanged == null) _drag = null;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final row = widget.row;
    final slider = row.slider;
    if (slider == null) return const SizedBox.shrink();
    final drag = _drag;
    String textAt(double share) =>
        '${slider.format(slider.valueAt(share))}${slider.unit ?? ''}';

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          drag == null ? row.value : textAt(drag),
          key: const ValueKey('device-state-row-slider-value'),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: AppFontSize.large,
            fontWeight: FontWeight.w500,
            color: theme.neutrals.textPrimary,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
        AppSlider(
          key: const ValueKey('device-state-row-slider'),
          value: drag ?? slider.share,
          hero: true,
          sizeClass: widget.sizeClass,
          color: widget.color,
          divisions: slider.divisions,
          state: row.state,
          semanticLabel: slider.label,
          semanticFormatter: textAt,
          onChanged: widget.onChanged != null
              ? (share) => setState(() => _drag = share)
              : null,
          onChangeEnd: widget.onChanged != null
              ? (share) {
                  setState(() => _drag = null);
                  widget.onChanged?.call(slider.valueAt(share));
                }
              : null,
        ),
      ],
    );
  }
}
