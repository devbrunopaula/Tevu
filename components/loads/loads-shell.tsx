'use client';

import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import { LoadsPageActions } from '@/components/loads/loads-page-actions';
import type { AppRole } from '@/lib/auth/access';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const LOAD_DETAIL_PATH = /^\/loads\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function LoadsShell({ role, children }: { role: AppRole | null; children: ReactNode }) {
    const pathname = usePathname();
    if (LOAD_DETAIL_PATH.test(pathname ?? '')) {
        return <div className="min-w-0 max-w-full overflow-x-hidden">{children}</div>;
    }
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