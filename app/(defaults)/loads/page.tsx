import DispatchBoard from '@/components/loads/dispatch-board';
import LoadsHeader from '@/components/loads/loads-header';
import { requireAccess } from '@/lib/auth/session';
import { listTenantLoads } from '@/lib/loads/queries';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Dispatch',
};

const LoadsPage = async () => {
    const access = await requireAccess('/loads');
    const listed = access.tenant ? await listTenantLoads(access.tenant.id) : { loads: [], error: null };

    return (
        <div>
            <LoadsHeader
                title="Dispatch"
                description="Loads for your carrier. Dashve is independent software built for Landstar BCOs and is not affiliated with Landstar."
                action={
                    <Link href="/loads/import" className="btn btn-primary shrink-0">
                        + New Load
                    </Link>
                }
            />
            {access.tenant ? (
                listed.error ? (
                    <div className="panel">
                        <p className="text-sm text-white-dark">{listed.error}</p>
                    </div>
                ) : (
                    <DispatchBoard loads={listed.loads} />
                )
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
