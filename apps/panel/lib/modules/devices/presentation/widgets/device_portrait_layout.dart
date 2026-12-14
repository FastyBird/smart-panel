import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:flutter/material.dart';

/// The portrait shell of a device detail (spec §5, "Layout shells"): the
/// content, scrolling by default, on the page surface and padded by the size
/// class (6 / 8 / 12), with an optional sticky bottom panel (a channel
/// selector) under a hairline.
///
/// ```dart
/// DevicePortraitLayout(
///   content: Column(children: [hero, status]),
///   stickyBottom: channels, // optional
/// )
/// ```
class DevicePortraitLayout extends StatelessWidget {
  /// The main content.
  final Widget content;

  /// Stays at the bottom while the content scrolls.
  final Widget? stickyBottom;

  /// Padding of the content; defaults to the page padding at the sides and
  /// bottom.
  final EdgeInsetsGeometry? contentPadding;

  /// Padding of the sticky bottom; defaults to the page padding all round.
  /// Only used when [useStickyBottomPadding] is true.
  final EdgeInsetsGeometry? stickyBottomPadding;

  /// Whether to pad the sticky bottom. Default: true.
  final bool useStickyBottomPadding;

  /// Whether the content scrolls. Default: true.
  final bool scrollable;

  /// Height of the scroll edge masks; defaults to the scroll view's.
  final double? gradientHeight;

  /// Whether a hairline separates the sticky bottom. Default: true.
  final bool showStickyBottomBorder;

  /// The class to lay out for; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  const DevicePortraitLayout({
    super.key,
    required this.content,
    this.stickyBottom,
    this.contentPadding,
    this.stickyBottomPadding,
    this.useStickyBottomPadding = true,
    this.scrollable = true,
    this.gradientHeight,
    this.showStickyBottomBorder = true,
    this.sizeClass,
  });

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final pad = DeviceLayoutMetrics.pad(sizeClass);
    final padding =
        contentPadding ?? EdgeInsets.only(left: pad, right: pad, bottom: pad);

    final Widget contentWidget = scrollable
        ? VerticalScrollWithGradient(
            gradientHeight: gradientHeight,
            padding: padding,
            backgroundColor: neutrals.surfacePage,
            itemCount: 1,
            separatorHeight: 0,
            itemBuilder: (context, index) => content,
          )
        : Padding(padding: padding, child: content);

    final sticky = stickyBottom;
    if (sticky == null) return contentWidget;

    return Column(
      children: [
        Expanded(child: contentWidget),
        Container(
          width: double.infinity,
          decoration: BoxDecoration(
            color: neutrals.surfacePage,
            border: showStickyBottomBorder
                ? Border(
                    top: BorderSide(
                      color: neutrals.borderLight,
                      width: AppSpacings.scale(1),
                    ),
                  )
                : null,
          ),
          padding: useStickyBottomPadding
              ? (stickyBottomPadding ?? EdgeInsets.all(pad))
              : EdgeInsets.zero,
          child: sticky,
        ),
      ],
    );
  }
}
