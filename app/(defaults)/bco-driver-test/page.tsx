import RoleBadge from '@/components/auth/role-badge';
import PlaceholderPage from '@/components/placeholder-page';
import { homeForRole, roleLabel } from '@/lib/auth/access';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import React from 'react';

export const metadata: Metadata = {
    title: 'Role Test View',
};

const BcoDriverTestPage = async () => {
    const access = await requireAccess('/bco-driver-test');
    if (access.role !== 'tenant_owner' && access.role !== 'driver') {
        redirect(access.role === 'platform_super_admin' ? '/admin' : homeForRole(access.role));
    }

    const roleName = roleLabel(access.role);

    return (
        <PlaceholderPage eyebrow="Role test" title="BCO and driver role view" description="This test view is restricted to BCO tenant owners and drivers.">
            <div className="panel max-w-3xl">
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-[11rem_1fr] sm:gap-x-6">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-white-dark">Email</dt>
                    <dd className="text-sm font-semibold text-black dark:text-white-light">{access.account.email}</dd>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-white-dark">Role</dt>
                    <dd>
                        <RoleBadge label={roleName} />
                    </dd>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-white-dark">Tenant</dt>
                    <dd className="text-sm font-semibold text-black dark:text-white-light">{access.tenant?.name ?? 'No active tenant'}</dd>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-white-dark">Tenant ID</dt>
                    <dd className="break-all font-mono text-sm text-black dark:text-white-light">{access.tenant?.id ?? 'No active tenant'}</dd>
                </dl>
                <p className="mt-6 rounded-md border border-primary/30 bg-primary/5 px-4 py-3 text-sm text-primary">
                    This test view is restricted to BCO and Driver roles only. Platform super admins, dispatchers, unassigned users, and signed-out visitors are blocked on the server.
                </p>
            </div>
        </PlaceholderPage>
    );
};

export default BcoDriverTestPage;
