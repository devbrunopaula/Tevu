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

            <div className="grid grid-cols-1 gap-6 pt-5 xl:grid-cols-12">
                <FleetKpiSection metrics={metrics} />

                <FleetProfitabilitySection metrics={metrics} />

                <FleetTrackingSection metrics={metrics} />

                <FleetAlertsSection metrics={metrics} />

                <FleetLatestLoadsSection metrics={metrics} />

                <FleetMobileDocumentsSection metrics={metrics} />
            </div>
        </div>
    );
};

function FleetKpiSection({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="xl:col-span-12">
            <FleetKpiRow metrics={metrics} loadsSparkSource={metrics.totalLoads.sparkline} />
        </div>
    );
}

function FleetProfitabilitySection({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="order-2 xl:order-none xl:col-span-3 xl:row-span-2">
            <FleetProfitability metrics={metrics} showDocuments />
        </div>
    );
}

function FleetTrackingSection({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="order-3 xl:order-none xl:col-span-7">
            <FleetLiveTracking metrics={metrics} />
        </div>
    );
}

function FleetAlertsSection({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="order-4 xl:order-none xl:col-span-2">
            <FleetComplianceAlerts metrics={metrics} />
        </div>
    );
}

function FleetLatestLoadsSection({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="order-5 xl:order-none xl:col-span-9">
            <FleetLatestLoads metrics={metrics} />
        </div>
    );
}

function FleetMobileDocumentsSection({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="panel order-6 !p-5 xl:hidden">
            <h6 className="mb-3 text-sm font-semibold text-black dark:text-white-light">Recent Documents</h6>
            <FleetRecentDocuments items={metrics.recentDocuments} />
        </div>
    );
}

export default ComponentsDashboardFleetOverview;