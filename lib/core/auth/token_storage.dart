import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

/// Token storage and JWT inspection utility used by [DioClient],
/// startup session routing, and auth flows.
class TokenStorage {
  static const String _tokenKey = 'auth_token';
  static const String _companyIdKey = 'company_id';
  static const String _userNameKey = 'user_name';
  static const String _userEmailKey = 'user_email';

  static Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  static Future<void> saveToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
  }

  static Future<void> clearToken() async {
    await clearSession();
  }

  static Future<void> saveSession(
    String token,
    String companyId, {
    String? name,
    String? email,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
    await prefs.setString(_companyIdKey, companyId);
    if (name != null && name.trim().isNotEmpty) {
      await prefs.setString(_userNameKey, name.trim());
    }
    if (email != null && email.trim().isNotEmpty) {
      await prefs.setString(_userEmailKey, email.trim());
    }
  }

  static Future<void> saveUserProfile({
    String? name,
    String? firstName,
    String? lastName,
    String? email,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final combined = [firstName, lastName]
        .where((s) => s != null && s.trim().isNotEmpty)
        .map((s) => s!.trim())
        .join(' ');
    final resolvedName =
        (name != null && name.trim().isNotEmpty) ? name.trim() : combined;

    if (resolvedName.isNotEmpty) {
      await prefs.setString(_userNameKey, resolvedName);
    }
    if (email != null && email.trim().isNotEmpty) {
      await prefs.setString(_userEmailKey, email.trim());
    }
  }

  static Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_companyIdKey);
    await prefs.remove(_userNameKey);
    await prefs.remove(_userEmailKey);
  }

  static Future<String?> getCompanyId() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_companyIdKey);
  }

  static Future<void> saveCompanyId(String companyId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_companyIdKey, companyId);
  }

  static Future<({String? name, String? email})> getUserProfile() async {
    final prefs = await SharedPreferences.getInstance();
    String? name = prefs.getString(_userNameKey);
    String? email = prefs.getString(_userEmailKey);

    if ((name == null || name.trim().isEmpty) ||
        (email == null || email.trim().isEmpty)) {
      final token = prefs.getString(_tokenKey);
      if (token != null && token.isNotEmpty) {
        final payload = decodeJwtPayload(token);
        if (payload != null) {
          if (name == null || name.trim().isEmpty) {
            final jwtName = payload['name']?.toString();
            final combined = [
              payload['firstName']?.toString(),
              payload['lastName']?.toString(),
            ]
                .where((s) => s != null && s.trim().isNotEmpty)
                .map((s) => s!.trim())
                .join(' ');
            if (jwtName != null && jwtName.trim().isNotEmpty) {
              name = jwtName.trim();
            } else if (combined.isNotEmpty) {
              name = combined;
            }
          }
          if (email == null || email.trim().isEmpty) {
            final jwtEmail = payload['email']?.toString();
            if (jwtEmail != null && jwtEmail.trim().isNotEmpty) {
              email = jwtEmail.trim();
            }
          }
        }
      }
    }

    return (name: name, email: email);
  }

  /// Derives 1–2 uppercase initials from [name], falling back to the first
  /// character of [email], and `'U'` when no metadata exists.
  static String deriveInitials({String? name, String? email}) {
    if (name != null) {
      final parts = name
          .trim()
          .split(RegExp(r'\s+'))
          .where((p) => p.isNotEmpty)
          .toList();
      if (parts.length >= 2) {
        return '${parts.first[0]}${parts.last[0]}'.toUpperCase();
      }
      if (parts.length == 1) {
        return parts.first[0].toUpperCase();
      }
    }

    if (email != null && email.trim().isNotEmpty) {
      return email.trim()[0].toUpperCase();
    }

    return 'U';
  }

  static Future<String> getUserInitials() async {
    final profile = await getUserProfile();
    return deriveInitials(name: profile.name, email: profile.email);
  }

  /// Decodes the payload segment of a JWT without verifying the signature.
  /// Returns `null` if the token is malformed.
  static Map<String, dynamic>? decodeJwtPayload(String token) {
    try {
      final parts = token.split('.');
      if (parts.length != 3) return null;
      final normalized = base64Url.normalize(parts[1]);
      final decodedBytes = base64Url.decode(normalized);
      final jsonStr = utf8.decode(decodedBytes);
      final payload = jsonDecode(jsonStr);
      if (payload is Map<String, dynamic>) {
        return payload;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Checks whether [token] is malformed, missing an `exp` claim,
  /// or expired (accounting for [clockSkew]).
  static bool isTokenExpired(
    String token, {
    Duration clockSkew = const Duration(seconds: 30),
  }) {
    final payload = decodeJwtPayload(token);
    if (payload == null) return true;

    final exp = payload['exp'];
    if (exp is! num) return true;

    final expiryUtc = DateTime.fromMillisecondsSinceEpoch(
      exp.toInt() * 1000,
      isUtc: true,
    );
    final thresholdUtc = DateTime.now().toUtc().add(clockSkew);
    return !expiryUtc.isAfter(thresholdUtc);
  }

  /// Returns the stored token only if it exists and has not expired locally.
  static Future<String?> getValidToken({
    Duration clockSkew = const Duration(seconds: 30),
  }) async {
    final token = await getToken();
    if (token == null || token.isEmpty) return null;
    if (isTokenExpired(token, clockSkew: clockSkew)) return null;
    return token;
  }

  /// Returns `true` when a non-expired JWT is present in storage.
  static Future<bool> hasValidSession({
    Duration clockSkew = const Duration(seconds: 30),
  }) async {
    final validToken = await getValidToken(clockSkew: clockSkew);
    return validToken != null;
  }
}
