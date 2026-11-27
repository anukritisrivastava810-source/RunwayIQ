import 'package:flutter/material.dart';
import 'dashboard_screen.dart';
import '../core/auth/token_storage.dart';
import '../features/company/data/repositories/company_repository.dart';
import '../features/company/domain/models/company.dart';
import '../features/treasury/data/repositories/treasury_repository.dart';
import '../features/treasury/domain/models/treasury_investment.dart';
import '../features/treasury/domain/models/market_quote.dart';
import '../features/treasury/domain/models/treasury_portfolio_summary.dart';
import '../features/onboarding/presentation/steps/treasury_step.dart';
import '../widgets/stats_card.dart';
import '../core/network/api_exceptions.dart';
import 'safe_investment_advisor_screen.dart';

class TreasuryScreen extends StatefulWidget {
  final TreasuryRepository? treasuryRepository;
  final CompanyRepository? companyRepository;
  final VoidCallback? onOpenAdvisorTab;

  const TreasuryScreen({
    super.key,
    this.treasuryRepository,
    this.companyRepository,
    this.onOpenAdvisorTab,
  });

  static final ValueNotifier<int> refreshNotifier = ValueNotifier<int>(0);

  static void notifyDataChanged() {
    refreshNotifier.value++;
  }

  @override
  State<TreasuryScreen> createState() => _TreasuryScreenState();
}

class _TreasuryScreenState extends State<TreasuryScreen> {
  late final TreasuryRepository _treasuryRepo;
  late final CompanyRepository _companyRepo;
  bool _isLoading = true;
  bool _hasError = false;
  String _errorMessage = '';
  Company? _activeCompany;
  List<TreasuryInvestment> _investments = [];
  TreasuryPortfolioSummary? _portfolioSummary;

  // Market quotes state
  final Map<String, MarketQuote> _quotes = {};
  final Map<String, bool> _quoteLoading = {};
  final Map<String, String> _quoteErrors = {};

  @override
  void initState() {
    super.initState();
    _treasuryRepo = widget.treasuryRepository ?? TreasuryRepository();
    _companyRepo = widget.companyRepository ?? CompanyRepository();
    TreasuryScreen.refreshNotifier.addListener(_onExternalTreasuryChange);
    _loadTreasuryData();
  }

  @override
  void dispose() {
    TreasuryScreen.refreshNotifier.removeListener(_onExternalTreasuryChange);
    super.dispose();
  }

  void _onExternalTreasuryChange() {
    if (mounted) {
      _loadTreasuryData();
    }
  }

  Future<void> _loadTreasuryData() async {
    setState(() {
      _isLoading = true;
      _hasError = false;
      _errorMessage = '';
    });

    try {
      final companies = await _companyRepo.getCompanies();
      if (companies.isEmpty) {
        _activeCompany = null;
        _investments = [];
        _portfolioSummary = null;
      } else {
        Company selected = companies.first;
        if (companies.length > 1) {
          final savedCompanyId = await TokenStorage.getCompanyId();
          if (savedCompanyId != null && savedCompanyId.isNotEmpty) {
            selected = companies.firstWhere(
              (c) => c.id == savedCompanyId,
              orElse: () => companies.first,
            );
          }
        }
        _activeCompany = selected;
        final companyId = _activeCompany!.id;
        if (companyId != null && companyId.isNotEmpty) {
          _investments =
              await _treasuryRepo.getTreasuryInvestmentsByCompany(companyId);
          // Fetch FX-converted portfolio summary best-effort so foreign holdings
          // show converted base-currency totals without breaking single-currency fallbacks.
          try {
            _portfolioSummary =
                await _treasuryRepo.getPortfolioSummary(companyId);
          } catch (_) {
            _portfolioSummary = null;
          }
        } else {
          _investments = [];
          _portfolioSummary = null;
        }
      }

      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }

      // Automatically fetch quotes for market-priced investments
      _fetchQuotesForMarketInvestments();
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _hasError = true;
          _errorMessage = e.message;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _hasError = true;
          _errorMessage = 'An unexpected error occurred: $e';
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _fetchQuotesForMarketInvestments({bool forceRefresh = false}) async {
    final marketInvestments = _investments.where((inv) =>
        inv.assetType.isMarketPriced &&
        inv.id != null &&
        inv.ticker != null &&
        inv.ticker!.trim().isNotEmpty &&
        inv.units != null &&
        inv.units! > 0);

    for (final inv in marketInvestments) {
      _fetchQuoteForInvestment(inv.id!, forceRefresh: forceRefresh);
    }
  }

  Future<void> _fetchQuoteForInvestment(String investmentId, {bool forceRefresh = false}) async {
    if (_quoteLoading[investmentId] == true) return;

    if (mounted) {
      setState(() {
        _quoteLoading[investmentId] = true;
        _quoteErrors.remove(investmentId);
      });
    }

    try {
      final quote = await _treasuryRepo.getInvestmentQuote(
        investmentId,
        forceRefresh: forceRefresh,
      );
      if (mounted) {
        setState(() {
          _quotes[investmentId] = quote;
          _quoteLoading[investmentId] = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _quoteErrors[investmentId] = e.message;
          _quoteLoading[investmentId] = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _quoteErrors[investmentId] = 'Quote unavailable';
          _quoteLoading[investmentId] = false;
        });
      }
    }
  }

  Future<void> _openAddInvestment() async {
    if (_activeCompany == null) {
      final companies = await CompanyRepository().getCompanies();
      if (companies.isNotEmpty) {
        _activeCompany = companies.first;
      }
    }

    if (_activeCompany == null || _activeCompany!.id == null || _activeCompany!.id!.isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No active company found. Please complete onboarding first.')),
        );
      }
      return;
    }

    if (!mounted) return;

    final result = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => TreasuryStep(
          companyId: _activeCompany!.id,
          companyCurrency: _activeCompany!.currency,
        ),
      ),
    );

    if (result == true) {
      _loadTreasuryData();
      DashboardScreen.notifyDataChanged();
    }
  }

  Future<void> _openSafeInvestmentAdvisor() async {
    if (widget.onOpenAdvisorTab != null) {
      widget.onOpenAdvisorTab!();
      return;
    }

    final result = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => SafeInvestmentAdvisorScreen(
          treasuryRepository: _treasuryRepo,
          isEmbeddedTab: false,
        ),
      ),
    );

    if (result == true) {
      _loadTreasuryData();
      DashboardScreen.notifyDataChanged();
    }
  }

  Widget _buildSafeAdvisorBanner(ThemeData theme) {
    return Card(
      color: theme.colorScheme.primary.withValues(alpha: 0.08),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: theme.colorScheme.primary.withValues(alpha: 0.25),
        ),
      ),
      child: InkWell(
        onTap: _openSafeInvestmentAdvisor,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 14.0),
          child: Row(
            children: [
              CircleAvatar(
                backgroundColor: theme.colorScheme.primary,
                radius: 20,
                child: const Icon(Icons.auto_awesome, color: Colors.white, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Safe Investment Advisor',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'See runway-protected surplus & AI-backed T-Bill/ETF allocations',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.75),
                      ),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: theme.colorScheme.primary),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openEditInvestment(TreasuryInvestment investment) async {
    if (_activeCompany == null || _activeCompany!.id == null || _activeCompany!.id!.isEmpty) {
      return;
    }

    final result = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => TreasuryStep(
          companyId: _activeCompany!.id,
          companyCurrency: _activeCompany!.currency,
          initialInvestment: investment,
        ),
      ),
    );

    if (result == true) {
      _loadTreasuryData();
      DashboardScreen.notifyDataChanged();
    }
  }

  double get _totalInvested =>
      _investments.fold(0.0, (sum, i) => sum + i.totalInvested);

  /// Average or weighted yield rate
  double get _weightedYield {
    if (_totalInvested <= 0) return 0.0;
    double weightedSum = 0.0;
    for (final inv in _investments) {
      if (inv.interestRate != null) {
        weightedSum += (inv.interestRate! * 100) * inv.totalInvested;
      }
    }
    return weightedSum / _totalInvested;
  }

  Map<AssetType, double> get _allocationByType {
    final map = <AssetType, double>{};
    for (final inv in _investments) {
      map[inv.assetType] = (map[inv.assetType] ?? 0.0) + inv.totalInvested;
    }
    return map;
  }

  // ---------------------------------------------------------------------------
  // Currency-Scoped & FX-Converted Portfolio Calculations
  // Includes foreign holdings only when a live/cached/stale FX rate exists.
  // ---------------------------------------------------------------------------
  String get _companyCurrency =>
      (_portfolioSummary?.baseCurrency ?? _activeCompany?.currency ?? 'USD')
          .toUpperCase();

  TreasuryHoldingValuation? _holdingValuationFor(String? investmentId) {
    if (investmentId == null || _portfolioSummary == null) return null;
    for (final h in _portfolioSummary!.holdings) {
      if (h.id == investmentId) return h;
    }
    return null;
  }

  List<TreasuryInvestment> get _allMarketInvestments =>
      _investments.where((inv) => inv.assetType.isMarketPriced).toList();

  List<TreasuryInvestment> get _companyCurrencyMarketInvestments =>
      _investments.where((inv) =>
          inv.assetType.isMarketPriced &&
          inv.currency.value.toUpperCase() == _companyCurrency).toList();

  List<TreasuryInvestment> get _foreignCurrencyMarketInvestments =>
      _investments.where((inv) =>
          inv.assetType.isMarketPriced &&
          inv.currency.value.toUpperCase() != _companyCurrency).toList();

  ({
    double totalInvested,
    double? currentValue,
    int includedCount,
    int convertedForeignCount,
    int unconvertedForeignCount,
  }) get _marketBaseValuation {
    double investedSum = 0.0;
    double valueSum = 0.0;
    bool hasAnyValuation = false;
    int included = 0;
    int convertedForeign = 0;
    int unconvertedForeign = 0;

    for (final inv in _allMarketInvestments) {
      final isForeign = inv.currency.value.toUpperCase() != _companyCurrency;
      final quote = inv.id != null ? _quotes[inv.id] : null;
      final summaryHolding = _holdingValuationFor(inv.id);

      if (!isForeign) {
        included++;
        investedSum += inv.totalInvested;
        if (quote != null && quote.currentValue != null) {
          valueSum += quote.currentValue!;
          hasAnyValuation = true;
        } else if (inv.currentValue != null) {
          valueSum += inv.currentValue!;
          hasAnyValuation = true;
        } else {
          valueSum += inv.totalInvested;
        }
        continue;
      }

      // Foreign currency holding: use quote FX if available, else summary FX.
      if (quote != null &&
          quote.isFxConverted &&
          quote.convertedInvested != null &&
          quote.convertedCurrentValue != null) {
        included++;
        convertedForeign++;
        investedSum += quote.convertedInvested!;
        valueSum += quote.convertedCurrentValue!;
        hasAnyValuation = true;
      } else if (summaryHolding != null &&
          summaryHolding.isConverted &&
          summaryHolding.convertedInvested != null &&
          summaryHolding.convertedCurrentValue != null) {
        included++;
        convertedForeign++;
        investedSum += summaryHolding.convertedInvested!;
        valueSum += summaryHolding.convertedCurrentValue!;
        hasAnyValuation = true;
      } else {
        unconvertedForeign++;
      }
    }

    return (
      totalInvested: investedSum,
      currentValue: hasAnyValuation ? valueSum : null,
      includedCount: included,
      convertedForeignCount: convertedForeign,
      unconvertedForeignCount: unconvertedForeign,
    );
  }

  double get _marketTotalInvested => _marketBaseValuation.totalInvested;

  double? get _marketCurrentValue => _marketBaseValuation.currentValue;

  double? get _marketUnrealizedGainLoss {
    final val = _marketCurrentValue;
    if (val == null || _marketTotalInvested <= 0) return null;
    return val - _marketTotalInvested;
  }

  double? get _marketUnrealizedGainLossPercent {
    final gl = _marketUnrealizedGainLoss;
    if (gl == null || _marketTotalInvested <= 0) return null;
    return (gl / _marketTotalInvested) * 100;
  }

  double get _overallTotalTreasuryBase {
    if (_portfolioSummary != null) {
      return _portfolioSummary!.totalInvested;
    }
    return _totalInvested;
  }

  int get _overallUnconvertedCount {
    if (_portfolioSummary != null) {
      return _portfolioSummary!.unconvertedCount;
    }
    return _investments
        .where((inv) => inv.currency.value.toUpperCase() != _companyCurrency)
        .length;
  }

  String _currencyPrefix(String curr) {
    switch (curr.toUpperCase()) {
      case 'INR':
        return '₹';
      case 'EUR':
        return '€';
      case 'GBP':
        return '£';
      case 'SGD':
        return 'S\$';
      case 'AED':
        return 'AED ';
      case 'USD':
      default:
        return '\$';
    }
  }

  String _formatCurrency(double amount, [String? currency]) {
    final prefix = _currencyPrefix(currency ?? _companyCurrency);
    if (amount >= 1000000) {
      return '$prefix${(amount / 1000000).toStringAsFixed(1)}M';
    } else if (amount >= 1000) {
      return '$prefix${(amount / 1000).toStringAsFixed(1)}k';
    }
    return '$prefix${amount.toStringAsFixed(0)}';
  }

  String _formatAmount(double amount, String currency, {bool showSign = false, int decimals = 2}) {
    final prefix = _currencyPrefix(currency);
    final sign = showSign && amount > 0 ? '+' : (amount < 0 ? '-' : '');
    final absVal = amount.abs().toStringAsFixed(decimals);
    return '$sign$prefix$absVal';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    if (_isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_hasError) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.error_outline, size: 64, color: theme.colorScheme.error),
              const SizedBox(height: 16),
              Text('Failed to load treasury portfolio', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              Text(
                _errorMessage,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: _loadTreasuryData,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }

    if (_investments.isEmpty) {
      return Scaffold(
        body: _buildEmptyState(context),
        floatingActionButton: FloatingActionButton(
          heroTag: 'treasury_fab_empty',
          onPressed: _openAddInvestment,
          backgroundColor: theme.colorScheme.primary,
          tooltip: 'Add Investment',
          child: const Icon(Icons.add),
        ),
      );
    }

    final allocation = _allocationByType;

    return Scaffold(
      floatingActionButton: FloatingActionButton(
        heroTag: 'treasury_fab',
        onPressed: _openAddInvestment,
        backgroundColor: theme.colorScheme.primary,
        tooltip: 'Add Investment',
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          await _loadTreasuryData();
          await _fetchQuotesForMarketInvestments(forceRefresh: true);
        },
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Safe Investment Advisor entry point
              _buildSafeAdvisorBanner(theme),
              const SizedBox(height: 16),

              // 1. Overall Total Treasury Holdings Card
              StatsCard(
                title: 'Total Treasury Holdings',
                value: _formatCurrency(_overallTotalTreasuryBase, _companyCurrency),
                trend: _overallUnconvertedCount > 0 && _portfolioSummary != null
                    ? '$_overallUnconvertedCount unconverted ($_companyCurrency base)'
                    : _weightedYield > 0
                        ? '+${_weightedYield.toStringAsFixed(2)}% APY Avg'
                        : '${_investments.length} Active Holdings',
                isPositive: true,
                isHighlighted: true,
              ),
              const SizedBox(height: 16),

              // 2. Market Portfolio Summary Card (if market-priced assets exist)
              if (_companyCurrencyMarketInvestments.isNotEmpty ||
                  _foreignCurrencyMarketInvestments.isNotEmpty) ...[
                _buildMarketValuationCard(theme),
                const SizedBox(height: 16),
              ],

              // 3. Portfolio Allocation Card
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Portfolio Allocation', style: theme.textTheme.titleLarge),
                      const SizedBox(height: 20),
                      Row(
                        children: [
                          Container(
                            width: 100,
                            height: 100,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: theme.colorScheme.primary,
                                width: 16,
                              ),
                            ),
                            child: Center(
                              child: Text(
                                '${_investments.length}',
                                style: theme.textTheme.titleLarge?.copyWith(
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 24),
                          Expanded(
                            child: Column(
                              children: allocation.entries.map((entry) {
                                final percent = _totalInvested > 0
                                    ? ((entry.value / _totalInvested) * 100).round()
                                    : 0;
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 8.0),
                                  child: _buildLegend(
                                    theme,
                                    entry.key.displayName,
                                    '$percent%',
                                    entry.key.color,
                                  ),
                                );
                              }).toList(),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),

              // 4. Holdings Section
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Holdings', style: theme.textTheme.titleLarge),
                  Text(
                    '${_investments.length} investments',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              Card(
                clipBehavior: Clip.antiAlias,
                child: ListView.separated(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: _investments.length,
                  separatorBuilder: (context, index) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final inv = _investments[index];
                    return _buildHoldingItem(context, inv, theme);
                  },
                ),
              ),
              const SizedBox(height: 80),
            ],
          ),
        ),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Market Portfolio Summary Card Widget
  // ---------------------------------------------------------------------------
  Widget _buildMarketValuationCard(ThemeData theme) {
    final currentValue = _marketCurrentValue ?? _marketTotalInvested;
    final totalInvested = _marketTotalInvested;
    final gainLoss = _marketUnrealizedGainLoss ?? 0.0;
    final gainLossPercent = _marketUnrealizedGainLossPercent ?? 0.0;
    final isGain = gainLoss >= 0;
    final gainColor = isGain ? Colors.green.shade700 : Colors.red.shade700;

    return Card(
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Icon(Icons.show_chart, color: theme.colorScheme.primary, size: 22),
                    const SizedBox(width: 8),
                    Text(
                      'Market Assets Valuation',
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surfaceContainerHighest,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '15m delay',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Current Market Value',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      _formatAmount(currentValue, _companyCurrency),
                      style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      'Unrealized P/L',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          isGain ? Icons.arrow_drop_up : Icons.arrow_drop_down,
                          color: gainColor,
                          size: 24,
                        ),
                        Text(
                          '${_formatAmount(gainLoss, _companyCurrency, showSign: true)} (${gainLossPercent.toStringAsFixed(2)}%)',
                          style: TextStyle(
                            color: gainColor,
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 12),

            Divider(color: theme.dividerColor.withValues(alpha: 0.4)),
            const SizedBox(height: 6),

            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Cost Basis: ${_formatAmount(totalInvested, _companyCurrency)}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                  ),
                ),
                Text(
                  '${_marketBaseValuation.includedCount} market holdings ($_companyCurrency)',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                  ),
                ),
              ],
            ),

            if (_marketBaseValuation.convertedForeignCount > 0) ...[
              const SizedBox(height: 6),
              Text(
                'Includes ${_marketBaseValuation.convertedForeignCount} FX-converted holding(s) in $_companyCurrency.',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.primary,
                  fontSize: 11,
                ),
              ),
            ],

            if (_marketBaseValuation.unconvertedForeignCount > 0) ...[
              const SizedBox(height: 6),
              Text(
                '* ${_marketBaseValuation.unconvertedForeignCount} foreign-currency holding(s) excluded from aggregate totals (FX rate unavailable).',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: Colors.orange.shade800,
                  fontSize: 11,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Individual Holding Item (Market vs Non-Market)
  // ---------------------------------------------------------------------------
  Widget _buildHoldingItem(BuildContext context, TreasuryInvestment inv, ThemeData theme) {
    if (!inv.assetType.isMarketPriced) {
      // Non-market investment (BOND, FIXED_DEPOSIT, CASH)
      return _buildNonMarketHolding(context, inv, theme);
    }
    // Market-priced investment (STOCK, ETF, CRYPTO, MUTUAL_FUND)
    return _buildMarketHolding(context, inv, theme);
  }

  String _fxStatusLabel(String? status) {
    switch (status?.toUpperCase()) {
      case 'LIVE':
        return 'Live FX';
      case 'CACHED':
        return 'Cached FX';
      case 'STALE':
        return 'Stale FX';
      case 'UNAVAILABLE':
        return 'FX unavailable';
      default:
        return 'FX';
    }
  }

  Widget _buildFxStatusRow(
    ThemeData theme, {
    required String nativeCurrency,
    required double? fxRate,
    required String? fxStatus,
    required double? convertedValue,
    double? convertedPnl,
  }) {
    if (nativeCurrency.toUpperCase() == _companyCurrency) {
      return const SizedBox.shrink();
    }

    if (fxStatus == 'UNAVAILABLE' || fxRate == null || convertedValue == null) {
      return Padding(
        padding: const EdgeInsets.only(top: 4.0),
        child: Row(
          children: [
            Icon(Icons.warning_amber_rounded,
                size: 13, color: Colors.orange.shade800),
            const SizedBox(width: 4),
            Flexible(
              child: Text(
                'Unconverted ($nativeCurrency → $_companyCurrency FX unavailable)',
                style: TextStyle(color: Colors.orange.shade800, fontSize: 11),
              ),
            ),
          ],
        ),
      );
    }

    final isStaleFx = fxStatus?.toUpperCase() == 'STALE';
    final statusColor =
        isStaleFx ? Colors.orange.shade800 : theme.colorScheme.primary;
    final pnlText = convertedPnl != null
        ? ' • P/L: ${_formatAmount(convertedPnl, _companyCurrency, showSign: true)}'
        : '';

    return Padding(
      padding: const EdgeInsets.only(top: 4.0),
      child: Wrap(
        spacing: 6,
        runSpacing: 2,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(
            '$_companyCurrency Equivalent: ${_formatAmount(convertedValue, _companyCurrency)}$pnlText',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: theme.colorScheme.onSurface.withValues(alpha: 0.8),
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
            decoration: BoxDecoration(
              color: statusColor.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              '1 $nativeCurrency = ${fxRate.toStringAsFixed(4)} $_companyCurrency • ${_fxStatusLabel(fxStatus)}',
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w600,
                color: statusColor,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNonMarketHolding(BuildContext context, TreasuryInvestment inv, ThemeData theme) {
    final yieldText = inv.interestRate != null
        ? '${(inv.interestRate! * 100).toStringAsFixed(2)}% APY'
        : inv.assetType.displayName;
    final notesText = inv.notes != null && inv.notes!.isNotEmpty ? ' • ${inv.notes}' : '';
    final holdingValuation = _holdingValuationFor(inv.id);
    final nativeCurrency = inv.currency.value.toUpperCase();
    final isForeign = nativeCurrency != _companyCurrency;

    return ListTile(
      onTap: () => _openEditInvestment(inv),
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: inv.assetType.color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(inv.assetType.icon, color: inv.assetType.color),
      ),
      title: Text(inv.name, style: const TextStyle(fontWeight: FontWeight.bold)),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$yieldText$notesText'),
          if (isForeign && holdingValuation != null)
            _buildFxStatusRow(
              theme,
              nativeCurrency: nativeCurrency,
              fxRate: holdingValuation.fxRate,
              fxStatus: holdingValuation.fxStatus,
              convertedValue: holdingValuation.convertedCurrentValue,
            ),
        ],
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                _formatAmount(inv.totalInvested, inv.currency.value),
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
              ),
              if (isForeign &&
                  holdingValuation != null &&
                  holdingValuation.isConverted &&
                  holdingValuation.convertedCurrentValue != null)
                Text(
                  '≈ ${_formatAmount(holdingValuation.convertedCurrentValue!, _companyCurrency)}',
                  style: theme.textTheme.bodySmall?.copyWith(fontSize: 11),
                ),
            ],
          ),
          const SizedBox(width: 8),
          Icon(Icons.chevron_right, size: 18, color: theme.colorScheme.onSurface.withValues(alpha: 0.4)),
        ],
      ),
    );
  }

  Widget _buildMarketHolding(BuildContext context, TreasuryInvestment inv, ThemeData theme) {
    final quote = inv.id != null ? _quotes[inv.id] : null;
    final isLoading = inv.id != null && _quoteLoading[inv.id] == true;
    final errorMessage = inv.id != null ? _quoteErrors[inv.id] : null;
    final ticker = inv.ticker ?? '';
    final units = inv.units;
    final currency = inv.currency.value;

    // Check currency mismatch between quote and investment
    final hasCurrencyMismatch = quote != null &&
        quote.currency.toUpperCase() != currency.toUpperCase();

    // Calculate valuation and unrealized gain/loss
    double? currentValue;
    double? gainLoss;
    double? gainLossPercent;

    if (quote != null && !hasCurrencyMismatch && units != null && units > 0) {
      currentValue = quote.currentValue ?? (quote.price * units);
      if (inv.totalInvested > 0) {
        gainLoss = currentValue - inv.totalInvested;
        gainLossPercent = (gainLoss / inv.totalInvested) * 100;
      }
    } else if (inv.currentValue != null && inv.totalInvested > 0) {
      currentValue = inv.currentValue;
      gainLoss = inv.currentValue! - inv.totalInvested;
      gainLossPercent = (gainLoss / inv.totalInvested) * 100;
    }

    final isGain = (gainLoss ?? 0.0) >= 0;
    final gainColor = isGain ? Colors.green.shade700 : Colors.red.shade700;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header row: Icon, Name, Ticker pill, Refresh Button, Edit Chevron
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: inv.assetType.color.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(inv.assetType.icon, color: inv.assetType.color, size: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            inv.name,
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (ticker.isNotEmpty) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.primaryContainer.withValues(alpha: 0.5),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              ticker,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                color: theme.colorScheme.primary,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 2),
                    // Quantity and Purchase price
                    Text(
                      units != null
                          ? '$units units @ ${_formatAmount(inv.purchasePrice, currency)} • Cost: ${_formatAmount(inv.totalInvested, currency)}'
                          : 'Cost: ${_formatAmount(inv.totalInvested, currency)}',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                  ],
                ),
              ),

              // Action buttons: Refresh quote + Edit holding
              if (isLoading)
                const SizedBox(
                  width: 24,
                  height: 24,
                  child: Padding(
                    padding: EdgeInsets.all(4.0),
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                )
              else if (inv.id != null && ticker.isNotEmpty)
                IconButton(
                  icon: const Icon(Icons.refresh, size: 18),
                  tooltip: 'Refresh quote',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => _fetchQuoteForInvestment(inv.id!, forceRefresh: true),
                ),
              IconButton(
                icon: const Icon(Icons.edit_outlined, size: 18),
                tooltip: 'Edit holding',
                visualDensity: VisualDensity.compact,
                onPressed: () => _openEditInvestment(inv),
              ),
            ],
          ),
          const SizedBox(height: 8),

          // Market Quote Status & Valuation Row
          if (ticker.isEmpty) ...[
            Padding(
              padding: const EdgeInsets.only(left: 46.0),
              child: Text(
                'Missing ticker symbol. Edit investment to enable live quotes.',
                style: TextStyle(color: Colors.orange.shade800, fontSize: 12),
              ),
            ),
          ] else if (units == null || units <= 0) ...[
            Padding(
              padding: const EdgeInsets.only(left: 46.0),
              child: Text(
                quote != null
                    ? 'Market Price: ${_formatAmount(quote.price, quote.currency)} (Quantity missing for valuation)'
                    : 'Quantity missing. Edit investment to enable valuation.',
                style: TextStyle(color: Colors.orange.shade800, fontSize: 12),
              ),
            ),
          ] else if (isLoading && quote == null) ...[
            Padding(
              padding: const EdgeInsets.only(left: 46.0, top: 4.0),
              child: Row(
                children: [
                  const SizedBox(width: 12, height: 12, child: CircularProgressIndicator(strokeWidth: 1.5)),
                  const SizedBox(width: 8),
                  Text(
                    'Fetching market quote for $ticker...',
                    style: theme.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic),
                  ),
                ],
              ),
            ),
          ] else if (errorMessage != null) ...[
            Padding(
              padding: const EdgeInsets.only(left: 46.0),
              child: Row(
                children: [
                  Icon(Icons.error_outline, size: 14, color: theme.colorScheme.error),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      errorMessage,
                      style: TextStyle(color: theme.colorScheme.error, fontSize: 12),
                    ),
                  ),
                  TextButton(
                    onPressed: () => _fetchQuoteForInvestment(inv.id!, forceRefresh: true),
                    style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                    child: const Text('Retry', style: TextStyle(fontSize: 12)),
                  ),
                ],
              ),
            ),
          ] else if (hasCurrencyMismatch) ...[
            Padding(
              padding: const EdgeInsets.only(left: 46.0),
              child: Text(
                'Currency mismatch: Quote is in ${quote.currency}, but holding is in $currency.',
                style: TextStyle(color: theme.colorScheme.error, fontSize: 12),
              ),
            ),
          ] else if (quote != null || currentValue != null) ...[
            Padding(
              padding: const EdgeInsets.only(left: 46.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      // Market Price & Current Value
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 4,
                        children: [
                          if (quote != null) ...[
                            Text(
                              'Market: ${_formatAmount(quote.price, quote.currency)}',
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                            ),
                            const Text('•'),
                          ],
                          if (currentValue != null)
                            Text(
                              'Value: ${_formatAmount(currentValue, currency)}',
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                        ],
                      ),

                      // Unrealized P/L chip
                      if (gainLoss != null && gainLossPercent != null)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: gainColor.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                isGain ? Icons.arrow_drop_up : Icons.arrow_drop_down,
                                color: gainColor,
                                size: 18,
                              ),
                              Text(
                                '${_formatAmount(gainLoss, currency, showSign: true)} (${gainLossPercent.toStringAsFixed(2)}%)',
                                style: TextStyle(
                                  color: gainColor,
                                  fontWeight: FontWeight.bold,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),

                  // Dual-currency FX Equivalent row for foreign-currency holdings
                  if (currency.toUpperCase() != _companyCurrency) ...[
                    _buildFxStatusRow(
                      theme,
                      nativeCurrency: currency,
                      fxRate: quote?.fxRate ?? _holdingValuationFor(inv.id)?.fxRate,
                      fxStatus: quote?.fxStatus ?? _holdingValuationFor(inv.id)?.fxStatus,
                      convertedValue: quote?.convertedCurrentValue ??
                          _holdingValuationFor(inv.id)?.convertedCurrentValue,
                      convertedPnl: quote?.convertedUnrealizedPnl ??
                          _holdingValuationFor(inv.id)?.convertedUnrealizedPnl,
                    ),
                    const SizedBox(height: 4),
                  ],

                  // Cache / Freshness Pill
                  if (quote != null) ...[
                    Row(
                      children: [
                        if (quote.isStale) ...[
                          Icon(Icons.warning_amber_rounded, size: 12, color: Colors.orange.shade800),
                          const SizedBox(width: 4),
                          Text(
                            'Stale Quote (Provider Error)',
                            style: TextStyle(color: Colors.orange.shade800, fontSize: 11),
                          ),
                        ] else ...[
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: quote.cached ? Colors.blue.shade600 : Colors.green.shade600,
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            quote.cached
                                ? 'Cached (${quote.ageSeconds}s ago • 15m delay)'
                                : 'Updated (${quote.ageSeconds}s ago • 15m delay)',
                            style: theme.textTheme.bodySmall?.copyWith(
                              fontSize: 11,
                              color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.show_chart, size: 80, color: theme.colorScheme.primary.withValues(alpha: 0.5)),
            const SizedBox(height: 24),
            Text('No Treasury Investments', style: theme.textTheme.headlineSmall),
            const SizedBox(height: 16),
            Text(
              'Manage your idle cash, track yields from Bonds, and monitor market-priced assets like Stocks and ETFs.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurface.withValues(alpha: 0.6)),
            ),
            const SizedBox(height: 24),
            _buildSafeAdvisorBanner(theme),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              onPressed: _openAddInvestment,
              icon: const Icon(Icons.add),
              label: const Text('Add Investment'),
              style: ElevatedButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLegend(ThemeData theme, String label, String percentage, Color color) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Row(
          children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
            const SizedBox(width: 8),
            Text(label, style: theme.textTheme.bodyMedium),
          ],
        ),
        Text(percentage, style: const TextStyle(fontWeight: FontWeight.bold)),
      ],
    );
  }
}
