import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { getNationalDieselPricesFromDb } from '@/lib/fuel/national-diesel-benchmark';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    const limitParam = new URL(request.url).searchParams.get('limitWeeks');
    const limitWeeks = limitParam ? Number(limitParam) : 104;
    const supabase = createClient();
    const benchmark = await getNationalDieselPricesFromDb(supabase, Number.isFinite(limitWeeks) ? limitWeeks : 104);

    return NextResponse.json(benchmark, { headers: { 'cache-control': 'no-store' } });
}