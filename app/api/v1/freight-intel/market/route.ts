import { handleGetFreightIntelMarket } from '@/lib/api/v1/freight-intel-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleGetFreightIntelMarket(request, serviceApiStore()));
}
