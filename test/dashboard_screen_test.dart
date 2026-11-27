import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_config.dart';
import 'package:runway_iq/core/network/dio_client.dart';
import 'package:runway_iq/features/company/data/repositories/company_repository.dart';
import 'package:runway_iq/features/department/data/repositories/department_repository.dart';
import 'package:runway_iq/features/employee/data/repositories/employee_repository.dart';
import 'package:runway_iq/features/expense/data/repositories/expense_repository.dart';
import 'package:runway_iq/features/funding/data/repositories/funding_round_repository.dart';
import 'package:runway_iq/features/treasury/data/repositories/treasury_repository.dart';
import 'package:runway_iq/features/dashboard/data/repositories/dashboard_repository.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/screens/dashboard_screen.dart';
import 'package:runway_iq/screens/funding_screen.dart';
import 'package:runway_iq/screens/employees_screen.dart';
import 'package:runway_iq/screens/expenses_screen.dart';
import 'package:runway_iq/screens/treasury_screen.dart';
import 'package:runway_iq/screens/safe_investment_advisor_screen.dart';
import 'package:runway_iq/screens/main_layout.dart';
import 'package:runway_iq/widgets/dashboard_skeleton.dart';
import 'package:runway_iq/theme/app_theme.dart';

class MockTestApiClient extends ApiClient {
  final Map<String, dynamic> responses = {};
  final Map<String, ApiException> errors = {};

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters}) async {
    if (errors.containsKey(path)) {
      throw errors[path]!;
    }
    if (responses.containsKey(path)) {
      return responses[path];
    }
    return {'data': []};
  }
}

void main() {
  late MockTestApiClient mockApiClient;
  late CompanyRepository companyRepo;
  late FundingRoundRepository fundingRepo;
  late ExpenseRepository expenseRepo;
  late EmployeeRepository employeeRepo;
  late TreasuryRepository treasuryRepo;
  late DashboardRepository dashboardRepo;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    mockApiClient = MockTestApiClient();
    companyRepo = CompanyRepository(apiClient: mockApiClient);
    fundingRepo = FundingRoundRepository(apiClient: mockApiClient);
    expenseRepo = ExpenseRepository(apiClient: mockApiClient);
    employeeRepo = EmployeeRepository(apiClient: mockApiClient);
    treasuryRepo = TreasuryRepository(apiClient: mockApiClient);
    dashboardRepo = DashboardRepository(apiClient: mockApiClient);
  });

  testWidgets(
      'Dashboard renders live company metrics and zero-burn state (3.0M cash, 0 burn, null runway)',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-1',
        'name': 'Acme AI',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];

    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 3000000.0,
        'totalRaised': 3000000.0,
        'monthlyPayroll': 0.0,
        'monthlyExpenses': 0.0,
        'monthlyBurn': 0.0,
        'runwayMonths': null,
        'totalEmployees': 0,
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            fundingRoundRepository: fundingRepo,
            expenseRepository: expenseRepo,
            employeeRepository: employeeRepo,
            treasuryRepository: treasuryRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Verify company name in insight card
    expect(find.text('Acme AI Insight'), findsOneWidget);

    // Verify metrics: Available Cash and Total Raised: $3.0M
    expect(find.text('\$3.0M'), findsNWidgets(2));
    expect(find.text('Available Cash'), findsOneWidget);
    expect(find.text('Runway'), findsOneWidget);
    expect(find.text('Monthly Burn'), findsOneWidget);
    expect(find.text('Total Raised'), findsOneWidget);

    // Runway displays infinity symbol '∞' with 'No active burn' when availableCash > 0 and monthlyBurn == 0
    expect(find.text('∞'), findsOneWidget);
    expect(find.text('No active burn'), findsOneWidget);

    // Monthly burn should be $0
    expect(find.text('\$0'), findsOneWidget);
    expect(find.text('No expenses'), findsOneWidget);
  });

  testWidgets(
      'Dashboard renders active burn metrics with finite runwayMonths and payroll/expenses',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-2',
        'name': 'Beta Tech',
        'stage': 'SERIES_A',
        'currency': 'USD',
      }
    ];

    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 1980000.0,
        'totalRaised': 2000000.0,
        'monthlyPayroll': 10000.0,
        'monthlyExpenses': 20000.0,
        'monthlyBurn': 30000.0,
        'runwayMonths': 66,
        'totalEmployees': 1,
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            fundingRoundRepository: fundingRepo,
            expenseRepository: expenseRepo,
            employeeRepository: employeeRepo,
            treasuryRepository: treasuryRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Cash and Total Raised
    expect(find.text('\$2.0M'), findsNWidgets(2));

    // Monthly Burn = 30k
    expect(find.text('\$30.0k'), findsOneWidget);

    // Runway = 66 months
    expect(find.text('66 mo'), findsOneWidget);
    expect(find.text('Based on burn'), findsOneWidget);
  });

  testWidgets(
      'Dashboard reactively updates metrics when notifyDataChanged is triggered',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-sync',
        'name': 'Gamma AI',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];

    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 1200000.0,
        'totalRaised': 1200000.0,
        'monthlyPayroll': 10000.0,
        'monthlyExpenses': 0.0,
        'monthlyBurn': 10000.0,
        'runwayMonths': 120,
        'totalEmployees': 1,
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            fundingRoundRepository: fundingRepo,
            expenseRepository: expenseRepo,
            employeeRepository: employeeRepo,
            treasuryRepository: treasuryRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // 1 employee: burn = $10.0k, runway = 120 mo
    expect(find.text('\$10.0k'), findsOneWidget);
    expect(find.text('120 mo'), findsOneWidget);
    expect(find.textContaining('with a team of 1'), findsOneWidget);

    // Simulate new employee added -> update backend dashboard metrics
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 1200000.0,
        'totalRaised': 1200000.0,
        'monthlyPayroll': 30000.0,
        'monthlyExpenses': 0.0,
        'monthlyBurn': 30000.0,
        'runwayMonths': 40,
        'totalEmployees': 2,
      }
    };

    // Trigger reactive notification
    DashboardScreen.notifyDataChanged();
    await tester.pumpAndSettle();

    // Updated metrics reflected immediately
    expect(find.text('\$30.0k'), findsOneWidget);
    expect(find.text('40 mo'), findsOneWidget);
    expect(find.textContaining('with a team of 2'), findsOneWidget);
  });

  testWidgets(
      'MainLayout navigates across all tabs with unique Hero tags and no collisions',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-main',
        'name': 'Main Corp',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 100000.0,
        'totalRaised': 100000.0,
        'monthlyPayroll': 0.0,
        'monthlyExpenses': 0.0,
        'monthlyBurn': 0.0,
        'runwayMonths': null,
      }
    };
    mockApiClient.responses['/funding/company/co-main'] = [];
    mockApiClient.responses['/employees/company/co-main'] = [];
    mockApiClient.responses['/expenses/company/co-main'] = [];
    mockApiClient.responses['/treasury/company/co-main'] = [];

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: MainLayout(
          screens: [
            DashboardScreen(
              companyRepository: companyRepo,
              dashboardRepository: dashboardRepo,
            ),
            FundingScreen(
              companyRepository: companyRepo,
              fundingRoundRepository: fundingRepo,
            ),
            EmployeesScreen(
              companyRepository: companyRepo,
              employeeRepository: employeeRepo,
              departmentRepository:
                  DepartmentRepository(apiClient: mockApiClient),
            ),
            const ExpensesScreen(),
            TreasuryScreen(
              companyRepository: companyRepo,
              treasuryRepository: treasuryRepo,
            ),
            SafeInvestmentAdvisorScreen(
              treasuryRepository: treasuryRepo,
              isEmbeddedTab: true,
            ),
          ],
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('Dashboard'), findsWidgets);

    // Navigate to Funding tab
    await tester.tap(find.byIcon(Icons.account_balance_wallet_outlined));
    await tester.pumpAndSettle();
    expect(find.text('Funding'), findsWidgets);

    // Navigate to Employees tab
    await tester.tap(find.byIcon(Icons.people_outline));
    await tester.pumpAndSettle();
    expect(find.text('Employees'), findsWidgets);

    // Navigate to Expenses tab
    await tester.tap(find.byIcon(Icons.receipt_long_outlined));
    await tester.pumpAndSettle();
    expect(find.text('Expenses'), findsWidgets);

    // Navigate to Treasury tab
    await tester.tap(find.byIcon(Icons.show_chart));
    await tester.pumpAndSettle();
    expect(find.text('Treasury'), findsWidgets);

    // Navigate back to Dashboard
    await tester.tap(find.byIcon(Icons.home_outlined));
    await tester.pumpAndSettle();
    expect(find.text('Dashboard'), findsWidgets);

    // Check no exceptions thrown
    expect(tester.takeException(), isNull);
  });

  testWidgets('Dashboard renders skeleton loaders while fetching initial data',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-load',
        'name': 'Loading Corp',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 1000.0,
        'totalRaised': 1000.0,
        'monthlyBurn': 0.0,
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    // Initial frame shows animated skeleton placeholders instead of raw spinner
    expect(find.byType(DashboardSkeleton), findsOneWidget);
    expect(find.byKey(const ValueKey('dashboard_skeleton')), findsOneWidget);

    await tester.pumpAndSettle();
    expect(find.byType(DashboardSkeleton), findsNothing);
    expect(find.text('Loading Corp Insight'), findsOneWidget);
  });

  testWidgets(
      'Dashboard renders zero-data onboarding guidance for \$0 funding, \$0 expenses, and \$0 payroll',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-zero-all',
        'name': 'Fresh Startup',
        'stage': 'PRE_SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 0.0,
        'totalRaised': 0.0,
        'monthlyPayroll': 0.0,
        'monthlyExpenses': 0.0,
        'monthlyBurn': 0.0,
        'runwayMonths': null,
        'totalEmployees': 0,
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(
      find.text(
          'Your workspace is ready. Add funding rounds, expenses, or team members to see live burn and runway analytics.'),
      findsOneWidget,
    );
    expect(find.text('\$0'), findsNWidgets(3)); // Cash, Burn, Raised
    expect(find.text('—'), findsOneWidget);
    expect(find.text('No runway data'), findsOneWidget);
    expect(find.text('No historical burn data recorded'), findsOneWidget);
    expect(find.text('No active employee payroll recorded'), findsOneWidget);
    expect(find.text('No expense categories recorded'), findsOneWidget);
  });

  testWidgets('Dashboard handles error state and retry button successfully',
      (WidgetTester tester) async {
    mockApiClient.errors['/company'] =
        ServerException('Database connection failure');

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Database connection failure'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);

    // Resolve error and retry
    mockApiClient.errors.remove('/company');
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-retry',
        'name': 'Recovered Corp',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 50000.0,
        'totalRaised': 50000.0,
        'monthlyBurn': 0.0,
      }
    };

    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('Recovered Corp Insight'), findsOneWidget);
  });

  testWidgets('Dashboard renders empty state when no company exists',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [];

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('No company data found'), findsOneWidget);
    expect(find.text('Please complete onboarding to view your dashboard.'),
        findsOneWidget);
  });

  testWidgets(
      'Dashboard displays real BurnRateChart with LineChart when historical burn trend data exists',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-trend',
        'name': 'Trend Tech',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 100000.0,
        'totalRaised': 100000.0,
        'monthlyBurn': 23000.0,
        'runwayMonths': 4,
      }
    };
    mockApiClient.responses['/dashboard/company/co-trend/burn-trend'] = {
      'statusCode': 200,
      'data': {
        'companyId': 'co-trend',
        'currency': 'USD',
        'data': [
          {
            'month': '2026-06',
            'expenseBurn': 5000.0,
            'payrollBurn': 15000.0,
            'totalBurn': 20000.0,
          },
          {
            'month': '2026-07',
            'expenseBurn': 8000.0,
            'payrollBurn': 15000.0,
            'totalBurn': 23000.0,
          },
        ]
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Verify Burn Rate Trend header
    expect(find.text('Burn Rate Trend'), findsOneWidget);

    // Verify Legend items
    expect(find.text('Total Burn'), findsOneWidget);
    expect(find.text('Payroll'), findsOneWidget);
    expect(find.text('Expenses'), findsOneWidget);

    // Verify LineChart is rendered
    expect(find.byType(LineChart), findsOneWidget);
  });

  testWidgets(
      'Dashboard renders Department Payroll BarChart and Expense Category PieChart when data exists',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-bd',
        'name': 'Breakdown Corp',
        'stage': 'SERIES_A',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 500000.0,
        'totalRaised': 600000.0,
        'monthlyPayroll': 30000.0,
        'monthlyExpenses': 10000.0,
        'monthlyBurn': 40000.0,
        'runwayMonths': 13,
        'totalEmployees': 3,
        'departmentPayrollBreakdown': [
          {
            'department': 'Engineering',
            'employeeCount': 2,
            'monthlyPayroll': 22500.0,
            'sharePercent': 75.0,
          },
          {
            'department': 'Unassigned',
            'employeeCount': 1,
            'monthlyPayroll': 7500.0,
            'sharePercent': 25.0,
          },
        ],
        'expenseCategoryBreakdown': [
          {
            'category': 'CLOUD',
            'expenseCount': 1,
            'monthlyTotal': 6000.0,
            'sharePercent': 60.0,
          },
          {
            'category': 'OFFICE',
            'expenseCount': 1,
            'monthlyTotal': 4000.0,
            'sharePercent': 40.0,
          },
        ],
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Department Payroll Breakdown'), findsOneWidget);
    expect(find.text('Expense Category Breakdown'), findsOneWidget);
    expect(find.byType(BarChart), findsOneWidget);
    expect(find.byType(PieChart), findsOneWidget);
    expect(find.text('Engineering (2)'), findsOneWidget);
    expect(find.text('Unassigned (1)'), findsOneWidget);
    expect(find.text('Cloud'), findsOneWidget);
    expect(find.text('Office'), findsOneWidget);
  });

  testWidgets(
      'Dashboard displays clear empty states for payroll and expense breakdowns when empty',
      (WidgetTester tester) async {
    mockApiClient.responses['/company'] = [
      {
        'id': 'co-empty-bd',
        'name': 'Empty Breakdown Co',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 100000.0,
        'totalRaised': 100000.0,
        'monthlyBurn': 0.0,
        'runwayMonths': null,
      }
    };

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('No active employee payroll recorded'), findsOneWidget);
    expect(find.text('No expense categories recorded'), findsOneWidget);
    expect(find.byType(BarChart), findsNothing);
    expect(find.byType(PieChart), findsNothing);
  });

  testWidgets('DioClient uses 30s timeouts and Dashboard Retry recovers cleanly from TimeoutException',
      (WidgetTester tester) async {
    expect(ApiConfig.connectionTimeout, const Duration(seconds: 30));
    expect(ApiConfig.receiveTimeout, const Duration(seconds: 30));
    final dio = DioClient().dio;
    expect(dio.options.connectTimeout, const Duration(seconds: 30));
    expect(dio.options.receiveTimeout, const Duration(seconds: 30));

    mockApiClient.responses['/company'] = [
      {
        'id': 'co-timeout',
        'name': 'Timeout Corp',
        'stage': 'SEED',
        'currency': 'USD',
      }
    ];
    mockApiClient.errors['/dashboard'] = TimeoutException();

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DashboardScreen(
            companyRepository: companyRepo,
            dashboardRepository: dashboardRepo,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Failed to load dashboard'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);

    // Clear timeout error and tap Retry
    mockApiClient.errors.remove('/dashboard');
    mockApiClient.responses['/dashboard'] = {
      'statusCode': 200,
      'data': {
        'availableCash': 25000.0,
        'totalRaised': 0.0,
        'monthlyBurn': 5000.0,
        'runwayMonths': 5,
      }
    };

    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('Failed to load dashboard'), findsNothing);
    expect(find.text('Timeout Corp Insight'), findsOneWidget);
    expect(find.text('\$25.0k'), findsOneWidget);
  });
}
