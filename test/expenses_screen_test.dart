import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/features/company/data/repositories/company_repository.dart';
import 'package:runway_iq/features/employee/data/repositories/employee_repository.dart';
import 'package:runway_iq/features/expense/data/repositories/expense_repository.dart';
import 'package:runway_iq/screens/add_expense_screen.dart';
import 'package:runway_iq/screens/expenses_screen.dart';
import 'package:runway_iq/theme/app_theme.dart';

class _MockExpensesApiClient extends ApiClient {
  Map<String, dynamic>? lastPostPayload;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters}) async {
    if (path == '/company') {
      return [
        {
          'id': 'comp-exp-test',
          'name': 'Test Startup',
          'stage': 'SEED',
          'currency': 'USD',
        }
      ];
    }

    if (path == '/expenses/company/comp-exp-test') {
      return [
        {
          'id': 'exp-1',
          'companyId': 'comp-exp-test',
          'title': 'AWS Cloud Hosting',
          'category': 'CLOUD',
          'amount': 50.0,
          'currency': 'USD',
          'recurrence': 'MONTHLY',
          'expenseDate': '2026-11-27T00:00:00.000Z',
          'vendor': 'Amazon Web Services',
          'isPaid': true,
        }
      ];
    }

    if (path == '/employees/company/comp-exp-test') {
      return [
        {
          'id': 'emp-1',
          'companyId': 'comp-exp-test',
          'departmentId': 'dept-eng',
          'firstName': 'Jane',
          'lastName': 'Doe',
          'email': 'jane@startup.io',
          'role': 'Senior Software Engineer',
          'annualSalary': 120.0, // $10/mo
          'currency': 'USD',
          'status': 'ACTIVE',
          'joinedAt': '2026-01-01T00:00:00.000Z',
          'department': {
            'id': 'dept-eng',
            'name': 'Engineering',
          },
        }
      ];
    }

    return [];
  }

  @override
  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? queryParameters}) async {
    if (path == '/expenses') {
      lastPostPayload = data as Map<String, dynamic>?;
      return {
        'statusCode': 201,
        'data': {
          'id': 'exp-created-1',
          ...?lastPostPayload,
        },
      };
    }
    return {};
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('AddExpenseScreen UI & Submission Tests', () {
    testWidgets('renders all expected form fields and validates required inputs',
        (WidgetTester tester) async {
      final mockClient = _MockExpensesApiClient();
      final expenseRepo = ExpenseRepository(apiClient: mockClient);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: AddExpenseScreen(
            companyId: 'comp-exp-test',
            companyCurrency: 'USD',
            expenseRepository: expenseRepo,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Add Expense'), findsWidgets);
      expect(find.widgetWithText(TextFormField, 'Expense Title'), findsOneWidget);
      expect(find.widgetWithText(TextFormField, 'Amount'), findsOneWidget);
      expect(find.text('Category'), findsOneWidget);
      expect(find.text('Recurrence'), findsOneWidget);
      expect(find.text('Expense Date'), findsOneWidget);

      // Tap Add Expense without entering required fields -> triggers validation
      final submitButton = find.widgetWithText(ElevatedButton, 'Add Expense');
      await tester.ensureVisible(submitButton);
      await tester.tap(submitButton);
      await tester.pumpAndSettle();

      expect(find.text('Title is required'), findsOneWidget);
      expect(find.text('Amount is required'), findsOneWidget);
    });

    testWidgets('submits expense payload with valid data and calls repository',
        (WidgetTester tester) async {
      final mockClient = _MockExpensesApiClient();
      final expenseRepo = ExpenseRepository(apiClient: mockClient);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: AddExpenseScreen(
            companyId: 'comp-exp-test',
            companyCurrency: 'USD',
            expenseRepository: expenseRepo,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
          find.widgetWithText(TextFormField, 'Expense Title'), 'Office Rent');
      await tester.enterText(
          find.widgetWithText(TextFormField, 'Amount'), '20');

      final submitButton = find.widgetWithText(ElevatedButton, 'Add Expense');
      await tester.ensureVisible(submitButton);
      await tester.tap(submitButton);
      await tester.pumpAndSettle();

      expect(mockClient.lastPostPayload, isNotNull);
      expect(mockClient.lastPostPayload!['title'], 'Office Rent');
      expect(mockClient.lastPostPayload!['amount'], 20.0);
      expect(mockClient.lastPostPayload!['companyId'], 'comp-exp-test');
      expect(find.text('Expense added successfully!'), findsOneWidget);
    });
  });

  group('ExpensesScreen Employee Payroll Integration Tests', () {
    testWidgets('surfaces active employee payroll alongside operating expenses',
        (WidgetTester tester) async {
      final mockClient = _MockExpensesApiClient();
      final companyRepo = CompanyRepository(apiClient: mockClient);
      final expenseRepo = ExpenseRepository(apiClient: mockClient);
      final employeeRepo = EmployeeRepository(apiClient: mockClient);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: ExpensesScreen(
              companyRepository: companyRepo,
              expenseRepository: expenseRepo,
              employeeRepository: employeeRepo,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Total Monthly Outflow: Operating ($50) + Payroll ($10) = $60
      expect(find.text('Total Monthly Outflow'), findsOneWidget);
      expect(find.text('\$60'), findsOneWidget);

      // Sub-cards for Operating Expenses and Team Payroll
      expect(find.text('Operating Expenses'), findsWidgets);
      expect(find.text('\$50/mo'), findsWidgets);
      expect(find.text('Team Payroll'), findsOneWidget);
      expect(find.text('\$10/mo'), findsWidgets);
      expect(find.text('1 active employee'), findsOneWidget);

      // Itemized Monthly Payroll (Team Compensation) section
      expect(find.text('Monthly Payroll (Team Compensation)'), findsOneWidget);
      expect(find.text('Jane Doe'), findsOneWidget);
      expect(find.text('Senior Software Engineer • Engineering'), findsOneWidget);
      expect(find.text('\$120/yr'), findsOneWidget);

      // Operating Expenses section
      expect(find.text('AWS Cloud Hosting'), findsOneWidget);
      expect(find.text('Amazon Web Services • Monthly'), findsOneWidget);
    });
  });
}
