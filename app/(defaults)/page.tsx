import ComponentsDashboardFleetOverview from '@/components/dashboard/components-dashboard-fleet-overview';
import { DashboardFirstVisitSetup } from '@/components/dashboard/dashboard-first-visit-setup';
import { requireAccess } from '@/lib/auth/session';
import { loadFleetOverview } from '@/lib/fleet-overview/queries';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
    const { t } = getTranslation();
    return { title: `${t('dashboard')} — Fleet Overview` };
}

const Dashboard = async () => {
    const access = await requireAccess('/');
    const overview = access.tenant ? await loadFleetOverview(access.tenant.id) : null;

    return (
        <>
            {access.tenant && access.role === 'tenant_owner' ? <DashboardFirstVisitSetup tenantId={access.tenant.id} userId={access.user.id} /> : null}
            {access.tenant ? (
                overview?.error ? (
                    <FleetOverviewShell>
                        <FleetOverviewMessagePanel message={overview.error} />
                    </FleetOverviewShell>
                ) : (
                    <ComponentsDashboardFleetOverview metrics={overview!.metrics} showBreadcrumb={false} />
                )
            ) : (
                <FleetOverviewShell>
                    <FleetOverviewMessagePanel title="No active carrier company" message="Your dashboard uses live load and compliance data for an active company membership." />
                </FleetOverviewShell>
            )}
        </>
    );
};

function FleetOverviewShell({ children }: { children: React.ReactNode }) {
    return (
        <div className="pt-5">
            <ul className="invisible flex space-x-2 rtl:space-x-reverse" aria-hidden>
                <li>
                    <Link href="/" className="text-primary hover:underline">
                        Dashboard
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-1 rtl:before:ml-1">
                    <span>Fleet Overview</span>
                </li>
            </ul>
            {children}
        </div>
    );
}

function FleetOverviewMessagePanel({ title = 'Saved data unavailable', message }: { title?: string; message: string }) {
    return (
        <div className="panel mt-5">
            <h2 className="text-lg font-semibold text-black dark:text-white-light">{title}</h2>
            <p className="mt-2 text-sm text-white-dark">{message}</p>
        </div>
    );
}

export default Dashboard;