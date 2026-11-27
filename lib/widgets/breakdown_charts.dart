import 'dart:math';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import '../features/dashboard/domain/models/dashboard_data.dart';
import 'dashboard_card.dart';

const List<Color> _breakdownPalette = [
  Color(0xFF4F46E5), // Indigo
  Color(0xFF0D9488), // Teal
  Color(0xFFD97706), // Amber
  Color(0xFF2563EB), // Blue
  Color(0xFFDB2777), // Pink
  Color(0xFF059669), // Emerald
  Color(0xFF7C3AED), // Violet
  Color(0xFF64748B), // Slate
];

String _currencySymbol(String currency) {
  switch (currency.toUpperCase()) {
    case 'INR':
      return '₹';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'SGD':
      return 'S\$';
    case 'AED':
      return 'AED ';
    case 'USD':
    default:
      return '\$';
  }
}

String _formatCompactCurrency(double amount, String currency) {
  final symbol = _currencySymbol(currency);
  final absVal = amount.abs();
  final prefix = amount < 0 ? '-' : '';
  if (absVal >= 1000000) {
    return '$prefix$symbol${(absVal / 1000000).toStringAsFixed(1)}M';
  }
  if (absVal >= 1000) {
    return '$prefix$symbol${(absVal / 1000).toStringAsFixed(1)}k';
  }
  return '$prefix$symbol${absVal.toStringAsFixed(0)}';
}

/// Interactive bar-chart visualization of monthly payroll grouped by department.
class DepartmentPayrollChart extends StatefulWidget {
  final List<DepartmentPayrollBreakdown> items;
  final String currency;

  const DepartmentPayrollChart({
    super.key,
    required this.items,
    this.currency = 'USD',
  });

  @override
  State<DepartmentPayrollChart> createState() => _DepartmentPayrollChartState();
}

class _DepartmentPayrollChartState extends State<DepartmentPayrollChart> {
  int _touchedIndex = -1;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final items = widget.items;

    return DashboardCard(
      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 20.0),
      child: items.isEmpty
          ? _buildEmptyState(
              theme,
              icon: Icons.groups_outlined,
              title: 'No active employee payroll recorded',
              subtitle:
                  'Add active employees to view monthly payroll distribution by department.',
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  height: 190,
                  child: _buildBarChart(theme, items),
                ),
                const SizedBox(height: 16),
                const Divider(height: 1),
                const SizedBox(height: 12),
                ...items.asMap().entries.map((entry) {
                  final idx = entry.key;
                  final item = entry.value;
                  final color =
                      _breakdownPalette[idx % _breakdownPalette.length];
                  final isSelected = idx == _touchedIndex;
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4.0),
                    child: Row(
                      children: [
                        Container(
                          width: 10,
                          height: 10,
                          decoration: BoxDecoration(
                            color: color,
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            '${item.department} (${item.employeeCount})',
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: isSelected
                                  ? FontWeight.w700
                                  : FontWeight.w500,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        Text(
                          _formatCompactCurrency(
                              item.monthlyPayroll, widget.currency),
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(width: 8),
                        SizedBox(
                          width: 48,
                          child: Text(
                            '${item.sharePercent.toStringAsFixed(1)}%',
                            textAlign: TextAlign.right,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.onSurface
                                  .withValues(alpha: 0.65),
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ],
            ),
    );
  }

  Widget _buildBarChart(
      ThemeData theme, List<DepartmentPayrollBreakdown> items) {
    final maxVal = items.fold<double>(
      0.0,
      (prev, e) => max(prev, e.monthlyPayroll),
    );
    final maxY = maxVal > 0 ? maxVal * 1.25 : 1000.0;
    final symbol = _currencySymbol(widget.currency);

    return BarChart(
      BarChartData(
        maxY: maxY,
        gridData: FlGridData(
          show: true,
          drawVerticalLine: false,
          horizontalInterval: maxY / 4,
          getDrawingHorizontalLine: (v) => FlLine(
            color: theme.colorScheme.outlineVariant.withValues(alpha: 0.35),
            strokeWidth: 1,
            dashArray: [4, 4],
          ),
        ),
        borderData: FlBorderData(show: false),
        barTouchData: BarTouchData(
          enabled: true,
          touchCallback: (event, response) {
            setState(() {
              if (!event.isInterestedForInteractions ||
                  response == null ||
                  response.spot == null) {
                _touchedIndex = -1;
                return;
              }
              _touchedIndex = response.spot!.touchedBarGroupIndex;
            });
          },
          touchTooltipData: BarTouchTooltipData(
            getTooltipColor: (_) => theme.colorScheme.surfaceContainerHighest,
            getTooltipItem: (group, groupIndex, rod, rodIndex) {
              final item = items[group.x];
              return BarTooltipItem(
                '${item.department}\n'
                '${_formatCompactCurrency(item.monthlyPayroll, widget.currency)}/mo '
                '(${item.sharePercent.toStringAsFixed(1)}%)',
                TextStyle(
                  color: theme.colorScheme.onSurface,
                  fontWeight: FontWeight.w600,
                  fontSize: 11,
                ),
              );
            },
          ),
        ),
        titlesData: FlTitlesData(
          topTitles:
              const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles:
              const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 48,
              interval: maxY / 4,
              getTitlesWidget: (value, meta) => SideTitleWidget(
                meta: meta,
                child: Text(
                  value == 0
                      ? '${symbol}0'
                      : _formatCompactCurrency(value, widget.currency),
                  style: TextStyle(
                    fontSize: 10,
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                  ),
                ),
              ),
            ),
          ),
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 28,
              getTitlesWidget: (value, meta) {
                final idx = value.toInt();
                if (idx < 0 || idx >= items.length) {
                  return const SizedBox.shrink();
                }
                final label = items[idx].department;
                final shortLabel =
                    label.length > 8 ? '${label.substring(0, 7)}…' : label;
                return SideTitleWidget(
                  meta: meta,
                  child: Text(
                    shortLabel,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w500,
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.75),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
        barGroups: items.asMap().entries.map((entry) {
          final idx = entry.key;
          final item = entry.value;
          final color = _breakdownPalette[idx % _breakdownPalette.length];
          final isTouched = idx == _touchedIndex;
          return BarChartGroupData(
            x: idx,
            barRods: [
              BarChartRodData(
                toY: item.monthlyPayroll,
                color: isTouched ? color.withValues(alpha: 0.8) : color,
                width: items.length > 4 ? 18 : 26,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(6),
                ),
              ),
            ],
          );
        }).toList(),
      ),
    );
  }
}

/// Interactive donut-chart visualization of normalized monthly expenses by category.
class ExpenseCategoryChart extends StatefulWidget {
  final List<ExpenseCategoryBreakdown> items;
  final String currency;

  const ExpenseCategoryChart({
    super.key,
    required this.items,
    this.currency = 'USD',
  });

  @override
  State<ExpenseCategoryChart> createState() => _ExpenseCategoryChartState();
}

class _ExpenseCategoryChartState extends State<ExpenseCategoryChart> {
  int _touchedIndex = -1;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final items = widget.items;
    final totalMonthly =
        items.fold<double>(0.0, (sum, item) => sum + item.monthlyTotal);

    return DashboardCard(
      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 20.0),
      child: items.isEmpty
          ? _buildEmptyState(
              theme,
              icon: Icons.pie_chart_outline_rounded,
              title: 'No expense categories recorded',
              subtitle:
                  'Record expenses to see normalized monthly spending across categories.',
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  height: 190,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      PieChart(
                        PieChartData(
                          pieTouchData: PieTouchData(
                            touchCallback: (event, response) {
                              setState(() {
                                if (!event.isInterestedForInteractions ||
                                    response == null ||
                                    response.touchedSection == null) {
                                  _touchedIndex = -1;
                                  return;
                                }
                                _touchedIndex = response
                                    .touchedSection!.touchedSectionIndex;
                              });
                            },
                          ),
                          sectionsSpace: 2,
                          centerSpaceRadius: 48,
                          sections: items.asMap().entries.map((entry) {
                            final idx = entry.key;
                            final item = entry.value;
                            final isTouched = idx == _touchedIndex;
                            final color = _breakdownPalette[
                                idx % _breakdownPalette.length];
                            return PieChartSectionData(
                              color: color,
                              value: item.monthlyTotal > 0
                                  ? item.monthlyTotal
                                  : 0.01,
                              title: item.sharePercent >= 10
                                  ? '${item.sharePercent.round()}%'
                                  : '',
                              radius: isTouched ? 42 : 34,
                              titleStyle: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            _touchedIndex >= 0 && _touchedIndex < items.length
                                ? items[_touchedIndex].displayCategory
                                : 'Monthly',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: theme.colorScheme.onSurface
                                  .withValues(alpha: 0.65),
                            ),
                          ),
                          Text(
                            _formatCompactCurrency(
                              _touchedIndex >= 0 &&
                                      _touchedIndex < items.length
                                  ? items[_touchedIndex].monthlyTotal
                                  : totalMonthly,
                              widget.currency,
                            ),
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                const Divider(height: 1),
                const SizedBox(height: 12),
                ...items.asMap().entries.map((entry) {
                  final idx = entry.key;
                  final item = entry.value;
                  final color =
                      _breakdownPalette[idx % _breakdownPalette.length];
                  final isSelected = idx == _touchedIndex;
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4.0),
                    child: Row(
                      children: [
                        Container(
                          width: 10,
                          height: 10,
                          decoration: BoxDecoration(
                            color: color,
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            item.displayCategory,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: isSelected
                                  ? FontWeight.w700
                                  : FontWeight.w500,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        Text(
                          '${_formatCompactCurrency(item.monthlyTotal, widget.currency)}/mo',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(width: 8),
                        SizedBox(
                          width: 48,
                          child: Text(
                            '${item.sharePercent.toStringAsFixed(1)}%',
                            textAlign: TextAlign.right,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.onSurface
                                  .withValues(alpha: 0.65),
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ],
            ),
    );
  }
}

Widget _buildEmptyState(
  ThemeData theme, {
  required IconData icon,
  required String title,
  required String subtitle,
}) {
  return SizedBox(
    height: 140,
    child: Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            icon,
            size: 36,
            color: theme.colorScheme.onSurface.withValues(alpha: 0.3),
          ),
          const SizedBox(height: 8),
          Text(
            title,
            style: theme.textTheme.titleSmall?.copyWith(
              color: theme.colorScheme.onSurface.withValues(alpha: 0.75),
              fontWeight: FontWeight.w600,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
            ),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    ),
  );
}
