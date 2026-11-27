import '../models/ai_advisor_response.dart';

abstract class IAiAdvisorRepository {
  Future<AiAdvisorResponse> getAdvisorResponse({
    String? message,
    List<Map<String, String>>? conversationHistory,
  });

  Future<AiAdvisorResponse> getQuickInsights();
}
