import LoadDetail from '@/components/loads/load-detail';
import { requireAccess } from '@/lib/auth/session';
import { isUuid } from '@/lib/loads/files';
import { getTenantLoad } from '@/lib/loads/queries';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import React from 'react';

export const metadata: Metadata = {
    title: 'Load',
};

const LoadDetailPage = async ({ params }: { params: { id: string } }) => {
    await requireAccess('/loads');
    if (!isUuid(params.id)) {
        notFound();
    }
    const result = await getTenantLoad(params.id);
    if (result.error) {
        return (
            <div className="panel">
                <p className="text-sm text-white-dark">{result.error}</p>
            </div>
        );
    }
    if (!result.load) {
        notFound();
    }
    return <LoadDetail load={result.load} />;
};

export default LoadDetailPage;
