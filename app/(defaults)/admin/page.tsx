import RoleBadge from '@/components/auth/role-badge';
import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Platform admin',
};

const AdminPage = async () => {
    const access = await requireAccess('/admin');

    return (
        <PlaceholderPage eyebrow="Platform" title="Platform admin" description="Restricted shell for platform super admins. Each BCO workspace stays isolated.">
            <div className="panel max-w-3xl">
                <p className="text-sm text-white-dark">Signed in as {access.account.email}</p>
                <div className="mt-3">
                    <RoleBadge label={access.account.roleLabel} />
                </div>
                <p className="mt-4 text-white-dark">Cross-tenant tools will live here. This screen does not list tenant business data.</p>
                <Link href="/admin/api" className="mt-4 inline-flex text-sm font-semibold text-primary">
                    API Controls
                </Link>
            </div>
        </PlaceholderPage>
    );
};

export default AdminPage;
