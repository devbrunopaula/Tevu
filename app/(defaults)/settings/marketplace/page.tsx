import { MarketplaceCatalog } from '@/components/settings/marketplace/marketplace-catalog';
import { requireAccess } from '@/lib/auth/session';
import { loadOperatingMode } from '@/lib/integrations/access';
import { visibleIntegrations } from '@/lib/integrations/registry';
import { listPublicIntegrations } from '@/lib/integrations/store';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
    title: 'Marketplace',
};

export default async function SettingsMarketplacePage() {
    const access = await requireAccess('/settings/marketplace');
    if (!access.tenant?.id) {
        redirect('/settings');
    }
    const operatingMode = await loadOperatingMode(access.tenant.id);
    const items = visibleIntegrations({ role: access.role, operatingMode });
    let connections: Array<{ provider: string; status: string }> = [];
    try {
        connections = (await listPublicIntegrations(access.tenant.id)).map((row) => ({ provider: row.provider, status: row.status }));
    } catch {
        connections = [];
    }

    return (
        <div className="min-w-0 max-w-full">
            <MarketplaceCatalog items={items} connections={connections} />
        </div>
    );
}
