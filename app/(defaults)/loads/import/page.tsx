import LoadsHeader from '@/components/loads/loads-header';
import LoadsTabs from '@/components/loads/loads-tabs';
import RateconWorkbench from '@/components/loads/ratecon-workbench';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Import rate confirmation',
};

const ImportLoadPage = async () => {
    const access = await requireAccess('/loads/import');

    return (
        <div>
            <LoadsHeader
                title="Import a rate confirmation"
                description="Upload a PDF or try the synthetic sample. Compare the extracted fields with the raw text, then save the load to your carrier."
            />
            <LoadsTabs current="import" />
            <RateconWorkbench tenantName={access.tenant?.name ?? null} canSave={Boolean(access.tenant)} />
        </div>
    );
};

export default ImportLoadPage;
