import { requireAccess } from '@/lib/auth/session';
import { canSeeLoadsBilling } from '@/lib/loads/navigation';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function LoadsBillingPage() {
    const access = await requireAccess('/loads');
    if (!canSeeLoadsBilling(access.role)) {
        redirect('/loads');
    }
    return (
        <div className="panel">
            <h2 className="text-lg font-semibold text-black dark:text-white-light">Billing</h2>
            <p className="mt-2 text-sm text-white-dark">Load billing summaries will appear here. Nothing is listed yet.</p>
        </div>
    );
}