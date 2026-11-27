import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_exceptions.dart';
import '../../domain/models/ai_advisor_response.dart';
import '../../domain/repositories/ai_advisor_repository_interface.dart';

class AiAdvisorRepository implements IAiAdvisorRepository {
  final ApiClient _apiClient;

  AiAdvisorRepository({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  @override
  Future<AiAdvisorResponse> getAdvisorResponse({
    String? message,
    List<Map<String, String>>? conversationHistory,
  }) async {
    try {
      final body = <String, dynamic>{};
      if (message != null && message.isNotEmpty) {
        body['message'] = message;
      }
      if (conversationHistory != null && conversationHistory.isNotEmpty) {
        body['conversationHistory'] = conversationHistory;
      }

      final response = await _apiClient.post('/ai/advisor', data: body);
      final map = _extractMap(response);
      return AiAdvisorResponse.fromJson(map);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw UnknownException(e.toString());
    }
  }

  @override
  Future<AiAdvisorResponse> getQuickInsights() async {
    try {
      final response = await _apiClient.get('/ai/insights');
      final map = _extractMap(response);
      return AiAdvisorResponse.fromJson(map);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw UnknownException(e.toString());
    }
  }

  Map<String, dynamic> _extractMap(dynamic response) {
    if (response is Map<String, dynamic>) {
      if (response.containsKey('data') && response['data'] is Map<String, dynamic>) {
        return response['data'] as Map<String, dynamic>;
      }
      return response;
    }
    throw UnknownException('Unexpected response format: Expected JSON Map');
  }
}
