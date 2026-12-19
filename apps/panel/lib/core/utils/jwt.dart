import 'dart:convert';

/// When the given JWT expires, read from its `exp` claim, or null when the
/// token is not a JWT or never expires. The signature is not checked.
DateTime? jwtExpiry(String token) {
  final parts = token.split('.');

  if (parts.length != 3) {
    return null;
  }

  try {
    final claims = jsonDecode(
      utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
    );
    final exp = claims is Map ? claims['exp'] : null;

    return exp is num
        ? DateTime.fromMillisecondsSinceEpoch(
            (exp * 1000).toInt(),
            isUtc: true,
          )
        : null;
  } on FormatException {
    return null;
  }
}
