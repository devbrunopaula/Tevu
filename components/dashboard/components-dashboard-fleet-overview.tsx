'use client';

import { FleetDashboardPeriodPicker, FleetDashboardPeriodProvider } from '@/components/dashboard/fleet-overview/fleet-dashboard-period';
import FleetComplianceMaintenance from '@/components/dashboard/fleet-overview/fleet-compliance-maintenance';
import FleetKpiRow from '@/components/dashboard/fleet-overview/fleet-kpi-row';
import FleetLatestLoads from '@/components/dashboard/fleet-overview/fleet-latest-loads';
import FleetMiniProfitMap from '@/components/dashboard/fleet-overview/fleet-mini-profit-map';
import FleetPendingSettlement from '@/components/dashboard/fleet-overview/fleet-pending-settlement';
import FleetProfitability from '@/components/dashboard/fleet-overview/fleet-profitability';
import FleetRecentDocumentsCard from '@/components/dashboard/fleet-overview/fleet-recent-documents-card';
import FleetRevenueProfit from '@/components/dashboard/fleet-overview/fleet-revenue-profit';
import FleetStatistics from '@/components/dashboard/fleet-overview/fleet-statistics';
import { DriverHosCards, TruckPositionList } from '@/components/integrations/motive-live-panels';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { DriverHosClock, TruckPosition } from '@/lib/integrations/motive/live';

type ComponentsDashboardFleetOverviewProps = {
    metrics: FleetOverviewMetrics;
    showBreadcrumb?: boolean;
    truckPositions?: TruckPosition[];
    driverHos?: DriverHosClock[];
};

const ComponentsDashboardFleetOverview = ({ metrics, showBreadcrumb = true, truckPositions = [], driverHos = [] }: ComponentsDashboardFleetOverviewProps) => {
    return (
        <FleetDashboardPeriodProvider>
            <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-black dark:text-white-light">Fleet Overview</h2>
                    <FleetDashboardPeriodPicker />
                </div>
                <div className="fleet-overview">
                    <div className="fleet-overview-grid">
                    <div className="fleet-upper min-w-0 max-w-full">
                        <div className="fleet-span-main min-w-0 max-w-full">
                            <FleetKpiRow metrics={metrics} />
                            <div className="fleet-split">
                                <div className="fleet-span-map">
                                    <FleetMiniProfitMap states={metrics.stateProfits} />
                                    <TruckPositionList positions={truckPositions} />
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

                        <div className="fleet-span-side min-w-0 max-w-full overflow-hidden">
                            <FleetProfitability metrics={metrics} />
                            <FleetPendingSettlement summary={metrics.pendingSettlement} />
                        </div>
                    </div>

                    <div className="fleet-span-full w-full min-w-0 max-w-full overflow-hidden">
                        <DriverHosCards clocks={driverHos} />
                        <FleetLatestLoads metrics={metrics} />
                    </div>
                    </div>
                </div>
            </div>
        </FleetDashboardPeriodProvider>
    );
};

export default ComponentsDashboardFleetOverview;
