import { ReportsBoard } from '@/components/settlements/reports-board';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { listSettlements, yearEndRows } from '@/lib/settlements/queries';
import type { YearEndDriverRow } from '@/lib/settlements/types';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function SettlementsReportsPage() {
    const access = await requireAccess('/settlements');
    if (!canManageSettlements(access.role)) {
        redirect('/settlements');
    }
    const listed = access.tenant ? await listSettlements(access.tenant.id, { role: access.role, userId: access.user.id }) : { settlements: [], error: null };
    const currentYear = new Date().getFullYear();
    const years = [currentYear, currentYear - 1, currentYear - 2];
    const rowsByYear: Record<string, YearEndDriverRow[]> = {};
    for (const year of years) {
        rowsByYear[String(year)] = yearEndRows(listed.settlements, year);
    }
    return <ReportsBoard rowsByYear={rowsByYear} />;
}
