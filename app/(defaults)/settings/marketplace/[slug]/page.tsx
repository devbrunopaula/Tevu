import { MotiveDetail } from '@/components/settings/marketplace/motive-detail';
import { QuickBooksDetail, type QuickBooksAccountOption, type QuickBooksHistoryRow, type QuickBooksReviewRow } from '@/components/settings/marketplace/quickbooks-detail';
import { requireAccess } from '@/lib/auth/session';
import { loadOperatingMode } from '@/lib/integrations/access';
import { motiveIsConfigured } from '@/lib/integrations/motive/config';
import { quickBooksIsConfigured } from '@/lib/integrations/quickbooks/config';
import { applySuggestedMappings, parseQuickBooksSyncSettings, uniqueQuickBooksAccounts } from '@/lib/integrations/quickbooks/settings';
import { canManageIntegrations, canOpenIntegration, integrationBySlug } from '@/lib/integrations/registry';
import { getPublicIntegration, isQuickBooksSyncRunning, listLatestIntegrationSyncLogs, readQuickBooksSyncSettingsRaw } from '@/lib/integrations/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { MotiveReviewRow } from '@/components/settings/marketplace/motive-needs-review';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
    const item = integrationBySlug(params.slug);
    return { title: item?.name ?? 'Marketplace' };
}

export default async function SettingsMarketplaceDetailPage({ params }: { params: { slug: string } }) {
    const access = await requireAccess(`/settings/marketplace/${params.slug}`);
    if (!access.tenant?.id) {
        redirect('/settings');
    }
    const item = integrationBySlug(params.slug);
    if (!item || item.availability !== 'available') {
        notFound();
    }
    const operatingMode = await loadOperatingMode(access.tenant.id);
    if (!canOpenIntegration({ slug: params.slug, role: access.role, operatingMode })) {
        notFound();
    }
    let connection = null;
    try {
        connection = await getPublicIntegration(access.tenant.id, params.slug);
    } catch {
        connection = null;
    }
    let syncLogsByFeed: Awaited<ReturnType<typeof listLatestIntegrationSyncLogs>> = {};
    if ((params.slug === 'motive' || params.slug === 'quickbooks') && connection?.id) {
        try {
            syncLogsByFeed = await listLatestIntegrationSyncLogs(access.tenant.id, connection.id);
        } catch {
            syncLogsByFeed = {};
        }
    }

    if (params.slug === 'quickbooks') {
        let settings = parseQuickBooksSyncSettings(null);
        let accounts: QuickBooksAccountOption[] = [];
        let reviews: QuickBooksReviewRow[] = [];
        let history: QuickBooksHistoryRow[] = [];
        let syncRunning = false;
        try {
            settings = parseQuickBooksSyncSettings(await readQuickBooksSyncSettingsRaw(access.tenant.id));
        } catch {
            settings = parseQuickBooksSyncSettings(null);
        }
        try {
            syncRunning = await isQuickBooksSyncRunning(access.tenant.id);
        } catch {
            syncRunning = false;
        }
        try {
            const admin = createServiceRoleClient();
            const accountRows = await admin
                .from('quickbooks_accounts')
                .select('qbo_id, name, account_type, account_sub_type')
                .eq('tenant_id', access.tenant.id)
                .eq('active', true)
                .order('name');
            accounts = uniqueQuickBooksAccounts(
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
                .eq('tenant_id', access.tenant.id)
                .eq('status', 'open')
                .order('created_at', { ascending: false });
            reviews = (errorRows.data ?? []).map((row) => ({
                id: String(row.id),
                label: String(row.label),
                message: String(row.qbo_error),
                hint: typeof row.hint === 'string' ? row.hint : null,
                createdAt: String(row.created_at),
            }));
            const historyRows = await admin
                .from('quickbooks_sync_history')
                .select('id, occurred_at, item_label, direction, result, amount_cents')
                .eq('tenant_id', access.tenant.id)
                .order('occurred_at', { ascending: false })
                .limit(20);
            history = (historyRows.data ?? []).map((row) => ({
                id: String(row.id),
                occurredAt: String(row.occurred_at),
                itemLabel: String(row.item_label),
                direction: String(row.direction),
                result: String(row.result),
                amountCents: typeof row.amount_cents === 'number' ? row.amount_cents : row.amount_cents != null ? Number(row.amount_cents) : null,
            }));
        } catch {
            accounts = [];
            reviews = [];
            history = [];
        }
        return (
            <div className="min-w-0 max-w-full">
                <Suspense fallback={null}>
                    <QuickBooksDetail
                        connection={connection}
                        canManage={canManageIntegrations(access.role)}
                        quickbooksConfigured={quickBooksIsConfigured()}
                        settings={settings}
                        accounts={accounts}
                        reviews={reviews}
                        history={history}
                        syncLogsByFeed={syncLogsByFeed}
                        syncRunning={syncRunning}
                    />
                </Suspense>
            </div>
        );
    }

    let reviews: MotiveReviewRow[] = [];
    try {
        const admin = createServiceRoleClient();
        const { data } = await admin
            .from('motive_match_reviews')
            .select('id, kind, label, reason, candidates')
            .eq('tenant_id', access.tenant.id)
            .eq('status', 'open')
            .order('created_at');
        reviews = (data ?? []).map((row) => ({
            id: String(row.id),
            kind: String(row.kind),
            label: String(row.label),
            reason: String(row.reason),
            candidates: Array.isArray(row.candidates) ? (row.candidates as MotiveReviewRow['candidates']) : [],
        }));
    } catch {
        reviews = [];
    }

    return (
        <div className="min-w-0 max-w-full">
            <Suspense fallback={null}>
                <MotiveDetail
                    connection={connection}
                    canManage={canManageIntegrations(access.role)}
                    motiveConfigured={motiveIsConfigured()}
                    reviews={reviews}
                    syncLogsByFeed={syncLogsByFeed}
                />
            </Suspense>
        </div>
    );
}
