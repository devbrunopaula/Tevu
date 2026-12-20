import AdminApiScreen from '@/components/api/admin-api-screen';
import { toAdminView } from '@/lib/api/control';
import { userApiStore } from '@/lib/api/v1/runtime';
import { requireAccess } from '@/lib/auth/session';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'API Controls',
};

export const dynamic = 'force-dynamic';

export default async function AdminApiPage() {
    await requireAccess('/admin/api');
    try {
        const snapshot = await userApiStore().adminSnapshot(new Date());
        const view = toAdminView(snapshot);
        return <AdminApiScreen trafficPaused={view.trafficPaused} kpis={view.kpis} plans={view.plans} companies={view.companies} unavailable={null} />;
    } catch {
        return (
            <AdminApiScreen
                trafficPaused={false}
                kpis={{ activeKeys: 0, requests24h: 0, errorRate: '0%', rateLimited: 0 }}
                plans={[]}
                companies={[]}
                unavailable="API controls are not available yet."
            />
        );
    }
}
