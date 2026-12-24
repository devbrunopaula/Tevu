import type { PayPlanRecord } from '@/lib/settlements/types';
import { PAY_PLAN_TYPE_LABELS } from '@/lib/settlements/types';

export function formatPayPlanRate(plan: PayPlanRecord | null): string {
    if (!plan) {
        return '—';
    }
    if (plan.planType === 'percent_of_gross') {
        const gross = plan.percentOfGross ?? 0;
        const fsc = plan.percentOfFsc;
        const acc = plan.percentOfAccessorials;
        const parts = [`${gross}% linehaul`];
        if (fsc != null) {
            parts.push(`${fsc}% FSC`);
        }
        if (acc != null) {
            parts.push(`${acc}% accessorials`);
        }
        return parts.join(' · ');
    }
    if (plan.planType === 'per_mile') {
        const loaded = ((plan.loadedCentsPerMile ?? 0) / 100).toFixed(2);
        const empty = ((plan.emptyCentsPerMile ?? 0) / 100).toFixed(2);
        return `$${loaded} loaded · $${empty} empty`;
    }
    const flat = ((plan.flatCentsPerLoad ?? 0) / 100).toFixed(2);
    return `$${flat} ${PAY_PLAN_TYPE_LABELS.flat_per_load}`.replace('Flat Rate per Load', 'per load');
}