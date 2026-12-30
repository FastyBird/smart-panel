import 'dart:ui' show FlutterView;

import 'package:fastybird_smart_panel/features/wall_panel_probe/inventory.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Called only from the dedicated diagnostic, after an explicit tap.
class WallPanelProbe {
  static const _channel = MethodChannel('com.fastybird.smartpanel/inventory');

  static Future<WallPanelInventory> capture(FlutterView view) async {
    if (kIsWeb) return WallPanelInventory(PanelOs.unknown);
    if (defaultTargetPlatform != TargetPlatform.android) {
      return WallPanelInventory(PanelOs.other);
    }

    // Safe area of this actual Flutter view at capture time, in physical px.
    final size = view.physicalSize;
    final padding = view.viewPadding;
    final usable = [
      (size.width - padding.left - padding.right).round(),
      (size.height - padding.top - padding.bottom).round(),
    ];
    Object? result;
    try {
      result = await _channel
          .invokeMethod<Object?>('capture')
          .timeout(const Duration(seconds: 4));
    } on Exception {
      // A missing channel, timeout or platform error is not proof of absence.
      // Never pass plugin messages or stack traces to the report or logs.
    }
    return WallPanelInventory(PanelOs.android, {
      if (result is Map) ...result,
      'usablePx': usable,
    });
  }
}
