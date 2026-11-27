import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:runway_iq/core/auth/token_storage.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/core/network/dio_client.dart';
import 'package:runway_iq/features/auth/data/repositories/auth_repository.dart';
import 'package:runway_iq/features/onboarding/data/repositories/onboarding_repository.dart';
import 'package:runway_iq/features/onboarding/domain/models/onboarding_models.dart';
import 'package:runway_iq/screens/login_screen.dart';
import 'package:runway_iq/screens/main_layout.dart';
import 'package:runway_iq/screens/profile_screen.dart';
import 'package:runway_iq/screens/splash_screen.dart';
import 'package:runway_iq/theme/app_theme.dart';

String _buildTestJwt({
  required DateTime expiresAtUtc,
  String id = 'user-1',
  String email = 'founder@test.com',
  String role = 'FOUNDER',
  String companyId = 'comp-1',
  bool includeExp = true,
}) {
  final header = base64Url
      .encode(utf8.encode(jsonEncode({'alg': 'HS256', 'typ': 'JWT'})))
      .replaceAll('=', '');
  final payloadMap = <String, dynamic>{
    'id': id,
    'email': email,
    'role': role,
    'companyId': companyId,
  };
  if (includeExp) {
    payloadMap['exp'] = expiresAtUtc.millisecondsSinceEpoch ~/ 1000;
  }
  final payload = base64Url
      .encode(utf8.encode(jsonEncode(payloadMap)))
      .replaceAll('=', '');
  return '$header.$payload.fakesig';
}

typedef AdapterHandler = Future<ResponseBody> Function(
  RequestOptions options,
  Stream<Uint8List>? requestStream,
  Future<void>? cancelFuture,
);

class _MockHttpClientAdapter implements HttpClientAdapter {
  final AdapterHandler handler;

  _MockHttpClientAdapter(this.handler);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    return handler(options, requestStream, cancelFuture);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponseBody(Map<String, dynamic> data, int statusCode) {
  return ResponseBody.fromString(
    jsonEncode(data),
    statusCode,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );
}

class _FakeAuthRepository extends AuthRepository {
  final Future<Map<String, dynamic>> Function()? onRefresh;
  int logoutCalls = 0;

  _FakeAuthRepository({this.onRefresh});

  @override
  Future<Map<String, dynamic>> refreshSession() async {
    if (onRefresh != null) return onRefresh!();
    throw UnauthorizedException('Session expired');
  }

  @override
  Future<void> logout() async {
    logoutCalls++;
    await TokenStorage.clearSession();
  }
}

class _FakeOnboardingRepository implements OnboardingRepository {
  final bool completed;

  _FakeOnboardingRepository({this.completed = true});

  @override
  OnboardingData? currentData;

  @override
  Future<bool> isOnboardingCompleted() async => completed;

  @override
  Future<void> markCompleted() async {}

  @override
  Future<void> completeOnboarding(OnboardingData data) async {}

  @override
  Future<Map<String, dynamic>> submitWorkspaceOnboarding(OnboardingData data) async => {};

  @override
  bool get hasEmployees => false;

  @override
  bool get hasExpenses => false;

  @override
  bool get hasFunding => false;

  @override
  bool get hasTreasury => false;
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('TokenStorage JWT Inspection & Expiration', () {
    test('decodes JWT payload and detects valid non-expired token', () async {
      final validToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 2)),
      );

      final payload = TokenStorage.decodeJwtPayload(validToken);
      expect(payload, isNotNull);
      expect(payload!['id'], 'user-1');
      expect(payload['companyId'], 'comp-1');
      expect(TokenStorage.isTokenExpired(validToken), isFalse);

      await TokenStorage.saveSession(validToken, 'comp-1');
      expect(await TokenStorage.hasValidSession(), isTrue);
      expect(await TokenStorage.getValidToken(), validToken);
    });

    test('detects expired token, missing exp claim, and malformed token', () async {
      final expiredToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().subtract(const Duration(minutes: 5)),
      );
      final nearExpiryToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(seconds: 10)),
      );
      final noExpToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc(),
        includeExp: false,
      );

      expect(TokenStorage.isTokenExpired(expiredToken), isTrue);
      expect(TokenStorage.isTokenExpired(nearExpiryToken), isTrue);
      expect(TokenStorage.isTokenExpired(noExpToken), isTrue);
      expect(TokenStorage.isTokenExpired('malformed-token'), isTrue);

      await TokenStorage.saveSession(expiredToken, 'comp-1');
      expect(await TokenStorage.hasValidSession(), isFalse);
      expect(await TokenStorage.getValidToken(), isNull);
    });
  });

  group('DioClient 401 Refresh & Session Recovery Interceptor', () {
    test('refreshes token once on 401 and retries original request with fresh token', () async {
      final oldToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(minutes: 10)),
      );
      final freshToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 24)),
      );
      await TokenStorage.saveSession(oldToken, 'comp-1');

      int dashboardCalls = 0;
      int refreshCalls = 0;
      int unauthorizedRedirects = 0;

      final adapter = _MockHttpClientAdapter((options, _, _) async {
        if (options.path == '/auth/refresh') {
          refreshCalls++;
          expect(options.headers['Authorization'], 'Bearer $oldToken');
          return _jsonResponseBody({
            'success': true,
            'data': {
              'token': freshToken,
              'user': {'id': 'user-1', 'companyId': 'comp-1'},
            },
          }, 200);
        }

        if (options.path == '/dashboard') {
          dashboardCalls++;
          if (dashboardCalls == 1) {
            return _jsonResponseBody({'message': 'Unauthorized'}, 401);
          }
          expect(options.headers['Authorization'], 'Bearer $freshToken');
          return _jsonResponseBody({'data': {'totalRaised': 100000}}, 200);
        }

        return _jsonResponseBody({}, 404);
      });

      final client = ApiClient(
        dioClient: DioClient(
          httpClientAdapter: adapter,
          onUnauthorized: () => unauthorizedRedirects++,
        ),
      );

      final result = await client.get('/dashboard');

      expect(refreshCalls, 1);
      expect(dashboardCalls, 2);
      expect(unauthorizedRedirects, 0);
      expect(await TokenStorage.getToken(), freshToken);
      expect((result as Map)['data']['totalRaised'], 100000);
    });

    test('single-flight lock ensures concurrent 401s only trigger one refresh call', () async {
      final oldToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(minutes: 10)),
      );
      final freshToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 24)),
      );
      await TokenStorage.saveSession(oldToken, 'comp-1');

      int refreshCalls = 0;
      final adapter = _MockHttpClientAdapter((options, _, _) async {
        if (options.path == '/auth/refresh') {
          refreshCalls++;
          await Future.delayed(const Duration(milliseconds: 20));
          return _jsonResponseBody({
            'data': {'token': freshToken, 'user': {'companyId': 'comp-1'}},
          }, 200);
        }
        if (options.headers['Authorization'] == 'Bearer $oldToken') {
          return _jsonResponseBody({'message': 'Expired'}, 401);
        }
        return _jsonResponseBody({'ok': true}, 200);
      });

      final client = ApiClient(
        dioClient: DioClient(httpClientAdapter: adapter),
      );

      final responses = await Future.wait([
        client.get('/endpoint-a'),
        client.get('/endpoint-b'),
      ]);

      expect(refreshCalls, 1);
      expect((responses[0] as Map)['ok'], isTrue);
      expect((responses[1] as Map)['ok'], isTrue);
    });

    test('clears credentials and redirects on failed refresh without infinite loop', () async {
      final oldToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(minutes: 10)),
      );
      await TokenStorage.saveSession(oldToken, 'comp-1');

      int refreshCalls = 0;
      int protectedCalls = 0;
      int unauthorizedRedirects = 0;

      final adapter = _MockHttpClientAdapter((options, _, _) async {
        if (options.path == '/auth/refresh') {
          refreshCalls++;
          return _jsonResponseBody({'message': 'Invalid session token'}, 401);
        }
        protectedCalls++;
        return _jsonResponseBody({'message': 'Unauthorized'}, 401);
      });

      final client = ApiClient(
        dioClient: DioClient(
          httpClientAdapter: adapter,
          onUnauthorized: () => unauthorizedRedirects++,
        ),
      );

      await expectLater(
        client.get('/dashboard'),
        throwsA(isA<UnauthorizedException>()),
      );

      expect(refreshCalls, 1);
      expect(protectedCalls, 1);
      expect(unauthorizedRedirects, 1);
      expect(await TokenStorage.getToken(), isNull);
      expect(await TokenStorage.getCompanyId(), isNull);
    });

    test('prevents infinite retry loop if retried request still returns 401', () async {
      final oldToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(minutes: 10)),
      );
      final freshToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 24)),
      );
      await TokenStorage.saveSession(oldToken, 'comp-1');

      int refreshCalls = 0;
      int protectedCalls = 0;
      int unauthorizedRedirects = 0;

      final adapter = _MockHttpClientAdapter((options, _, _) async {
        if (options.path == '/auth/refresh') {
          refreshCalls++;
          return _jsonResponseBody({
            'data': {'token': freshToken},
          }, 200);
        }
        protectedCalls++;
        return _jsonResponseBody({'message': 'Still unauthorized'}, 401);
      });

      final client = ApiClient(
        dioClient: DioClient(
          httpClientAdapter: adapter,
          onUnauthorized: () => unauthorizedRedirects++,
        ),
      );

      await expectLater(
        client.get('/dashboard'),
        throwsA(isA<UnauthorizedException>()),
      );

      expect(refreshCalls, 1);
      expect(protectedCalls, 2); // initial + 1 retry max
      expect(unauthorizedRedirects, 1);
      expect(await TokenStorage.getToken(), isNull);
    });

    test('does not intercept 401 on /auth/login', () async {
      int refreshCalls = 0;
      int unauthorizedRedirects = 0;

      final adapter = _MockHttpClientAdapter((options, _, _) async {
        if (options.path == '/auth/refresh') {
          refreshCalls++;
        }
        return _jsonResponseBody({'message': 'Invalid credentials'}, 401);
      });

      final client = ApiClient(
        dioClient: DioClient(
          httpClientAdapter: adapter,
          onUnauthorized: () => unauthorizedRedirects++,
        ),
      );

      await expectLater(
        client.post('/auth/login', data: {'email': 'a@b.com', 'password': 'bad'}),
        throwsA(isA<UnauthorizedException>()),
      );

      expect(refreshCalls, 0);
      expect(unauthorizedRedirects, 0);
    });
  });

  group('SplashScreen Startup Session Validation & ProfileScreen Logout', () {
    testWidgets('routes to LoginScreen and clears storage when stored JWT is expired',
        (WidgetTester tester) async {
      final expiredToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().subtract(const Duration(hours: 1)),
      );
      await TokenStorage.saveSession(expiredToken, 'comp-1');

      bool refreshAttempted = false;
      final authRepo = _FakeAuthRepository(onRefresh: () async {
        refreshAttempted = true;
        return {};
      });

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: SplashScreen(
            authRepository: authRepo,
            onboardingRepository: _FakeOnboardingRepository(completed: true),
            splashDelay: const Duration(milliseconds: 50),
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 100));
      await tester.pumpAndSettle();

      expect(refreshAttempted, isFalse);
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(await TokenStorage.getToken(), isNull);
    });

    testWidgets('routes to LoginScreen when backend rejects refresh on startup',
        (WidgetTester tester) async {
      final validToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 2)),
      );
      await TokenStorage.saveSession(validToken, 'comp-1');

      final authRepo = _FakeAuthRepository(
        onRefresh: () async => throw UnauthorizedException('Revoked'),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: SplashScreen(
            authRepository: authRepo,
            onboardingRepository: _FakeOnboardingRepository(completed: true),
            splashDelay: const Duration(milliseconds: 50),
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 100));
      await tester.pumpAndSettle();

      expect(find.byType(LoginScreen), findsOneWidget);
      expect(await TokenStorage.getToken(), isNull);
    });

    testWidgets('routes to MainLayout when JWT is valid and refresh succeeds',
        (WidgetTester tester) async {
      final validToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 2)),
      );
      await TokenStorage.saveSession(validToken, 'comp-1');

      final authRepo = _FakeAuthRepository(
        onRefresh: () async => {
          'token': validToken,
          'user': {'id': 'user-1', 'companyId': 'comp-1'},
        },
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: SplashScreen(
            authRepository: authRepo,
            onboardingRepository: _FakeOnboardingRepository(completed: true),
            splashDelay: const Duration(milliseconds: 50),
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.byType(MainLayout), findsOneWidget);
    });

    testWidgets('ProfileScreen Log Out clears stored session and routes to LoginScreen',
        (WidgetTester tester) async {
      final validToken = _buildTestJwt(
        expiresAtUtc: DateTime.now().toUtc().add(const Duration(hours: 2)),
      );
      await TokenStorage.saveSession(validToken, 'comp-1');
      final authRepo = _FakeAuthRepository();

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: ProfileScreen(authRepository: authRepo),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Log Out'));
      await tester.pumpAndSettle();

      expect(authRepo.logoutCalls, 1);
      expect(await TokenStorage.getToken(), isNull);
      expect(find.byType(LoginScreen), findsOneWidget);
    });
  });
}
