'use client';

import { LoadsChromeSlots } from '@/components/loads/loads-tab-header';
import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import type { AppRole } from '@/lib/auth/access';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const LOAD_DETAIL_PATH = /^\/loads\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function LoadsShell({ role, children }: { role: AppRole | null; children: ReactNode }) {
    const pathname = usePathname();
    if (LOAD_DETAIL_PATH.test(pathname ?? '') || pathname === '/loads/create' || (pathname ?? '').startsWith('/loads/create/')) {
        return <div className="min-w-0 max-w-full overflow-x-hidden">{children}</div>;
    }
    const isLoadsSubpage = Boolean(pathname && pathname !== '/loads' && pathname.startsWith('/loads/'));
    return (
        <LoadsChromeSlots>
            {(_slots, bind) => (
                <div className="min-w-0 max-w-full overflow-x-hidden">
                    <div className="tevu-page-header tevu-page-header-tabs">
                        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                            <div className="min-w-0">
                                {isLoadsSubpage ? (
                                    <Link href="/loads" className="tevu-page-back">
                                        ← Back to Loads
                                    </Link>
                                ) : null}
                                <div ref={bind.title} className="min-w-0" />
                            </div>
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
