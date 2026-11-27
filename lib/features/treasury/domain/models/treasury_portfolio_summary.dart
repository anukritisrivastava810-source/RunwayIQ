class TreasuryHoldingValuation {
  final String id;
  final String name;
  final String assetType;
  final String currency;
  final double nativeInvested;
  final double nativeCurrentValue;
  final double nativeUnrealizedPnl;
  final String baseCurrency;
  final double? fxRate;
  final double? convertedInvested;
  final double? convertedCurrentValue;
  final double? convertedUnrealizedPnl;
  final String fxStatus;
  final DateTime? fxRetrievedAt;
  final String? fxError;

  const TreasuryHoldingValuation({
    required this.id,
    required this.name,
    required this.assetType,
    required this.currency,
    required this.nativeInvested,
    required this.nativeCurrentValue,
    required this.nativeUnrealizedPnl,
    required this.baseCurrency,
    this.fxRate,
    this.convertedInvested,
    this.convertedCurrentValue,
    this.convertedUnrealizedPnl,
    this.fxStatus = 'IDENTITY',
    this.fxRetrievedAt,
    this.fxError,
  });

  bool get isForeignCurrency =>
      currency.toUpperCase() != baseCurrency.toUpperCase();

  bool get isConverted => fxRate != null && fxStatus != 'UNAVAILABLE';

  factory TreasuryHoldingValuation.fromJson(Map<String, dynamic> json) {
    double parseDouble(dynamic v) =>
        v != null ? (double.tryParse(v.toString()) ?? 0.0) : 0.0;
    double? parseOptDouble(dynamic v) =>
        v != null ? double.tryParse(v.toString()) : null;

    return TreasuryHoldingValuation(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      assetType: json['assetType']?.toString() ?? '',
      currency: json['currency']?.toString() ?? 'USD',
      nativeInvested: parseDouble(json['nativeInvested']),
      nativeCurrentValue: parseDouble(json['nativeCurrentValue']),
      nativeUnrealizedPnl: parseDouble(json['nativeUnrealizedPnl']),
      baseCurrency: json['baseCurrency']?.toString() ?? 'USD',
      fxRate: parseOptDouble(json['fxRate']),
      convertedInvested: parseOptDouble(json['convertedInvested']),
      convertedCurrentValue: parseOptDouble(json['convertedCurrentValue']),
      convertedUnrealizedPnl: parseOptDouble(json['convertedUnrealizedPnl']),
      fxStatus: json['fxStatus']?.toString() ?? 'IDENTITY',
      fxRetrievedAt: json['fxRetrievedAt'] != null
          ? DateTime.tryParse(json['fxRetrievedAt'].toString())
          : null,
      fxError: json['fxError'] as String?,
    );
  }
}

class TreasuryPortfolioSummary {
  final String baseCurrency;
  final double portfolioValue;
  final double totalInvested;
  final double investmentGainLoss;
  final double investmentGainLossPercent;
  final int unconvertedCount;
  final bool hasUnconvertedHoldings;
  final List<TreasuryHoldingValuation> holdings;

  const TreasuryPortfolioSummary({
    required this.baseCurrency,
    required this.portfolioValue,
    required this.totalInvested,
    this.investmentGainLoss = 0.0,
    this.investmentGainLossPercent = 0.0,
    this.unconvertedCount = 0,
    this.hasUnconvertedHoldings = false,
    this.holdings = const [],
  });

  factory TreasuryPortfolioSummary.fromJson(Map<String, dynamic> json) {
    double parseDouble(dynamic v) =>
        v != null ? (double.tryParse(v.toString()) ?? 0.0) : 0.0;

    final rawHoldings = json['holdings'];
    final holdingsList = rawHoldings is List
        ? rawHoldings
            .whereType<Map<String, dynamic>>()
            .map((e) => TreasuryHoldingValuation.fromJson(e))
            .toList()
        : <TreasuryHoldingValuation>[];

    final unconverted = (json['unconvertedCount'] as num?)?.toInt() ?? 0;

    return TreasuryPortfolioSummary(
      baseCurrency: json['baseCurrency']?.toString() ?? 'USD',
      portfolioValue: parseDouble(json['portfolioValue']),
      totalInvested: parseDouble(json['totalInvested']),
      investmentGainLoss: parseDouble(json['investmentGainLoss']),
      investmentGainLossPercent: parseDouble(json['investmentGainLossPercent']),
      unconvertedCount: unconverted,
      hasUnconvertedHoldings:
          json['hasUnconvertedHoldings'] == true || unconverted > 0,
      holdings: holdingsList,
    );
  }
}
