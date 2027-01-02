import { fetchAdminNotifications, fetchBillingRevenue, fetchPlatformHealth, fetchPlatformPlans, fetchPlatformSettings } from '@/lib/admin/platform';
import { loadPlatformStaff } from '@/lib/admin/session';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const RESOURCES = new Set(['plans', 'billing', 'health', 'settings', 'notifications']);

export async function GET(_request: Request, { params }: { params: { resource: string } }) {
    const staff = await loadPlatformStaff();
    if (!staff) {
        return NextResponse.json({ error: { code: 'forbidden', message: 'Platform staff session required.' } }, { status: 403 });
    }
    if (!RESOURCES.has(params.resource)) {
        return NextResponse.json({ error: { code: 'not_found', message: 'Unknown admin resource.' } }, { status: 404 });
    }
    if (params.resource === 'plans') {
        return NextResponse.json({ data: await fetchPlatformPlans() });
    }
    if (params.resource === 'billing') {
        return NextResponse.json({ data: await fetchBillingRevenue() });
    }
    if (params.resource === 'health') {
        return NextResponse.json({ data: await fetchPlatformHealth() });
    }
    if (params.resource === 'settings') {
        return NextResponse.json({ data: await fetchPlatformSettings() });
    }
    return NextResponse.json({ data: await fetchAdminNotifications() });
}
