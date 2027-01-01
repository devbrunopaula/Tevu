import { firstPendingChecklistHref, humanizePendingItems, SETUP_CHECKLIST_ITEMS } from '@/lib/onboarding/checklist';
import { getAccessContext, requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function utcTodayKey(): string {
    return new Date().toISOString().slice(0, 10);
}

export async function GET() {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }
    const access = await getAccessContext();
    if (!access.tenant || access.role !== 'tenant_owner') {
        return NextResponse.json({ pending: [], showBanner: false, showSetupDot: false });
    }

    const supabase = createClient();
    const tenantId = access.tenant.id;
    const userId = gate.user.id;

    const { data: rows, error } = await supabase.from('setup_checklist').select('item, status').eq('tenant_id', tenantId);
    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const pendingKeys = (rows ?? [])
        .filter((row) => row.status === 'pending' && SETUP_CHECKLIST_ITEMS.includes(row.item as (typeof SETUP_CHECKLIST_ITEMS)[number]))
        .map((row) => row.item as string);

    const hasPending = pendingKeys.length > 0;
    if (!hasPending) {
        return NextResponse.json({
            pending: [],
            showBanner: false,
            showSetupDot: false,
            ctaHref: null,
        });
    }

    const today = utcTodayKey();
    const { data: dismissal } = await supabase
        .from('setup_checklist_banner_dismissals')
        .select('dismissed_on')
        .eq('user_id', userId)
        .eq('dismissed_on', today)
        .maybeSingle();

    const showBanner = !dismissal;

    return NextResponse.json({
        pending: pendingKeys,
        pendingLabels: humanizePendingItems(pendingKeys),
        showBanner,
        showSetupDot: true,
        ctaHref: firstPendingChecklistHref(pendingKeys),
    });
}

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }
    const access = await getAccessContext();
    if (!access.tenant || access.role !== 'tenant_owner') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as { action?: string } | null;
    if (body?.action !== 'dismiss_banner') {
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    const supabase = createClient();
    const tenantId = access.tenant.id;
    const userId = gate.user.id;
    const today = utcTodayKey();

    const { error } = await supabase.from('setup_checklist_banner_dismissals').upsert(
        {
            user_id: userId,
            dismissed_on: today,
        },
        { onConflict: 'user_id,dismissed_on' },
    );

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
}