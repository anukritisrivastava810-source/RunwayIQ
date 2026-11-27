import 'package:flutter/material.dart';
import '../core/auth/token_storage.dart';
import '../features/auth/data/repositories/auth_repository.dart';
import '../features/onboarding/data/repositories/onboarding_repository.dart';
import '../features/onboarding/presentation/onboarding_wrapper.dart';
import 'login_screen.dart';
import 'main_layout.dart';

class SplashScreen extends StatefulWidget {
  final AuthRepository? authRepository;
  final OnboardingRepository? onboardingRepository;
  final Duration splashDelay;

  const SplashScreen({
    super.key,
    this.authRepository,
    this.onboardingRepository,
    this.splashDelay = const Duration(seconds: 3),
  });

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _fadeAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    );
    _fadeAnimation = Tween<double>(begin: 0.0, end: 1.0).animate(_controller);
    
    _controller.forward();
    _initializeAppSession();
  }

  Future<void> _initializeAppSession() async {
    final results = await Future.wait<dynamic>([
      Future<void>.delayed(widget.splashDelay),
      _resolveStartupDestination(),
    ]);

    if (!mounted) return;
    final destination = results[1] as Widget;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => destination),
    );
  }

  Future<Widget> _resolveStartupDestination() async {
    try {
      final token = await TokenStorage.getToken();
      if (token == null || token.isEmpty) {
        return const LoginScreen();
      }

      if (TokenStorage.isTokenExpired(token)) {
        await TokenStorage.clearSession();
        return const LoginScreen();
      }

      final authRepo = widget.authRepository ?? AuthRepository();
      await authRepo.refreshSession();

      final onboardingRepo =
          widget.onboardingRepository ?? OnboardingRepository();
      final isCompleted = await onboardingRepo.isOnboardingCompleted();
      final companyId = await TokenStorage.getCompanyId();

      if (isCompleted || (companyId != null && companyId.isNotEmpty)) {
        return const MainLayout();
      }
      return const OnboardingWrapper();
    } catch (_) {
      await TokenStorage.clearSession();
      return const LoginScreen();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).colorScheme.secondary, // Black background for premium feel
      body: Center(
        child: FadeTransition(
          opacity: _fadeAnimation,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              // Placeholder for Logo
              Container(
                width: 100,
                height: 100,
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primary,
                  borderRadius: BorderRadius.circular(24),
                ),
                child: const Icon(
                  Icons.flight_takeoff,
                  color: Colors.white,
                  size: 50,
                ),
              ),
              const SizedBox(height: 32),
              const Text(
                'RunwayIQ',
                style: TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 16),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 40.0),
                child: Text(
                  'Know how long your startup can survive, grow, and raise.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 16,
                    color: Colors.white70,
                    height: 1.5,
                  ),
                ),
              ),
              const SizedBox(height: 48),
              CircularProgressIndicator(
                valueColor: AlwaysStoppedAnimation<Color>(Theme.of(context).colorScheme.primary),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
