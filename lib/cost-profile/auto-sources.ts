import { companyMpg, sumDieselGallons } from '@/lib/fuel/calculations';
import { getNationalDieselBenchmark } from '@/lib/fuel/national-diesel';
import { listTenantFuelPurchases } from '@/lib/fuel/queries';
import { listTenantLoads } from '@/lib/loads/queries';
import type { CostProfileAutoSources } from '@/lib/cost-profile/types';

function roundPrice(value: number): number {
    return Math.round(value * 100) / 100;
}

export async function loadCostProfileAutoSources(tenantId: string): Promise<CostProfileAutoSources> {
    const empty: CostProfileAutoSources = { dieselPricePerGallon: null, mpg: null, monthlyGallons: null };
    try {
        const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
        const [benchmark, purchases, listed] = await Promise.all([
            getNationalDieselBenchmark(),
            listTenantFuelPurchases(tenantId),
            listTenantLoads(tenantId),
        ]);
        const latestWeek = benchmark.weeks[benchmark.weeks.length - 1];
        const dieselPrice = latestWeek && latestWeek.dollarsPerGallon > 0 ? roundPrice(latestWeek.dollarsPerGallon) : null;
        const recentPurchases = purchases.filter((row) => row.purchasedAt.getTime() >= since);
        const gallons = sumDieselGallons(recentPurchases);
        const miles = listed.loads.reduce((sum, load) => {
            const loaded = load.loadedMiles ?? 0;
            const deadhead = load.deadheadMiles ?? 0;
            return sum + loaded + deadhead;
        }, 0);
        const mpg = companyMpg(miles, gallons);
        return {
            dieselPricePerGallon: dieselPrice,
            mpg,
            monthlyGallons: gallons > 0 ? gallons : null,
        };
    } catch {
        return empty;
    }
}
