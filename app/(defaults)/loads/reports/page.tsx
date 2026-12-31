import { requireAccess } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function LoadsReportsPage() {
    await requireAccess('/loads');
    redirect('/reports?tab=profitability');
}
