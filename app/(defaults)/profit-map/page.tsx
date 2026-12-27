import { requireAccess } from '@/lib/auth/session';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

const ProfitMapPage = async ({
    searchParams,
}: {
    searchParams?: { mode?: string; metric?: string; equipment?: string; range?: string; state?: string; agent?: string; view?: string };
}) => {
    await requireAccess('/profit-map');
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams ?? {})) {
        if (value && key !== 'view') params.set(key, value);
    }
    const query = params.toString();
    if (searchParams?.view === 'agents') {
        redirect(query ? `/freight-intel/agents?${query}` : '/freight-intel/agents');
    }
    redirect(query ? `/freight-intel/states?${query}` : '/freight-intel/states');
};

export default ProfitMapPage;
