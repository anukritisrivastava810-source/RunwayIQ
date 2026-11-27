import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/features/company/data/repositories/company_repository.dart';
import 'package:runway_iq/features/dashboard/data/repositories/dashboard_repository.dart';
import 'package:runway_iq/features/treasury/data/repositories/treasury_repository.dart';
import 'package:runway_iq/features/treasury/domain/models/safe_investment_recommendation.dart';
import 'package:runway_iq/features/treasury/domain/models/treasury_investment.dart';
import 'package:runway_iq/screens/dashboard_screen.dart';
import 'package:runway_iq/screens/main_layout.dart';
import 'package:runway_iq/screens/safe_investment_advisor_screen.dart';
import 'package:runway_iq/screens/treasury_screen.dart';
import 'package:runway_iq/theme/app_theme.dart';

class _MockAdvisorApiClient extends ApiClient {
  final List<({String riskProfile, int horizonMonths})> recRequests = [];
  Map<String, dynamic>? createdPayload;
  ApiException? errorToThrow;
  String? activeRisk = 'conservative';
  int dashboardCalls = 0;
  int treasurySummaryCalls = 0;
  int treasuryListCalls = 0;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters}) async {
    if (errorToThrow != null) throw errorToThrow!;

    if (path == '/company') {
      return [
        {
          'id': 'comp-adv-1',
          'name': 'Advisor Corp',
          'stage': 'SEED',
          'currency': 'USD',
        },
      ];
    }

    if (path == '/dashboard') {
      dashboardCalls++;
      return {
        'statusCode': 200,
        'data': {
          'availableCash': 500000.0,
          'totalRaised': 500000.0,
          'monthlyPayroll': 10000.0,
          'monthlyExpenses': 15000.0,
          'monthlyBurn': 25000.0,
          'runwayMonths': 20.0,
        },
      };
    }

    if (path.startsWith('/dashboard/company/') &&
        path.endsWith('/burn-trend')) {
      return {
        'statusCode': 200,
        'data': {
          'companyId': 'comp-adv-1',
          'months': 6,
          'points': [],
          'categoryBreakdown': [],
          'departmentBreakdown': [],
        },
      };
    }

    if (path.startsWith('/treasury/company/') && path.endsWith('/summary')) {
      treasurySummaryCalls++;
      return {
        'data': {
          'baseCurrency': 'USD',
          'portfolioValue': 0.0,
          'totalInvested': 0.0,
          'holdings': [],
        }
      };
    }

    if (path.startsWith('/treasury/company/')) {
      treasuryListCalls++;
      return {'data': []};
    }

    if (path == '/treasury/recommendations') {
      final rp = (queryParameters?['riskProfile'] as String?) ?? 'conservative';
      final hm = (queryParameters?['horizonMonths'] as num?)?.toInt() ?? 12;
      recRequests.add((riskProfile: rp, horizonMonths: hm));
      activeRisk = rp;

      return {
        'statusCode': 200,
        'data': {
          'companyId': 'comp-adv-1',
          'baseCurrency': 'USD',
          'requestedRiskProfile': rp,
          'effectiveRiskProfile': rp,
          'horizonMonths': hm,
          'guardrail': {
            'availableCash': 500000,
            'monthlyBurn': 25000,
            'runwayMonths': 20,
            'reserveMonths': 6,
            'protectedReserve': 150000,
            'investableSurplus': 350000,
            'guardrailTriggered': false,
          },
          'projection': {
            'investableSurplus': 350000,
            'horizonMonths': hm,
            'annualizedYieldPercent': rp == 'balanced' ? 2.45 : 4.15,
            'conservativeAnnualizedPercent': 4.0,
            'expectedAnnualizedPercent': rp == 'balanced' ? 9.5 : 6.8,
            'conservativeReturn': hm == 3 ? 3500 : 14000,
            'expectedReturn': hm == 3 ? 8312 : 23800,
          },
          'recommendations': [
            {
              'ticker': 'SGOV',
              'name': 'iShares 0-3 Month Treasury Bond ETF',
              'assetType': 'ETF',
              'riskTier': 'ultra_safe',
              'currency': 'USD',
              'livePrice': 100.50,
              'trailing1yReturnPercent': 5.15,
              'estimatedYieldPercent': 5.10,
              'allocationPercent': rp == 'balanced' ? 30 : 60,
              'allocatedAmount': rp == 'balanced' ? 105000 : 210000,
              'estimatedUnits': rp == 'balanced' ? 1044.7761 : 2089.5522,
              'rationale': 'Daily liquid U.S. T-bill ETF preserving operating capital.',
              'isLiveQuote': true,
            },
            if (rp == 'balanced')
              {
                'ticker': 'MSFT',
                'name': 'Microsoft Corporation',
                'assetType': 'STOCK',
                'riskTier': 'balanced',
                'currency': 'USD',
                'livePrice': 430.00,
                'trailing1yReturnPercent': 19.80,
                'estimatedYieldPercent': 0.72,
                'allocationPercent': 70,
                'allocatedAmount': 245000,
                'estimatedUnits': 569.7674,
                'rationale': 'Blue-chip cloud leader for balanced surplus growth.',
                'isLiveQuote': true,
              },
          ],
          'summaryRationale': 'Preserves 6 months operating cash while deploying surplus.',
          'analysisSource': 'llm',
          'marketDataSource': 'LIVE',
          'sourceLabel': 'Live Market + AI',
          'disclaimer': 'Educational treasury planning tool only.',
        },
      };
    }

    return {'data': {}};
  }

  @override
  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? queryParameters}) async {
    if (path == '/treasury' && data is Map<String, dynamic>) {
      createdPayload = data;
      return {
        'statusCode': 201,
        'data': {
          'id': 'inv-created-1',
          ...data,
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

  group('TreasuryRepository.getSafeRecommendations', () {
    test('parses guardrail, projection, and recommended assets cleanly', () async {
      final client = _MockAdvisorApiClient();
      final repo = TreasuryRepository(apiClient: client);

      final result = await repo.getSafeRecommendations(
        riskProfile: 'balanced',
        horizonMonths: 6,
      );

      expect(result, isA<InvestmentRecommendationResponse>());
      expect(result.companyId, 'comp-adv-1');
      expect(result.guardrail.protectedReserve, 150000);
      expect(result.guardrail.investableSurplus, 350000);
      expect(result.sourceLabel, 'Live Market + AI');
      expect(result.isAiPowered, isTrue);
      expect(result.recommendations.length, 2);
      expect(result.recommendations[0].assetType, AssetType.etf);
      expect(result.recommendations[1].assetType, AssetType.stock);
    });

    test('rethrows ApiException cleanly', () async {
      final client = _MockAdvisorApiClient()
        ..errorToThrow = ServerException('Advisor temporarily unavailable');
      final repo = TreasuryRepository(apiClient: client);

      expect(
        () => repo.getSafeRecommendations(),
        throwsA(isA<ServerException>()),
      );
    });
  });

  group('SafeInvestmentAdvisorScreen & TreasuryScreen Integration', () {
    testWidgets(
        'opens from TreasuryScreen banner, switches risk/horizon, and logs recommended asset via Add to Treasury',
        (WidgetTester tester) async {
      final client = _MockAdvisorApiClient();
      final treasuryRepo = TreasuryRepository(apiClient: client);
      final companyRepo = CompanyRepository(apiClient: client);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: TreasuryScreen(
            treasuryRepository: treasuryRepo,
            companyRepository: companyRepo,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Entry banner visible on TreasuryScreen even when no holdings exist yet
      expect(find.text('Safe Investment Advisor'), findsOneWidget);
      await tester.tap(find.text('Safe Investment Advisor'));
      await tester.pumpAndSettle();

      // Verify SafeInvestmentAdvisorScreen loaded guardrail, projection, and recommendations
      expect(find.byType(SafeInvestmentAdvisorScreen), findsOneWidget);
      expect(find.text('Runway Safety Guardrail'), findsOneWidget);
      expect(find.text('\$500.0k'), findsOneWidget); // Available Cash
      expect(find.text('\$150.0k'), findsOneWidget); // Protected 6-Mo Reserve
      expect(find.text('\$350.0k'), findsOneWidget); // Investable Surplus
      expect(find.text('What You Can Get'), findsOneWidget);
      expect(find.text('Live Market + AI'), findsOneWidget);
      expect(find.text('SGOV'), findsOneWidget);

      // Switch risk profile to Balanced and horizon to 3M
      await tester.tap(find.widgetWithText(ChoiceChip, 'Balanced'));
      await tester.pumpAndSettle();
      expect(find.text('MSFT'), findsOneWidget);

      await tester.tap(find.widgetWithText(ChoiceChip, '3M'));
      await tester.pumpAndSettle();

      expect(client.recRequests.last.riskProfile, 'balanced');
      expect(client.recRequests.last.horizonMonths, 3);
      expect(find.textContaining('over 3M'), findsOneWidget);

      // One-tap "Add to Treasury" on SGOV
      await tester.ensureVisible(find.text('Add to Treasury').first);
      await tester.tap(find.text('Add to Treasury').first);
      await tester.pumpAndSettle();

      expect(client.createdPayload, isNotNull);
      expect(client.createdPayload!['ticker'], 'SGOV');
      expect(client.createdPayload!['assetType'], 'ETF');
      expect(client.createdPayload!['totalInvested'], 105000);
      expect(find.text('Added to Treasury'), findsOneWidget);
    });

    testWidgets(
        'MainLayout displays 6 tabs including Invest, avoids duplicate AppBar, and refreshes Treasury and Dashboard on Add to Treasury',
        (WidgetTester tester) async {
      final client = _MockAdvisorApiClient();
      final treasuryRepo = TreasuryRepository(apiClient: client);
      final companyRepo = CompanyRepository(apiClient: client);
      final dashboardRepo = DashboardRepository(apiClient: client);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: MainLayout(
            screens: [
              DashboardScreen(
                companyRepository: companyRepo,
                dashboardRepository: dashboardRepo,
              ),
              const SizedBox.shrink(),
              const SizedBox.shrink(),
              const SizedBox.shrink(),
              TreasuryScreen(
                treasuryRepository: treasuryRepo,
                companyRepository: companyRepo,
              ),
              SafeInvestmentAdvisorScreen(
                treasuryRepository: treasuryRepo,
                isEmbeddedTab: true,
                onInvestmentAdded: () {
                  TreasuryScreen.notifyDataChanged();
                  DashboardScreen.notifyDataChanged();
                },
              ),
            ],
          ),
        ),
      );
      await tester.pumpAndSettle();

      final navBar = tester.widget<BottomNavigationBar>(
        find.byType(BottomNavigationBar),
      );
      expect(navBar.type, BottomNavigationBarType.fixed);
      expect(navBar.selectedFontSize, 11);
      expect(navBar.unselectedFontSize, 11);
      expect(navBar.items.length, 6);
      expect(
        navBar.items.map((item) => item.label).toList(),
        ['Dashboard', 'Funding', 'Employees', 'Expenses', 'Treasury', 'Invest'],
      );

      final initialDashboardCalls = client.dashboardCalls;
      final initialTreasurySummaryCalls = client.treasurySummaryCalls;
      final initialTreasuryListCalls = client.treasuryListCalls;

      // Navigate directly to the 6th bottom nav tab ("Invest")
      await tester.tap(find.text('Invest'));
      await tester.pumpAndSettle();

      final updatedNavBar = tester.widget<BottomNavigationBar>(
        find.byType(BottomNavigationBar),
      );
      expect(updatedNavBar.currentIndex, 5);
      expect(find.byType(AppBar), findsOneWidget);
      expect(find.text('Investment Advisor'), findsOneWidget);
      expect(find.text('Safe Investment Advisor'), findsNothing);
      expect(find.byType(SafeInvestmentAdvisorScreen), findsOneWidget);
      expect(find.text('SGOV'), findsOneWidget);

      // Adding an asset from the embedded Invest tab triggers Treasury & Dashboard reloads
      await tester.ensureVisible(find.text('Add to Treasury').first);
      await tester.tap(find.text('Add to Treasury').first);
      await tester.pumpAndSettle();

      expect(client.createdPayload, isNotNull);
      expect(client.createdPayload!['ticker'], 'SGOV');
      expect(client.dashboardCalls, greaterThan(initialDashboardCalls));
      expect(
        client.treasurySummaryCalls,
        greaterThan(initialTreasurySummaryCalls),
      );
      expect(client.treasuryListCalls, greaterThan(initialTreasuryListCalls));
    });
  });
}
