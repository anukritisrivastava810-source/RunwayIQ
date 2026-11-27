import 'package:flutter/material.dart';
import '../widgets/stats_card.dart';
import '../widgets/dashboard_card.dart';
import '../widgets/burn_rate_chart.dart';
import '../widgets/breakdown_charts.dart';
import '../widgets/dashboard_skeleton.dart';
import 'ai_advisor_screen.dart';
import 'runway_screen.dart';

import '../features/company/data/repositories/company_repository.dart';
import '../features/company/domain/models/company.dart';
import '../features/funding/data/repositories/funding_round_repository.dart';
import '../features/expense/data/repositories/expense_repository.dart';
import '../features/employee/data/repositories/employee_repository.dart';
import '../features/treasury/data/repositories/treasury_repository.dart';
import '../features/dashboard/data/repositories/dashboard_repository.dart';
import '../features/dashboard/domain/models/burn_trend.dart';
import '../features/dashboard/domain/models/dashboard_data.dart';
import '../features/ai_advisor/domain/repositories/ai_advisor_repository_interface.dart';
import '../core/auth/token_storage.dart';
import '../core/network/api_exceptions.dart';

class DashboardScreen extends StatefulWidget {
  final CompanyRepository? companyRepository;
  final FundingRoundRepository? fundingRoundRepository;
  final ExpenseRepository? expenseRepository;
  final EmployeeRepository? employeeRepository;
  final TreasuryRepository? treasuryRepository;
  final DashboardRepository? dashboardRepository;
  final IAiAdvisorRepository? aiAdvisorRepository;

  const DashboardScreen({
    super.key,
    this.companyRepository,
    this.fundingRoundRepository,
    this.expenseRepository,
    this.employeeRepository,
    this.treasuryRepository,
    this.dashboardRepository,
    this.aiAdvisorRepository,
  });

  /// Global notification trigger when financial data is modified elsewhere in the app.
  static final ValueNotifier<int> refreshNotifier = ValueNotifier<int>(0);

  /// Call this whenever a funding round, expense, employee, or treasury item is created/modified.
  static void notifyDataChanged() {
    refreshNotifier.value++;
  }

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  bool _isLoading = true;
  bool _hasError = false;
  String _errorMessage = '';
  Company? _company;
  DashboardData? _dashboardData;
  BurnTrendResponse? _burnTrend;
  bool _isChartLoading = false;
  bool _hasChartError = false;
  String _chartErrorMessage = '';
  int _requestVersion = 0;

  CompanyRepository get _companyRepository =>
      widget.companyRepository ?? CompanyRepository();
  DashboardRepository get _dashboardRepository =>
      widget.dashboardRepository ?? DashboardRepository();

  @override
  void initState() {
    super.initState();
    DashboardScreen.refreshNotifier.addListener(_onDataChanged);
    loadDashboardData();
  }

  @override
  void dispose() {
    DashboardScreen.refreshNotifier.removeListener(_onDataChanged);
    super.dispose();
  }

  void _onDataChanged() {
    if (mounted) {
      loadDashboardData();
    }
  }

  Future<void> _loadBurnTrend(String companyId) async {
    if (mounted) {
      setState(() {
        _isChartLoading = true;
        _hasChartError = false;
        _chartErrorMessage = '';
      });
    } else {
      _isChartLoading = true;
      _hasChartError = false;
      _chartErrorMessage = '';
    }

    try {
      final trend = await _dashboardRepository.getBurnTrend(companyId);
      if (mounted) {
        setState(() {
          _burnTrend = trend;
          _isChartLoading = false;
        });
      } else {
        _burnTrend = trend;
        _isChartLoading = false;
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _hasChartError = true;
          _chartErrorMessage = e.message;
          _isChartLoading = false;
        });
      } else {
        _hasChartError = true;
        _chartErrorMessage = e.message;
        _isChartLoading = false;
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _hasChartError = true;
          _chartErrorMessage = 'Failed to load chart data: $e';
          _isChartLoading = false;
        });
      } else {
        _hasChartError = true;
        _chartErrorMessage = 'Failed to load chart data: $e';
        _isChartLoading = false;
      }
    }
  }

  /// Fetches fresh summary metrics and burn trend from backend APIs.
  Future<void> loadDashboardData() async {
    final requestId = ++_requestVersion;

    if (mounted) {
      setState(() {
        _isLoading = true;
        _hasError = false;
        _errorMessage = '';
      });
    } else {
      _isLoading = true;
      _hasError = false;
      _errorMessage = '';
    }

    try {
      final savedCompanyId = await TokenStorage.getCompanyId();

      if (savedCompanyId != null && savedCompanyId.isNotEmpty) {
        final companiesFuture = _companyRepository.getCompanies();
        final dashboardFuture = _dashboardRepository.getDashboardData(savedCompanyId);
        final trendFuture = _loadBurnTrend(savedCompanyId);

        final results = await Future.wait<dynamic>([
          companiesFuture,
          dashboardFuture,
          trendFuture,
        ]);

        if (requestId != _requestVersion) return;

        final companies = results[0] as List<Company>;
        if (companies.isNotEmpty) {
          _company = companies.firstWhere(
            (c) => c.id == savedCompanyId,
            orElse: () => companies.first,
          );
          final resolvedId = _company!.id;
          if (resolvedId != null && resolvedId.isNotEmpty) {
            if (resolvedId == savedCompanyId) {
              _dashboardData = results[1] as DashboardData;
            } else {
              final fallbackResults = await Future.wait([
                _dashboardRepository.getDashboardData(resolvedId),
                _loadBurnTrend(resolvedId),
              ]);
              if (requestId != _requestVersion) return;
              _dashboardData = fallbackResults[0] as DashboardData;
            }
          } else {
            _dashboardData = null;
            _burnTrend = null;
          }
        } else {
          _company = null;
          _dashboardData = null;
          _burnTrend = null;
        }
      } else {
        final companies = await _companyRepository.getCompanies();
        if (requestId != _requestVersion) return;

        if (companies.isNotEmpty) {
          _company = companies.first;
          final companyId = _company!.id;
          if (companyId != null && companyId.isNotEmpty) {
            final results = await Future.wait([
              _dashboardRepository.getDashboardData(companyId),
              _loadBurnTrend(companyId),
            ]);
            if (requestId != _requestVersion) return;
            _dashboardData = results[0] as DashboardData;
          } else {
            _dashboardData = null;
            _burnTrend = null;
          }
        } else {
          _company = null;
          _dashboardData = null;
          _burnTrend = null;
        }
      }
    } on ApiException catch (e) {
      if (requestId != _requestVersion) return;
      _hasError = true;
      _errorMessage = e.message;
    } catch (e) {
      if (requestId != _requestVersion) return;
      _hasError = true;
      _errorMessage = 'An unexpected error occurred: $e';
    } finally {
      if (mounted && requestId == _requestVersion) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  /// Total capital raised from funding rounds.
  double get _totalRaised => _dashboardData?.totalRaised ?? 0.0;

  /// Available cash from backend analytics.
  double get _availableCash => _dashboardData?.availableCash ?? 0.0;

  /// Monthly operational burn rate (payroll + expenses) from backend.
  double get _monthlyBurn => _dashboardData?.monthlyBurn ?? 0.0;

  /// Number of active employees.
  int get _activeEmployeeCount => _dashboardData?.totalEmployees ?? 0;

  /// Runway in months, or null if no burn recorded to calculate from.
  int? get _runwayMonths => _dashboardData?.runwayMonths;

  /// Recent activities provided by the dashboard endpoint.
  List<DashboardActivityItem> get _recentActivities =>
      _dashboardData?.recentActivities ?? const [];

  String _formatAmount(double amount) {
    final isNegative = amount < 0;
    final absAmount = amount.abs();
    final prefix = isNegative ? '-\$' : '\$';
    if (absAmount >= 1000000) {
      return '$prefix${(absAmount / 1000000).toStringAsFixed(1)}M';
    } else if (absAmount >= 1000) {
      return '$prefix${(absAmount / 1000).toStringAsFixed(1)}k';
    }
    return '$prefix${absAmount.toStringAsFixed(0)}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    if (_isLoading) {
      return const DashboardSkeleton();
    }

    if (_hasError) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: DashboardCard(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.error_outline,
                    color: theme.colorScheme.error, size: 48),
                const SizedBox(height: 12),
                Text(
                  'Failed to load dashboard',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _errorMessage,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.75),
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                ElevatedButton.icon(
                  onPressed: loadDashboardData,
                  icon: const Icon(Icons.refresh, size: 18),
                  label: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (_company == null) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.business_outlined, color: theme.colorScheme.primary, size: 48),
            const SizedBox(height: 16),
            Text('No company data found', style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            Text(
              'Please complete onboarding to view your dashboard.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      );
    }

    final runway = _runwayMonths;
    final totalRaised = _totalRaised;
    final availableCash = _availableCash;
    final monthlyBurn = _monthlyBurn;
    final activities = _recentActivities;

    // Build intelligent dynamic AI insight
    String insightText;
    if (runway != null) {
      final teamCount = _activeEmployeeCount;
      final teamSuffix = teamCount > 0 ? ' with a team of $teamCount' : '';
      final runwayText =
          runway % 1 == 0 ? '${runway.toInt()}' : runway.toStringAsFixed(1);
      insightText =
          'At your current burn rate, ${_company!.name}$teamSuffix has $runwayText months of runway remaining.';
    } else if (availableCash > 0) {
      insightText =
          '${_company!.name} has ${_formatAmount(availableCash)} in available cash with no active burn.';
    } else {
      insightText =
          'Record your expenses and funding rounds to see live runway insights.';
    }

    return RefreshIndicator(
      onRefresh: loadDashboardData,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // AI Insight Card
            DashboardCard(
              onTap: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => AiAdvisorScreen(
                      repository: widget.aiAdvisorRepository,
                    ),
                  ),
                );
                if (mounted) loadDashboardData();
              },
              child: Row(
                children: [
                  Icon(Icons.auto_awesome, color: theme.colorScheme.primary),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${_company!.name} Insight',
                          style: theme.textTheme.titleSmall?.copyWith(
                              color: theme.colorScheme.primary),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          insightText,
                          style: theme.textTheme.bodyMedium,
                        ),
                      ],
                    ),
                  ),
                  Icon(Icons.arrow_forward_ios,
                      size: 16, color: theme.colorScheme.primary),
                ],
              ),
            ),

            const SizedBox(height: 24),

            if (totalRaised == 0 &&
                availableCash == 0 &&
                monthlyBurn == 0 &&
                activities.isEmpty) ...[
              DashboardCard(
                child: Row(
                  children: [
                    Icon(
                      Icons.rocket_launch_outlined,
                      color: theme.colorScheme.primary,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        'Your workspace is ready. Add funding rounds, expenses, or team members to see live burn and runway analytics.',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurface
                              .withValues(alpha: 0.75),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
            ],

            // Metrics Cards
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: StatsCard(
                      title: 'Available Cash',
                      value: _formatAmount(availableCash),
                      trend: availableCash >= 0 ? 'Current' : 'Deficit',
                      isPositive: availableCash >= 0,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: StatsCard(
                      title: 'Runway',
                      value: runway != null
                          ? (runway % 1 == 0
                              ? '${runway.toInt()} mo'
                              : '${runway.toStringAsFixed(1)} mo')
                          : (availableCash > 0 ? '∞' : '—'),
                      trend: runway != null
                          ? 'Based on burn'
                          : (availableCash > 0
                              ? 'No active burn'
                              : 'No runway data'),
                      isPositive: runway != null ? runway > 6 : true,
                      isHighlighted: true,
                      onTap: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => const RunwayScreen()),
                        );
                        if (mounted) loadDashboardData();
                      },
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: StatsCard(
                      title: 'Monthly Burn',
                      value: _formatAmount(monthlyBurn),
                      trend: monthlyBurn > 0 ? 'Current' : 'No expenses',
                      isPositive: false,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: StatsCard(
                      title: 'Total Raised',
                      value: _formatAmount(totalRaised),
                      trend: _company?.stage != null
                          ? 'Stage: ${_company!.stage}'
                          : 'Funding',
                      isPositive: true,
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Real Burn Rate Trend Chart
            Text('Burn Rate Trend', style: theme.textTheme.titleLarge),
            const SizedBox(height: 12),
            BurnRateChart(
              burnTrend: _burnTrend,
              isLoading: _isChartLoading,
              hasError: _hasChartError,
              errorMessage: _chartErrorMessage,
              onRetry: _company?.id != null
                  ? () => _loadBurnTrend(_company!.id!)
                  : null,
            ),

            const SizedBox(height: 24),

            // Department Payroll Breakdown
            Text('Department Payroll Breakdown',
                style: theme.textTheme.titleLarge),
            const SizedBox(height: 12),
            DepartmentPayrollChart(
              items: _dashboardData?.departmentPayrollBreakdown ?? const [],
              currency: _company?.currency ?? 'USD',
            ),

            const SizedBox(height: 24),

            // Expense Category Breakdown
            Text('Expense Category Breakdown',
                style: theme.textTheme.titleLarge),
            const SizedBox(height: 12),
            ExpenseCategoryChart(
              items: _dashboardData?.expenseCategoryBreakdown ?? const [],
              currency: _company?.currency ?? 'USD',
            ),

            const SizedBox(height: 24),

            // Recent Activity
            Text('Recent Activity', style: theme.textTheme.titleLarge),
            const SizedBox(height: 12),
            DashboardCard(
              padding: EdgeInsets.zero,
              child: activities.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.symmetric(
                          vertical: 32.0, horizontal: 16.0),
                      child: Center(
                        child: Text(
                          'No recent activity recorded.',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onSurface
                                .withValues(alpha: 0.6),
                          ),
                        ),
                      ),
                    )
                  : ListView.separated(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: activities.length,
                      separatorBuilder: (context, index) =>
                          const Divider(height: 1),
                      itemBuilder: (context, index) {
                        final item = activities[index];
                        return ListTile(
                          leading: CircleAvatar(
                            backgroundColor: theme.colorScheme.surface,
                            child: Icon(
                              item.isPositive
                                  ? Icons.arrow_upward
                                  : Icons.arrow_downward,
                              color: item.isPositive
                                  ? theme.colorScheme.primary
                                  : theme.colorScheme.error,
                              size: 20,
                            ),
                          ),
                          title: Text(item.title),
                          subtitle: Text(item.subtitle),
                          trailing: Text(
                            item.trailing,
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              color: item.isPositive
                                  ? theme.colorScheme.primary
                                  : theme.colorScheme.error,
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

