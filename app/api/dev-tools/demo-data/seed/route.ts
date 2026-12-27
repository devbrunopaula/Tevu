import { authorizeDevToolsApi } from '@/lib/dev-tools/api';
import { seedDemoDataForTenant } from '@/lib/dev-tools/repository';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    const auth = await authorizeDevToolsApi(request);
    if (!auth.ok) {
        return auth.response;
    }
    const result = await seedDemoDataForTenant(auth.supabase, auth.tenantId, auth.user.id);
    if (result.error === 'Forbidden') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (result.error) {
        return NextResponse.json({ error: 'Could not seed demo data.', detail: result.error }, { status: 500 });
    }
    return NextResponse.json({ counts: result.counts });
}