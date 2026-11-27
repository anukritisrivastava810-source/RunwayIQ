import 'package:flutter/material.dart';
import 'dashboard_card.dart';

/// Animated shimmer/skeleton placeholder layout matching [DashboardScreen]'s
/// insight card, 2x2 KPI grid, chart card, and recent activity feed.
class DashboardSkeleton extends StatefulWidget {
  const DashboardSkeleton({super.key});

  @override
  State<DashboardSkeleton> createState() => _DashboardSkeletonState();
}

class _DashboardSkeletonState extends State<DashboardSkeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _pulse;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    )..repeat(reverse: true);
    _pulse = Tween<double>(begin: 0.35, end: 0.75).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final baseColor = Theme.of(context).colorScheme.surfaceContainerHighest;

    return AnimatedBuilder(
      animation: _pulse,
      builder: (context, _) {
        final shimmerColor = baseColor.withValues(alpha: _pulse.value);
        return SingleChildScrollView(
          key: const ValueKey('dashboard_skeleton'),
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Insight placeholder card
              DashboardCard(
                child: Row(
                  children: [
                    _SkeletonBox(
                      width: 28,
                      height: 28,
                      radius: 14,
                      color: shimmerColor,
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _SkeletonBox(
                              width: 130, height: 14, color: shimmerColor),
                          const SizedBox(height: 8),
                          _SkeletonBox(
                              width: double.infinity,
                              height: 12,
                              color: shimmerColor),
                          const SizedBox(height: 6),
                          _SkeletonBox(
                              width: 180, height: 12, color: shimmerColor),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // 2x2 KPI metrics grid placeholders
              Row(
                children: [
                  Expanded(child: _MetricSkeletonCard(color: shimmerColor)),
                  const SizedBox(width: 12),
                  Expanded(child: _MetricSkeletonCard(color: shimmerColor)),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: _MetricSkeletonCard(color: shimmerColor)),
                  const SizedBox(width: 12),
                  Expanded(child: _MetricSkeletonCard(color: shimmerColor)),
                ],
              ),
              const SizedBox(height: 24),

              // Chart title & card placeholder
              _SkeletonBox(width: 150, height: 20, color: shimmerColor),
              const SizedBox(height: 12),
              DashboardCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        _SkeletonBox(width: 72, height: 12, color: shimmerColor),
                        _SkeletonBox(width: 64, height: 12, color: shimmerColor),
                        _SkeletonBox(width: 64, height: 12, color: shimmerColor),
                      ],
                    ),
                    const SizedBox(height: 16),
                    _SkeletonBox(
                      width: double.infinity,
                      height: 180,
                      radius: 10,
                      color: shimmerColor,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // Recent activity skeleton
              _SkeletonBox(width: 140, height: 20, color: shimmerColor),
              const SizedBox(height: 12),
              DashboardCard(
                child: Column(
                  children: [
                    _ActivityRowSkeleton(color: shimmerColor),
                    const SizedBox(height: 12),
                    _ActivityRowSkeleton(color: shimmerColor),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _MetricSkeletonCard extends StatelessWidget {
  final Color color;

  const _MetricSkeletonCard({required this.color});

  @override
  Widget build(BuildContext context) {
    return DashboardCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SkeletonBox(width: 88, height: 12, color: color),
          const SizedBox(height: 12),
          _SkeletonBox(width: 100, height: 26, color: color),
          const SizedBox(height: 10),
          _SkeletonBox(width: 72, height: 12, radius: 6, color: color),
        ],
      ),
    );
  }
}

class _ActivityRowSkeleton extends StatelessWidget {
  final Color color;

  const _ActivityRowSkeleton({required this.color});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        _SkeletonBox(width: 36, height: 36, radius: 18, color: color),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _SkeletonBox(width: 140, height: 13, color: color),
              const SizedBox(height: 6),
              _SkeletonBox(width: 80, height: 11, color: color),
            ],
          ),
        ),
        _SkeletonBox(width: 56, height: 14, color: color),
      ],
    );
  }
}

class _SkeletonBox extends StatelessWidget {
  final double width;
  final double height;
  final double radius;
  final Color color;

  const _SkeletonBox({
    required this.width,
    required this.height,
    this.radius = 6,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(radius),
      ),
    );
  }
}
