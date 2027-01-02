import { handleGetBillingPaymentMethods } from '@/lib/api/v1/billing-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleGetBillingPaymentMethods(request, serviceApiStore()));
}
