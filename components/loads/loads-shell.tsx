'use client';

import { LoadsChromeSlots } from '@/components/loads/loads-tab-header';
import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import type { AppRole } from '@/lib/auth/access';
import type { ReactNode } from 'react';

export function LoadsShell({ role, children }: { role: AppRole | null; children: ReactNode }) {
    return (
        <LoadsChromeSlots>
            {(_slots, bind) => (
                <div className="min-w-0 max-w-full overflow-x-hidden">
                    <div className="mb-6 flex min-w-0 flex-col gap-4 lg:mb-8">
                        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                            <div ref={bind.title} className="min-w-0" />
                            <div ref={bind.desktop} className="hidden min-w-0 lg:flex lg:flex-wrap lg:justify-end" />
                        </div>
                        <LoadsLineTabs role={role} />
                        <div ref={bind.mobile} className="min-w-0 empty:hidden lg:hidden" />
                    </div>
                    {children}
                </div>
            )}
        </LoadsChromeSlots>
    );
}
