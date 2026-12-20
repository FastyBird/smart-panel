import 'dart:convert';

import 'package:fastybird_smart_panel/core/utils/jwt.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  String jwt(Object claims) {
    String part(Object value) =>
        base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');

    return '${part({'alg': 'HS256'})}.${part(claims)}.signature';
  }

  test('reads the expiry of a token', () {
    expect(
      jwtExpiry(jwt({'exp': 1797681600, 'name': 'Kuchyň'})),
      DateTime.utc(2026, 12, 19, 12),
    );
  });

  test('knows no expiry of a token without one, or of something else', () {
    expect(jwtExpiry(jwt({'sub': 'display'})), isNull);
    expect(jwtExpiry(jwt({'exp': 'soon'})), isNull);
    expect(jwtExpiry(jwt([1])), isNull);
    expect(jwtExpiry('a.b.c'), isNull);
    expect(jwtExpiry('not a token'), isNull);
    expect(jwtExpiry(''), isNull);
  });
}
