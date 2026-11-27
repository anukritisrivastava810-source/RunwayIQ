import 'package:shared_preferences/shared_preferences.dart';
import '../../../../core/auth/token_storage.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_exceptions.dart';
import '../../domain/models/onboarding_models.dart';

class OnboardingRepository {
  static final OnboardingRepository _instance = OnboardingRepository._internal();

  factory OnboardingRepository({ApiClient? apiClient}) =>
      apiClient == null ? _instance : OnboardingRepository._internal(apiClient: apiClient);

  OnboardingRepository._internal({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  final ApiClient _apiClient;
  static const String _onboardingCompletedKey = 'onboarding_completed';

  OnboardingData? currentData;

  Future<bool> isOnboardingCompleted() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_onboardingCompletedKey) ?? false;
  }

  Future<void> markCompleted() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_onboardingCompletedKey, true);
  }

  Future<void> completeOnboarding(OnboardingData data) async {
    currentData = data;
    await markCompleted();
  }

  /// Submits the 2-step workspace onboarding payload to POST /company/onboarding,
  /// persisting the returned JWT session, companyId, and user profile in [TokenStorage].
  Future<Map<String, dynamic>> submitWorkspaceOnboarding(OnboardingData data) async {
    final company = data.company;
    if (company == null) {
      throw ValidationException('Company details are required.');
    }

    final financials = data.financials;

    try {
      final response = await _apiClient.post(
        '/company/onboarding',
        data: {
          'company': {
            'name': company.name.trim(),
            'industry': company.industry,
            'stage': _stageToEnum(company.stage),
            'country': company.country,
            'currency': company.currency,
          },
          if (company.email != null && company.email!.trim().isNotEmpty)
            'account': {
              'email': company.email!.trim(),
              if (company.password != null && company.password!.isNotEmpty)
                'password': company.password,
              'name': company.name.trim(),
            },
          'financialSetup': {
            'currentCash': financials?.currentCash ?? 0.0,
            'monthlyRevenue': financials?.monthlyRevenue ?? 0.0,
            'monthlyExpenses': financials?.monthlyExpenses ?? 0.0,
            'monthlyPayroll': financials?.payroll ?? 0.0,
          },
        },
      );

      final result = _extractMap(response);
      final token = result['token'] as String?;
      final user = result['user'] as Map<String, dynamic>?;
      final companyJson = result['company'] as Map<String, dynamic>?;
      final companyId =
          (companyJson?['id'] as String?) ?? (user?['companyId'] as String?);

      if (companyId == null || companyId.isEmpty) {
        throw UnknownException('Company was created but no ID was returned from the server.');
      }

      if (token != null && token.isNotEmpty) {
        await TokenStorage.saveSession(token, companyId);
      } else {
        await TokenStorage.saveCompanyId(companyId);
      }

      final resolvedEmail = (user?['email'] as String?) ?? company.email?.trim();
      final resolvedFirst = user?['firstName'] as String?;
      final resolvedLast = user?['lastName'] as String?;
      final resolvedName = (user?['name'] as String?) ??
          ((resolvedFirst == null && resolvedLast == null) ? company.name.trim() : null);

      await TokenStorage.saveUserProfile(
        name: resolvedName,
        firstName: resolvedFirst,
        lastName: resolvedLast,
        email: resolvedEmail,
      );

      currentData = data;
      await markCompleted();
      return result;
    } on ApiException {
      rethrow;
    } catch (e) {
      throw UnknownException(e.toString());
    }
  }

  String _stageToEnum(String uiStage) {
    switch (uiStage) {
      case 'Idea':
      case 'Bootstrapped':
        return 'IDEA';
      case 'Pre-seed':
        return 'PRE_SEED';
      case 'Seed':
        return 'SEED';
      case 'Series A':
        return 'SERIES_A';
      case 'Series B':
        return 'SERIES_B';
      case 'Series C':
      case 'Series C+':
        return 'SERIES_C';
      case 'Growth':
        return 'GROWTH';
      case 'IPO':
        return 'IPO';
      default:
        return 'PRE_SEED';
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

  // Helper methods preserved for compatibility
  bool get hasEmployees => (currentData?.team?.teamSize ?? 0) > 1;
  bool get hasFunding => currentData?.funding?.hasRaised ?? false;
  bool get hasTreasury => currentData?.treasury?.hasInvestments ?? false;
  bool get hasExpenses => (currentData?.financials?.monthlyExpenses ?? 0) > 0;
}
