'use client';

import FleetComplianceAlerts from '@/components/dashboard/fleet-overview/fleet-compliance-alerts';
import FleetKpiRow from '@/components/dashboard/fleet-overview/fleet-kpi-row';
import FleetLatestLoads from '@/components/dashboard/fleet-overview/fleet-latest-loads';
import FleetLiveTracking from '@/components/dashboard/fleet-overview/fleet-live-tracking';
import FleetProfitability from '@/components/dashboard/fleet-overview/fleet-profitability';
import FleetRecentDocuments from '@/components/dashboard/fleet-overview/fleet-recent-documents';
import { useTranslation } from '@/components/i18n/use-translation';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import Link from 'next/link';

type ComponentsDashboardFleetOverviewProps = {
    metrics: FleetOverviewMetrics;
    showBreadcrumb?: boolean;
};

const ComponentsDashboardFleetOverview = ({ metrics, showBreadcrumb = true }: ComponentsDashboardFleetOverviewProps) => {
    const { t } = useTranslation();

    return (
        <div>
            <ul className={`flex space-x-2 rtl:space-x-reverse ${showBreadcrumb ? '' : 'invisible'}`} aria-hidden={showBreadcrumb ? undefined : true}>
                <li>
                    <Link href="/" className="text-primary hover:underline">
                        {t('dashboard')}
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-1 rtl:before:ml-1">
                    <span>{t('fleet_overview')}</span>
                </li>
            </ul>

            <div className="grid grid-cols-1 items-stretch gap-5 pt-5 xl:grid-cols-12">
                <div className="order-1 min-w-0 xl:col-span-8 xl:col-start-1 xl:row-start-1">
                    <FleetKpiRow metrics={metrics} loadsSparkSource={metrics.totalLoads.sparkline} />
                </div>

                <div className="order-2 min-w-0 xl:col-span-4 xl:col-start-9 xl:row-span-3 xl:row-start-1">
                    <FleetProfitability metrics={metrics} showDocuments />
                </div>

                <div className="order-3 min-w-0 xl:col-span-8 xl:col-start-1 xl:row-start-2">
                    <div className="grid h-full grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
                        <div className="min-w-0 xl:col-span-7">
                            <FleetLiveTracking metrics={metrics} />
                        </div>
                        <div className="min-w-0 xl:col-span-5">
                            <FleetComplianceAlerts metrics={metrics} />
                        </div>
                    </div>
                </div>

                <div className="order-5 min-w-0 xl:col-span-8 xl:col-start-1 xl:row-start-3">
                    <FleetLatestLoads metrics={metrics} />
                </div>

                <div className="panel order-6 min-w-0 !rounded-2xl !p-5 xl:hidden">
                    <h6 className="mb-3 text-sm font-semibold text-black dark:text-white-light">Recent Documents</h6>
                    <FleetRecentDocuments items={metrics.recentDocuments} />
                </div>
            </div>
        </div>
    );
};

export default ComponentsDashboardFleetOverview;
