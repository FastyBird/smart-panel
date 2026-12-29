import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/features/suggestions/presentation/suggestion_toast.dart';
import 'package:fastybird_smart_panel/features/suggestions/types/suggestion.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// DR-13: the one overlay layout (banner, card, full screen), its schemes,
/// connection loss, security alerts, system actions and the suggestion card.
const List<GalleryEntry> overlayEntries = [
  GalleryEntry(title: 'Banner: connection lost, with an action', builder: _banners),
  GalleryEntry(title: 'Card: five schemes, one action', builder: _schemes),
  GalleryEntry(title: 'Card: two actions, busy, none', builder: _actions),
  GalleryEntry(title: 'Card: security alerts, then +N more', builder: _alerts),
  GalleryEntry(title: 'Full screen: gateway not reachable', builder: _fullScreen),
  GalleryEntry(title: 'Full screen: restarting', builder: _running),
  GalleryEntry(title: 'Suggestion card: tip and warning', builder: _suggestions),
];

/// Samples are at most this wide, so they fit the narrowest canvas.
Widget _narrow(Widget child, {double width = 480}) => ConstrainedBox(
  constraints: BoxConstraints(maxWidth: AppSpacings.scale(width)),
  child: child,
);

/// Gallery buttons do nothing.
Widget _static(Widget child) => IgnorePointer(child: child);

Widget _column(List<Widget> children) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  spacing: AppSpacings.pMd,
  children: children,
);

/// A sample on the scrim, as the card shows over a page.
Widget _onScrim(Widget child) => ColoredBox(color: AppScrim.color, child: child);

OverlayAction _primary(String label, {bool busy = false}) => OverlayAction(
  label: (_) => label,
  onPressed: () {},
  loading: busy,
);

OverlayAction _secondary(String label) => OverlayAction(
  label: (_) => label,
  onPressed: () {},
  style: OverlayActionStyle.outlined,
);

Widget _banners(BuildContext context) {
  final sizeClass = GalleryScope.of(context).sizeClass;
  final l = AppLocalizations.of(context)!;

  return _static(
    _column([
      OverlayBannerLayout(
        title: l.connection_banner_lost,
        icon: MdiIcons.refresh,
        sizeClass: sizeClass,
      ),
      OverlayBannerLayout(
        title: 'Title in the primary scheme',
        icon: MdiIcons.informationOutline,
        scheme: OverlayColorScheme.primary,
        actions: [_primary(l.overlay_try_again)],
        sizeClass: sizeClass,
      ),
    ]),
  );
}

Widget _schemes(BuildContext context) {
  final sizeClass = GalleryScope.of(context).sizeClass;
  final schemes = {
    OverlayColorScheme.error: MdiIcons.alertCircleOutline,
    OverlayColorScheme.warning: MdiIcons.alertOutline,
    OverlayColorScheme.info: MdiIcons.informationOutline,
    OverlayColorScheme.success: MdiIcons.check,
    OverlayColorScheme.primary: MdiIcons.shieldOutline,
  };

  return _static(
    _narrow(
      _column([
        for (final scheme in schemes.entries)
          _onScrim(
            OverlayCardLayout(
              title: 'Title in the ${scheme.key.name} scheme',
              message: 'One or two lines of message. The scheme only tints the '
                  'icon; buttons keep the room accent.',
              icon: scheme.value,
              scheme: scheme.key,
              actions: [_primary('Primary')],
              sizeClass: sizeClass,
            ),
          ),
      ]),
    ),
  );
}

Widget _actions(BuildContext context) {
  final sizeClass = GalleryScope.of(context).sizeClass;
  final l = AppLocalizations.of(context)!;

  return _static(
    _narrow(
      _column([
        _onScrim(
          OverlayCardLayout(
            title: l.system_restart_failed_title,
            message: l.system_action_failed_message,
            icon: MdiIcons.alertCircleOutline,
            scheme: OverlayColorScheme.error,
            actions: [_secondary(l.overlay_close), _primary(l.overlay_try_again)],
            sizeClass: sizeClass,
          ),
        ),
        _onScrim(
          OverlayCardLayout(
            title: l.connection_still_trying_title,
            message: l.connection_paused_message,
            icon: MdiIcons.refresh,
            scheme: OverlayColorScheme.warning,
            actions: [_primary(l.overlay_trying, busy: true)],
            sizeClass: sizeClass,
          ),
        ),
        _onScrim(
          OverlayCardLayout(
            title: l.connection_reconnecting_title,
            message: l.connection_paused_message,
            icon: MdiIcons.refresh,
            scheme: OverlayColorScheme.warning,
            sizeClass: sizeClass,
          ),
        ),
      ]),
    ),
  );
}

Widget _alerts(BuildContext context) {
  final sizeClass = GalleryScope.of(context).sizeClass;
  final l = AppLocalizations.of(context)!;

  return _static(
    _narrow(
      _onScrim(
        OverlayCardLayout(
          title: '4 security alerts',
          icon: MdiIcons.shieldAlert,
          scheme: OverlayColorScheme.error,
          alert: true,
          rows: [
            OverlayRow(
              icon: MdiIcons.waterAlert,
              label: (_) => 'Water leak',
              detail: (_) => 'Bathroom · 21:40',
            ),
            OverlayRow(
              icon: MdiIcons.windowOpenVariant,
              label: (_) => 'Window open',
              detail: (_) => 'Bedroom · 21:12',
              status: AppStatus.warning,
            ),
            OverlayRow(
              icon: MdiIcons.smokeDetectorVariantOff,
              label: (_) => 'Smoke sensor offline',
              detail: (_) => 'Hallway · 20:55',
              status: AppStatus.info,
            ),
          ],
          rowTotal: 4,
          actions: [
            _secondary(l.security_overlay_open_security),
            _primary(l.security_overlay_acknowledge),
          ],
          sizeClass: sizeClass,
        ),
      ),
    ),
  );
}

Widget _fullFrame(BuildContext context, Widget child) {
  final scope = GalleryScope.of(context);

  return SizedBox(
    height: AppSpacings.scale(
      scope.canvas.sizeFor(scope.orientation).height * 0.9,
    ),
    child: child,
  );
}

Widget _fullScreen(BuildContext context) {
  final sizeClass = GalleryScope.of(context).sizeClass;
  final l = AppLocalizations.of(context)!;

  return _static(
    _fullFrame(
      context,
      OverlayCardLayout(
        title: l.connection_offline_title,
        message: l.connection_offline_message('21:46'),
        icon: MdiIcons.wifiOff,
        scheme: OverlayColorScheme.error,
        actions: [
          _secondary(l.connection_gateway_setup),
          _primary(l.overlay_try_again),
        ],
        fullScreen: true,
        sizeClass: sizeClass,
      ),
    ),
  );
}

Widget _running(BuildContext context) {
  final sizeClass = GalleryScope.of(context).sizeClass;
  final l = AppLocalizations.of(context)!;

  return _static(
    _fullFrame(
      context,
      OverlayCardLayout(
        title: l.system_restart_running_title,
        message: l.system_restart_running_message,
        icon: MdiIcons.refresh,
        scheme: OverlayColorScheme.primary,
        fullScreen: true,
        sizeClass: sizeClass,
      ),
    ),
  );
}

Widget _suggestions(BuildContext context) {
  final scope = GalleryScope.of(context);
  // As on the panel (SuggestionToast): the canvas width picks the layout,
  // and the card itself is at most SuggestionCardMetrics.maxWidth (420)
  // wide, inside the 480 px sample too, and stacks its actions when that
  // leaves the text less than SuggestionCardMetrics.minTextBeside.
  final stacked = scope.orientation == Orientation.portrait ||
      scope.canvas.sizeFor(scope.orientation).width <
          SuggestionCardMetrics.rowFromWidth;

  return _static(
    _narrow(
      _column([
        SuggestionCard(
          suggestion: _SampleSuggestion(
            title: 'It is getting dark',
            reason: 'Turn on the evening lights?',
            icon: MdiIcons.creation,
            actionLabel: 'Turn on',
          ),
          stacked: stacked,
          sizeClass: scope.sizeClass,
          onAccept: () {},
          onDismiss: () {},
        ),
        SuggestionCard(
          suggestion: _SampleSuggestion(
            title: 'The garage door has been open for 30 minutes',
            reason: '',
            icon: MdiIcons.alertOutline,
            actionLabel: 'Close it',
            isWarning: true,
          ),
          stacked: stacked,
          sizeClass: scope.sizeClass,
          onAccept: () {},
          onDismiss: () {},
        ),
        SuggestionCard(
          suggestion: _SampleSuggestion(
            title: 'Create an evening scene',
            reason: 'You dim the lights at 21:00 most days',
            icon: MdiIcons.autoFix,
            actionLabel: 'Got it',
            applyFailed: true,
          ),
          stacked: stacked,
          sizeClass: scope.sizeClass,
          onAccept: () {},
          onDismiss: () {},
        ),
      ]),
    ),
  );
}

class _SampleSuggestion implements AppSuggestion {
  const _SampleSuggestion({
    required this.title,
    required this.reason,
    required this.icon,
    required this.actionLabel,
    this.isWarning = false,
    this.applyFailed = false,
  });

  @override
  String get id => title;

  @override
  final String title;

  @override
  final String reason;

  @override
  final IconData icon;

  @override
  final String actionLabel;

  @override
  final bool isWarning;

  @override
  bool get isExpired => false;

  @override
  final bool applyFailed;
}
