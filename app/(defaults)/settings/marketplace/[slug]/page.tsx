import { MotiveDetail } from '@/components/settings/marketplace/motive-detail';
import { requireAccess } from '@/lib/auth/session';
import { loadOperatingMode } from '@/lib/integrations/access';
import { motiveIsConfigured } from '@/lib/integrations/motive/config';
import { canManageIntegrations, canOpenIntegration, integrationBySlug } from '@/lib/integrations/registry';
import { getPublicIntegration, listLatestIntegrationSyncLogs } from '@/lib/integrations/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { MotiveReviewRow } from '@/components/settings/marketplace/motive-needs-review';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';

export const metadata: Metadata = {
    title: 'Motive',
};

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
    let reviews: MotiveReviewRow[] = [];
    if (params.slug === 'motive' && connection?.id) {
        try {
            syncLogsByFeed = await listLatestIntegrationSyncLogs(access.tenant.id, connection.id);
        } catch {
            syncLogsByFeed = {};
        }
    }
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
