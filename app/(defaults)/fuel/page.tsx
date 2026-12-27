import { FuelScreen } from '@/components/fuel/fuel-screen';
import { requireAccess } from '@/lib/auth/session';
import { loadDieselPriceSnapshot } from '@/lib/fuel/sync-state-diesel';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { BillingConfigError } from '@/lib/stripe/errors';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Fuel',
};

export const dynamic = 'force-dynamic';

const FuelPage = async () => {
    await requireAccess('/fuel');

    let reader = null;
    let admin = null;
    try {
        reader = createClient();
    } catch {
        reader = null;
    }
    try {
        admin = createServiceRoleClient();
    } catch (error) {
        if (!(error instanceof BillingConfigError)) {
            throw error;
        }
        admin = null;
    }

    const loaded = await loadDieselPriceSnapshot(reader, admin);
    if (!loaded.ok) {
        return (
            <div className="panel">
                <h1 className="text-2xl font-bold text-black dark:text-white-light">Fuel</h1>
                <p className="mt-2 text-white-dark">Diesel prices are unavailable right now. Try again in a few minutes.</p>
            </div>
        );
    }

    return <FuelScreen snapshot={loaded.snapshot} />;
};

export default FuelPage;
