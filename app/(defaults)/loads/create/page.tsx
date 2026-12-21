import { CreateLoadForm } from '@/components/loads/create-load-form';
import { requireAccess } from '@/lib/auth/session';
import { getCreateLoadPageData } from '@/lib/loads/create-queries';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Create Load',
};

export const dynamic = 'force-dynamic';

const CreateLoadPage = async ({ searchParams }: { searchParams?: { draft?: string; fresh?: string } }) => {
    const access = await requireAccess('/loads/create');
    const draftId = searchParams?.fresh === '1' ? null : (searchParams?.draft ?? null);
    const data = await getCreateLoadPageData({
        tenantId: access.tenant?.id ?? null,
        role: access.role,
        draftId,
    });
    const promptResume = !draftId && searchParams?.fresh !== '1' && data.drafts.length > 0;

    return (
        <CreateLoadForm
            tenantReady={Boolean(access.tenant)}
            options={data.options}
            initialForm={data.form}
            initialDraftId={data.draftId}
            initialDrafts={data.drafts}
            promptResume={promptResume}
        />
    );
};

export default CreateLoadPage;
