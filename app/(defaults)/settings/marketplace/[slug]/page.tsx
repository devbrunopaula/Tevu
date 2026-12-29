import { MotiveDetail } from '@/components/settings/marketplace/motive-detail';
import { requireAccess } from '@/lib/auth/session';
import { loadOperatingMode } from '@/lib/integrations/access';
import { motiveIsConfigured } from '@/lib/integrations/motive/config';
import { canManageIntegrations, canOpenIntegration, integrationBySlug } from '@/lib/integrations/registry';
import { getPublicIntegration } from '@/lib/integrations/store';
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

    return (
        <div className="min-w-0 max-w-full">
            <Suspense fallback={null}>
                <MotiveDetail connection={connection} canManage={canManageIntegrations(access.role)} motiveConfigured={motiveIsConfigured()} />
            </Suspense>
        </div>
    );
}
