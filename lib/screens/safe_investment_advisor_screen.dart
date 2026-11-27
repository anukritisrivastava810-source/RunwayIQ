import 'package:flutter/material.dart';
import '../core/auth/token_storage.dart';
import '../core/network/api_exceptions.dart';
import '../features/treasury/data/repositories/treasury_repository.dart';
import '../features/treasury/domain/models/safe_investment_recommendation.dart';
import '../features/treasury/domain/models/treasury_investment.dart';
import 'dashboard_screen.dart';
import 'treasury_screen.dart';

class SafeInvestmentAdvisorScreen extends StatefulWidget {
  final TreasuryRepository? treasuryRepository;
  final bool isEmbeddedTab;
  final VoidCallback? onInvestmentAdded;

  const SafeInvestmentAdvisorScreen({
    super.key,
    this.treasuryRepository,
    this.isEmbeddedTab = false,
    this.onInvestmentAdded,
  });

  @override
  State<SafeInvestmentAdvisorScreen> createState() =>
      _SafeInvestmentAdvisorScreenState();
}

class _SafeInvestmentAdvisorScreenState
    extends State<SafeInvestmentAdvisorScreen> {
  static const List<({String id, String label})> _riskProfiles = [
    (id: 'ultra_safe', label: 'Ultra-Safe'),
    (id: 'conservative', label: 'Conservative'),
    (id: 'balanced', label: 'Balanced'),
  ];

  static const List<int> _horizons = [3, 6, 12];

  late final TreasuryRepository _treasuryRepo;

  String _selectedRiskProfile = 'conservative';
  int _selectedHorizonMonths = 12;

  bool _isLoading = true;
  String? _errorMessage;
  InvestmentRecommendationResponse? _data;

  String? _addingTicker;
  final Set<String> _addedTickers = {};
  bool _didAddInvestment = false;

  @override
  void initState() {
    super.initState();
    _treasuryRepo = widget.treasuryRepository ?? TreasuryRepository();
    _loadRecommendations();
  }

  Future<void> _loadRecommendations() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final response = await _treasuryRepo.getSafeRecommendations(
        riskProfile: _selectedRiskProfile,
        horizonMonths: _selectedHorizonMonths,
      );
      if (!mounted) return;
      setState(() {
        _data = response;
        _isLoading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = e.message;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = 'Failed to load recommendations. Please retry.';
        _isLoading = false;
      });
    }
  }

  Future<void> _addRecommendedAssetToTreasury(RecommendedAsset asset) async {
    if (_addingTicker != null || _addedTickers.contains(asset.ticker)) return;

    final companyId = (_data?.companyId.isNotEmpty ?? false)
        ? _data!.companyId
        : (await TokenStorage.getCompanyId() ?? '');

    if (companyId.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Company session not found. Please reload and try again.'),
        ),
      );
      return;
    }

    setState(() {
      _addingTicker = asset.ticker;
    });

    try {
      final unitPrice = asset.livePrice > 0 ? asset.livePrice : 1.0;
      final totalInvested = asset.allocatedAmount > 0 ? asset.allocatedAmount : unitPrice;
      final units = asset.estimatedUnits > 0
          ? asset.estimatedUnits
          : double.parse((totalInvested / unitPrice).toStringAsFixed(4));

      final investment = TreasuryInvestment(
        companyId: companyId,
        assetType: asset.assetType,
        name: asset.name,
        ticker: asset.ticker,
        units: units,
        purchasePrice: unitPrice,
        currentPrice: unitPrice,
        totalInvested: totalInvested,
        currentValue: totalInvested,
        currency: TreasuryCurrency.fromJson(asset.currency),
        investmentDate: DateTime.now(),
        notes:
            'Added from Safe Investment Advisor (${asset.allocationPercent.toStringAsFixed(0)}% allocation)',
      );

      await _treasuryRepo.createTreasuryInvestment(investment);

      if (!mounted) return;
      setState(() {
        _addedTickers.add(asset.ticker);
        _didAddInvestment = true;
        _addingTicker = null;
      });

      if (widget.onInvestmentAdded != null) {
        widget.onInvestmentAdded!();
      } else {
        DashboardScreen.notifyDataChanged();
        TreasuryScreen.notifyDataChanged();
      }

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${asset.ticker} added to Treasury!')),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _addingTicker = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.message),
          backgroundColor: Theme.of(context).colorScheme.error,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _addingTicker = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not add ${asset.ticker}: $e'),
          backgroundColor: Theme.of(context).colorScheme.error,
        ),
      );
    }
  }

  String _currencySymbol(String code) {
    switch (code.toUpperCase()) {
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

  String _formatMoney(double amount, String currency) {
    final prefix = _currencySymbol(currency);
    final abs = amount.abs();
    if (abs >= 1000000) {
      return '$prefix${(amount / 1000000).toStringAsFixed(2)}M';
    }
    if (abs >= 1000) {
      return '$prefix${(amount / 1000).toStringAsFixed(1)}k';
    }
    return '$prefix${amount.toStringAsFixed(0)}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    if (widget.isEmbeddedTab) {
      return Scaffold(
        body: _buildBody(theme),
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) {
          Navigator.of(context).pop(_didAddInvestment);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Safe Investment Advisor'),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => Navigator.of(context).pop(_didAddInvestment),
          ),
          actions: [
            IconButton(
              icon: const Icon(Icons.refresh),
              tooltip: 'Refresh recommendations',
              onPressed: _isLoading ? null : _loadRecommendations,
            ),
          ],
        ),
        body: _buildBody(theme),
      ),
    );
  }

  Widget _buildBody(ThemeData theme) {
    if (_isLoading && _data == null) {
      return const Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 12),
            Text('Evaluating runway reserve & live market rates...'),
          ],
        ),
      );
    }

    if (_errorMessage != null && _data == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline, size: 48, color: theme.colorScheme.error),
              const SizedBox(height: 12),
              Text(_errorMessage!, textAlign: TextAlign.center),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: _loadRecommendations,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }

    final rec = _data!;
    final currency = rec.baseCurrency;

    return RefreshIndicator(
      onRefresh: _loadRecommendations,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_isLoading) const LinearProgressIndicator(),
            if (_errorMessage != null) ...[
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: theme.colorScheme.errorContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  _errorMessage!,
                  style: TextStyle(color: theme.colorScheme.onErrorContainer),
                ),
              ),
            ],

            // 1. Runway Safety Guardrail Card
            _buildGuardrailCard(theme, rec.guardrail, currency),
            const SizedBox(height: 16),

            // 2. Risk Profile & Horizon Controls
            _buildControlsSection(theme, rec),
            const SizedBox(height: 16),

            // 3. "What You Can Get" Projection Card
            _buildProjectionCard(theme, rec, currency),
            const SizedBox(height: 20),

            // 4. Recommended Instruments
            Text(
              'Recommended Instruments',
              style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            ...rec.recommendations.map(
              (asset) => _buildRecommendationCard(theme, asset, rec),
            ),
            const SizedBox(height: 8),

            // Educational Disclaimer
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8.0, horizontal: 4.0),
              child: Text(
                rec.disclaimer,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                  height: 1.4,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildGuardrailCard(
    ThemeData theme,
    RunwayGuardrail guardrail,
    String currency,
  ) {
    final isLocked = guardrail.guardrailTriggered;
    final hasSurplus = guardrail.investableSurplus > 0;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  isLocked ? Icons.shield_outlined : Icons.verified_user_outlined,
                  color: isLocked ? Colors.orange.shade700 : Colors.green.shade700,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Runway Safety Guardrail',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                if (guardrail.runwayMonths != null)
                  Chip(
                    label: Text(
                      '${guardrail.runwayMonths!.toStringAsFixed(1)} mo runway',
                      style: const TextStyle(fontSize: 12),
                    ),
                    visualDensity: VisualDensity.compact,
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _buildMetricCol(
                    theme,
                    'Available Cash',
                    _formatMoney(guardrail.availableCash, currency),
                  ),
                ),
                Expanded(
                  child: _buildMetricCol(
                    theme,
                    'Protected ${guardrail.reserveMonths}-Mo Reserve',
                    _formatMoney(guardrail.protectedReserve, currency),
                  ),
                ),
                Expanded(
                  child: _buildMetricCol(
                    theme,
                    'Safe Investable Surplus',
                    _formatMoney(guardrail.investableSurplus, currency),
                    highlightColor:
                        hasSurplus ? Colors.green.shade700 : Colors.orange.shade700,
                  ),
                ),
              ],
            ),
            if (guardrail.guardrailReason != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.orange.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  children: [
                    Icon(Icons.info_outline, size: 18, color: Colors.orange.shade800),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        guardrail.guardrailReason!,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: Colors.orange.shade900,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildMetricCol(
    ThemeData theme,
    String label,
    String value, {
    Color? highlightColor,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.65),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
            color: highlightColor,
          ),
        ),
      ],
    );
  }

  Widget _buildControlsSection(
    ThemeData theme,
    InvestmentRecommendationResponse rec,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Risk Profile',
          style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          children: _riskProfiles.map((rp) {
            final selected = _selectedRiskProfile == rp.id;
            return ChoiceChip(
              label: Text(rp.label),
              selected: selected,
              onSelected: _isLoading
                  ? null
                  : (isSelected) {
                      if (!isSelected || _selectedRiskProfile == rp.id) return;
                      setState(() {
                        _selectedRiskProfile = rp.id;
                      });
                      _loadRecommendations();
                    },
            );
          }).toList(),
        ),
        if (rec.guardrail.guardrailTriggered &&
            _selectedRiskProfile != 'ultra_safe') ...[
          const SizedBox(height: 6),
          Text(
            'Active allocation locked to Ultra-Safe due to < 6 months runway.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: Colors.orange.shade800,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        const SizedBox(height: 12),
        Text(
          'Investment Horizon',
          style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          children: _horizons.map((h) {
            final selected = _selectedHorizonMonths == h;
            return ChoiceChip(
              label: Text('${h}M'),
              selected: selected,
              onSelected: _isLoading
                  ? null
                  : (isSelected) {
                      if (!isSelected || _selectedHorizonMonths == h) return;
                      setState(() {
                        _selectedHorizonMonths = h;
                      });
                      _loadRecommendations();
                    },
            );
          }).toList(),
        ),
      ],
    );
  }

  Widget _buildProjectionCard(
    ThemeData theme,
    InvestmentRecommendationResponse rec,
    String currency,
  ) {
    final proj = rec.projection;
    final symbol = _currencySymbol(currency);

    return Card(
      color: theme.colorScheme.primary.withValues(alpha: 0.06),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: theme.colorScheme.primary.withValues(alpha: 0.2)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'What You Can Get',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: theme.colorScheme.primary,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: (rec.isAiPowered
                            ? theme.colorScheme.primary
                            : theme.colorScheme.secondary)
                        .withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    rec.sourceLabel,
                    style: theme.textTheme.labelSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: rec.isAiPowered
                          ? theme.colorScheme.primary
                          : theme.colorScheme.secondary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              '+$symbol${proj.conservativeReturn.toStringAsFixed(0)} – +$symbol${proj.expectedReturn.toStringAsFixed(0)} over ${proj.horizonMonths}M',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Est. ${proj.annualizedYieldPercent.toStringAsFixed(2)}% annualized income yield (${proj.conservativeAnnualizedPercent.toStringAsFixed(1)}% – ${proj.expectedAnnualizedPercent.toStringAsFixed(1)}% total return range)',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: Colors.green.shade800,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (rec.summaryRationale.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                rec.summaryRationale,
                style: theme.textTheme.bodySmall?.copyWith(height: 1.4),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildRecommendationCard(
    ThemeData theme,
    RecommendedAsset asset,
    InvestmentRecommendationResponse rec,
  ) {
    final isAdded = _addedTickers.contains(asset.ticker);
    final isAdding = _addingTicker == asset.ticker;
    final hasSurplus = rec.guardrail.investableSurplus > 0;
    final symbol = _currencySymbol(asset.currency);

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primary.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    asset.ticker,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: theme.colorScheme.primary,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        asset.name,
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                      Text(
                        '${asset.assetClassLabel} • Price: $symbol${asset.livePrice.toStringAsFixed(2)} • 1Y: ${asset.trailing1yReturnPercent >= 0 ? '+' : ''}${asset.trailing1yReturnPercent.toStringAsFixed(2)}%',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                        ),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '${asset.allocationPercent.toStringAsFixed(0)}%',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    Text(
                      _formatMoney(asset.allocatedAmount, asset.currency),
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ],
            ),
            if (asset.rationale.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                asset.rationale,
                style: theme.textTheme.bodySmall?.copyWith(height: 1.4),
              ),
            ],
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(
                onPressed: (!hasSurplus || isAdding || isAdded)
                    ? null
                    : () => _addRecommendedAssetToTreasury(asset),
                icon: isAdding
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : Icon(isAdded ? Icons.check_circle : Icons.add_circle_outline),
                label: Text(isAdded ? 'Added to Treasury' : 'Add to Treasury'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
