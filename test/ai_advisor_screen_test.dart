import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:runway_iq/core/network/api_exceptions.dart';
import 'package:runway_iq/features/ai_advisor/domain/models/ai_advisor_response.dart';
import 'package:runway_iq/features/ai_advisor/domain/repositories/ai_advisor_repository_interface.dart';
import 'package:runway_iq/screens/ai_advisor_screen.dart';

class FakeAiAdvisorRepository implements IAiAdvisorRepository {
  int quickInsightsCalls = 0;
  int advisorCalls = 0;
  String? lastMessage;
  bool shouldThrow = false;
  AiAdvisorResponse nextResponse = const AiAdvisorResponse(
    reply: 'Your company has USD 500,000 cash and 10 months of runway.',
    insights: [
      AiInsight(title: 'Runway & Burn', body: '10 months remaining.'),
    ],
    source: 'deterministic',
  );

  @override
  Future<AiAdvisorResponse> getQuickInsights() async {
    quickInsightsCalls++;
    if (shouldThrow) throw ServerException('Backend error');
    return nextResponse;
  }

  @override
  Future<AiAdvisorResponse> getAdvisorResponse({
    String? message,
    List<Map<String, String>>? conversationHistory,
  }) async {
    advisorCalls++;
    lastMessage = message;
    if (shouldThrow) throw ServerException('Backend error');
    return AiAdvisorResponse(
      reply: 'Live answer for: $message',
      insights: nextResponse.insights,
      source: 'llm',
    );
  }
}

void main() {
  testWidgets('removes hardcoded AWS mock strings and renders live company insights',
      (WidgetTester tester) async {
    final repo = FakeAiAdvisorRepository();

    await tester.pumpWidget(
      MaterialApp(
        home: AiAdvisorScreen(repository: repo),
      ),
    );
    await tester.pumpAndSettle();

    expect(repo.quickInsightsCalls, 1);
    expect(find.textContaining('AWS'), findsNothing);
    expect(find.textContaining('reserved instances'), findsNothing);
    expect(find.textContaining('2,400'), findsNothing);

    expect(find.textContaining('USD 500,000'), findsOneWidget);
    expect(find.text('Runway & Burn'), findsOneWidget);
    expect(find.text('Data-driven analysis'), findsOneWidget);
  });

  testWidgets('tapping suggested prompt chip submits question and renders LLM badge',
      (WidgetTester tester) async {
    final repo = FakeAiAdvisorRepository();

    await tester.pumpWidget(
      MaterialApp(
        home: AiAdvisorScreen(repository: repo),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Analyze my burn rate'));
    await tester.pumpAndSettle();

    expect(repo.advisorCalls, 1);
    expect(repo.lastMessage, 'Analyze my burn rate');
    expect(find.text('Live answer for: Analyze my burn rate'), findsOneWidget);
    expect(find.text('AI-powered'), findsOneWidget);
  });

  testWidgets('submitting custom text sends message to repository',
      (WidgetTester tester) async {
    final repo = FakeAiAdvisorRepository();

    await tester.pumpWidget(
      MaterialApp(
        home: AiAdvisorScreen(repository: repo),
      ),
    );
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'Should we raise a seed round?');
    await tester.tap(find.byIcon(Icons.send));
    await tester.pumpAndSettle();

    expect(repo.advisorCalls, 1);
    expect(repo.lastMessage, 'Should we raise a seed round?');
    expect(find.text('Live answer for: Should we raise a seed round?'), findsOneWidget);
  });

  testWidgets('displays error state and recovers cleanly on Retry',
      (WidgetTester tester) async {
    final repo = FakeAiAdvisorRepository()..shouldThrow = true;

    await tester.pumpWidget(
      MaterialApp(
        home: AiAdvisorScreen(repository: repo),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Retry'), findsOneWidget);

    repo.shouldThrow = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(repo.quickInsightsCalls, 2);
    expect(find.textContaining('USD 500,000'), findsOneWidget);
  });
}
