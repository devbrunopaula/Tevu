'use client';

import FleetKpiRow from '@/components/dashboard/fleet-overview/fleet-kpi-row';
import FleetLatestLoads from '@/components/dashboard/fleet-overview/fleet-latest-loads';
import FleetMiniProfitMap from '@/components/dashboard/fleet-overview/fleet-mini-profit-map';
import FleetProfitability from '@/components/dashboard/fleet-overview/fleet-profitability';
import FleetRecentDocuments from '@/components/dashboard/fleet-overview/fleet-recent-documents';
import FleetStatistics from '@/components/dashboard/fleet-overview/fleet-statistics';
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

            <div className="grid grid-cols-1 gap-5 pt-5 lg:grid-cols-12">
                <div className="lg:col-span-8">
                    <FleetKpiRow metrics={metrics} loadsSparkSource={metrics.totalLoads.sparkline} />
                </div>

                <div className="lg:col-span-4 lg:row-span-3">
                    <FleetProfitability metrics={metrics} showDocuments />
                </div>

                <div className="lg:col-span-8">
                    <div className="grid h-full grid-cols-1 gap-5 lg:grid-cols-12">
                        <div className="lg:col-span-7">
                            <FleetMiniProfitMap states={metrics.stateProfits} />
                        </div>
                        <div className="lg:col-span-5">
                            <FleetStatistics metrics={metrics} />
                        </div>
                    </div>
                </div>

                <div className="lg:col-span-8">
                    <FleetLatestLoads metrics={metrics} />
                </div>

                <div className="panel order-last border border-[#e0e6ed] !p-5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] lg:hidden">
                    <h6 className="mb-4 text-[15px] font-bold text-black dark:text-white-light">Recent Documents</h6>
                    <FleetRecentDocuments items={metrics.recentDocuments} />
                </div>
            </div>
        </div>
    );
};

export default ComponentsDashboardFleetOverview;
