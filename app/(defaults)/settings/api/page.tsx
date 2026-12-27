import ApiKeysScreen from '@/components/api/api-keys-screen';
import { toKeyView } from '@/lib/api/control';
import { userApiStore } from '@/lib/api/v1/runtime';
import { requireAccess } from '@/lib/auth/session';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'API Keys',
};

export const dynamic = 'force-dynamic';

export default async function SettingsApiPage() {
    const access = await requireAccess('/settings/api');
    const canManage = access.role === 'tenant_owner' || access.role === 'platform_super_admin';
    const now = new Date();
    let unavailable: string | null = null;
    let planEnabled = false;
    let companyPaused = false;
    let keys: ReturnType<typeof toKeyView>[] = [];

    if (!access.tenant) {
        unavailable = 'Open a company workspace before creating API keys.';
    } else {
        try {
            const store = userApiStore();
            const [records, policy] = await Promise.all([store.listKeys(access.tenant.id), store.getRuntimePolicy(access.tenant.id)]);
            planEnabled = policy?.planEnabled ?? false;
            companyPaused = policy?.companyPaused ?? false;
            keys = records.map((record) => toKeyView(record, now, canManage && planEnabled && !companyPaused));
        } catch {
            unavailable = 'API settings are not available yet.';
        }
    }

    return <ApiKeysScreen keys={keys} canManage={canManage} planEnabled={planEnabled} companyPaused={companyPaused} unavailable={unavailable} />;
}
