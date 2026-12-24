import { authorizeDevToolsApi } from '@/lib/dev-tools/api';
import { countDemoDataForTenant } from '@/lib/dev-tools/counts';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
    const auth = await authorizeDevToolsApi(request);
    if (!auth.ok) {
        return auth.response;
    }
    const counts = await countDemoDataForTenant(auth.supabase, auth.tenantId);
    return NextResponse.json({ counts }, { headers: { 'cache-control': 'no-store' } });
}