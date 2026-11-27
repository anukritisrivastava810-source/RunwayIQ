import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:runway_iq/core/auth/token_storage.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/features/auth/data/repositories/auth_repository.dart';
import 'package:runway_iq/features/ai_advisor/data/repositories/ai_advisor_repository.dart';
import 'package:runway_iq/features/company/data/repositories/company_repository.dart';
import 'package:runway_iq/features/dashboard/data/repositories/dashboard_repository.dart';
import 'package:runway_iq/features/onboarding/data/repositories/onboarding_repository.dart';
import 'package:runway_iq/features/onboarding/presentation/onboarding_wrapper.dart';
import 'package:runway_iq/screens/ai_advisor_screen.dart';
import 'package:runway_iq/screens/dashboard_screen.dart';
import 'package:runway_iq/screens/login_screen.dart';
import 'package:runway_iq/screens/main_layout.dart';
import 'package:runway_iq/theme/app_theme.dart';

class _MockOnboardingApiClient extends ApiClient {
  dynamic postOnboardingResponse;
  dynamic postLoginResponse;
  ApiException? onboardingError;
  String? lastPostPath;
  Map<String, dynamic>? lastPostBody;

  List<Map<String, dynamic>> companiesResponse = [];
  Map<String, dynamic> dashboardResponse = {'data': {}};
  Map<String, dynamic> burnTrendResponse = {'data': {'companyId': 'comp-1', 'currency': 'USD', 'data': []}};
  Map<String, dynamic> aiInsightsResponse = {
    'data': {
      'reply': 'Baseline runway insight.',
      'insights': [
        {'title': 'Runway & Burn', 'body': '2 months remaining at USD 600/mo burn.'}
      ],
      'source': 'deterministic',
    }
  };
  ApiException? aiInsightsError;
  String? lastAiInsightsToken;

  @override
  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? queryParameters}) async {
    lastPostPath = path;
    if (data is Map<String, dynamic>) {
      lastPostBody = data;
    }
    if (path == '/company/onboarding') {
      if (onboardingError != null) throw onboardingError!;
      return postOnboardingResponse ?? {};
    }
    if (path == '/auth/login') {
      return postLoginResponse ?? {};
    }
    return {};
  }

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters}) async {
    if (path == '/company') {
      return companiesResponse;
    }
    if (path == '/dashboard') {
      return dashboardResponse;
    }
    if (path.contains('/burn-trend')) {
      return burnTrendResponse;
    }
    if (path == '/ai/insights') {
      lastAiInsightsToken = await TokenStorage.getToken();
      if (aiInsightsError != null) throw aiInsightsError!;
      return aiInsightsResponse;
    }
    return {'data': []};
  }
}

String _makeJwt({
  required String email,
  required String companyId,
}) {
  final header = base64Url.encode(utf8.encode(jsonEncode({'alg': 'HS256', 'typ': 'JWT'}))).replaceAll('=', '');
  final exp = DateTime.now().toUtc().add(const Duration(hours: 24)).millisecondsSinceEpoch ~/ 1000;
  final payload = base64Url
      .encode(utf8.encode(jsonEncode({
        'id': 'user-1',
        'email': email,
        'role': 'FOUNDER',
        'companyId': companyId,
        'exp': exp,
      })))
      .replaceAll('=', '');
  return '$header.$payload.sig';
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('2-Step Onboarding Flow & Calculated Baseline Sync', () {
    testWidgets(
        'validates Company Email & Password, toggles visibility, completes 2-step setup, persists session, and renders Dashboard metrics + avatar initial',
        (WidgetTester tester) async {
      final mockClient = _MockOnboardingApiClient();
      const companyId = 'comp-new-1';
      final token = _makeJwt(email: 'founder@acme.io', companyId: companyId);

      mockClient.postOnboardingResponse = {
        'statusCode': 201,
        'data': {
          'token': token,
          'company': {
            'id': companyId,
            'name': 'Acme Corp',
            'industry': 'SaaS',
            'stage': 'SEED',
            'country': 'United States',
            'currency': 'USD',
          },
          'user': {
            'id': 'user-1',
            'email': 'founder@acme.io',
            'firstName': 'Acme',
            'lastName': 'Corp',
            'role': 'FOUNDER',
            'companyId': companyId,
          },
          'baseline': {
            'currentCash': 1000.0,
            'monthlyRevenue': 200.0,
            'monthlyExpenses': 500.0,
            'monthlyPayroll': 300.0,
            'calculatedAvailableCash': 1000.0,
            'calculatedMonthlyBurn': 600.0,
            'calculatedRunwayMonths': 1.67,
          },
        },
      };

      mockClient.companiesResponse = [
        {
          'id': companyId,
          'name': 'Acme Corp',
          'industry': 'SaaS',
          'stage': 'SEED',
          'country': 'United States',
          'currency': 'USD',
        },
      ];

      mockClient.dashboardResponse = {
        'statusCode': 200,
        'data': {
          'availableCash': 1000.0,
          'totalRaised': 0.0,
          'monthlyPayroll': 300.0,
          'monthlyExpenses': 500.0,
          'monthlyBurn': 600.0,
          'runwayMonths': 1.67,
          'totalEmployees': 0,
          'departmentPayrollBreakdown': [],
          'expenseCategoryBreakdown': [],
        },
      };

      final onboardingRepo = OnboardingRepository(apiClient: mockClient);
      final companyRepo = CompanyRepository(apiClient: mockClient);
      final dashboardRepo = DashboardRepository(apiClient: mockClient);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: OnboardingWrapper(
            onboardingRepository: onboardingRepo,
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Step 1 of 2 visible; Team Setup and Funding are not in onboarding
      expect(find.text('Step 1 of 2'), findsOneWidget);
      expect(find.text('Company Information'), findsOneWidget);
      expect(find.text('Team Setup'), findsNothing);

      // Submit empty to trigger validation
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();
      expect(find.text('Company name is required'), findsOneWidget);
      expect(find.text('Company email is required'), findsOneWidget);
      expect(find.text('Password is required'), findsOneWidget);

      // Test email format & password length validation + visibility toggle
      await tester.enterText(find.byKey(const Key('onboarding_company_name')), 'Acme Corp');
      await tester.enterText(find.byKey(const Key('onboarding_company_email')), 'bad-email');
      await tester.enterText(find.byKey(const Key('onboarding_password')), '123');
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();
      expect(find.text('Please enter a valid email address'), findsOneWidget);
      expect(find.text('Password must be at least 6 characters'), findsOneWidget);

      // Toggle password visibility
      await tester.tap(find.byKey(const Key('onboarding_password_visibility_toggle')));
      await tester.pump();
      expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);

      // Enter valid Step 1 details
      await tester.enterText(find.byKey(const Key('onboarding_company_email')), 'founder@acme.io');
      await tester.enterText(find.byKey(const Key('onboarding_password')), 'password123');
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();

      // Step 2 of 2 — Financial Setup
      expect(find.text('Step 2 of 2'), findsOneWidget);
      expect(find.text('Financial Setup'), findsOneWidget);

      await tester.enterText(
        find.widgetWithText(TextFormField, 'Current Cash in Bank'),
        '1000',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Monthly Revenue (MRR)'),
        '200',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Total Monthly Expenses'),
        '500',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Current Monthly Payroll'),
        '300',
      );

      await tester.ensureVisible(find.text('Complete Setup'));
      await tester.tap(find.text('Complete Setup'));
      await tester.pumpAndSettle();

      // Verify backend call payload
      expect(mockClient.lastPostPath, '/company/onboarding');
      expect(mockClient.lastPostBody?['company']['name'], 'Acme Corp');
      expect(mockClient.lastPostBody?['account']['email'], 'founder@acme.io');
      expect(mockClient.lastPostBody?['account']['password'], 'password123');
      expect(mockClient.lastPostBody?['financialSetup']['currentCash'], 1000.0);

      // Verify session & profile persisted in TokenStorage
      expect(await TokenStorage.getToken(), token);
      expect(await TokenStorage.getCompanyId(), companyId);
      final profile = await TokenStorage.getUserProfile();
      expect(profile.email, 'founder@acme.io');
      expect(profile.name, 'Acme Corp');
      expect(await onboardingRepo.isOnboardingCompleted(), isTrue);

      // Verify landed on MainLayout / DashboardScreen showing calculated baseline metrics & initials
      expect(find.byType(MainLayout), findsOneWidget);
      expect(find.byType(DashboardScreen), findsOneWidget);
      expect(find.text('\$1.0k'), findsOneWidget); // Available Cash: 1000
      expect(find.text('\$600'), findsOneWidget); // Monthly Burn: 600
      expect(find.text('2 mo'), findsOneWidget); // 1.67 rounded to 2 mo
      expect(find.text('AC'), findsOneWidget); // Header avatar initials for Acme Corp
    });

    testWidgets('displays clear error message if workspace registration fails',
        (WidgetTester tester) async {
      final mockClient = _MockOnboardingApiClient()
        ..onboardingError = ServerException('An account with this email already exists');

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: OnboardingWrapper(
            onboardingRepository: OnboardingRepository(apiClient: mockClient),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('onboarding_company_name')), 'Acme Corp');
      await tester.enterText(find.byKey(const Key('onboarding_company_email')), 'dup@acme.io');
      await tester.enterText(find.byKey(const Key('onboarding_password')), 'password123');
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();

      await tester.enterText(find.widgetWithText(TextFormField, 'Current Cash in Bank'), '1000');
      await tester.enterText(find.widgetWithText(TextFormField, 'Monthly Revenue (MRR)'), '0');
      await tester.enterText(find.widgetWithText(TextFormField, 'Total Monthly Expenses'), '500');
      await tester.enterText(find.widgetWithText(TextFormField, 'Current Monthly Payroll'), '0');

      await tester.ensureVisible(find.text('Complete Setup'));
      await tester.tap(find.text('Complete Setup'));
      await tester.pumpAndSettle();

      expect(find.text('An account with this email already exists'), findsWidgets);
      expect(find.byType(OnboardingWrapper), findsOneWidget);
    });

    testWidgets(
        'LoginScreen routes existing workspace user to MainLayout even if local onboarding flag was cleared',
        (WidgetTester tester) async {
      final mockClient = _MockOnboardingApiClient();
      const companyId = 'comp-login-1';
      final token = _makeJwt(email: 'founder@acme.io', companyId: companyId);

      mockClient.postLoginResponse = {
        'statusCode': 200,
        'data': {
          'token': token,
          'user': {
            'id': 'user-1',
            'email': 'founder@acme.io',
            'firstName': 'Acme',
            'lastName': 'Corp',
            'role': 'FOUNDER',
            'companyId': companyId,
          },
        },
      };

      final authRepo = AuthRepository(apiClient: mockClient);
      final onboardingRepo = OnboardingRepository(apiClient: mockClient);
      expect(await onboardingRepo.isOnboardingCompleted(), isFalse);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: LoginScreen(
            authRepository: authRepo,
            onboardingRepository: onboardingRepo,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
        find.widgetWithText(TextFormField, 'Email address'),
        'founder@acme.io',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Password'),
        'password123',
      );

      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();

      expect(find.byType(MainLayout), findsOneWidget);
      expect(find.byType(OnboardingWrapper), findsNothing);
      expect(await onboardingRepo.isOnboardingCompleted(), isTrue);
      expect(await TokenStorage.getCompanyId(), companyId);
    });

    testWidgets(
        'tapping Dashboard AI Insight card opens AiAdvisorScreen without redirecting to LoginScreen and keeps session intact',
        (WidgetTester tester) async {
      final mockClient = _MockOnboardingApiClient();
      const companyId = 'comp-insight-1';
      final token = _makeJwt(email: 'founder@acme.io', companyId: companyId);

      await TokenStorage.saveSession(
        token,
        companyId,
        name: 'Acme Corp',
        email: 'founder@acme.io',
      );

      mockClient.companiesResponse = [
        {
          'id': companyId,
          'name': 'Acme Corp',
          'industry': 'SaaS',
          'stage': 'SEED',
          'country': 'United States',
          'currency': 'USD',
        },
      ];
      mockClient.dashboardResponse = {
        'statusCode': 200,
        'data': {
          'availableCash': 1000.0,
          'totalRaised': 0.0,
          'monthlyPayroll': 300.0,
          'monthlyExpenses': 500.0,
          'monthlyBurn': 600.0,
          'runwayMonths': 1.67,
          'totalEmployees': 0,
          'departmentPayrollBreakdown': [],
          'expenseCategoryBreakdown': [],
        },
      };

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: DashboardScreen(
              companyRepository: CompanyRepository(apiClient: mockClient),
              dashboardRepository: DashboardRepository(apiClient: mockClient),
              aiAdvisorRepository: AiAdvisorRepository(apiClient: mockClient),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Tap AI Insight banner on Dashboard
      expect(find.text('Acme Corp Insight'), findsOneWidget);
      await tester.tap(find.text('Acme Corp Insight'));
      await tester.pumpAndSettle();

      // Verify clean navigation to AiAdvisorScreen without LoginScreen redirect
      expect(find.byType(AiAdvisorScreen), findsOneWidget);
      expect(find.byType(LoginScreen), findsNothing);
      expect(mockClient.lastAiInsightsToken, token);
      expect(await TokenStorage.getToken(), token);
      expect(find.text('Baseline runway insight.'), findsOneWidget);
    });

    testWidgets(
        'AiAdvisorScreen renders inline retry banner on non-auth API errors instead of redirecting to LoginScreen',
        (WidgetTester tester) async {
      final mockClient = _MockOnboardingApiClient()
        ..aiInsightsError = ServerException(
          'Company context not found in session. Please complete workspace setup.',
        );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: AiAdvisorScreen(
            repository: AiAdvisorRepository(apiClient: mockClient),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(AiAdvisorScreen), findsOneWidget);
      expect(find.byType(LoginScreen), findsNothing);
      expect(
        find.text('Company context not found in session. Please complete workspace setup.'),
        findsOneWidget,
      );
      expect(find.text('Retry'), findsOneWidget);

      // Verify retry recovers cleanly
      mockClient.aiInsightsError = null;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();

      expect(find.text('Baseline runway insight.'), findsOneWidget);
    });
  });
}
