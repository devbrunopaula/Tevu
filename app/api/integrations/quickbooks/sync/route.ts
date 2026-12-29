import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { applySuggestedMappings, parseQuickBooksSyncSettings, uniqueQuickBooksAccounts } from '@/lib/integrations/quickbooks/settings';
import { runQuickBooksSync } from '@/lib/integrations/quickbooks/sync';
import { QuickBooksReauthError } from '@/lib/integrations/quickbooks/tokens';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { getPublicIntegration, isQuickBooksSyncRunning, listLatestIntegrationSyncLogs, readQuickBooksSyncSettingsRaw } from '@/lib/integrations/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function readSyncSnapshot(tenantId: string) {
    const connection = await getPublicIntegration(tenantId, 'quickbooks');
    const running = await isQuickBooksSyncRunning(tenantId).catch(() => false);
    let logsByFeed: Awaited<ReturnType<typeof listLatestIntegrationSyncLogs>> = {};
    if (connection?.id) {
        logsByFeed = await listLatestIntegrationSyncLogs(tenantId, connection.id).catch(() => ({}));
    }
    let settings = parseQuickBooksSyncSettings(null);
    try {
        settings = parseQuickBooksSyncSettings(await readQuickBooksSyncSettingsRaw(tenantId));
    } catch {
        settings = parseQuickBooksSyncSettings(null);
    }
    const admin = createServiceRoleClient();
    const accountRows = await admin.from('quickbooks_accounts').select('qbo_id, name, account_type, account_sub_type').eq('tenant_id', tenantId).eq('active', true).order('name');
    const accounts = uniqueQuickBooksAccounts(
        (accountRows.data ?? []).map((row) => ({
            qboId: String(row.qbo_id),
            name: String(row.name),
            accountType: typeof row.account_type === 'string' ? row.account_type : null,
            accountSubType: typeof row.account_sub_type === 'string' ? row.account_sub_type : null,
        })),
    );
    settings = { ...settings, mappings: applySuggestedMappings(settings.mappings, accounts) };
    const errorRows = await admin
        .from('quickbooks_sync_errors')
        .select('id, label, qbo_error, hint, created_at')
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .order('created_at', { ascending: false });
    const historyRows = await admin
        .from('quickbooks_sync_history')
        .select('id, occurred_at, item_label, direction, result, amount_cents')
        .eq('tenant_id', tenantId)
        .order('occurred_at', { ascending: false })
        .limit(20);
    return {
        running,
        connection,
        settings,
        accounts,
        logsByFeed,
        reviews: (errorRows.data ?? []).map((row) => ({
            id: String(row.id),
            label: String(row.label),
            message: String(row.qbo_error),
            hint: typeof row.hint === 'string' ? row.hint : null,
            createdAt: String(row.created_at),
        })),
        history: (historyRows.data ?? []).map((row) => ({
            id: String(row.id),
            occurredAt: String(row.occurred_at),
            itemLabel: String(row.item_label),
            direction: String(row.direction),
            result: String(row.result),
            amountCents: typeof row.amount_cents === 'number' ? row.amount_cents : row.amount_cents != null ? Number(row.amount_cents) : null,
        })),
    };
}

export async function GET() {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'quickbooks');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    try {
        return NextResponse.json(await readSyncSnapshot(session.actor.tenantId));
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not read QuickBooks sync status.';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST() {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'quickbooks');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const manage = denyManage(session.actor);
    if (manage) {
        return NextResponse.json({ error: manage.error }, { status: manage.status });
    }
    try {
        const result = await runQuickBooksSync(session.actor.tenantId);
        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof QuickBooksReauthError) {
            return NextResponse.json({ error: 'QuickBooks needs to be reconnected.' }, { status: 409 });
        }
        const message = error instanceof Error ? error.message : 'Could not sync QuickBooks.';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
