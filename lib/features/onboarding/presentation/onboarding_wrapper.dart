import 'package:flutter/material.dart';
import '../domain/models/onboarding_models.dart';
import '../data/repositories/onboarding_repository.dart';
import '../../company/data/repositories/company_repository.dart';
import '../../dashboard/data/repositories/dashboard_repository.dart';
import '../../ai_advisor/domain/repositories/ai_advisor_repository_interface.dart';
import '../../../core/auth/token_storage.dart';
import '../../../core/network/api_exceptions.dart';
import '../../../screens/dashboard_screen.dart';
import '../../../screens/employees_screen.dart';
import '../../../screens/expenses_screen.dart';
import '../../../screens/funding_screen.dart';
import '../../../screens/main_layout.dart';
import '../../../screens/safe_investment_advisor_screen.dart';
import '../../../screens/treasury_screen.dart';
import 'steps/company_info_step.dart';
import 'steps/financial_setup_step.dart';

class OnboardingWrapper extends StatefulWidget {
  final OnboardingRepository? onboardingRepository;
  final CompanyRepository? companyRepository;
  final DashboardRepository? dashboardRepository;
  final IAiAdvisorRepository? aiAdvisorRepository;

  const OnboardingWrapper({
    super.key,
    this.onboardingRepository,
    this.companyRepository,
    this.dashboardRepository,
    this.aiAdvisorRepository,
  });

  @override
  State<OnboardingWrapper> createState() => _OnboardingWrapperState();
}

class _OnboardingWrapperState extends State<OnboardingWrapper> {
  static const int _totalSteps = 2;

  final PageController _pageController = PageController();
  int _currentIndex = 0;

  final OnboardingData _onboardingData = OnboardingData();
  bool _isSubmitting = false;
  String? _errorMessage;

  OnboardingRepository get _onboardingRepository =>
      widget.onboardingRepository ?? OnboardingRepository();

  void _nextStep() {
    setState(() {
      _errorMessage = null;
    });
    if (_currentIndex < _totalSteps - 1) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    } else {
      _finishOnboarding();
    }
  }

  void _previousStep() {
    setState(() {
      _errorMessage = null;
    });
    if (_currentIndex > 0) {
      _pageController.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    } else {
      Navigator.of(context).maybePop();
    }
  }

  Future<void> _finishOnboarding() async {
    if (_isSubmitting) return;

    if (_onboardingData.company == null) {
      setState(() {
        _errorMessage = 'Company details are required.';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
    });

    try {
      await _onboardingRepository.submitWorkspaceOnboarding(_onboardingData);
      final profile = await TokenStorage.getUserProfile();

      if (!mounted) return;

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Workspace created successfully!')),
      );

      final customScreens = (widget.companyRepository != null || widget.dashboardRepository != null)
          ? [
              DashboardScreen(
                companyRepository: widget.companyRepository,
                dashboardRepository: widget.dashboardRepository,
                aiAdvisorRepository: widget.aiAdvisorRepository,
              ),
              const FundingScreen(),
              const EmployeesScreen(),
              const ExpensesScreen(),
              const TreasuryScreen(),
              SafeInvestmentAdvisorScreen(
                isEmbeddedTab: true,
                onInvestmentAdded: () {
                  TreasuryScreen.notifyDataChanged();
                  DashboardScreen.notifyDataChanged();
                },
              ),
            ]
          : null;

      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (_) => MainLayout(
            screens: customScreens,
            userName: profile.name,
            userEmail: profile.email,
          ),
        ),
        (route) => false,
      );
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = e.message;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.message),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        const msg = 'An unexpected error occurred. Please try again.';
        setState(() {
          _errorMessage = msg;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text(msg),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canGoBack = _currentIndex > 0 || Navigator.of(context).canPop();

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 16.0),
              child: Row(
                children: [
                  if (canGoBack)
                    IconButton(
                      icon: const Icon(Icons.arrow_back),
                      onPressed: _isSubmitting ? null : _previousStep,
                    )
                  else
                    const SizedBox(width: 48),
                  Expanded(
                    child: Column(
                      children: [
                        Text(
                          'Step ${_currentIndex + 1} of $_totalSteps',
                          style: theme.textTheme.labelMedium?.copyWith(
                            color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 6),
                        LinearProgressIndicator(
                          value: (_currentIndex + 1) / _totalSteps,
                          backgroundColor:
                              theme.colorScheme.primary.withValues(alpha: 0.1),
                          valueColor:
                              AlwaysStoppedAnimation<Color>(theme.colorScheme.primary),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 48),
                ],
              ),
            ),
            if (_errorMessage != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24.0),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.error.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: theme.colorScheme.error),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.error_outline, color: theme.colorScheme.error, size: 20),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _errorMessage!,
                          style: TextStyle(color: theme.colorScheme.error),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            Expanded(
              child: PageView(
                controller: _pageController,
                physics: const NeverScrollableScrollPhysics(),
                onPageChanged: (index) {
                  setState(() {
                    _currentIndex = index;
                  });
                },
                children: [
                  CompanyInfoStep(
                    data: _onboardingData,
                    onNext: _nextStep,
                  ),
                  FinancialSetupStep(
                    data: _onboardingData,
                    onNext: _nextStep,
                    isSubmitting: _isSubmitting,
                    buttonText: 'Complete Setup',
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
