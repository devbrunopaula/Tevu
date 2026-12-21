'use client';

import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import { LoadsPageActions } from '@/components/loads/loads-page-actions';
import type { AppRole } from '@/lib/auth/access';
import type { ReactNode } from 'react';

export function LoadsShell({ role, children }: { role: AppRole | null; children: ReactNode }) {
    return (
        <div>
            <h1 className="text-2xl font-bold text-black dark:text-white-light">Loads</h1>
            <LoadsPageActions />
            <LoadsLineTabs role={role} />
            {children}
        </div>
    );
}