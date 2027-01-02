import { fetchDashboardMetrics } from '@/lib/admin/metrics-source';
import { loadPlatformStaff } from '@/lib/admin/session';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
    const staff = await loadPlatformStaff();
    if (!staff) {
        return NextResponse.json({ error: { code: 'forbidden', message: 'Platform staff session required.' } }, { status: 403 });
    }
    const data = await fetchDashboardMetrics();
    return NextResponse.json({ data, scope: 'metrics:read' });
}
