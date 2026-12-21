'use client';

import { LoadsPageActions } from '@/components/loads/loads-page-actions';
import { LOADS_PAGE_TITLE, LoadsTabHeader } from '@/components/loads/loads-tab-header';

export function LoadsSectionHeader({ title, actions = false }: { title: string; actions?: boolean }) {
    return (
        <LoadsTabHeader
            title={<h1 className={LOADS_PAGE_TITLE}>{title}</h1>}
            actions={actions ? () => <LoadsPageActions /> : undefined}
        />
    );
}
