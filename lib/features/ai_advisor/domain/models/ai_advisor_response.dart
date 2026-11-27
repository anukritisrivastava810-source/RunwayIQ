// AI Advisor domain model
class AiInsight {
  final String title;
  final String body;

  const AiInsight({required this.title, required this.body});

  factory AiInsight.fromJson(Map<String, dynamic> json) {
    return AiInsight(
      title: (json['title'] as String? ?? '').trim(),
      body: (json['body'] as String? ?? '').trim(),
    );
  }
}

class AiMetricsSnapshot {
  final double availableCash;
  final double monthlyBurn;
  final int? runwayMonths;
  final double monthlyPayroll;
  final double monthlyExpenses;
  final double totalRaised;
  final String baseCurrency;
  final int totalEmployees;

  const AiMetricsSnapshot({
    required this.availableCash,
    required this.monthlyBurn,
    this.runwayMonths,
    required this.monthlyPayroll,
    required this.monthlyExpenses,
    required this.totalRaised,
    required this.baseCurrency,
    required this.totalEmployees,
  });

  factory AiMetricsSnapshot.fromJson(Map<String, dynamic> json) {
    return AiMetricsSnapshot(
      availableCash: _toDouble(json['availableCash']),
      monthlyBurn: _toDouble(json['monthlyBurn']),
      runwayMonths: json['runwayMonths'] != null ? (json['runwayMonths'] as num).toInt() : null,
      monthlyPayroll: _toDouble(json['monthlyPayroll']),
      monthlyExpenses: _toDouble(json['monthlyExpenses']),
      totalRaised: _toDouble(json['totalRaised']),
      baseCurrency: (json['baseCurrency'] as String? ?? 'USD'),
      totalEmployees: json['totalEmployees'] != null ? (json['totalEmployees'] as num).toInt() : 0,
    );
  }

  static double _toDouble(dynamic v) {
    if (v == null) return 0.0;
    return (v as num).toDouble();
  }
}

class AiAdvisorResponse {
  /// The AI-generated or deterministic reply text.
  final String reply;

  /// Parsed insight cards (may be empty when backend returns plain text reply).
  final List<AiInsight> insights;

  /// Metrics snapshot at the time of response.
  final AiMetricsSnapshot? metricsSnapshot;

  /// 'llm' | 'deterministic'
  final String source;

  const AiAdvisorResponse({
    required this.reply,
    required this.insights,
    this.metricsSnapshot,
    required this.source,
  });

  factory AiAdvisorResponse.fromJson(Map<String, dynamic> json) {
    final insightsRaw = json['insights'];
    final insights = (insightsRaw is List)
        ? insightsRaw
            .whereType<Map<String, dynamic>>()
            .map((e) => AiInsight.fromJson(e))
            .toList()
        : <AiInsight>[];

    final snapshotRaw = json['metricsSnapshot'];
    final snapshot = (snapshotRaw is Map<String, dynamic>)
        ? AiMetricsSnapshot.fromJson(snapshotRaw)
        : null;

    return AiAdvisorResponse(
      reply: (json['reply'] as String? ?? '').trim(),
      insights: insights,
      metricsSnapshot: snapshot,
      source: (json['source'] as String? ?? 'deterministic'),
    );
  }

  bool get isLlmPowered => source == 'llm';
}
