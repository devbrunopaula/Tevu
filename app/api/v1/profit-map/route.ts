import { handleGetProfitMap } from '@/lib/api/v1/handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleGetProfitMap(request, serviceApiStore()));
}
