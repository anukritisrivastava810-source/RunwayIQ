import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/core/auth/token_storage.dart';

class AuthRepository {
  final ApiClient _apiClient;

  AuthRepository({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  /// Logs in using email and password.
  /// On success, automatically persists the JWT token and companyId.
  Future<Map<String, dynamic>> login(String email, String password) async {
    try {
      final response = await _apiClient.post('/auth/login', data: {
        'email': email.trim(),
        'password': password,
      });

      final data = _extractData(response);
      final token = data['token'] as String?;
      final user = data['user'] as Map<String, dynamic>?;
      final companyId = user?['companyId'] as String?;

      if (token != null && companyId != null) {
        await TokenStorage.saveSession(token, companyId);
      } else if (token != null) {
        await TokenStorage.saveToken(token);
      }

      if (user != null) {
        await TokenStorage.saveUserProfile(
          name: user['name'] as String?,
          firstName: user['firstName'] as String?,
          lastName: user['lastName'] as String?,
          email: user['email'] as String?,
        );
      }

      return data;
    } on ApiException {
      rethrow;
    } catch (e) {
      throw UnknownException(e.toString());
    }
  }

  /// Registers a founder and associates them with a company.
  Future<Map<String, dynamic>> registerFounder({
    required String email,
    required String password,
    required String firstName,
    required String lastName,
    required String companyId,
  }) async {
    try {
      final response = await _apiClient.post('/auth/register', data: {
        'email': email.trim(),
        'password': password,
        'firstName': firstName.trim(),
        'lastName': lastName.trim(),
        'companyId': companyId,
      });

      return _extractData(response);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw UnknownException(e.toString());
    }
  }

  /// Validates and refreshes the currently stored session JWT.
  /// On success, persists the fresh JWT and companyId.
  Future<Map<String, dynamic>> refreshSession() async {
    try {
      final token = await TokenStorage.getToken();
      if (token == null || token.isEmpty) {
        throw UnauthorizedException('No active session');
      }

      final response = await _apiClient.post('/auth/refresh', data: {
        'token': token,
      });

      final data = _extractData(response);
      final newToken = data['token'] as String?;
      final user = data['user'] as Map<String, dynamic>?;
      final companyId = user?['companyId'] as String?;

      if (newToken != null && companyId != null && companyId.isNotEmpty) {
        await TokenStorage.saveSession(newToken, companyId);
      } else if (newToken != null && newToken.isNotEmpty) {
        await TokenStorage.saveToken(newToken);
      }

      if (user != null) {
        await TokenStorage.saveUserProfile(
          name: user['name'] as String?,
          firstName: user['firstName'] as String?,
          lastName: user['lastName'] as String?,
          email: user['email'] as String?,
        );
      }

      return data;
    } on ApiException {
      rethrow;
    } catch (e) {
      throw UnknownException(e.toString());
    }
  }

  /// Logs out the user and clears stored session credentials.
  Future<void> logout() async {
    try {
      await _apiClient.post('/auth/logout');
    } catch (_) {
      // Best effort network call
    } finally {
      await TokenStorage.clearSession();
    }
  }

  Map<String, dynamic> _extractData(dynamic response) {
    if (response is Map<String, dynamic>) {
      if (response.containsKey('data') && response['data'] is Map<String, dynamic>) {
        return response['data'] as Map<String, dynamic>;
      }
      return response;
    }
    throw UnknownException('Unexpected response format: Expected JSON Map');
  }
}
