'use client';

import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import { LoadsPageActions } from '@/components/loads/loads-page-actions';
import type { AppRole } from '@/lib/auth/access';
import type { ReactNode } from 'react';

export function LoadsShell({ role, children }: { role: AppRole | null; children: ReactNode }) {
    return (
        <div className="min-w-0 max-w-full overflow-x-hidden">
            <div className="mb-6 flex min-w-0 flex-col gap-4">
                <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <h1 className="shrink-0 text-2xl font-bold text-black dark:text-white-light">Loads</h1>
                    <LoadsPageActions className="hidden min-w-0 lg:flex lg:w-auto lg:justify-end" />
                </div>
                <LoadsLineTabs role={role} />
                <LoadsPageActions className="min-w-0 lg:hidden" />
            </div>
            {children}
        </div>
    );
}