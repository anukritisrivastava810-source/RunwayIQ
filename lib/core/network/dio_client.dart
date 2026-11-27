import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:logger/logger.dart';
import '../../main.dart';
import '../../screens/login_screen.dart';
import 'api_config.dart';
import '../auth/token_storage.dart';

class DioClient {
  late final Dio _dio;
  late final Dio _refreshDio;
  final Future<String?> Function()? onRefreshToken;
  final VoidCallback? onUnauthorized;
  Future<String?>? _refreshInFlight;
  bool _isRedirecting = false;

  final Logger _logger = Logger(
    printer: PrettyPrinter(
      methodCount: 0,
      errorMethodCount: 5,
      lineLength: 80,
      colors: true,
      printEmojis: true,
    ),
  );

  DioClient({
    HttpClientAdapter? httpClientAdapter,
    this.onRefreshToken,
    this.onUnauthorized,
  }) {
    final baseOptions = BaseOptions(
      baseUrl: ApiConfig.baseUrl,
      connectTimeout: ApiConfig.connectionTimeout,
      receiveTimeout: ApiConfig.receiveTimeout,
      sendTimeout: ApiConfig.sendTimeout,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    );

    _dio = Dio(baseOptions);
    _refreshDio = Dio(baseOptions);

    if (httpClientAdapter != null) {
      _dio.httpClientAdapter = httpClientAdapter;
      _refreshDio.httpClientAdapter = httpClientAdapter;
    }

    // Auth & single-flight 401 refresh interceptor.
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          if (options.extra['_retriedAfterRefresh'] != true ||
              !options.headers.containsKey('Authorization')) {
            final token = await TokenStorage.getToken();
            if (token != null && token.isNotEmpty) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          }
          handler.next(options);
        },
        onError: (DioException e, handler) async {
          if (e.response?.statusCode != 401 ||
              _isAuthPath(e.requestOptions.path) ||
              e.requestOptions.extra['_retriedAfterRefresh'] == true) {
            return handler.next(e);
          }

          final currentToken = await TokenStorage.getToken();
          if (currentToken == null || currentToken.isEmpty) {
            await _clearSessionAndRedirect();
            return handler.next(e);
          }

          final newToken = await _refreshTokenSingleFlight(currentToken);
          if (newToken == null || newToken.isEmpty) {
            await _clearSessionAndRedirect();
            return handler.next(e);
          }

          try {
            final retryOptions = e.requestOptions;
            retryOptions.extra['_retriedAfterRefresh'] = true;
            retryOptions.headers['Authorization'] = 'Bearer $newToken';
            final response = await _dio.fetch(retryOptions);
            return handler.resolve(response);
          } on DioException catch (retryError) {
            if (retryError.response?.statusCode == 401) {
              await _clearSessionAndRedirect();
            }
            return handler.next(retryError);
          } catch (_) {
            return handler.next(e);
          }
        },
      ),
    );

    if (kDebugMode) {
      _dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            _logger.i(
                "--> ${options.method.toUpperCase()} ${options.uri}\nHeaders: ${options.headers}\nBody: ${options.data}");
            return handler.next(options);
          },
          onResponse: (response, handler) {
            _logger.i(
                "<-- ${response.statusCode} ${response.requestOptions.uri}\nResponse: ${response.data}");
            return handler.next(response);
          },
          onError: (DioException e, handler) {
            _logger.e(
                "<-- ${e.message} ${e.requestOptions.uri}\nStatus: ${e.response?.statusCode}\nError: ${e.response?.data}");
            return handler.next(e);
          },
        ),
      );
    }
  }

  bool _isAuthPath(String path) {
    return path.contains('/auth/login') ||
        path.contains('/auth/register') ||
        path.contains('/auth/refresh') ||
        path.contains('/auth/logout') ||
        path.contains('/company/onboarding');
  }

  Future<String?> _refreshTokenSingleFlight(String currentToken) {
    _refreshInFlight ??= _executeRefresh(currentToken).whenComplete(() {
      _refreshInFlight = null;
    });
    return _refreshInFlight!;
  }

  Future<String?> _executeRefresh(String currentToken) async {
    try {
      if (onRefreshToken != null) {
        final token = await onRefreshToken!();
        if (token != null && token.isNotEmpty) {
          await TokenStorage.saveToken(token);
        }
        return token;
      }

      final response = await _refreshDio.post(
        '/auth/refresh',
        data: {'token': currentToken},
        options: Options(
          headers: {'Authorization': 'Bearer $currentToken'},
        ),
      );

      final body = response.data;
      Map<String, dynamic>? payload;
      if (body is Map<String, dynamic>) {
        payload = body['data'] is Map<String, dynamic>
            ? body['data'] as Map<String, dynamic>
            : body;
      }

      final newToken = payload?['token'] as String?;
      final user = payload?['user'] as Map<String, dynamic>?;
      final companyId = user?['companyId'] as String?;

      if (newToken != null && newToken.isNotEmpty) {
        if (companyId != null && companyId.isNotEmpty) {
          await TokenStorage.saveSession(newToken, companyId);
        } else {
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
        return newToken;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<void> _clearSessionAndRedirect() async {
    await TokenStorage.clearSession();
    if (_isRedirecting) return;
    _isRedirecting = true;
    try {
      if (onUnauthorized != null) {
        onUnauthorized!();
      } else {
        RunwayIQApp.navigatorKey.currentState?.pushAndRemoveUntil(
          MaterialPageRoute(builder: (_) => const LoginScreen()),
          (route) => false,
        );
      }
    } finally {
      _isRedirecting = false;
    }
  }

  Dio get dio => _dio;
}
