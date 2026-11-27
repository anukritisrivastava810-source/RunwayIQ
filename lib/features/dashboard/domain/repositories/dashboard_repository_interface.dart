import '../models/burn_trend.dart';
import '../models/dashboard_data.dart';

abstract class IDashboardRepository {
  Future<BurnTrendResponse> getBurnTrend(String companyId, {int months = 6});
  Future<DashboardData> getDashboardData(String companyId);
}
