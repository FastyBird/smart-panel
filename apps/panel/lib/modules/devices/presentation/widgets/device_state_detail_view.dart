// The device detail of the kinds with little to set (design canvas
// "9 · Device details", the DeviceUtility and DeviceGaps boards;
// docs/display-ui-design-spec.md §6): alarm, camera, door, doorbell, lock,
// outlet, pump, robot vacuum, sprinkler, switcher, valve, water heater, fan,
// humidifier, dehumidifier, air purifier, the hardware inputs, the generic
// device and the device groups share it.
//
// - Header: the device's icon and name, one line of state, the list on the
//   square and the power button of the kinds that have one.
// - Hero: a status ring, a word or a number, what it says besides, the
//   segments, the slider and a few buttons. A device with nothing to say in one
//   value has no hero: its values fill the page in a grid.
// - List: the rest of what the device reports; on the square in a sheet. A
//   tap on a row switches it, or opens its choices or its slider in a dialog.
//
// `DeviceStateDetail` keeps the commands and their feedback; this view draws
// the data a kind builds from its device.

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_channels_section.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_power_button.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityStatusRing;
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart'
    show HeroButtonData, HeroButtonRow;

/// The worst of the feedback [states]: Not confirmed, then Setting.
ControlState worstControlState(Iterable<ControlState> states) {
  var worst = ControlState.idle;
  for (final state in states) {
    if (state == ControlState.unconfirmed) return state;
    if (state == ControlState.pending) worst = state;
  }

  return worst;
}

/// How a row's value reads: as it is, good, in need of attention, or not
/// worth a look (Off, Idle).
enum DeviceStateTone { plain, ok, warning, dim }

/// One value in the list.
@immutable
class DeviceStateRow {
  const DeviceStateRow({
    required this.id,
    required this.label,
    required this.value,
    this.tone = DeviceStateTone.plain,
    this.selected = false,
    this.state = ControlState.idle,
    this.onTap,
    this.choice,
    this.slider,
  });

  /// Names the row in its key.
  final String id;
  final String label;
  final String value;
  final DeviceStateTone tone;

  /// A channel that is on.
  final bool selected;

  /// The feedback of the command the row sends.
  final ControlState state;

  /// Switches the channel; null for a value that is only shown.
  final VoidCallback? onTap;

  /// What the row lets choose from: a tap opens it in a dialog.
  final DeviceStateChoice? choice;

  /// The slider a tap opens in a dialog, for a number the row sets.
  final DeviceStateSlider? slider;

  /// Whether a tap on the row does something.
  bool get isTappable =>
      onTap != null ||
      (choice?.options.isNotEmpty ?? false) ||
      slider?.onChanged != null;
}

/// The values a row can be set to, by their id and name.
@immutable
class DeviceStateChoice {
  const DeviceStateChoice({
    required this.options,
    required this.onChosen,
    this.selected,
  });

  final List<({String id, String label})> options;

  /// The id of the value it has; null when it is none of [options].
  final String? selected;
  final ValueChanged<String> onChosen;
}

/// One titled block of the list.
@immutable
class DeviceStateSection {
  const DeviceStateSection({required this.title, required this.rows});

  final String title;
  final List<DeviceStateRow> rows;
}

/// One of the hero's buttons.
@immutable
class DeviceStateButton {
  const DeviceStateButton({
    required this.id,
    required this.label,
    this.icon,
    this.selected = false,
    this.onTap,
  });

  final String id;
  final String label;
  final IconData? icon;
  final bool selected;

  /// Null disables the button.
  final VoidCallback? onTap;
}

/// One segment over the hero's slider: which value the hero shows, or a
/// choice the device has few of.
@immutable
class DeviceStateSegment {
  const DeviceStateSegment({
    required this.id,
    required this.label,
    required this.icon,
    this.selected = false,
    this.onTap,
  });

  final String id;
  final String label;

  /// Shown alone in a row too narrow for the labels.
  final IconData icon;
  final bool selected;

  /// Null for a choice that cannot be made now; the segments are disabled
  /// once none can be.
  final VoidCallback? onTap;
}

/// How a command of the hero went, with the layer that tells it per part.
@immutable
class DeviceStateOutcome {
  const DeviceStateOutcome({
    required this.outcome,
    required this.label,
    this.onDetails,
  });

  final AppOutcome outcome;
  final String label;

  /// Opens the details layer; null without one.
  final VoidCallback? onDetails;
}

/// A button in the header besides the list and the power, such as Refresh.
@immutable
class DeviceStateAction {
  const DeviceStateAction({
    required this.id,
    required this.icon,
    required this.label,
    this.onTap,
  });

  final String id;
  final IconData icon;

  /// What screen readers hear.
  final String label;

  /// Null disables the button.
  final VoidCallback? onTap;
}

/// The hero's slider. It sends the value once the finger is lifted; the
/// numeral follows the finger.
@immutable
class DeviceStateSlider {
  const DeviceStateSlider({
    required this.value,
    required this.min,
    required this.max,
    required this.step,
    required this.label,
    required this.format,
    this.unit,
    this.caption,
    this.track,
    ValueChanged<double>? onChanged,
  }) : _onChanged = onChanged;

  final double value;
  final double min;
  final double max;
  final double step;

  /// What it sets, for screen readers.
  final String label;

  /// A value as the numeral shows it, without its unit.
  final String Function(double value) format;

  /// The unit while the finger is on it; the hero's own when null, for a
  /// hero that shows a word until then.
  final String? unit;

  /// The caption while the finger is on it; the hero's own when null.
  final String? caption;

  /// The track's colours, for a value they tell: brightness, hue.
  final List<Color>? track;

  final ValueChanged<double>? _onChanged;

  /// Null for a value the device only reports, and for a range shorter than
  /// a step: its only value is the start, so there is nothing to choose.
  ValueChanged<double>? get onChanged => _steps == 0 ? null : _onChanged;

  /// The whole steps that fit in the range; null for a slider without steps.
  int? get _steps => step > 0 && max > min
      // A range of three steps of 0.1 counts 2.9999999999999996.
      ? ((max - min) / step + 1e-6).floor()
      : null;

  /// The steps to snap to; null for a slider that snaps to none.
  int? get divisions => _steps == 0 ? null : _steps;

  /// The last step of the range: 96 of 0 to 100 by 8, as 100 is none.
  double get _last => switch (divisions) {
    final steps? => math.min(max, min + steps * step),
    null => max,
  };

  double get share =>
      _last > min ? ((value - min) / (_last - min)).clamp(0.0, 1.0) : 0.0;

  /// The value at [share] of the range, on a step.
  double valueAt(double share) {
    final steps = divisions;
    if (steps == null) return min + share * (max - min);

    return math.min(_last, min + (share * steps).round() * step);
  }
}

/// What the hero shows.
@immutable
class DeviceStateHero {
  const DeviceStateHero({
    required this.value,
    this.unit,
    this.caption,
    this.isWord = true,
    this.dimmed = false,
    this.ring,
    this.swatch,
    this.feedback,
    this.outcome,
    this.state = ControlState.idle,
    this.segments = const [],
    this.slider,
    this.buttons = const [],
    this.media,
  });

  final String value;
  final String? unit;
  final String? caption;

  /// Whether [value] is a word ("Locked") and not a number.
  final bool isWord;
  final bool dimmed;

  /// The status ring before the value.
  final SecurityAlarmLook? ring;

  /// A dot in the colour the value stands for.
  final Color? swatch;

  /// What the value does not say: "8 min left".
  final String? feedback;

  /// The result of the last command. It takes the place of [feedback], and
  /// Setting that of both.
  final DeviceStateOutcome? outcome;

  /// The feedback of the commands the hero sends.
  final ControlState state;
  final List<DeviceStateSegment> segments;
  final DeviceStateSlider? slider;
  final List<DeviceStateButton> buttons;

  /// Drawn edge to edge in the card in place of the ring and the value, such
  /// as a camera's picture. The buttons stay under it; the header says the
  /// value, and the hero only where there is no header.
  final Widget? media;
}

/// The power button in the header.
@immutable
class DeviceStatePower {
  const DeviceStatePower({required this.isOn, this.onTap});

  final bool isOn;

  /// Null disables the button.
  final VoidCallback? onTap;
}

/// Everything the detail draws.
@immutable
class DeviceStateDetailData {
  const DeviceStateDetailData({
    required this.name,
    required this.isOnline,
    this.lastSeenText,
    this.line,
    this.warnings = const [],
    this.color = ThemeColors.primary,
    this.isActive = false,
    this.hero,
    this.power,
    this.action,
    this.sections = const [],
  });

  final String name;
  final bool isOnline;
  final String? lastSeenText;

  /// The state under the name: "On · 42 W".
  final String? line;

  /// What needs attention ("Leak detected"): in the header it takes the
  /// place of [line], and the hero says it where that has room.
  final List<String> warnings;

  /// The domain colour; the accent for a device of no domain.
  final ThemeColors color;

  /// Whether the header's icon takes [color].
  final bool isActive;

  /// Null for a device whose values fill the page.
  final DeviceStateHero? hero;
  final DeviceStatePower? power;
  final DeviceStateAction? action;
  final List<DeviceStateSection> sections;

  /// The worst feedback of everything the detail sends.
  ControlState get state => worstControlState([
    if (hero != null) hero!.state,
    for (final section in sections)
      for (final row in section.rows) row.state,
  ]);
}

/// The sizes of the detail, in design px.
class DeviceStateDetailMetrics {
  DeviceStateDetailMetrics._();

  /// A column of the values that fill the page is at least this wide.
  static const double gridColumnMinWidth = 200;

  /// The segments' row.
  static const double segmentsHeight = 36;

  /// A segment narrower than this shows its icon alone.
  static const double segmentLabelMinWidth = 96;

  /// A list under a portrait hero keeps at least its label and one row.
  static const double listMinHeight = 60;
}

class DeviceStateDetailView extends StatefulWidget {
  const DeviceStateDetailView({
    super.key,
    required this.data,
    required this.icon,
    this.config,
    this.onBack,
    this.placeholder,
  });

  final DeviceStateDetailData data;

  /// The device's icon, for the header and the empty state.
  final IconData icon;
  final DeviceDetailConfig? config;
  final VoidCallback? onBack;

  /// Takes the place of the hero and the list under the header, for a device
  /// whose values are not here yet or did not load.
  final Widget? placeholder;

  @override
  State<DeviceStateDetailView> createState() => _DeviceStateDetailViewState();
}

class _DeviceStateDetailViewState extends State<DeviceStateDetailView> {
  final ScreenService _screenService = locator<ScreenService>();

  /// Bumped with every new [DeviceStateDetailData], so the open list follows
  /// the device.
  final ValueNotifier<int> _version = ValueNotifier(0);

  /// The sheets opened over the page. They act for this detail, so they
  /// close with it, such as when the device is removed.
  final Set<Route<dynamic>> _routes = {};
  bool _bumpScheduled = false;

  /// The slider's place while the finger is on it, from 0 to 1.
  double? _drag;

  DeviceStateDetailData get _data => widget.data;

  bool get _showsHeader => widget.config?.showHeader ?? true;

  List<DeviceStateSection> get _sections => [
    for (final section in _data.sections)
      if (section.rows.isNotEmpty) section,
  ];

  /// On the square the list leaves the body: a button opens it. A device
  /// without a hero keeps its values on the page.
  bool get _hasListButton =>
      widget.placeholder == null &&
      _data.hero != null &&
      !DeviceDetailLayout.showsSections() &&
      _sections.isNotEmpty;

  @override
  void didUpdateWidget(covariant DeviceStateDetailView oldWidget) {
    super.didUpdateWidget(oldWidget);
    // A slider that stops taking input drops its gesture without an end.
    if (!_canSlide) _drag = null;
    if (_bumpScheduled) return;

    // The sheet is another route: rebuilding it while this page builds is
    // not allowed, so it hears of it after the frame.
    _bumpScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _bumpScheduled = false;
      if (mounted) _version.value++;
    });
  }

  @override
  void dispose() {
    final routes = [..._routes];
    final version = _version;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final route in routes) {
        if (route.isActive) route.navigator?.removeRoute(route);
      }
      // The sheets listen to it until they are gone.
      version.dispose();
    });
    super.dispose();
  }

  /// The height the hero's controls and a [numeral] take, in design px.
  double _heroNeeds(
    DeviceStateHero hero,
    ScreenSizeClass sizeClass, {
    required double numeral,
    required bool outcome,
  }) {
    final metrics = HeroCardMetrics.of(sizeClass);

    return metrics.padding * 2 +
        numeral +
        (hero.segments.isEmpty
            ? 0
            : DeviceStateDetailMetrics.segmentsHeight + metrics.gap) +
        (hero.slider == null ? 0 : metrics.sliderHeight + metrics.gap) +
        (hero.buttons.isEmpty ? 0 : metrics.buttonsHeight + metrics.gap) +
        (outcome ? HeroCardMetrics.feedbackTapHeight + metrics.gap : 0);
  }

  /// Whether the hero has no height left for an outcome or for Setting, on a
  /// screen of [height] logical px: it would push the buttons off the card or
  /// be dropped, so the header says it instead.
  bool _isCrowded(double height, ScreenSizeClass sizeClass) {
    final hero = _data.hero;
    final isPending = hero?.state == ControlState.pending;
    if (hero == null || hero.outcome == null && !isPending) return false;
    if (!_showsHeader || !height.isFinite) return false;
    final header = PageHeaderMetrics.of(sizeClass);
    final pad = DeviceLayoutMetrics.padFor(sizeClass);
    final hasListBelow =
        DeviceDetailLayout.showsSections() &&
        _sections.isNotEmpty &&
        _screenService.orientation == Orientation.portrait;

    return AppSpacings.unscale(height) -
            (header.height + header.padding * 2) -
            pad -
            (hasListBelow ? DeviceStateDetailMetrics.listMinHeight + pad : 0) <
        _heroNeeds(
          hero,
          sizeClass,
          // Setting is a plain line: it shows from the smallest numeral on.
          numeral: isPending
              ? HeroCardMetrics.numeralMin
              : HeroCardMetrics.inlineValueSize,
          outcome: !isPending,
        );
  }

  /// The least height of a portrait hero, in design px: its controls, the
  /// smallest numeral and a line under it fit, so that no button scrolls out
  /// of the card.
  double _minHeroHeight(
    DeviceStateHero hero,
    ScreenSizeClass sizeClass, {
    required bool crowded,
  }) => math.max(
    DeviceDetailLayoutMetrics.minHeroHeight,
    _heroNeeds(
      hero,
      sizeClass,
      numeral: crowded
          ? HeroCardMetrics.inlineValueSize
          : HeroCardMetrics.numeralMin + HeroCardMetrics.feedbackHeight,
      outcome: hero.outcome != null && !crowded,
    ),
  );

  bool get _canSlide => _data.isOnline && _data.hero?.slider?.onChanged != null;

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;

    return ListenableBuilder(
      listenable: _screenService,
      builder: (context, _) => LayoutBuilder(
        builder: (context, constraints) {
          final sizeClass = _screenService.sizeClass;
          final crowded = _isCrowded(
            constraints.maxHeight - MediaQuery.paddingOf(context).vertical,
            sizeClass,
          );
          final pad = DeviceLayoutMetrics.pad(sizeClass);
          final hero = _data.hero;

          final placeholder = widget.placeholder;
          final Widget content;
          if (placeholder != null) {
            content = Padding(
              padding: EdgeInsets.fromLTRB(
                pad,
                _showsHeader ? 0 : pad,
                pad,
                pad,
              ),
              child: placeholder,
            );
          } else if (hero == null && _sections.isEmpty) {
            content = Center(
              child: SingleChildScrollView(
                padding: EdgeInsets.all(pad),
                child: StateTemplate(
                  key: const ValueKey('device-state-empty'),
                  state: AppScreenState.empty,
                  icon: widget.icon,
                  domain: _data.color,
                  title: localizations.device_detail_no_controls,
                ),
              ),
            );
          } else if (hero == null) {
            content = _buildGrid(context, sizeClass, pad);
          } else {
            content = Padding(
              padding: EdgeInsets.only(top: _showsHeader ? 0 : pad),
              child: DeviceDetailLayout(
                sizeClass: sizeClass,
                hero: _buildHero(context, hero, sizeClass, crowded: crowded),
                sections: _buildSections(context, sizeClass),
                minHeroHeight: _minHeroHeight(
                  hero,
                  sizeClass,
                  crowded: crowded,
                ),
              ),
            );
          }

          final body = Stack(
            children: [
              Positioned.fill(child: content),
              if (!_data.isOnline)
                DeviceOfflineState(
                  isDark: theme.brightness == Brightness.dark,
                  lastSeenText: _data.lastSeenText,
                ),
            ],
          );

          if (!_showsHeader) return body;

          return Scaffold(
            backgroundColor: theme.neutrals.surfacePage,
            body: SafeArea(
              child: Column(
                children: [
                  _buildHeader(context, localizations, crowded: crowded),
                  Expanded(child: body),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  /// The values of a device without a hero: as many columns as keep their
  /// smallest width, on the square too.
  Widget _buildGrid(
    BuildContext context,
    ScreenSizeClass sizeClass,
    double pad,
  ) {
    final gap = AppSpacings.scale(
      DeviceDetailLayoutMetrics.rowGapFor(sizeClass),
    );
    final least = AppSpacings.scale(
      DeviceStateDetailMetrics.gridColumnMinWidth,
    );

    return SingleChildScrollView(
      key: const ValueKey('device-state-grid'),
      padding: EdgeInsets.fromLTRB(pad, _showsHeader ? 0 : pad, pad, pad),
      child: LayoutBuilder(
        builder: (context, constraints) => DeviceSideSections(
          sections: _buildSections(context, sizeClass),
          sizeClass: sizeClass,
          columns: math.max(
            1,
            ((constraints.maxWidth + gap) / (least + gap)).floor(),
          ),
        ),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // HEADER
  // --------------------------------------------------------------------------

  Widget _buildHeader(
    BuildContext context,
    AppLocalizations localizations, {
    required bool crowded,
  }) {
    final theme = Theme.of(context);
    final data = _data;
    final showBack = widget.config?.showBackButton ?? true;
    final power = data.power;
    final action = data.action;
    final isPending =
        crowded && data.isOnline && data.hero?.state == ControlState.pending;
    final outcome = crowded && data.isOnline && !isPending
        ? data.hero?.outcome
        : null;
    final outcomeStyle = outcome == null
        ? null
        : OutcomeStyle.of(theme, outcome.outcome);
    final onDetails = outcome?.onDetails;

    final String? subtitle;
    var warning = true;
    if (!data.isOnline) {
      final lastSeen = data.lastSeenText;
      subtitle = lastSeen == null
          ? localizations.device_status_offline
          : localizations.device_offline_line(lastSeen);
    } else if (data.state == ControlState.unconfirmed) {
      subtitle = localizations.outcome_not_confirmed;
    } else if (data.warnings.isNotEmpty) {
      subtitle = outcomeLine(data.warnings);
    } else if (isPending) {
      warning = false;
      subtitle = localizations.outcome_setting;
    } else if (outcome != null) {
      warning = false;
      subtitle = outcome.label;
    } else {
      warning = false;
      subtitle = data.line;
    }

    return PageHeader(
      title: widget.config?.titleOverride ?? data.name,
      subtitle: subtitle,
      subtitleIcon: warning
          ? MdiIcons.alert
          : isPending
          ? MdiIcons.refresh
          : subtitle == outcome?.label
          ? outcomeStyle?.icon
          : null,
      subtitleColor: warning
          ? theme.status(AppStatus.warning).text
          : subtitle == outcome?.label
          ? outcomeStyle?.color
          : null,
      onBack: showBack
          ? (widget.onBack ?? () => Navigator.of(context).pop())
          : null,
      icon: widget.config?.iconOverride ?? widget.icon,
      iconColor: data.isOnline && data.isActive
          ? data.color
          : ThemeColors.neutral,
      trailing: buildCombinedTrailing(
        config: widget.config,
        deviceTrailing:
            !_hasListButton &&
                power == null &&
                action == null &&
                onDetails == null
            ? null
            : Row(
                mainAxisSize: MainAxisSize.min,
                spacing: AppSpacings.pMd,
                children: [
                  if (onDetails != null)
                    HeaderIconButton(
                      key: const ValueKey('device-state-outcome'),
                      icon: outcomeStyle?.icon ?? MdiIcons.alertOutline,
                      semanticLabel: outcome!.label,
                      onTap: onDetails,
                    ),
                  if (_hasListButton)
                    HeaderIconButton(
                      key: const ValueKey('device-state-list'),
                      icon: MdiIcons.dotsHorizontal,
                      semanticLabel: _sections.first.title,
                      onTap: _showSectionsSheet,
                    ),
                  if (action != null)
                    HeaderIconButton(
                      key: ValueKey('device-state-${action.id}'),
                      icon: action.icon,
                      semanticLabel: action.label,
                      onTap: action.onTap,
                    ),
                  if (power != null)
                    DevicePowerButton(
                      key: const ValueKey('device-state-power'),
                      isOn: power.isOn,
                      themeColor: data.color,
                      onTap: data.isOnline ? power.onTap : null,
                    ),
                ],
              ),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------

  Widget _buildHero(
    BuildContext context,
    DeviceStateHero hero,
    ScreenSizeClass sizeClass, {
    required bool crowded,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final data = _data;
    final ring = hero.ring;
    final slider = hero.slider;
    final drag = _drag;
    final text = hero.feedback;
    final outcome = crowded ? null : hero.outcome;

    final Widget? feedback = switch (hero.state) {
      ControlState.unconfirmed => const OutcomeIndicator(
        key: ValueKey('device-state-outcome'),
        outcome: AppOutcome.notConfirmed,
      ),
      ControlState.pending => HeroFeedback(
        key: const ValueKey('device-state-outcome'),
        text: localizations.outcome_setting,
        icon: MdiIcons.refresh,
      ),
      _ when outcome != null => OutcomeIndicator(
        key: const ValueKey('device-state-outcome'),
        outcome: outcome.outcome,
        label: outcome.label,
        onDetails: outcome.onDetails,
      ),
      // The header says the warnings; a page without one has only the hero.
      _
          when data.warnings.isNotEmpty &&
              (!_showsHeader || (text ?? '').isEmpty) =>
        HeroFeedback(
          key: const ValueKey('device-state-warning'),
          text: outcomeLine(data.warnings),
          warning: true,
          keep: !_showsHeader,
        ),
      _ when text != null && text.isNotEmpty => HeroFeedback(
        key: const ValueKey('device-state-feedback'),
        text: text,
      ),
      _ => null,
    };

    final buttons = _buildButtons(context, hero, localizations);
    final buttonRow = buttons.isEmpty
        ? null
        : HeroButtonRow(
            color: data.color,
            sizeClass: sizeClass,
            buttons: buttons,
          );
    final media = hero.media;
    if (media != null) {
      return _buildMediaHero(hero, media, buttonRow, sizeClass);
    }
    final segments = data.isOnline
        ? hero.segments
        : const <DeviceStateSegment>[];
    final dragged = slider != null && drag != null;

    return HeroCard.slots(
      key: const ValueKey('device-state-hero'),
      fill: true,
      sizeClass: sizeClass,
      value: dragged ? slider.format(slider.valueAt(drag)) : hero.value,
      unit: dragged ? slider.unit ?? hero.unit : hero.unit,
      caption: dragged ? slider.caption ?? hero.caption : hero.caption,
      isWord: hero.isWord && !dragged,
      swatch: dragged ? null : hero.swatch,
      dimmed: hero.dimmed || hero.state == ControlState.pending,
      illustration: ring == null
          ? null
          : SecurityStatusRing(look: ring, sizeClass: sizeClass),
      groupIllustration: true,
      feedback: feedback,
      rows: [if (segments.isNotEmpty) _buildSegments(segments, data.color)],
      rowsHeight: segments.isEmpty
          ? 0
          : DeviceStateDetailMetrics.segmentsHeight,
      slider: slider == null
          ? null
          : AppSlider(
              key: const ValueKey('device-state-slider'),
              value: drag ?? slider.share,
              hero: true,
              sizeClass: sizeClass,
              color: data.color,
              trackGradient: slider.track,
              divisions: slider.divisions,
              state: hero.state,
              semanticLabel: slider.label,
              semanticFormatter: (share) =>
                  '${slider.format(slider.valueAt(share))}'
                  '${slider.unit ?? hero.unit ?? ''}',
              onChanged: _canSlide
                  ? (share) => setState(() => _drag = share)
                  : null,
              onChangeEnd: _canSlide
                  ? (share) {
                      setState(() => _drag = null);
                      slider.onChanged?.call(slider.valueAt(share));
                    }
                  : null,
            ),
      buttons: buttonRow,
    );
  }

  /// The hero of a device with a picture: the picture fills the card, and
  /// under it are one line of text and the buttons.
  Widget _buildMediaHero(
    DeviceStateHero hero,
    Widget media,
    Widget? buttonRow,
    ScreenSizeClass sizeClass,
  ) {
    final metrics = HeroCardMetrics.of(sizeClass);
    final warns = !_showsHeader && _data.warnings.isNotEmpty;
    final feedback = hero.feedback ?? '';
    final text = warns
        ? outcomeLine(_data.warnings)
        : feedback.isNotEmpty
        ? [if (!_showsHeader) hero.value, ?hero.caption, feedback].join(' · ')
        : _showsHeader
        ? null
        : hero.value;
    // The card's border is drawn around its child.
    final radius = Radius.circular(AppBorderRadius.base - AppSpacings.scale(1));

    return BaseCard(
      key: const ValueKey('device-state-hero'),
      width: double.infinity,
      padding: EdgeInsets.zero,
      child: ClipRRect(
        borderRadius: BorderRadius.all(radius),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(child: media),
            if (text != null || buttonRow != null)
              Padding(
                padding: EdgeInsets.all(AppSpacings.scale(metrics.padding)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: AppSpacings.scale(metrics.gap),
                  children: [
                    if (text != null)
                      HeroFeedback(
                        key: ValueKey(
                          warns
                              ? 'device-state-warning'
                              : 'device-state-feedback',
                        ),
                        text: text,
                        warning: warns,
                        sizeClass: sizeClass,
                      ),
                    if (buttonRow != null)
                      SizedBox(
                        height: AppSpacings.scale(metrics.buttonsHeight),
                        child: buttonRow,
                      ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildSegments(List<DeviceStateSegment> segments, ThemeColors color) {
    final enabled = segments.any((segment) => segment.onTap != null);

    return ModeSelector<String>(
      key: const ValueKey('device-state-segments'),
      modes: [
        for (final segment in segments)
          ModeOption(
            value: segment.id,
            icon: segment.icon,
            label: segment.label,
          ),
      ],
      selectedValue: segments
          .where((segment) => segment.selected)
          .firstOrNull
          ?.id,
      color: color,
      state: enabled ? ControlState.idle : ControlState.disabled,
      minButtonWidth: AppSpacings.scale(
        DeviceStateDetailMetrics.segmentLabelMinWidth,
      ),
      segmentMinHeight: DeviceStateDetailMetrics.segmentsHeight,
      onChanged: (id) {
        final onTap = segments
            .where((segment) => segment.id == id)
            .firstOrNull
            ?.onTap;
        if (onTap == null) return;
        HapticFeedback.selectionClick();
        onTap();
      },
    );
  }

  /// The hero's buttons; without the header the power and the list join them.
  List<HeroButtonData> _buildButtons(
    BuildContext context,
    DeviceStateHero hero,
    AppLocalizations localizations,
  ) {
    final data = _data;
    final power = data.power;
    final onPower = power?.onTap;
    final action = data.action;

    return [
      if (!_showsHeader && power != null)
        HeroButtonData(
          key: const ValueKey('device-state-power'),
          icon: MdiIcons.power,
          semanticLabel: power.isOn
              ? localizations.power_hint_tap_to_turn_off
              : localizations.power_hint_tap_to_turn_on,
          selected: power.isOn,
          onTap: data.isOnline && onPower != null
              ? () {
                  HapticFeedback.mediumImpact();
                  onPower();
                }
              : null,
        ),
      for (final button in hero.buttons)
        HeroButtonData(
          key: ValueKey('device-state-${button.id}'),
          label: button.label,
          icon: button.icon,
          selected: button.selected,
          onTap: data.isOnline && button.onTap != null
              ? () {
                  HapticFeedback.lightImpact();
                  button.onTap!();
                }
              : null,
        ),
      if (!_showsHeader && action != null)
        HeroButtonData(
          key: ValueKey('device-state-${action.id}'),
          icon: action.icon,
          semanticLabel: action.label,
          onTap: action.onTap,
        ),
      if (!_showsHeader && _hasListButton)
        HeroButtonData(
          key: const ValueKey('device-state-list'),
          icon: MdiIcons.dotsHorizontal,
          semanticLabel: _sections.first.title,
          onTap: _showSectionsSheet,
        ),
    ];
  }

  // --------------------------------------------------------------------------
  // LIST
  // --------------------------------------------------------------------------

  List<DeviceSideSection> _buildSections(
    BuildContext context,
    ScreenSizeClass sizeClass,
  ) => [
    for (final section in _sections)
      DeviceSideSection(
        label: section.title,
        rows: [
          for (final row in section.rows) _buildRow(context, row, sizeClass),
        ],
      ),
  ];

  Widget _buildRow(
    BuildContext context,
    DeviceStateRow row,
    ScreenSizeClass sizeClass,
  ) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final warns = row.tone == DeviceStateTone.warning;
    final unconfirmed = row.state == ControlState.unconfirmed;

    return AppListRow(
      key: ValueKey('device-state-row-${row.id}'),
      title: row.label,
      subtitle: switch (row.state) {
        ControlState.unconfirmed => localizations.outcome_not_confirmed,
        ControlState.pending => localizations.outcome_setting,
        _ => null,
      },
      icon: warns || unconfirmed ? MdiIcons.alert : null,
      warning: warns || unconfirmed,
      selected: row.selected,
      sizeClass: sizeClass,
      trailingTakesFreeWidth: true,
      trailing: Padding(
        padding: EdgeInsetsDirectional.only(end: AppSpacings.pMd),
        child: Text(
          row.value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: AppFontSize.small,
            fontWeight: FontWeight.w500,
            color: switch (row.tone) {
              DeviceStateTone.ok => theme.status(AppStatus.ok).text,
              DeviceStateTone.warning => theme.status(AppStatus.warning).text,
              DeviceStateTone.dim => theme.neutrals.textSecondary,
              DeviceStateTone.plain => theme.neutrals.textPrimary,
            },
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
      ),
      onTap: !row.isTappable || !_data.isOnline
          ? null
          : () {
              HapticFeedback.selectionClick();
              if (row.onTap case final onTap?) {
                onTap();
              } else if (row.choice != null) {
                unawaited(_choose(context, row));
              } else {
                _showSlider(context, row.id);
              }
            },
    );
  }

  /// Keeps [route] to close it with the detail, until it closes itself.
  void _track(Route<dynamic> route) {
    if (!_routes.add(route)) return;
    unawaited(route.popped.whenComplete(() => _routes.remove(route)));
  }

  /// The row [id] as the device has it now, for a dialog that was open
  /// meanwhile; null once the device no longer has it.
  DeviceStateRow? _rowOf(String id) => [
    for (final section in _sections) ...section.rows,
  ].where((row) => row.id == id).firstOrNull;

  Future<void> _choose(BuildContext context, DeviceStateRow row) async {
    final chosen = await showAppSelectionDialog<String>(
      context: context,
      title: row.label,
      currentValue: row.choice?.selected,
      options: [
        for (final option in row.choice!.options)
          SelectionOption(value: option.id, label: option.label),
      ],
      onRoute: _track,
    );
    if (chosen == null || !mounted || !_data.isOnline) return;
    final choice = _rowOf(row.id)?.choice;
    if (choice == null || choice.options.every((o) => o.id != chosen)) return;
    choice.onChosen(chosen);
  }

  void _showSlider(BuildContext context, String id) {
    final row = _rowOf(id);
    if (row == null) return;
    unawaited(
      showAppDialog<void>(
        context: context,
        builder: (context) {
          final route = ModalRoute.of(context);
          if (route != null) _track(route);

          return AppDialog(
            title: row.label,
            showCloseButton: true,
            child: ListenableBuilder(
              listenable: _version,
              builder: (context, _) {
                final live = _rowOf(id);
                final slider = live?.slider;

                return _RowSlider(
                  // What it last showed stays once the value is gone.
                  row: live != null && slider != null ? live : row,
                  onChanged: _data.isOnline ? slider?.onChanged : null,
                  color: _data.color,
                  sizeClass: _screenService.sizeClass,
                );
              },
            ),
          );
        },
      ),
    );
  }

  /// On the square the list sits in a sheet.
  void _showSectionsSheet() {
    DeviceChannelsSection.showChannelsSheet(
      context,
      title: _data.name,
      icon: widget.icon,
      itemCount: 1,
      tileBuilder: (c, _) {
        final route = ModalRoute.of(c);
        if (route != null) _track(route);

        return DeviceSideSections(
          sections: _buildSections(c, _screenService.sizeClass),
        );
      },
      listenable: _version,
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
  final ThemeColors color;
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
