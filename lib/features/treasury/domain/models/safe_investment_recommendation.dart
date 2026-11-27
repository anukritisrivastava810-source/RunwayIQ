import 'treasury_investment.dart';

class RunwayGuardrail {
  final double availableCash;
  final double monthlyBurn;
  final double? runwayMonths;
  final int reserveMonths;
  final double protectedReserve;
  final double investableSurplus;
  final bool guardrailTriggered;
  final String? guardrailReason;

  const RunwayGuardrail({
    required this.availableCash,
    required this.monthlyBurn,
    this.runwayMonths,
    this.reserveMonths = 6,
    required this.protectedReserve,
    required this.investableSurplus,
    this.guardrailTriggered = false,
    this.guardrailReason,
  });

  factory RunwayGuardrail.fromJson(Map<String, dynamic> json) {
    double toDouble(dynamic v) =>
        v == null ? 0.0 : (double.tryParse(v.toString()) ?? 0.0);
    double? toOptDouble(dynamic v) =>
        v == null ? null : double.tryParse(v.toString());

    return RunwayGuardrail(
      availableCash: toDouble(json['availableCash']),
      monthlyBurn: toDouble(json['monthlyBurn']),
      runwayMonths: toOptDouble(json['runwayMonths']),
      reserveMonths: (json['reserveMonths'] as num?)?.toInt() ?? 6,
      protectedReserve: toDouble(json['protectedReserve']),
      investableSurplus: toDouble(json['investableSurplus']),
      guardrailTriggered: json['guardrailTriggered'] == true,
      guardrailReason: json['guardrailReason'] as String?,
    );
  }
}

class InvestmentProjection {
  final double investableSurplus;
  final int horizonMonths;
  final double annualizedYieldPercent;
  final double conservativeAnnualizedPercent;
  final double expectedAnnualizedPercent;
  final double conservativeReturn;
  final double expectedReturn;

  const InvestmentProjection({
    required this.investableSurplus,
    required this.horizonMonths,
    required this.annualizedYieldPercent,
    required this.conservativeAnnualizedPercent,
    required this.expectedAnnualizedPercent,
    required this.conservativeReturn,
    required this.expectedReturn,
  });

  factory InvestmentProjection.fromJson(Map<String, dynamic> json) {
    double toDouble(dynamic v) =>
        v == null ? 0.0 : (double.tryParse(v.toString()) ?? 0.0);

    return InvestmentProjection(
      investableSurplus: toDouble(json['investableSurplus']),
      horizonMonths: (json['horizonMonths'] as num?)?.toInt() ?? 12,
      annualizedYieldPercent: toDouble(json['annualizedYieldPercent']),
      conservativeAnnualizedPercent: toDouble(json['conservativeAnnualizedPercent']),
      expectedAnnualizedPercent: toDouble(json['expectedAnnualizedPercent']),
      conservativeReturn: toDouble(json['conservativeReturn']),
      expectedReturn: toDouble(json['expectedReturn']),
    );
  }
}

class RecommendedAsset {
  final String ticker;
  final String name;
  final AssetType assetType;
  final String riskTier;
  final String currency;
  final double livePrice;
  final double trailing1yReturnPercent;
  final double estimatedYieldPercent;
  final double allocationPercent;
  final double allocatedAmount;
  final double estimatedUnits;
  final String rationale;
  final bool isLiveQuote;

  const RecommendedAsset({
    required this.ticker,
    required this.name,
    required this.assetType,
    required this.riskTier,
    this.currency = 'USD',
    required this.livePrice,
    required this.trailing1yReturnPercent,
    required this.estimatedYieldPercent,
    required this.allocationPercent,
    required this.allocatedAmount,
    required this.estimatedUnits,
    required this.rationale,
    this.isLiveQuote = false,
  });

  String get assetClassLabel {
    switch (assetType) {
      case AssetType.etf:
        return 'ETF';
      case AssetType.stock:
        return 'STOCK';
      default:
        return assetType.displayName;
    }
  }

  factory RecommendedAsset.fromJson(Map<String, dynamic> json) {
    double toDouble(dynamic v) =>
        v == null ? 0.0 : (double.tryParse(v.toString()) ?? 0.0);

    return RecommendedAsset(
      ticker: json['ticker']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      assetType: AssetType.fromJson(json['assetType']?.toString()),
      riskTier: json['riskTier']?.toString() ?? 'conservative',
      currency: json['currency']?.toString() ?? 'USD',
      livePrice: toDouble(json['livePrice']),
      trailing1yReturnPercent: toDouble(json['trailing1yReturnPercent']),
      estimatedYieldPercent: toDouble(json['estimatedYieldPercent']),
      allocationPercent: toDouble(json['allocationPercent']),
      allocatedAmount: toDouble(json['allocatedAmount']),
      estimatedUnits: toDouble(json['estimatedUnits']),
      rationale: json['rationale']?.toString() ?? '',
      isLiveQuote: json['isLiveQuote'] == true,
    );
  }
}

class InvestmentRecommendationResponse {
  final String companyId;
  final String baseCurrency;
  final String requestedRiskProfile;
  final String effectiveRiskProfile;
  final int horizonMonths;
  final RunwayGuardrail guardrail;
  final InvestmentProjection projection;
  final List<RecommendedAsset> recommendations;
  final String summaryRationale;
  final String analysisSource;
  final String marketDataSource;
  final String sourceLabel;
  final String disclaimer;
  final DateTime? retrievedAt;

  const InvestmentRecommendationResponse({
    required this.companyId,
    required this.baseCurrency,
    required this.requestedRiskProfile,
    required this.effectiveRiskProfile,
    required this.horizonMonths,
    required this.guardrail,
    required this.projection,
    required this.recommendations,
    required this.summaryRationale,
    required this.analysisSource,
    required this.marketDataSource,
    required this.sourceLabel,
    required this.disclaimer,
    this.retrievedAt,
  });

  bool get isAiPowered => analysisSource == 'llm';

  factory InvestmentRecommendationResponse.fromJson(Map<String, dynamic> json) {
    final recsRaw = json['recommendations'];
    final recs = recsRaw is List
        ? recsRaw
            .whereType<Map<String, dynamic>>()
            .map((e) => RecommendedAsset.fromJson(e))
            .toList()
        : <RecommendedAsset>[];

    final guardrailRaw = json['guardrail'];
    final projectionRaw = json['projection'];

    return InvestmentRecommendationResponse(
      companyId: json['companyId']?.toString() ?? '',
      baseCurrency: json['baseCurrency']?.toString() ?? 'USD',
      requestedRiskProfile: json['requestedRiskProfile']?.toString() ?? 'conservative',
      effectiveRiskProfile: json['effectiveRiskProfile']?.toString() ?? 'conservative',
      horizonMonths: (json['horizonMonths'] as num?)?.toInt() ?? 12,
      guardrail: RunwayGuardrail.fromJson(
        guardrailRaw is Map<String, dynamic> ? guardrailRaw : const {},
      ),
      projection: InvestmentProjection.fromJson(
        projectionRaw is Map<String, dynamic> ? projectionRaw : const {},
      ),
      recommendations: recs,
      summaryRationale: json['summaryRationale']?.toString() ?? '',
      analysisSource: json['analysisSource']?.toString() ?? 'deterministic',
      marketDataSource: json['marketDataSource']?.toString() ?? 'REFERENCE_FALLBACK',
      sourceLabel: json['sourceLabel']?.toString() ?? 'Market + Analytical Engine',
      disclaimer: json['disclaimer']?.toString() ??
          'For educational and treasury planning purposes only.',
      retrievedAt: json['retrievedAt'] != null
          ? DateTime.tryParse(json['retrievedAt'].toString())
          : null,
    );
  }
}
