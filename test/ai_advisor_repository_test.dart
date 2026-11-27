import 'package:flutter_test/flutter_test.dart';
import 'package:runway_iq/core/network/api_client.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/features/ai_advisor/data/repositories/ai_advisor_repository.dart';

class MockAiApiClient extends ApiClient {
  final Map<String, dynamic> getResponses = {};
  final Map<String, dynamic> postResponses = {};
  ApiException? errorToThrow;
  String? lastPath;
  dynamic lastBody;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters}) async {
    lastPath = path;
    if (errorToThrow != null) throw errorToThrow!;
    return getResponses[path] ?? {'data': {}};
  }

  @override
  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? queryParameters}) async {
    lastPath = path;
    lastBody = data;
    if (errorToThrow != null) throw errorToThrow!;
    return postResponses[path] ?? {'data': {}};
  }
}

void main() {
  late MockAiApiClient mockClient;
  late AiAdvisorRepository repository;

  setUp(() {
    mockClient = MockAiApiClient();
    repository = AiAdvisorRepository(apiClient: mockClient);
  });

  group('AiAdvisorRepository', () {
    test('getAdvisorResponse parses reply, insights, metricsSnapshot, and source', () async {
      mockClient.postResponses['/ai/advisor'] = {
        'data': {
          'reply': 'Your monthly burn is \$50,000 with 12 months of runway.',
          'source': 'llm',
          'insights': [
            {'title': 'Runway & Burn', 'body': '12 months remaining.'},
          ],
          'metricsSnapshot': {
            'availableCash': 600000,
            'monthlyBurn': 50000,
            'runwayMonths': 12,
            'monthlyPayroll': 35000,
            'monthlyExpenses': 15000,
            'totalRaised': 1000000,
            'baseCurrency': 'USD',
            'totalEmployees': 5,
          },
        },
      };

      final response = await repository.getAdvisorResponse(
        message: 'Analyze my burn rate',
        conversationHistory: [
          {'role': 'user', 'content': 'Hi'}
        ],
      );

      expect(mockClient.lastPath, '/ai/advisor');
      expect(mockClient.lastBody['message'], 'Analyze my burn rate');
      expect(response.reply, contains('12 months'));
      expect(response.source, 'llm');
      expect(response.isLlmPowered, isTrue);
      expect(response.insights.length, 1);
      expect(response.insights.first.title, 'Runway & Burn');
      expect(response.metricsSnapshot?.runwayMonths, 12);
      expect(response.metricsSnapshot?.availableCash, 600000);
    });

    test('getQuickInsights calls GET /ai/insights and parses deterministic fallback', () async {
      mockClient.getResponses['/ai/insights'] = {
        'data': {
          'reply': 'Deterministic summary',
          'source': 'deterministic',
          'insights': [],
          'metricsSnapshot': {
            'availableCash': 100000,
            'monthlyBurn': 0,
            'runwayMonths': null,
            'monthlyPayroll': 0,
            'monthlyExpenses': 0,
            'totalRaised': 100000,
            'baseCurrency': 'USD',
            'totalEmployees': 0,
          },
        },
      };

      final response = await repository.getQuickInsights();
      expect(mockClient.lastPath, '/ai/insights');
      expect(response.isLlmPowered, isFalse);
      expect(response.metricsSnapshot?.runwayMonths, isNull);
    });

    test('rethrows ApiException on server failure', () async {
      mockClient.errorToThrow = ServerException('Service unavailable');

      expect(
        () => repository.getAdvisorResponse(message: 'Test'),
        throwsA(isA<ServerException>()),
      );
    });
  });
}
