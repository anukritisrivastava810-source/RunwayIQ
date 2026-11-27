/// Department-level payroll distribution item returned by GET /api/v1/dashboard.
class DepartmentPayrollBreakdown {
  final String department;
  final int employeeCount;
  final double monthlyPayroll;
  final double sharePercent;

  const DepartmentPayrollBreakdown({
    required this.department,
    required this.employeeCount,
    required this.monthlyPayroll,
    required this.sharePercent,
  });

  factory DepartmentPayrollBreakdown.fromJson(Map<String, dynamic> json) {
    double parseNum(dynamic v) {
      if (v == null) return 0.0;
      if (v is num) return v.toDouble();
      return double.tryParse(v.toString()) ?? 0.0;
    }

    return DepartmentPayrollBreakdown(
      department: json['department']?.toString() ?? 'Unassigned',
      employeeCount: (json['employeeCount'] as num?)?.toInt() ?? 0,
      monthlyPayroll: parseNum(json['monthlyPayroll']),
      sharePercent: parseNum(json['sharePercent']),
    );
  }

  Map<String, dynamic> toJson() => {
        'department': department,
        'employeeCount': employeeCount,
        'monthlyPayroll': monthlyPayroll,
        'sharePercent': sharePercent,
      };
}

/// Expense-category breakdown item returned by GET /api/v1/dashboard.
class ExpenseCategoryBreakdown {
  final String category;
  final int expenseCount;
  final double monthlyTotal;
  final double sharePercent;

  const ExpenseCategoryBreakdown({
    required this.category,
    required this.expenseCount,
    required this.monthlyTotal,
    required this.sharePercent,
  });

  String get displayCategory {
    switch (category.toUpperCase()) {
      case 'CLOUD':
        return 'Cloud';
      case 'PAYROLL':
        return 'Payroll';
      case 'MARKETING':
        return 'Marketing';
      case 'OFFICE':
        return 'Office';
      case 'SOFTWARE':
        return 'Software';
      case 'LEGAL':
        return 'Legal';
      case 'TRAVEL':
        return 'Travel';
      case 'OTHER':
        return 'Other';
      default:
        if (category.isEmpty) return 'Other';
        return category[0].toUpperCase() + category.substring(1).toLowerCase();
    }
  }

  factory ExpenseCategoryBreakdown.fromJson(Map<String, dynamic> json) {
    double parseNum(dynamic v) {
      if (v == null) return 0.0;
      if (v is num) return v.toDouble();
      return double.tryParse(v.toString()) ?? 0.0;
    }

    return ExpenseCategoryBreakdown(
      category: json['category']?.toString() ?? 'OTHER',
      expenseCount: (json['expenseCount'] as num?)?.toInt() ?? 0,
      monthlyTotal: parseNum(json['monthlyTotal'] ?? json['total']),
      sharePercent: parseNum(json['sharePercent']),
    );
  }

  Map<String, dynamic> toJson() => {
        'category': category,
        'expenseCount': expenseCount,
        'monthlyTotal': monthlyTotal,
        'sharePercent': sharePercent,
      };
}

/// Activity item for dashboard recent activity feed.
class DashboardActivityItem {
  final String title;
  final String subtitle;
  final String trailing;
  final bool isPositive;
  final DateTime date;

  const DashboardActivityItem({
    required this.title,
    required this.subtitle,
    required this.trailing,
    required this.isPositive,
    required this.date,
  });

  factory DashboardActivityItem.fromJson(Map<String, dynamic> json) {
    return DashboardActivityItem(
      title: json['title'] as String? ?? '',
      subtitle: json['subtitle'] as String? ?? '',
      trailing: json['trailing'] as String? ?? '',
      isPositive: json['isPositive'] as bool? ?? false,
      date: json['date'] != null
          ? DateTime.tryParse(json['date'].toString()) ?? DateTime.now()
          : DateTime.now(),
    );
  }

  Map<String, dynamic> toJson() => {
        'title': title,
        'subtitle': subtitle,
        'trailing': trailing,
        'isPositive': isPositive,
        'date': date.toIso8601String(),
      };
}

/// Summary metrics returned by GET /api/v1/dashboard for a company.
class DashboardData {
  final double totalRaised;
  final double availableCash;
  final double monthlyPayroll;
  final double monthlyExpenses;
  final double monthlyBurn;
  final int? runwayMonths;
  final int totalEmployees;
  final int departmentCount;
  final int totalInvestors;
  final double portfolioValue;
  final double totalEquityDiluted;
  final double averageMonthlyExpense;
  final double cashRemainingAfterPayroll;
  final Map<String, dynamic>? treasurySummary;
  final List<DashboardActivityItem> recentActivities;
  final List<DepartmentPayrollBreakdown> departmentPayrollBreakdown;
  final List<ExpenseCategoryBreakdown> expenseCategoryBreakdown;

  const DashboardData({
    required this.totalRaised,
    required this.availableCash,
    required this.monthlyPayroll,
    required this.monthlyExpenses,
    required this.monthlyBurn,
    this.runwayMonths,
    this.totalEmployees = 0,
    this.departmentCount = 0,
    this.totalInvestors = 0,
    this.portfolioValue = 0.0,
    this.totalEquityDiluted = 0.0,
    this.averageMonthlyExpense = 0.0,
    this.cashRemainingAfterPayroll = 0.0,
    this.treasurySummary,
    this.recentActivities = const [],
    this.departmentPayrollBreakdown = const [],
    this.expenseCategoryBreakdown = const [],
  });

  factory DashboardData.fromJson(Map<String, dynamic> json) {
    double parseDouble(dynamic val) {
      if (val == null) return 0.0;
      if (val is num) return val.toDouble();
      return double.tryParse(val.toString()) ?? 0.0;
    }

    final burn = parseDouble(json['monthlyBurn'] ?? json['monthlyBurnRate']);

    int? parseRunway(dynamic val) {
      if (burn <= 0) return null;
      if (val == null) return null;
      if (val is num) {
        if (val.isInfinite || val.isNaN || val < 0) return null;
        return val.round();
      }
      final s = val.toString().toLowerCase();
      if (s == 'infinity' || s == 'nan' || s == 'null') return null;
      final parsed = num.tryParse(s);
      if (parsed == null || parsed.isInfinite || parsed.isNaN || parsed < 0) {
        return null;
      }
      return parsed.round();
    }

    final activitiesList = json['recentActivities'];
    List<DashboardActivityItem> activities = [];
    if (activitiesList is List) {
      activities = activitiesList
          .whereType<Map<String, dynamic>>()
          .map((item) => DashboardActivityItem.fromJson(item))
          .toList();
    }

    final deptList = json['departmentPayrollBreakdown'];
    List<DepartmentPayrollBreakdown> deptBreakdowns = [];
    if (deptList is List) {
      deptBreakdowns = deptList
          .whereType<Map<String, dynamic>>()
          .map((item) => DepartmentPayrollBreakdown.fromJson(item))
          .toList();
    }

    final expList = json['expenseCategoryBreakdown'];
    List<ExpenseCategoryBreakdown> expBreakdowns = [];
    if (expList is List) {
      expBreakdowns = expList
          .whereType<Map<String, dynamic>>()
          .map((item) => ExpenseCategoryBreakdown.fromJson(item))
          .toList();
    }

    return DashboardData(
      totalRaised:
          parseDouble(json['totalRaised'] ?? json['totalFundingRaised']),
      availableCash:
          parseDouble(json['availableCash'] ?? json['currentCash']),
      monthlyPayroll: parseDouble(json['monthlyPayroll']),
      monthlyExpenses: parseDouble(json['monthlyExpenses']),
      monthlyBurn: burn,
      runwayMonths:
          parseRunway(json['runwayMonths'] ?? json['remainingRunwayMonths']),
      totalEmployees: (json['totalEmployees'] as num?)?.toInt() ?? 0,
      departmentCount: (json['departmentCount'] as num?)?.toInt() ?? 0,
      totalInvestors: (json['totalInvestors'] as num?)?.toInt() ?? 0,
      portfolioValue: parseDouble(
        json['portfolioValue'] ?? json['treasurySummary']?['portfolioValue'],
      ),
      totalEquityDiluted: parseDouble(json['totalEquityDiluted']),
      averageMonthlyExpense: parseDouble(json['averageMonthlyExpense']),
      cashRemainingAfterPayroll:
          parseDouble(json['cashRemainingAfterPayroll']),
      treasurySummary: json['treasurySummary'] is Map<String, dynamic>
          ? json['treasurySummary'] as Map<String, dynamic>
          : null,
      recentActivities: activities,
      departmentPayrollBreakdown: deptBreakdowns,
      expenseCategoryBreakdown: expBreakdowns,
    );
  }

  Map<String, dynamic> toJson() => {
        'totalRaised': totalRaised,
        'availableCash': availableCash,
        'monthlyPayroll': monthlyPayroll,
        'monthlyExpenses': monthlyExpenses,
        'monthlyBurn': monthlyBurn,
        'runwayMonths': runwayMonths,
        'totalEmployees': totalEmployees,
        'departmentCount': departmentCount,
        'totalInvestors': totalInvestors,
        'portfolioValue': portfolioValue,
        'totalEquityDiluted': totalEquityDiluted,
        'averageMonthlyExpense': averageMonthlyExpense,
        'cashRemainingAfterPayroll': cashRemainingAfterPayroll,
        if (treasurySummary != null) 'treasurySummary': treasurySummary,
        'recentActivities': recentActivities.map((a) => a.toJson()).toList(),
        'departmentPayrollBreakdown':
            departmentPayrollBreakdown.map((d) => d.toJson()).toList(),
        'expenseCategoryBreakdown':
            expenseCategoryBreakdown.map((e) => e.toJson()).toList(),
      };
}
