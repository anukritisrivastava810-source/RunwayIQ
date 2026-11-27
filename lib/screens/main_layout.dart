import 'package:flutter/material.dart';
import '../core/auth/token_storage.dart';
import 'dashboard_screen.dart';
import 'funding_screen.dart';
import 'employees_screen.dart';
import 'expenses_screen.dart';
import 'treasury_screen.dart';
import 'safe_investment_advisor_screen.dart';
import 'profile_screen.dart';

class MainLayout extends StatefulWidget {
  final List<Widget>? screens;
  final String? userName;
  final String? userEmail;

  const MainLayout({
    super.key,
    this.screens,
    this.userName,
    this.userEmail,
  });

  @override
  State<MainLayout> createState() => _MainLayoutState();
}

class _MainLayoutState extends State<MainLayout> {
  static const List<String> _tabTitles = [
    'Dashboard',
    'Funding',
    'Employees',
    'Expenses',
    'Treasury',
    'Investment Advisor',
  ];

  int _currentIndex = 0;
  String _initials = 'U';

  late final List<Widget> _screens;

  void _handleInvestmentAddedFromAdvisor() {
    TreasuryScreen.notifyDataChanged();
    DashboardScreen.notifyDataChanged();
  }

  void _switchToInvestTab() {
    setState(() {
      _currentIndex = 5;
    });
  }

  @override
  void initState() {
    super.initState();
    if (widget.screens != null) {
      final provided = List<Widget>.from(widget.screens!);
      if (provided.length == 5) {
        provided.add(
          SafeInvestmentAdvisorScreen(
            isEmbeddedTab: true,
            onInvestmentAdded: _handleInvestmentAddedFromAdvisor,
          ),
        );
      }
      _screens = provided;
    } else {
      _screens = [
        const DashboardScreen(),
        const FundingScreen(),
        const EmployeesScreen(),
        const ExpensesScreen(),
        TreasuryScreen(onOpenAdvisorTab: _switchToInvestTab),
        SafeInvestmentAdvisorScreen(
          isEmbeddedTab: true,
          onInvestmentAdded: _handleInvestmentAddedFromAdvisor,
        ),
      ];
    }

    if (widget.userName != null || widget.userEmail != null) {
      _initials = TokenStorage.deriveInitials(
        name: widget.userName,
        email: widget.userEmail,
      );
    } else {
      _loadUserInitials();
    }
  }

  Future<void> _loadUserInitials() async {
    final initials = await TokenStorage.getUserInitials();
    if (mounted) {
      setState(() {
        _initials = initials;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final safeTitleIndex = _currentIndex.clamp(0, _tabTitles.length - 1);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _tabTitles[safeTitleIndex],
          style: theme.textTheme.titleLarge,
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.notifications_none),
            onPressed: () {},
          ),
          Padding(
            padding: const EdgeInsets.only(right: 16.0, left: 8.0),
            child: GestureDetector(
              onTap: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => ProfileScreen(
                      userName: widget.userName,
                      userEmail: widget.userEmail,
                    ),
                  ),
                );
                if (widget.userName == null && widget.userEmail == null) {
                  _loadUserInitials();
                }
              },
              child: CircleAvatar(
                backgroundColor: theme.colorScheme.primary.withValues(alpha: 0.1),
                radius: 18,
                child: Text(
                  _initials,
                  style: TextStyle(
                    color: theme.colorScheme.primary,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
      body: IndexedStack(
        index: _currentIndex,
        children: _screens,
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.05),
              blurRadius: 20,
              offset: const Offset(0, -5),
            ),
          ],
        ),
        child: BottomNavigationBar(
          type: BottomNavigationBarType.fixed,
          selectedFontSize: 11,
          unselectedFontSize: 11,
          currentIndex: _currentIndex,
          onTap: (index) {
            if (index == 0) {
              DashboardScreen.notifyDataChanged();
            }
            setState(() {
              _currentIndex = index;
            });
          },
          items: const [
            BottomNavigationBarItem(
              icon: Icon(Icons.home_outlined),
              activeIcon: Icon(Icons.home_filled),
              label: 'Dashboard',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.account_balance_wallet_outlined),
              activeIcon: Icon(Icons.account_balance_wallet),
              label: 'Funding',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.people_outline),
              activeIcon: Icon(Icons.people),
              label: 'Employees',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.receipt_long_outlined),
              activeIcon: Icon(Icons.receipt_long),
              label: 'Expenses',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.show_chart),
              activeIcon: Icon(Icons.stacked_line_chart),
              label: 'Treasury',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.candlestick_chart_outlined),
              activeIcon: Icon(Icons.candlestick_chart),
              label: 'Invest',
            ),
          ],
        ),
      ),
    );
  }
}
