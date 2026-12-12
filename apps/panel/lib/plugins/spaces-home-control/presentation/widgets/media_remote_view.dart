// The Media remote (design canvas "7 · Media, Sensors, Energy", the remote
// boards): a page with the remote keys of the running activity's device.
//
// - Header: back, the device's name and its power button.
// - D-pad: the arrows around OK.
// - Side keys: beside the pad in landscape, under it in portrait. The square
//   keeps the pad and six keys.
//
// Only the keys the device supports show.

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';

/// The remote's sizes per class, in design px.
class MediaRemoteMetrics {
  MediaRemoteMetrics._();

  /// A D-pad key: 44 on the square, 56 or 60 on Compact, 84, 110.
  static double keyFor(
    ScreenSizeClass c, {
    required bool square,
    required bool landscape,
  }) {
    if (square) return keyMin;

    return switch (c) {
      ScreenSizeClass.compact => landscape ? 56 : 60,
      ScreenSizeClass.regular => 84,
      ScreenSizeClass.expanded => 110,
    };
  }

  /// A short page shrinks the keys down to this.
  static const double keyMin = 44;

  /// The least width of a side key.
  static const double sideKeyMinWidth = MediaViewMetrics.touch;

  static double sideKeyFor(ScreenSizeClass c, {required bool square}) {
    if (square) return 40;

    return switch (c) {
      ScreenSizeClass.compact => 44,
      ScreenSizeClass.regular => 68,
      ScreenSizeClass.expanded => 96,
    };
  }

  static double gapFor(ScreenSizeClass c) =>
      c == ScreenSizeClass.compact ? 4 : 8;

  /// The side keys' widest, beside the pad.
  static double sideWidthFor(ScreenSizeClass c) =>
      c == ScreenSizeClass.expanded ? 420 : 300;

  static double iconFor(ScreenSizeClass c) =>
      c == ScreenSizeClass.compact ? 20 : 26;
  static double sideIconFor(ScreenSizeClass c) =>
      c == ScreenSizeClass.compact ? 16 : 20;

  static const double ok = 14;
  static const double label = 10;
}

/// The side keys, in order.
const List<TelevisionRemoteKeyValue> _sideKeys = [
  TelevisionRemoteKeyValue.back,
  TelevisionRemoteKeyValue.exit,
  TelevisionRemoteKeyValue.info,
  TelevisionRemoteKeyValue.previous,
  TelevisionRemoteKeyValue.play,
  TelevisionRemoteKeyValue.next,
  TelevisionRemoteKeyValue.rewind,
  TelevisionRemoteKeyValue.pause,
  TelevisionRemoteKeyValue.fastForward,
];

/// The square shows six keys at once: these come after the others, where the
/// page scrolls to them.
const Set<TelevisionRemoteKeyValue> _squareLastKeys = {
  TelevisionRemoteKeyValue.info,
  TelevisionRemoteKeyValue.rewind,
  TelevisionRemoteKeyValue.fastForward,
};

/// The D-pad, row by row; null leaves the corner empty.
const List<List<TelevisionRemoteKeyValue?>> _padKeys = [
  [null, TelevisionRemoteKeyValue.arrowUp, null],
  [
    TelevisionRemoteKeyValue.arrowLeft,
    TelevisionRemoteKeyValue.select,
    TelevisionRemoteKeyValue.arrowRight,
  ],
  [null, TelevisionRemoteKeyValue.arrowDown, null],
];

IconData _keyIcon(TelevisionRemoteKeyValue key) => switch (key) {
  TelevisionRemoteKeyValue.arrowUp => MdiIcons.chevronUp,
  TelevisionRemoteKeyValue.arrowDown => MdiIcons.chevronDown,
  TelevisionRemoteKeyValue.arrowLeft => MdiIcons.chevronLeft,
  TelevisionRemoteKeyValue.arrowRight => MdiIcons.chevronRight,
  TelevisionRemoteKeyValue.select => MdiIcons.radioboxMarked,
  TelevisionRemoteKeyValue.back => MdiIcons.arrowLeft,
  TelevisionRemoteKeyValue.exit => MdiIcons.exitToApp,
  TelevisionRemoteKeyValue.info => MdiIcons.informationOutline,
  TelevisionRemoteKeyValue.rewind => MdiIcons.rewind,
  TelevisionRemoteKeyValue.fastForward => MdiIcons.fastForward,
  TelevisionRemoteKeyValue.play => MdiIcons.play,
  TelevisionRemoteKeyValue.pause => MdiIcons.pause,
  TelevisionRemoteKeyValue.next => MdiIcons.skipNext,
  TelevisionRemoteKeyValue.previous => MdiIcons.skipPrevious,
};

String _keyLabel(AppLocalizations l, TelevisionRemoteKeyValue key) =>
    switch (key) {
      TelevisionRemoteKeyValue.arrowUp => l.media_remote_up,
      TelevisionRemoteKeyValue.arrowDown => l.media_remote_down,
      TelevisionRemoteKeyValue.arrowLeft => l.media_remote_left,
      TelevisionRemoteKeyValue.arrowRight => l.media_remote_right,
      TelevisionRemoteKeyValue.select => l.media_remote_ok,
      TelevisionRemoteKeyValue.back => l.media_remote_back,
      TelevisionRemoteKeyValue.exit => l.media_remote_exit,
      TelevisionRemoteKeyValue.info => l.media_remote_info,
      TelevisionRemoteKeyValue.rewind => l.media_remote_rewind,
      TelevisionRemoteKeyValue.fastForward => l.media_remote_fast_forward,
      TelevisionRemoteKeyValue.play => l.media_remote_play,
      TelevisionRemoteKeyValue.pause => l.media_remote_pause,
      TelevisionRemoteKeyValue.next => l.media_remote_next,
      TelevisionRemoteKeyValue.previous => l.media_remote_prev,
    };

/// The remote of [deviceName].
class MediaRemoteView extends StatelessWidget {
  const MediaRemoteView({
    super.key,
    required this.deviceName,
    required this.keys,
    required this.onKey,
    this.isOn = false,
    this.hasPower = false,
    this.onPower,
    this.sizeClass,
    this.square,
    this.landscape,
  });

  final String deviceName;

  /// The keys the device supports.
  final Set<TelevisionRemoteKeyValue> keys;

  /// Null disables the keys.
  final ValueChanged<TelevisionRemoteKeyValue>? onKey;

  final bool isOn;

  /// The device can be turned on and off.
  final bool hasPower;

  /// Turns the device on or off; null disables the button.
  final VoidCallback? onPower;

  /// Overrides for tests and the gallery; default to the screen's.
  final ScreenSizeClass? sizeClass;
  final bool? square;
  final bool? landscape;

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final resolvedClass = sizeClass ?? screen.sizeClass;
    final isSquare = square ?? screen.isSquare;
    final wide = isSquare || (landscape ?? screen.isLandscape);
    final localizations = AppLocalizations.of(context)!;
    final pad = AppSpacings.scale(MediaViewMetrics.padFor(resolvedClass));

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            PageHeader(
              title: deviceName,
              subtitle: localizations.media_remote_control,
              leading: const HeaderBackButton(),
              trailing: !hasPower
                  ? null
                  : HeaderIconButton(
                      icon: MdiIcons.power,
                      color: isOn && onPower != null
                          ? ThemeColors.media
                          : ThemeColors.neutral,
                      semanticLabel: isOn
                          ? localizations.media_action_power_off
                          : localizations.media_action_power_on,
                      onTap: onPower,
                    ),
              sizeClass: resolvedClass,
            ),
            Expanded(
              child: Padding(
                padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                child: LayoutBuilder(
                  builder: (context, constraints) => _keys(
                    context,
                    constraints,
                    sizeClass: resolvedClass,
                    square: isSquare,
                    wide: wide,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<TelevisionRemoteKeyValue> _shownSideKeys({required bool square}) {
    final supported = _sideKeys.where(keys.contains).toList();
    if (!square) return supported;

    return [
      ...supported.where((key) => !_squareLastKeys.contains(key)),
      ...supported.where(_squareLastKeys.contains),
    ];
  }

  Widget _keys(
    BuildContext context,
    BoxConstraints constraints, {
    required ScreenSizeClass sizeClass,
    required bool square,
    required bool wide,
  }) {
    final gap = MediaRemoteMetrics.gapFor(sizeClass);
    final sideKeys = _shownSideKeys(square: square);
    final hasPad = _padKeys.expand((row) => row).any(keys.contains);
    final width = AppSpacings.unscale(constraints.maxWidth);

    // Beside the smallest pad there must be room to touch the side keys; a
    // dense small screen has them under it.
    final besideColumns = square ? 2 : 3;
    final sideMin =
        besideColumns * MediaRemoteMetrics.sideKeyMinWidth +
        (besideColumns - 1) * gap;
    // The pad's widest key with the side keys beside it.
    final padRoom = (width - sideMin - 4 * gap) / 3;
    final beside =
        wide &&
        (hasPad ? padRoom >= MediaRemoteMetrics.keyMin : width >= sideMin);
    final columns = beside ? besideColumns : 3;
    final sideKey = MediaRemoteMetrics.sideKeyFor(sizeClass, square: square);
    final rows = (sideKeys.length / columns).ceil();

    // The pad shrinks to the height and width there is, down to a touch
    // target; a page that is still too short scrolls.
    final height = AppSpacings.unscale(constraints.maxHeight);
    final sideHeight = rows * (sideKey + gap);
    final heightUnder = beside ? 0 : sideHeight;
    final key = math.max(
      MediaRemoteMetrics.keyMin,
      math.min(
        MediaRemoteMetrics.keyFor(sizeClass, square: square, landscape: beside),
        math.min(
          (height - heightUnder - 2 * gap) / 3,
          beside ? padRoom : (width - 2 * gap) / 3,
        ),
      ),
    );

    final pad = !hasPad
        ? null
        : _RemotePad(
            keys: keys,
            onKey: onKey,
            size: key,
            gap: gap,
            sizeClass: sizeClass,
          );
    final side = sideKeys.isEmpty
        ? null
        : ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: beside
                  ? AppSpacings.scale(
                      MediaRemoteMetrics.sideWidthFor(sizeClass),
                    )
                  : double.infinity,
            ),
            child: _RemoteSideKeys(
              keys: sideKeys,
              onKey: onKey,
              columns: columns,
              height: sideKey,
              gap: gap,
              sizeClass: sizeClass,
            ),
          );

    return SingleChildScrollView(
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: constraints.maxHeight),
        child: beside
            ? Row(
                mainAxisAlignment: MainAxisAlignment.center,
                // Side keys that scroll leave the pad at the top, in view.
                crossAxisAlignment: sideHeight - gap > height
                    ? CrossAxisAlignment.start
                    : CrossAxisAlignment.center,
                spacing: AppSpacings.scale(2 * gap),
                children: [
                  ?pad,
                  if (side != null)
                    // The width beside the pad, up to the keys' widest.
                    Flexible(child: side),
                ],
              )
            : Column(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: AppSpacings.scale(gap),
                children: [
                  if (pad != null) Center(child: pad),
                  ?side,
                ],
              ),
      ),
    );
  }
}

/// The arrows around OK.
class _RemotePad extends StatelessWidget {
  const _RemotePad({
    required this.keys,
    required this.onKey,
    required this.size,
    required this.gap,
    required this.sizeClass,
  });

  final Set<TelevisionRemoteKeyValue> keys;
  final ValueChanged<TelevisionRemoteKeyValue>? onKey;

  /// In design px.
  final double size;
  final double gap;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final space = AppSpacings.scale(gap);

    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: space,
      children: [
        for (final row in _padKeys)
          Row(
            mainAxisSize: MainAxisSize.min,
            spacing: space,
            children: [for (final key in row) _key(context, key)],
          ),
      ],
    );
  }

  Widget _key(BuildContext context, TelevisionRemoteKeyValue? key) {
    if (key == null || !keys.contains(key)) {
      return SizedBox.square(dimension: AppSpacings.scale(size));
    }

    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final media = theme.domain(ThemeColors.media);
    final label = _keyLabel(AppLocalizations.of(context)!, key);
    final isOk = key == TelevisionRemoteKeyValue.select;
    final line = BorderSide(
      color: isOk && onKey != null ? media.base : neutrals.borderLight,
      width: AppSpacings.scale(1),
    );

    return MediaPressButton(
      label: label,
      onTap: onKey == null ? null : () => onKey!(key),
      width: size,
      height: size,
      background: isOk ? media.soft : neutrals.surfaceCard,
      shape: isOk
          ? CircleBorder(side: line)
          : RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppBorderRadius.base),
              side: line,
            ),
      child: isOk
          ? Text(
              label,
              style: TextStyle(
                fontSize: AppSpacings.scale(MediaRemoteMetrics.ok),
                fontWeight: FontWeight.w500,
                color: onKey == null ? neutrals.textDisabled : media.base,
              ),
            )
          : Icon(
              _keyIcon(key),
              size: AppSpacings.scale(MediaRemoteMetrics.iconFor(sizeClass)),
              color: onKey == null
                  ? neutrals.textDisabled
                  : neutrals.textPrimary,
            ),
    );
  }
}

/// Back, Exit, Info and the playback keys, in a grid.
class _RemoteSideKeys extends StatelessWidget {
  const _RemoteSideKeys({
    required this.keys,
    required this.onKey,
    required this.columns,
    required this.height,
    required this.gap,
    required this.sizeClass,
  });

  final List<TelevisionRemoteKeyValue> keys;
  final ValueChanged<TelevisionRemoteKeyValue>? onKey;
  final int columns;

  /// In design px.
  final double height;
  final double gap;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final localizations = AppLocalizations.of(context)!;
    final space = AppSpacings.scale(gap);

    Widget button(TelevisionRemoteKeyValue key) {
      final label = _keyLabel(localizations, key);

      return SizedBox(
        height: AppSpacings.scale(height),
        child: MediaPressButton(
          label: label,
          onTap: onKey == null ? null : () => onKey!(key),
          background: neutrals.surfaceCard,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppBorderRadius.base),
            side: BorderSide(
              color: neutrals.borderLight,
              width: AppSpacings.scale(1),
            ),
          ),
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: AppSpacings.pXs),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              spacing: AppSpacings.pSm,
              children: [
                Icon(
                  _keyIcon(key),
                  size: AppSpacings.scale(
                    MediaRemoteMetrics.sideIconFor(sizeClass),
                  ),
                  color: onKey == null
                      ? neutrals.textDisabled
                      : neutrals.textPrimary,
                ),
                // A Compact key has no room for its label.
                if (sizeClass != ScreenSizeClass.compact)
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: AppSpacings.scale(MediaRemoteMetrics.label),
                      height: 1.2,
                      color: neutrals.textSecondary,
                    ),
                  ),
              ],
            ),
          ),
        ),
      );
    }

    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: space,
      children: [
        for (var start = 0; start < keys.length; start += columns)
          Row(
            spacing: space,
            children: [
              for (var i = start; i < start + columns; i++)
                Expanded(
                  child: i < keys.length
                      ? button(keys[i])
                      : const SizedBox.shrink(),
                ),
            ],
          ),
      ],
    );
  }
}
