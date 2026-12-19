import 'package:flutter/material.dart';

class NavigationService {
  final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

  String? _currentRoute;

  Future<dynamic>? navigateTo(String routeName, {Object? arguments}) {
    _currentRoute = routeName;

    return navigatorKey.currentState?.pushNamed(
      routeName,
      arguments: arguments,
    );
  }

  /// Goes to [routeName], unless that page is the one that shows.
  void showOnce(String routeName) {
    String? shown;
    navigatorKey.currentState?.popUntil((route) {
      shown = route.settings.name;

      // Only looks at the page on top.
      return true;
    });
    if (shown != routeName) navigateTo(routeName);
  }

  void goBack() {
    return navigatorKey.currentState?.pop();
  }

  String? getCurrentRouteName() => _currentRoute;
}
