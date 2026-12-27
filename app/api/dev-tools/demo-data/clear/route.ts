import { authorizeDevToolsApi } from '@/lib/dev-tools/api';
import { clearDemoDataForTenant } from '@/lib/dev-tools/repository';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    const auth = await authorizeDevToolsApi(request);
    if (!auth.ok) {
        return auth.response;
    }
    const result = await clearDemoDataForTenant(auth.supabase, auth.tenantId);
    if (result.error === 'Forbidden') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (result.error) {
        return NextResponse.json({ error: 'Could not clear demo data.', detail: result.error }, { status: 500 });
    }
    return NextResponse.json({ counts: result.counts });
}