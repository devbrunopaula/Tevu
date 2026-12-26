import { handleCalculateFreightIntel } from '@/lib/api/v1/freight-intel-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
    return runApi(() => handleCalculateFreightIntel(request, serviceApiStore()));
}
