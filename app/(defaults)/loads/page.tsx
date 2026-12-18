import LoadList from '@/components/loads/load-list';
import LoadsHeader from '@/components/loads/loads-header';
import LoadsTabs from '@/components/loads/loads-tabs';
import { listTenantLoads } from '@/lib/loads/queries';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Loads',
};

const LoadsPage = async () => {
    const access = await requireAccess('/loads');
    const listed = access.tenant ? await listTenantLoads(access.tenant.id) : { loads: [], error: null };

    return (
        <div>
            <LoadsHeader title="Loads" description="Rate confirmations saved for your carrier. Dashve is independent software built for Landstar BCOs and is not affiliated with Landstar." />
            <LoadsTabs current="list" />
            {access.tenant ? (
                <LoadList loads={listed.loads} error={listed.error} />
            ) : (
                <div className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">No active carrier tenant</h2>
                    <p className="mt-2 text-white-dark">Loads are stored on a carrier tenant. This account does not have an active membership, so nothing is listed here.</p>
                </div>
            )}
        </div>
    );
};

export default LoadsPage;
