'use client';

import FleetComplianceMaintenance from '@/components/dashboard/fleet-overview/fleet-compliance-maintenance';
import FleetKpiRow from '@/components/dashboard/fleet-overview/fleet-kpi-row';
import FleetLatestLoads from '@/components/dashboard/fleet-overview/fleet-latest-loads';
import FleetMiniProfitMap from '@/components/dashboard/fleet-overview/fleet-mini-profit-map';
import FleetPendingSettlement from '@/components/dashboard/fleet-overview/fleet-pending-settlement';
import FleetProfitability from '@/components/dashboard/fleet-overview/fleet-profitability';
import FleetRecentDocumentsCard from '@/components/dashboard/fleet-overview/fleet-recent-documents-card';
import FleetRevenueProfit from '@/components/dashboard/fleet-overview/fleet-revenue-profit';
import FleetStatistics from '@/components/dashboard/fleet-overview/fleet-statistics';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';

type ComponentsDashboardFleetOverviewProps = {
    metrics: FleetOverviewMetrics;
    showBreadcrumb?: boolean;
};

const ComponentsDashboardFleetOverview = ({ metrics, showBreadcrumb = true }: ComponentsDashboardFleetOverviewProps) => {
    return (
        <div>
            <div className="fleet-overview">
                <div className="fleet-overview-grid">
                    <div className="fleet-upper min-w-0 max-w-full">
                        <div className="fleet-span-main flex min-w-0 max-w-full flex-col gap-5">
                            <FleetKpiRow metrics={metrics} />
                            <div className="fleet-split">
                                <div className="fleet-span-map">
                                    <FleetMiniProfitMap states={metrics.stateProfits} />
                                </div>
                                <div className="fleet-span-revenue">
                                    <FleetRevenueProfit metrics={metrics} />
                                </div>
                                <div className="fleet-span-stats">
                                    <FleetStatistics metrics={metrics} />
                                </div>
                            </div>
                            <div className="fleet-docs-compliance-row">
                                <FleetRecentDocumentsCard items={metrics.recentDocuments} />
                                <FleetComplianceMaintenance rows={metrics.complianceMaintenance} />
                            </div>
                        </div>

                        <div className="fleet-span-side flex min-w-0 max-w-full flex-col gap-5 overflow-hidden">
                            <FleetProfitability metrics={metrics} />
                            <FleetPendingSettlement summary={metrics.pendingSettlement} />
                        </div>
                    </div>

                    <div className="fleet-span-full w-full min-w-0 max-w-full overflow-hidden">
                        <FleetLatestLoads metrics={metrics} />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ComponentsDashboardFleetOverview;
