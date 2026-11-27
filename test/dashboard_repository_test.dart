import 'package:flutter_test/flutter_test.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/features/dashboard/data/repositories/dashboard_repository.dart';
import 'package:runway_iq/features/dashboard/domain/models/dashboard_data.dart';

class MockDashboardApiClient extends ApiClient {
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
    return {'data': {}};
  }
}

void main() {
  late MockDashboardApiClient mockClient;
  late DashboardRepository repository;

  setUp(() {
    mockClient = MockDashboardApiClient();
    repository = DashboardRepository(apiClient: mockClient);
  });

  group('DashboardRepository - getDashboardData', () {
    test('successfully parses active burn metrics with finite runwayMonths',
        () async {
      mockClient.responses['/dashboard'] = {
        'statusCode': 200,
        'message': 'Dashboard retrieved successfully',
        'data': {
          'availableCash': 150000.0,
          'totalRaised': 200000.0,
          'monthlyPayroll': 10000.0,
          'monthlyExpenses': 5000.0,
          'monthlyBurn': 15000.0,
          'runwayMonths': 10,
          'totalEmployees': 2,
          'departmentCount': 1,
          'totalInvestors': 1,
          'portfolioValue': 25000.0,
          'totalEquityDiluted': 15.0,
          'averageMonthlyExpense': 4500.0,
          'cashRemainingAfterPayroll': 140000.0,
          'treasurySummary': {
            'portfolioValue': 25000.0,
            'totalInvested': 20000.0,
          },
        }
      };

      final data = await repository.getDashboardData('comp-123');

      expect(data, isA<DashboardData>());
      expect(data.availableCash, 150000.0);
      expect(data.totalRaised, 200000.0);
      expect(data.monthlyPayroll, 10000.0);
      expect(data.monthlyExpenses, 5000.0);
      expect(data.monthlyBurn, 15000.0);
      expect(data.runwayMonths, 10);
      expect(data.totalEmployees, 2);
      expect(data.portfolioValue, 25000.0);
      expect(data.treasurySummary?['portfolioValue'], 25000.0);
    });

    test(
        'successfully parses zero-burn metrics with runwayMonths: null and 3.0M cash',
        () async {
      mockClient.responses['/dashboard'] = {
        'statusCode': 200,
        'message': 'Dashboard retrieved successfully',
        'data': {
          'availableCash': 3000000.0,
          'totalRaised': 3000000.0,
          'monthlyPayroll': 0.0,
          'monthlyExpenses': 0.0,
          'monthlyBurn': 0.0,
          'runwayMonths': null,
          'totalEmployees': 0,
          'portfolioValue': 0.0,
          'treasurySummary': {
            'portfolioValue': 0.0,
          },
        }
      };

      final data = await repository.getDashboardData('comp-zero-burn');

      expect(data.availableCash, 3000000.0);
      expect(data.totalRaised, 3000000.0);
      expect(data.monthlyBurn, 0.0);
      expect(data.runwayMonths, isNull);
      expect(data.totalEmployees, 0);
      expect(data.departmentPayrollBreakdown, isEmpty);
      expect(data.expenseCategoryBreakdown, isEmpty);
    });

    test('parses departmentPayrollBreakdown and expenseCategoryBreakdown cleanly',
        () async {
      mockClient.responses['/dashboard'] = {
        'statusCode': 200,
        'data': {
          'availableCash': 200000.0,
          'totalRaised': 250000.0,
          'monthlyPayroll': 25000.0,
          'monthlyExpenses': 8000.0,
          'monthlyBurn': 33000.0,
          'runwayMonths': 6,
          'totalEmployees': 3,
          'departmentPayrollBreakdown': [
            {
              'department': 'Engineering',
              'employeeCount': 2,
              'monthlyPayroll': 20000.0,
              'sharePercent': 80.0,
            },
            {
              'department': 'Unassigned',
              'employeeCount': 1,
              'monthlyPayroll': 5000.0,
              'sharePercent': 20.0,
            },
          ],
          'expenseCategoryBreakdown': [
            {
              'category': 'CLOUD',
              'expenseCount': 2,
              'monthlyTotal': 5200.0,
              'sharePercent': 65.0,
            },
            {
              'category': 'SOFTWARE',
              'expenseCount': 1,
              'monthlyTotal': 2800.0,
              'sharePercent': 35.0,
            },
          ],
        }
      };

      final data = await repository.getDashboardData('comp-bd');

      expect(data.departmentPayrollBreakdown.length, 2);
      expect(data.departmentPayrollBreakdown[0].department, 'Engineering');
      expect(data.departmentPayrollBreakdown[0].employeeCount, 2);
      expect(data.departmentPayrollBreakdown[0].monthlyPayroll, 20000.0);
      expect(data.departmentPayrollBreakdown[0].sharePercent, 80.0);
      expect(data.departmentPayrollBreakdown[1].department, 'Unassigned');

      expect(data.expenseCategoryBreakdown.length, 2);
      expect(data.expenseCategoryBreakdown[0].category, 'CLOUD');
      expect(data.expenseCategoryBreakdown[0].displayCategory, 'Cloud');
      expect(data.expenseCategoryBreakdown[0].monthlyTotal, 5200.0);
      expect(data.expenseCategoryBreakdown[0].sharePercent, 65.0);
    });

    test('supports backend alias keys (currentCash, totalFundingRaised, etc.)',
        () async {
      mockClient.responses['/dashboard'] = {
        'statusCode': 200,
        'data': {
          'currentCash': 500000,
          'totalFundingRaised': 600000,
          'monthlyPayroll': 20000,
          'monthlyExpenses': 5000,
          'monthlyBurnRate': 25000,
          'remainingRunwayMonths': 20,
          'totalEmployees': 3,
        }
      };

      final data = await repository.getDashboardData('comp-aliases');

      expect(data.availableCash, 500000.0);
      expect(data.totalRaised, 600000.0);
      expect(data.monthlyBurn, 25000.0);
      expect(data.runwayMonths, 20);
      expect(data.totalEmployees, 3);
    });

    test('rethrows ApiException when API returns error', () async {
      mockClient.errors['/dashboard'] =
          ServerException('Internal server error');

      expect(
        () => repository.getDashboardData('comp-err'),
        throwsA(isA<ServerException>()),
      );
    });
  });

  group('DashboardRepository - getBurnTrend', () {
    test('successfully parses historical burn trend response', () async {
      mockClient.responses['/dashboard/company/comp-1/burn-trend'] = {
        'statusCode': 200,
        'data': {
          'companyId': 'comp-1',
          'currency': 'USD',
          'data': [
            {
              'month': '2026-06',
              'expenseBurn': 5000.0,
              'payrollBurn': 15000.0,
              'totalBurn': 20000.0,
            }
          ]
        }
      };

      final trend = await repository.getBurnTrend('comp-1', months: 6);
      expect(trend.companyId, 'comp-1');
      expect(trend.currency, 'USD');
      expect(trend.points.length, 1);
      expect(trend.points.first.totalBurn, 20000.0);
    });
  });
}
