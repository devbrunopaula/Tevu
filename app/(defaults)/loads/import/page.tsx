import RateconWorkbench from '@/components/loads/ratecon-workbench';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Import rate confirmation',
};

const ImportLoadPage = async () => {
    const access = await requireAccess('/loads/import');

    return <RateconWorkbench tenantId={access.tenant?.id ?? null} tenantName={access.tenant?.name ?? null} canSave={Boolean(access.tenant)} />;
};

export default ImportLoadPage;